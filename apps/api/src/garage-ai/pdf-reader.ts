import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * The safe PDF reader for the quote check (research how-to section 1, decision 2026-11-29). The PDF itself is never sent
 * to a model: poppler renders only pages 1 to 3 into text or into at most three images, so the cost is bounded by what
 * WE produced, whatever the file claims. Poppler is a hostile-input parser with a steady CVE flow
 * (docs/research/security-vulnerabilities.md), so every call is a limited child process: no shell, 10 s timeout, memory
 * / CPU / file-size limits (prlimit, else ulimit), an emptied environment, a private temp directory removed afterwards,
 * and a ceiling on what it may write back. The container already runs as the non-root `node` user.
 */
export const PDF_READ_PAGES = 3;
/** Longest side of a rendered page: one image is then at most about 3,300 tokens. */
export const PDF_IMAGE_EDGE = 1568;
const TEXT_MAX_CHARS = 6_000;
const TIMEOUT_MS = 10_000;
/** A page image larger than this is refused (the model accepts 5 MB; a text page is far below). */
const IMAGE_MAX_BYTES = 3_500_000;
// Address-space cap per poppler process: below the API container's memory limit so poppler fails its own allocation
// (a clean "unreadable") before the kernel's out-of-memory killer can pick the API process instead.
const MEMORY_BYTES = 400_000_000;
const CPU_SECONDS = 10;
const FILE_BYTES = 20_000_000;
const OUTPUT_BYTES = 4_000_000;

export type PdfPages =
  | { kind: 'text'; text: string }
  /** PNG pages in reading order, at most {@link PDF_READ_PAGES}. */
  | { kind: 'images'; images: Buffer[] };

/** The interface the service sees; tests use a fake and one integration test runs the real adapter when poppler exists. */
export interface PdfReader {
  read(pdf: Buffer): Promise<PdfPages>;
}

/** `unreadable` = poppler refused or timed out (encrypted, damaged, bomb); `unavailable` = poppler is not installed. */
export class PdfReadError extends Error {
  constructor(readonly reason: 'unreadable' | 'unavailable') {
    super(reason);
    this.name = 'PdfReadError';
  }
}

/**
 * Whether a text layer is good enough to send as text (cheap and exact digits) instead of rendering images. Many Indian
 * Word and Tally PDFs use legacy fonts (Kruti Dev) whose text layer extracts as Latin gibberish: those go to images.
 */
export function textLooksUsable(text: string): boolean {
  const compact = text.replace(/\s+/g, '');
  if (compact.length < 200) return false;
  if (text.includes('�')) return false;
  let known = 0;
  let latin = 0;
  let vowels = 0;
  for (const ch of compact) {
    const cp = ch.codePointAt(0) ?? 0;
    const isLatin = (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a);
    const isDevanagari = cp >= 0x900 && cp <= 0x97f;
    const isPlain = isLatin || isDevanagari || (cp >= 0x20 && cp <= 0x7e) || cp === 0x20b9 || cp === 0xa0;
    if (isPlain) known += 1;
    if (isLatin) {
      latin += 1;
      if ('aeiouAEIOU'.includes(ch)) vowels += 1;
    }
  }
  if (known / compact.length < 0.9) return false;
  return latin < 100 || vowels / latin >= 0.2;
}

export type LimitMode = 'prlimit' | 'ulimit' | 'none';

/** The command line that runs `cmd` under the resource limits of `mode` (pure, so each form has a unit test). */
export function limitedCommand(
  mode: LimitMode,
  cmd: string,
  args: readonly string[],
): { file: string; args: string[] } {
  if (mode === 'prlimit')
    return {
      file: 'prlimit',
      args: [
        `--as=${String(MEMORY_BYTES)}`,
        `--cpu=${String(CPU_SECONDS)}`,
        `--fsize=${String(FILE_BYTES)}`,
        '--',
        cmd,
        ...args,
      ],
    };
  if (mode === 'ulimit')
    return {
      file: 'sh',
      args: [
        '-c',
        `ulimit -v ${String(Math.floor(MEMORY_BYTES / 1024))}; ulimit -t ${String(CPU_SECONDS)}; ulimit -f ${String(Math.floor(FILE_BYTES / 512))}; exec "$0" "$@"`,
        cmd,
        ...args,
      ],
    };
  return { file: cmd, args: [...args] };
}

function run(file: string, args: string[], cwd: string): Promise<{ stdout: Buffer }> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      {
        cwd,
        timeout: TIMEOUT_MS,
        killSignal: 'SIGKILL',
        maxBuffer: OUTPUT_BYTES,
        encoding: 'buffer',
        // An emptied environment: poppler needs nothing from ours (no keys, no proxy settings).
        env: { PATH: process.env.PATH ?? '/usr/bin:/bin', LANG: 'C.UTF-8' },
        windowsHide: true,
      },
      (err, stdout) => {
        if (err) reject(err instanceof Error ? err : new Error('poppler failed'));
        else resolve({ stdout });
      },
    );
  });
}

let detected: Promise<LimitMode> | undefined;
/** prlimit (util-linux, in the Debian image) when present, else `ulimit` through sh, else none (Windows development). */
function limitMode(): Promise<LimitMode> {
  detected ??= (async (): Promise<LimitMode> => {
    if (process.platform === 'win32') return 'none';
    try {
      await run('prlimit', ['--version'], tmpdir());
      return 'prlimit';
    } catch {
      try {
        await run('sh', ['-c', 'exit 0'], tmpdir());
        return 'ulimit';
      } catch {
        return 'none';
      }
    }
  })();
  return detected;
}

/**
 * Not installed: `ENOENT` when poppler is run directly (Windows dev), exit code 127 when it runs through `prlimit` or
 * `sh -c ulimit …; exec` (Linux, CI 2026-11-29: the wrapper exists, so the error is "command not found", not ENOENT).
 */
export const isMissing = (err: unknown) =>
  typeof err === 'object' && err !== null && 'code' in err && (err.code === 'ENOENT' || err.code === 127);

/** The real adapter: poppler's `pdftotext` first, `pdftoppm` when the text layer is poor. */
export function createPopplerPdfReader(): PdfReader {
  async function poppler(cmd: string, args: string[], cwd: string) {
    const { file, args: full } = limitedCommand(await limitMode(), cmd, args);
    try {
      return await run(file, full, cwd);
    } catch (err) {
      throw new PdfReadError(isMissing(err) ? 'unavailable' : 'unreadable');
    }
  }

  // One PDF at a time per process: two parallel renders could together outgrow the container's memory limit.
  let busy = false;
  const queue: (() => void)[] = [];
  const enter = async () => {
    if (busy) await new Promise<void>((resolve) => queue.push(resolve));
    busy = true;
  };
  const leave = () => {
    busy = false;
    queue.shift()?.();
  };

  return {
    async read(pdf) {
      await enter();
      try {
        return await readOne(pdf);
      } finally {
        leave();
      }
    },
  };

  async function readOne(pdf: Buffer): Promise<PdfPages> {
    // A private, randomly named directory: the client's file name is never used.
    const dir = await mkdtemp(join(tmpdir(), 'md-pdf-'));
    try {
      await writeFile(join(dir, 'in.pdf'), pdf, { mode: 0o600 });
      const range = ['-f', '1', '-l', String(PDF_READ_PAGES)];
      const text = await poppler('pdftotext', [...range, '-layout', '-enc', 'UTF-8', 'in.pdf', '-'], dir);
      const body = text.stdout.toString('utf8').slice(0, TEXT_MAX_CHARS);
      if (textLooksUsable(body)) return { kind: 'text', text: body };

      await poppler(
        'pdftoppm',
        [...range, '-png', '-scale-to', String(PDF_IMAGE_EDGE), 'in.pdf', 'out'],
        dir,
      );
      // Only the files we asked for: out-1.png .. out-3.png (poppler zero-pads by the document's page count).
      const names = (await readdir(dir)).filter((n) => /^out-\d{1,6}\.png$/.test(n)).sort();
      if (names.length < 1 || names.length > PDF_READ_PAGES) throw new PdfReadError('unreadable');
      const images: Buffer[] = [];
      for (const name of names) {
        const bytes = await readFile(join(dir, name));
        if (bytes.length === 0 || bytes.length > IMAGE_MAX_BYTES) throw new PdfReadError('unreadable');
        images.push(bytes);
      }
      return { kind: 'images', images };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}
