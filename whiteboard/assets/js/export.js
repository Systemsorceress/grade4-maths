/* Glide whiteboard — PNG / PDF export and printing (no external libraries).
 * The PDF writer embeds each page as one image: lossless Flate (zlib via the
 * browser's CompressionStream) when available, otherwise high-quality JPEG. */
(function (G) {
  'use strict';
  const enc = new TextEncoder();
  const SCALE = 2; // export resolution: 2 device px per page unit (~192 dpi)

  function fileBase(i) { return `whiteboard-page-${i + 1}`; }

  async function exportPNG(pageIndex) {
    const idx = pageIndex == null ? G.model.doc.current : pageIndex;
    const c = G.render.renderPage(G.model.doc.pages[idx], SCALE);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    G.download(blob, `${fileBase(idx)}.png`);
    G.toast('PNG exported');
  }

  async function deflate(bytes) {
    const cs = new CompressionStream('deflate');
    const stream = new Blob([bytes]).stream().pipeThrough(cs);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function pageImage(page) {
    const c = G.render.renderPage(page, SCALE);
    const { w, h } = G.paper.pageSize(page.paper);
    if (window.CompressionStream) {
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const rgb = new Uint8Array(c.width * c.height * 3);
      for (let i = 0, j = 0; i < data.length; i += 4, j += 3) { rgb[j] = data[i]; rgb[j + 1] = data[i + 1]; rgb[j + 2] = data[i + 2]; }
      return { w: c.width, h: c.height, pw: w * 0.75, ph: h * 0.75, filter: 'FlateDecode', bytes: await deflate(rgb) };
    }
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
    return { w: c.width, h: c.height, pw: w * 0.75, ph: h * 0.75, filter: 'DCTDecode', bytes: new Uint8Array(await blob.arrayBuffer()) };
  }

  /** Minimal PDF 1.4 writer: one image XObject per page. */
  function buildPDF(images) {
    const chunks = [], offsets = [];
    let len = 0;
    const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); len += b.length; };
    const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const n = images.length, kids = [];
    for (let i = 0; i < n; i++) kids.push(`${3 + i * 3} 0 R`);
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${n} >>`));
    images.forEach((im, i) => {
      const pg = 3 + i * 3, ct = pg + 1, ix = pg + 2;
      const W = im.pw.toFixed(2), H = im.ph.toFixed(2);
      obj(pg, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${ix} 0 R >> >> /Contents ${ct} 0 R >>`));
      const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
      obj(ct, () => { push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`); });
      obj(ix, () => {
        push(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${im.filter} /Length ${im.bytes.length} >>\nstream\n`);
        push(im.bytes);
        push('\nendstream');
      });
    });
    const total = 3 + n * 3, xref = len;
    let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let i = 1; i < total; i++) x += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    push(x);
    push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  async function exportPDF(all) {
    const pages = all ? G.model.doc.pages : [G.model.page()];
    G.toast(`Preparing PDF (${pages.length} page${pages.length > 1 ? 's' : ''})…`, { ms: 6000 });
    const imgs = [];
    for (const p of pages) { imgs.push(await pageImage(p)); await new Promise((r) => setTimeout(r)); }
    const pdf = buildPDF(imgs);
    G.download(pdf, all ? 'whiteboard.pdf' : `${fileBase(G.model.doc.current)}.pdf`);
    G.toast('PDF exported');
  }

  function print(all) {
    const area = document.getElementById('printArea');
    area.innerHTML = '';
    const pages = all ? G.model.doc.pages : [G.model.page()];
    const land = G.model.page().paper.orientation === 'landscape';
    pages.forEach((p) => {
      const img = new Image();
      img.src = G.render.renderPage(p, SCALE).toDataURL('image/png');
      area.appendChild(img);
    });
    let st = document.getElementById('printPageStyle');
    if (!st) { st = document.createElement('style'); st.id = 'printPageStyle'; document.head.appendChild(st); }
    st.textContent = `@page { size: ${land ? 'landscape' : 'portrait'}; margin: 8mm; }`;
    const done = () => { area.innerHTML = ''; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 60);
  }

  G.exporter = { exportPNG, exportPDF, print, buildPDF };
})(window.G);
