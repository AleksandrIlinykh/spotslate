// The languages downloaded for the PDF reader's text recognition. Each is downloaded only when the user clicks
// Download, kept only when it is the very file lib/ocr-languages.js names, and kept where Tesseract looks before it
// would fetch: tesseract.js's own cache (the IndexedDB database `keyval-store`, store `keyval`, key
// `<OCR_CACHE>/<code>.traineddata`). A worker given that cache path and `cacheMethod: 'readOnly'` reads a downloaded
// language there and never fetches one itself. Used by pdf-view.js and the settings page; browser only (IndexedDB).
import { OCR_LANGUAGES, ocrDataUrl, isOcrData } from './ocr-languages.js';

export const OCR_CACHE = 'spotslate-ocr';
const DB = 'keyval-store';
const STORE = 'keyval';
const keyOf = (code) => `${OCR_CACHE}/${code}.traineddata`;

// Runs `use` on the store in one transaction and resolves with what it gives once the transaction is done.
function inStore(mode, use) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE); // as tesseract.js (idb-keyval) creates it
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, mode);
      const request = use(tx.objectStore(STORE));
      tx.oncomplete = () => {
        db.close();
        resolve(request?.result);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

/** The codes of the languages downloaded and kept. */
export async function storedOcrLanguages() {
  const keys = /** @type {IDBValidKey[]} */ (await inStore('readonly', (store) => store.getAllKeys()));
  return keys
    .map((key) => String(key).match(new RegExp(`^${OCR_CACHE}/(\\w+)\\.traineddata$`))?.[1])
    .filter((code) => code && Object.hasOwn(OCR_LANGUAGES, code));
}

/** Forgets a downloaded language; the reader offers to download it again when it is needed. */
export async function removeOcrData(code) {
  await inStore('readwrite', (store) => store.delete(keyOf(code)));
}

/**
 * Downloads a language's data from its pinned address, without cookies, and keeps it when it is the very file the
 * table names. `onProgress` hears the share done. Throws `Error` with `reason` 'network' (the download failed) or
 * 'mismatch' (it is not the expected file, and nothing was kept).
 * @param {string} code
 * @param {(share: number) => void} [onProgress]
 */
export async function downloadOcrData(code, onProgress = () => {}) {
  const size = OCR_LANGUAGES[code][1];
  let bytes;
  try {
    const response = await fetch(ocrDataUrl(code), { credentials: 'omit' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.length;
      if (received > size) {
        reader.cancel();
        throw Object.assign(new Error('The file is larger than expected.'), { reason: 'mismatch' });
      }
      chunks.push(value);
      onProgress(received / size);
    }
    bytes = new Uint8Array(received);
    let at = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, at);
      at += chunk.length;
    }
  } catch (error) {
    throw Object.assign(error instanceof Error ? error : new Error(String(error)), { reason: error?.reason ?? 'network' });
  }
  if (!(await isOcrData(code, bytes))) throw Object.assign(new Error('The file is not the expected one.'), { reason: 'mismatch' });
  await inStore('readwrite', (store) => store.put(bytes, keyOf(code)));
}
