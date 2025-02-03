const RESUME = /\b(résumé|resume|curriculum vitae|\bcv\b)\b/i;
const REJECT = /\b(cover[\s_-]?letter|photo|headshot|portrait|transcript|passport|driver'?s[\s-]?licen[cs]e|driving licen[cs]e|portfolio|certificate|writing sample|additional document|other document|supplemental)\b/i;
const DOCUMENT = /pdf|msword|wordprocessing|officedocument|\.docx?|\.rtf|\.txt/;

function fieldText(element) {
  const parts = [
    element.getAttribute?.('aria-label') || '',
    element.getAttribute?.('name') || '',
    element.id || '',
    element.getAttribute?.('placeholder') || ''
  ];
  const doc = element.ownerDocument;
  if (element.id && doc?.querySelector) {
    try {
      const escaped = globalThis.CSS?.escape ? CSS.escape(element.id) : String(element.id).replace(/"/g, '');
      const label = doc.querySelector(`label[for="${escaped}"]`);
      if (label) parts.push(label.textContent || '');
    } catch {
      /* The id cannot be used in a selector. The wrapping label still counts. */
    }
  }
  const wrapping = element.closest?.('label');
  if (wrapping) parts.push(wrapping.textContent || '');
  const previous = element.previousElementSibling;
  if (previous && !previous.querySelector?.('input, textarea, select')) {
    const text = String(previous.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length < 180) parts.push(text);
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

export function scoreFileInput(element) {
  const accept = String(element.getAttribute?.('accept') || '').toLowerCase();
  const text = fieldText(element);
  const imageOnly = accept && /image|\.png|\.jpe?g|\.gif|\.webp|\.heic/.test(accept) && !DOCUMENT.test(accept);
  if (imageOnly) return -1;
  if (REJECT.test(text) && !RESUME.test(text)) return -1;
  let score = 0;
  if (RESUME.test(text)) score += 8;
  if (/\b(upload|attach|attachment|document)\b/i.test(text)) score += 1;
  if (DOCUMENT.test(accept)) score += 3;
  return score;
}

function collectFileInputs(root) {
  const found = [];
  const visit = (node) => {
    if (!node?.querySelectorAll) return;
    node.querySelectorAll('input').forEach((element) => {
      if ((element.getAttribute?.('type') || '').toLowerCase() !== 'file') return;
      if (element.disabled || element.closest?.('[data-application-desk]')) return;
      found.push(element);
    });
    node.querySelectorAll('*').forEach((element) => {
      if (element.shadowRoot) visit(element.shadowRoot);
    });
  };
  visit(root);
  return found;
}

export function pickResumeInput(root) {
  const inputs = collectFileInputs(root);
  const ranked = inputs
    .map((element) => ({ element, score: scoreFileInput(element) }))
    .filter((item) => item.score >= 3)
    .sort((a, b) => b.score - a.score);
  if (ranked.length) {
    const top = ranked[0].score;
    const best = ranked.filter((item) => item.score === top);
    if (best.length === 1 || best.every((item) => RESUME.test(fieldText(item.element)))) return best[0].element;
  }
  const documents = inputs.filter((element) => {
    if (scoreFileInput(element) < 0) return false;
    return DOCUMENT.test(String(element.getAttribute?.('accept') || '').toLowerCase());
  });
  return documents.length === 1 ? documents[0] : null;
}

export function acceptAllows(accept, file) {
  const raw = String(accept || '').trim().toLowerCase();
  if (!raw || raw === '*/*') return true;
  const name = String(file?.name || '').toLowerCase();
  const type = String(file?.type || '').toLowerCase();
  return raw.split(',').some((part) => {
    const token = part.trim();
    if (!token || token === '*/*') return true;
    if (token.endsWith('/*')) return type.startsWith(token.slice(0, -1));
    if (token.startsWith('.')) return name.endsWith(token);
    return type === token;
  });
}

export function assignFiles(input, files) {
  try {
    const view = input.ownerDocument?.defaultView || globalThis;
    const Transfer = view.DataTransfer || globalThis.DataTransfer;
    if (typeof Transfer !== 'function') return false;
    const transfer = new Transfer();
    for (const file of files) transfer.items.add(file);
    const prototype = view.HTMLInputElement?.prototype;
    const description = prototype ? Object.getOwnPropertyDescriptor(prototype, 'files') : null;
    if (description?.set) description.set.call(input, transfer.files);
    else input.files = transfer.files;
    const selected = input.files?.[0]?.name || '';
    if (files.length && selected !== files[0].name) return false;
    if (!files.length && input.files?.length) return false;
    return true;
  } catch {
    return false;
  }
}

export function attachMarkedFile(token, base64, name, type) {
  const input = document.querySelector(`[data-desk-file-target="${token}"]`);
  if (!input || input.disabled) return false;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  const file = new File([bytes], name, { type: type || 'application/octet-stream' });
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return input.files?.[0]?.name === name;
}
