/**
 * A small labelled sample PDF (browser demo and UI tests only): `pages` A4 pages, each with a heading line, so the
 * in-app viewer has something real to draw without the API. Built with exact byte offsets (a valid xref table).
 */
export function samplePdf(title: string, pages = 3): Uint8Array {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '?');
  const objs: string[] = [];
  const pageIds: number[] = [];
  // 1 catalog, 2 pages, 3 font, then per page: page object + content stream.
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  for (let p = 0; p < pages; p += 1) {
    const pageId = 4 + p * 2;
    const contentId = pageId + 1;
    pageIds.push(pageId);
    const text = `BT /F1 24 Tf 60 760 Td (${esc(title)}) Tj ET BT /F1 14 Tf 60 720 Td (Page ${String(p + 1)} of ${String(pages)}) Tj ET`;
    objs[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${String(contentId)} 0 R >>`;
    objs[contentId] = `<< /Length ${String(text.length)} >>\nstream\n${text}\nendstream`;
  }
  objs[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${String(id)} 0 R`).join(' ')}] /Count ${String(pages)} >>`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < objs.length; id += 1) {
    offsets[id] = out.length;
    out += `${String(id)} 0 obj\n${objs[id] ?? ''}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${String(objs.length)}\n0000000000 65535 f \n`;
  for (let id = 1; id < objs.length; id += 1)
    out += `${String(offsets[id] ?? 0).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${String(objs.length)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
