const DB_NAME = 'application-desk';
const STORE = 'files';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('The resume file store could not be opened.'));
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('The resume file could not be saved.'));
    transaction.onabort = () => reject(transaction.error || new Error('The resume file could not be saved.'));
  });
}

export function mimeForName(name) {
  const lower = String(name || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.rtf')) return 'application/rtf';
  if (lower.endsWith('.txt') || lower.endsWith('.md')) return 'text/plain';
  return 'application/octet-stream';
}

export async function saveResumeFile(id, file) {
  const bytes = await file.arrayBuffer();
  const record = {
    id,
    name: String(file.name || 'resume').slice(0, 180),
    type: file.type || mimeForName(file.name),
    size: bytes.byteLength,
    bytes
  };
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(record);
    await transactionDone(tx);
  } finally {
    db.close();
  }
  return { name: record.name, type: record.type, size: record.size };
}

export async function loadResumeFile(id) {
  if (!id) return null;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).get(id);
    const done = transactionDone(tx);
    const record = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error('The resume file could not be read.'));
    });
    await done;
    return record;
  } finally {
    db.close();
  }
}

export async function deleteResumeFile(id) {
  if (!id) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    await transactionDone(tx);
  } finally {
    db.close();
  }
}

export function bytesToBase64(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < view.length; index += chunk) {
    binary += String.fromCharCode(...view.subarray(index, index + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(data) {
  const binary = atob(String(data || ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function fileFromRecord(record) {
  if (!record?.bytes) return null;
  return new File([record.bytes], record.name || 'resume', {
    type: record.type || mimeForName(record.name)
  });
}
