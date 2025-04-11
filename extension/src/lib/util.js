export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(16).slice(2)}`;
}

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

export function niceError(error) {
  const message = String(error?.message || error || 'Something went wrong.');
  if (/password/i.test(message)) return 'This PDF is password protected.';
  if (/invalid pdf/i.test(message)) return 'This PDF could not be read. Export a DOCX or TXT file, or paste the text.';
  return message.replace(/\s+/g, ' ').slice(0, 240);
}

export const MARK = `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><path fill="#f6f1e7" d="M7 4h13l6 6v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path fill="#e25b2a" d="M20 4v6h6"/><path d="M10 15h9M10 19h9M10 23h6" stroke="#1c1915" stroke-width="1.6" stroke-linecap="round"/></svg>`;

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join('');
}

export function safeColor(color) {
  return /^#[0-9a-fA-F]{6}$/.test(color || '') ? color : '#c2410c';
}

export const FOLDER_COLORS = ['#c2410c', '#1d5c45', '#2c3f66', '#8a5a12', '#7a3e5a', '#355c7d', '#6b3f2a', '#3f5d4a'];

export function clip(value, max) {
  const text = String(value || '').trim();
  if (!max || text.length <= max) return text;
  return text.slice(0, max);
}

export function formatSize(size) {
  const bytes = Number(size) || 0;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}
