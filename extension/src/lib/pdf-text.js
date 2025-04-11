let loader;

function workerUrl() {
  if (globalThis.chrome?.runtime?.getURL && !globalThis.chrome.runtime.preview) {
    return chrome.runtime.getURL('vendor/pdfjs/pdf.worker.min.mjs');
  }
  return new URL('../../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
}

function loadPdfJs() {
  if (!loader) {
    loader = import(new URL('../../vendor/pdfjs/pdf.min.mjs', import.meta.url)).then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl();
      return pdfjs;
    }).catch(() => {
      throw new Error('PDF reading is not built yet. Run npm run build, then reload the extension.');
    });
  }
  return loader;
}

export async function pdfToText(buffer) {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(buffer);
  const task = pdfjs.getDocument({
    data,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0
  });
  try {
    const doc = await task.promise;
    const lines = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      let line = '';
      let lastY = null;
      for (const item of content.items) {
        const text = item.str || '';
        if (!text) continue;
        const y = item.transform ? item.transform[5] : null;
        if (lastY != null && y != null && Math.abs(y - lastY) > 2) {
          if (line.trim()) lines.push(line.trimEnd());
          line = '';
        } else if (line && !line.endsWith(' ') && !text.startsWith(' ')) {
          line += ' ';
        }
        line += text;
        if (item.hasEOL) {
          if (line.trim()) lines.push(line.trimEnd());
          line = '';
          lastY = null;
          continue;
        }
        lastY = y;
      }
      if (line.trim()) lines.push(line.trimEnd());
      lines.push('');
    }
    await doc.destroy?.();
    const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (text.length < 10) {
      throw new Error('This PDF had almost no selectable text. If it is a scan, paste the resume or export a DOCX.');
    }
    return text;
  } finally {
    await task.destroy?.();
  }
}
