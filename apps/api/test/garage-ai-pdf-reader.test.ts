/**
 * The safe PDF reader (research how-to section 1, decision 2026-11-29). Pure rules run everywhere; the poppler
 * integration test runs only when `pdftoppm` AND `pdftotext` are on PATH (the API Docker image has them; a Windows
 * development machine usually does not) and is reported as skipped otherwise: it is not a silent pass.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createPopplerPdfReader,
  isMissing,
  limitedCommand,
  PDF_IMAGE_EDGE,
  PDF_READ_PAGES,
  PdfReadError,
  textLooksUsable,
} from '../src/garage-ai/pdf-reader';
import { createStructuredCall, GarageAiProviderError } from '../src/garage-ai/provider';
import { z } from 'zod';

const english = 'Brake pad replacement front axle set, labour and parts included in the quote. '.repeat(6);

describe('textLooksUsable: send the text layer only when it is clean', () => {
  it('accepts a normal English or Hindi text layer', () => {
    expect(textLooksUsable(english)).toBe(true);
    expect(textLooksUsable('ब्रेक पैड बदलना और लेबर शामिल है। '.repeat(12))).toBe(true);
  });
  it('refuses short text (a scan has none), replacement characters and legacy-font gibberish', () => {
    expect(textLooksUsable('Total 800')).toBe(false);
    expect(textLooksUsable(`${english}�`)).toBe(false);
    // Kruti Dev style: Devanagari typed through a Latin font extracts as consonant soup with symbols.
    expect(textLooksUsable('Ldwy ds fy, dkjh;kstuk dk eqY; gS ^`~ '.repeat(20))).toBe(false);
    expect(textLooksUsable('bcdfg hjklm npqrs tvwxz '.repeat(20))).toBe(false);
  });
  it('refuses text full of characters outside Latin, Devanagari and common symbols', () => {
    expect(textLooksUsable('漢字漢字漢字漢字漢字漢字漢字漢字'.repeat(20))).toBe(false);
  });
});

describe('limitedCommand: no shell, limits in front of the poppler binary', () => {
  it('prlimit puts the memory, CPU and file-size limits before `--` and the command', () => {
    const c = limitedCommand('prlimit', 'pdftoppm', ['-f', '1', 'in.pdf']);
    expect(c.file).toBe('prlimit');
    const dash = c.args.indexOf('--');
    expect(c.args.slice(0, dash).some((a) => a.startsWith('--as='))).toBe(true);
    expect(c.args.slice(0, dash).some((a) => a.startsWith('--cpu='))).toBe(true);
    expect(c.args.slice(0, dash).some((a) => a.startsWith('--fsize='))).toBe(true);
    expect(c.args.slice(dash + 1)).toEqual(['pdftoppm', '-f', '1', 'in.pdf']);
  });
  it('ulimit goes through sh with the command and arguments as separate argv (never interpolated)', () => {
    const c = limitedCommand('ulimit', 'pdftotext', ['a b; rm -rf /', 'in.pdf']);
    expect(c.file).toBe('sh');
    expect(c.args[0]).toBe('-c');
    expect(c.args[1]).toContain('ulimit -v');
    expect(c.args[1]).toContain('ulimit -t');
    expect(c.args[1]).not.toContain('rm -rf');
    expect(c.args.slice(2)).toEqual(['pdftotext', 'a b; rm -rf /', 'in.pdf']);
  });
  it('none runs the binary as is (development without util-linux)', () => {
    expect(limitedCommand('none', 'pdftotext', ['x'])).toEqual({ file: 'pdftotext', args: ['x'] });
  });
});

function onPath(bin: string): boolean {
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', [bin], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}
const hasPoppler = onPath('pdftoppm') && onPath('pdftotext');

/** A small valid PDF with N blank pages (hand-written: no library), enough for poppler to render. */
function blankPdf(pages: number, mediaBox = '0 0 595 842'): Buffer {
  const objs: string[] = [];
  const kids = Array.from({ length: pages }, (_, i) => `${String(3 + i)} 0 R`).join(' ');
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${String(pages)} >>`);
  for (let i = 0; i < pages; i++) objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [${mediaBox}] >>`);
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${String(i + 1)} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${String(objs.length + 1)}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${String(objs.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

describe.skipIf(!hasPoppler)(
  'the real poppler adapter (runs only where pdftoppm and pdftotext are installed)',
  () => {
    const reader = createPopplerPdfReader();

    it('renders at most 3 pages of a 40-page document, each within the 1,568 px edge', async () => {
      const out = await reader.read(blankPdf(40));
      expect(out.kind).toBe('images'); // blank pages have no text layer
      if (out.kind !== 'images') return;
      expect(out.images.length).toBe(PDF_READ_PAGES);
      for (const png of out.images) {
        const meta = await sharp(png).metadata();
        expect(Math.max(meta.width, meta.height)).toBeLessThanOrEqual(PDF_IMAGE_EDGE);
      }
    });

    it('keeps a huge page inside the edge too (a 5 m wide page is not rendered at its own size)', async () => {
      const out = await reader.read(blankPdf(1, '0 0 14400 14400'));
      expect(out.kind).toBe('images');
      if (out.kind !== 'images') return;
      const meta = await sharp(out.images[0]).metadata();
      expect(Math.max(meta.width, meta.height)).toBeLessThanOrEqual(PDF_IMAGE_EDGE);
    });

    it('refuses garbage with an unreadable error and leaves no temp directory behind', async () => {
      const before = readdirSync(tmpdir()).filter((n) => n.startsWith('md-pdf-')).length;
      await expect(reader.read(Buffer.from('%PDF-1.4\nnot really a pdf'))).rejects.toBeInstanceOf(
        PdfReadError,
      );
      expect(readdirSync(tmpdir()).filter((n) => n.startsWith('md-pdf-')).length).toBe(before);
    });
  },
);

describe('without poppler the adapter says so (unavailable), it does not crash', () => {
  it('treats ENOENT (direct run) and exit 127 (through prlimit / sh) as not installed; other failures are not', () => {
    expect(isMissing({ code: 'ENOENT' })).toBe(true);
    expect(isMissing({ code: 127 })).toBe(true);
    expect(isMissing({ code: 1 })).toBe(false);
    expect(isMissing({ code: 'ETIMEDOUT' })).toBe(false);
    expect(isMissing(new Error('x'))).toBe(false);
  });
  it.skipIf(hasPoppler)('reports the missing binary as unavailable', async () => {
    await expect(createPopplerPdfReader().read(blankPdf(1))).rejects.toMatchObject({
      reason: 'unavailable',
    });
  });
});

describe('the free count_tokens pre-check (SDK countTokens)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const Schema = z.object({ ok: z.boolean() }).strict();
  const run = (maxInputTokens: number) =>
    createStructuredCall('sk-test-key-0000000000')({
      model: 'claude-haiku-5-5',
      system: 'sys',
      maxTokens: 50,
      content: 'hello',
      schema: Schema,
      maxInputTokens,
    });

  it('refuses before the paid call when the payload is over the ceiling, billing nothing', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', (url: string | URL | Request) => {
      urls.push(String(url instanceof Request ? url.url : url));
      return Promise.resolve(Response.json({ input_tokens: 20_000 }));
    });
    const err = await run(9_000).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GarageAiProviderError);
    expect(err).toMatchObject({ reason: 'too_large', billing: 'none' });
    expect(urls.length).toBe(1);
    expect(urls[0]).toContain('count_tokens');
  });

  it('goes on to the paid call when the count is within the ceiling', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', (url: string | URL | Request) => {
      const u = String(url instanceof Request ? url.url : url);
      urls.push(u);
      return Promise.resolve(
        u.includes('count_tokens')
          ? Response.json({ input_tokens: 800 })
          : Response.json({
              id: 'msg_1',
              type: 'message',
              role: 'assistant',
              model: 'claude-haiku-5-5',
              content: [{ type: 'text', text: '{"ok":true}' }],
              stop_reason: 'end_turn',
              stop_sequence: null,
              usage: { input_tokens: 800, output_tokens: 5 },
            }),
      );
    });
    const out = await run(9_000);
    expect(out.data).toEqual({ ok: true });
    expect(urls.map((u) => (u.includes('count_tokens') ? 'count' : 'create'))).toEqual(['count', 'create']);
  });
});
