import { docxToText } from './docx.js';
import { pdfToText } from './pdf-text.js';

export async function extractResumeText(file) {
  const name = String(file?.name || '').toLowerCase();
  if (name.endsWith('.doc') && !name.endsWith('.docx')) {
    throw new Error('Save the old .doc file as DOCX, PDF, or TXT first.');
  }
  const buffer = await file.arrayBuffer();
  let text = '';
  if (name.endsWith('.docx')) text = await docxToText(buffer);
  else if (name.endsWith('.pdf')) text = await pdfToText(buffer);
  else if (/\.(txt|md|text)$/.test(name) || file.type.startsWith('text/')) text = new TextDecoder().decode(buffer);
  else throw new Error('Use a PDF, DOCX, or TXT resume.');
  if (text.trim().length < 10) {
    throw new Error('That file had almost no text. Paste the resume instead.');
  }
  return text;
}
