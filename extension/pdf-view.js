// SpotSlate's own PDF reader: a PDF rendered with pdf.js, each page with a selectable text layer, so the page's
// gestures (select text and hold Alt) translate it like any other page. The PDF is a file the user picks or drops
// here, or the one a tab shows (?src=, from the toolbar popup), downloaded again without cookies once the user allows
// SpotSlate on its host. Nothing is uploaded. Pages render as they come near the view and are dropped once far from
// it, so a long PDF opens at once and stays light. A scanned page, with no text of its own, has its text recognized
// on the computer (Tesseract), so it reads like any other: in German or English, which come with SpotSlate, or in a
// language the user downloads once, on a click (lib/ocr-languages.js, lib/ocr-store.js).
import * as pdfjs from './vendor/pdfjs/pdf.min.mjs';
import { paragraphsOf } from './lib/pdf-layout.js';
import { OCR_FAMILY, textContentOf } from './lib/pdf-ocr.js';
import { OCR_LANGUAGES, OCR_BUILT_IN, OCR_DEFAULT, OCR_SURE_TEXT, ocrLanguageOf, suggestOcrLanguage } from './lib/ocr-languages.js';
import { OCR_CACHE, storedOcrLanguages, downloadOcrData } from './lib/ocr-store.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;

const SCALE = 1.5;
const NEAR = '150% 0px'; // pages up to one and a half screens above or below the view are rendered, the rest dropped
const OCR_SCALE = 4; // a scan is recognized at 288 dpi (4 pixels a point): Tesseract reads small print best near 300
const TESSERACT = new URL('./vendor/tesseract/', import.meta.url).href;
const fileInput = /** @type {HTMLInputElement} */ (document.getElementById('file'));
const pagesEl = document.getElementById('pages');
const nameEl = document.getElementById('name');
const ocrEl = document.getElementById('ocr');
const langSelect = /** @type {HTMLSelectElement} */ (document.getElementById('ocr-lang'));
const lang2Select = /** @type {HTMLSelectElement} */ (document.getElementById('ocr-lang2'));
const offerEl = document.getElementById('ocr-offer');

/** @typedef {{ number: number, el: HTMLElement, token: object | null, pdfPage: any, task: any, textLayer: any, scanTask: any, stopScan: (() => void) | null }} PageView */
/**
 * A document's text recognition: its worker (for the languages `workerKey` names), the queue, the jobs by languages and
 * page; whether the PDF names a language not on the computer (`declared`), whether the user picked languages for it
 * (`chosen`) and whether the language detector was asked about it (`suggested`).
 * @typedef {{ worker: Promise<any> | null, workerKey: string, busy: boolean, gathering: boolean, waiting: { page: PageView, go: () => void }[], jobs: Map<string, Promise<Reading>>, declared: string | null, chosen: boolean, suggested: boolean }} Ocr
 * @typedef {{ content: any, confidence: number, text: string, key: string }} Reading
 */
/** @typedef {{ pdf: any, pages: PageView[], observer: IntersectionObserver | null, ocr: Ocr }} OpenDocument */
/** @type {OpenDocument | null} */
let open = null;
let opening = 0; // counts the documents asked for, so one that a newer one replaced while loading is dropped

document.getElementById('open').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) openFile(file);
});

// A PDF dropped anywhere on the reader opens. Whatever is dropped is kept from the browser, which would leave the page.
document.addEventListener('dragover', (event) => event.preventDefault());
document.addEventListener('drop', (event) => {
  event.preventDefault();
  const file = [...(event.dataTransfer?.files ?? [])].find((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
  if (file) openFile(file);
});

// The languages scanned pages are read in (Tesseract codes, one or two, joined by + in a key), the languages downloaded,
// and the ones last chosen (storage.local `ocr`), read before a document opens.
let ocrLangs = [OCR_DEFAULT];
let stored = new Set();
/** @type {string[]} */
let remembered = [];
let downloading = 0; // counts the downloads asked for: a newer pick or PDF overtakes one still running
// Never in the way of opening a PDF: if any of it fails, scans are read in German and nothing counts as downloaded.
const ocrReady = Promise.all([chrome.storage.local.get('ocr').catch(() => /** @type {chrome.storage.LocalItems} */ ({})), storedOcrLanguages().catch(() => [])])
  .then(([{ ocr }, codes]) => {
    stored = new Set(codes);
    remembered = (ocr?.langs ?? []).filter((code) => Object.hasOwn(OCR_LANGUAGES, code));
    fillPickers();
  })
  .catch((error) => console.error(error));
const available = (code) => OCR_BUILT_IN.includes(code) || stored.has(code);
const keyOf = (langs) => langs.join('+');
const names = new Intl.DisplayNames(['en'], { type: 'language' });
const languageName = (code) => names.of(OCR_LANGUAGES[code][0]);
const sizeOf = (code) => `${(OCR_LANGUAGES[code][1] / 1e6).toFixed(1)} MB`;

langSelect.addEventListener('change', pickLanguages);
lang2Select.addEventListener('change', pickLanguages);

const src = new URLSearchParams(location.search).get('src');
if (src) openAddress(src);

async function openFile(file) {
  openDocument({ data: new Uint8Array(await file.arrayBuffer()) }, file.name);
}

// The PDF at `src`, the address of a tab that shows it. A web address needs SpotSlate's permission on its host (asked
// on a click, as Chrome requires); a file needs the "Allow access to file URLs" switch on the extensions page.
async function openAddress(src) {
  let url;
  try {
    url = new URL(src);
  } catch {
    return notice('SpotSlate cannot open a PDF from this address.');
  }
  const name = fileNameOf(url);
  showName(name);
  if (url.protocol === 'file:') {
    if (await chrome.extension.isAllowedFileSchemeAccess()) return openDocument({ url: url.href }, name);
    const extensions = button('Open the extensions page', () =>
      chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` }),
    );
    return notice(
      'To open a PDF from your computer by its address, turn on "Allow access to file URLs" for SpotSlate on the ' +
        'extensions page, then reload this page. Or pick the file with Open PDF.',
      extensions,
    );
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return notice('SpotSlate cannot open a PDF from this address.');
  const origins = [`${url.protocol}//${url.hostname}/*`];
  if (await chrome.permissions.contains({ origins })) return openDocument({ url: url.href }, name);
  const allow = button('Allow', async () => {
    if (await chrome.permissions.request({ origins }).catch(() => false)) openDocument({ url: url.href }, name);
  });
  allow.classList.add('allow');
  notice(
    `To open this PDF here, SpotSlate needs your permission to read files on ${url.hostname}. It downloads the PDF ` +
      'again, without your cookies. Or download it and pick the file with Open PDF.',
    allow,
  );
}

// Opens a PDF (pdf.js's source: its bytes or its address): a place for every page, sized like the first, so the
// scrollbar is right at once; each page draws when it comes near the view.
async function openDocument(source, name) {
  const ticket = ++opening;
  closeDocument();
  showName(name);
  notice('Opening the PDF...');
  let pdf;
  let first;
  try {
    pdf = await pdfjs.getDocument(source).promise;
    first = await pdf.getPage(1);
  } catch (error) {
    if (ticket === opening) {
      notice(`Could not open this PDF: ${error?.message ?? error} If it needs a sign-in, download it and pick the file with Open PDF.`);
    }
    return;
  }
  const declared = ocrLanguageOf((await pdf.getMetadata().catch(() => null))?.info?.Language);
  await ocrReady;
  // Read anew: a language may have been removed in the settings since.
  stored = new Set(await storedOcrLanguages().catch(() => [...stored]));
  if (ticket !== opening) return void pdf.loadingTask.destroy();
  const { width, height } = first.getViewport({ scale: SCALE });
  /** @type {PageView[]} */
  const pages = [];
  pagesEl.replaceChildren();
  for (let number = 1; number <= pdf.numPages; number++) {
    const el = document.createElement('div');
    el.className = 'page';
    el.dataset.page = String(number);
    setSize(el, width, height);
    pagesEl.append(el);
    pages.push({ number, el, token: null, pdfPage: null, task: null, textLayer: null, scanTask: null, stopScan: null });
  }
  /** @type {OpenDocument} */
  const doc = {
    pdf,
    pages,
    observer: null,
    ocr: { worker: null, workerKey: '', busy: false, gathering: false, waiting: [], jobs: new Map(), declared: null, chosen: false, suggested: false },
  };
  // Its scans are read in the language the PDF names, when it is on the computer; else in the languages last chosen,
  // when they all are; else in German. A named language not on the computer is offered once a scan shows.
  ocrLangs = remembered.length && remembered.every(available) ? remembered : [OCR_DEFAULT];
  if (declared && available(declared)) ocrLangs = [declared];
  else if (declared) doc.ocr.declared = declared;
  doc.ocr.chosen = Boolean(declared);
  downloading++;
  fillPickers();
  doc.observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const page = pages[Number(/** @type {HTMLElement} */ (entry.target).dataset.page) - 1];
        if (entry.isIntersecting) renderPage(doc, page);
        else dropPage(page);
      }
    },
    { rootMargin: NEAR },
  );
  open = doc;
  for (const page of pages) doc.observer.observe(page.el);
}

function closeDocument() {
  ocrEl.hidden = true;
  hideOffer();
  if (!open) return;
  open.observer.disconnect();
  for (const page of open.pages) dropPage(page);
  open.ocr.worker?.then((worker) => worker.terminate()).catch(() => {});
  open.pdf.loadingTask.destroy();
  open = null;
}

// Draws a page and lays its text layer over it, the text grouped into paragraphs. A scanned page (no text of its
// own) gets the text recognized in it, with a note on the page meanwhile, as that takes seconds. A page dropped
// meanwhile stops.
async function renderPage(doc, page) {
  if (page.token) return; // drawn or drawing
  const token = (page.token = {});
  const current = () => page.token === token;
  try {
    const pdfPage = (page.pdfPage = await doc.pdf.getPage(page.number));
    if (!current()) return;
    const viewport = pdfPage.getViewport({ scale: SCALE });
    setSize(page.el, viewport.width, viewport.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const textLayerEl = document.createElement('div');
    textLayerEl.className = 'textLayer';
    textLayerEl.style.setProperty('--total-scale-factor', String(SCALE));
    page.el.append(canvas, textLayerEl);
    page.task = pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport });
    await page.task.promise;
    let textContentSource = await pdfPage.getTextContent();
    if (!current()) return;
    /** @type {Reading | null} */
    let reading = null;
    if (!textContentSource.items.some((item) => item.str?.trim())) {
      showOcr(doc);
      const note = document.createElement('div');
      note.className = 'ocr-note';
      note.textContent = 'Recognizing the text of this scanned page...';
      page.el.append(note);
      try {
        reading = await recognizedText(doc.ocr, page, current);
      } catch (error) {
        note.textContent = 'Could not recognize the text of this page.';
        delete page.el.dataset.ocr; // no longer being read
        throw error;
      }
      if (!current()) return;
      note.remove();
      textContentSource = reading.content;
      page.el.dataset.ocr = '';
      page.el.dataset.ocrLangs = reading.key;
    }
    page.textLayer = new pdfjs.TextLayer(/** @type {any} */ ({ textContentSource, container: textLayerEl, viewport }));
    await page.textLayer.render();
    if (!current()) return;
    groupParagraphs(textLayerEl);
    page.el.dataset.rendered = '';
    if (reading) suggestFrom(doc, reading);
  } catch (error) {
    if (current()) console.error(error); // a page dropped while drawing throws its cancel: nothing went wrong
  }
}

// Frees a page far from the view: its canvas and text layer go, its place stays.
function dropPage(page) {
  if (!page.token) return;
  page.token = null;
  page.task?.cancel();
  page.textLayer?.cancel();
  page.scanTask?.cancel();
  page.stopScan?.();
  page.pdfPage?.cleanup();
  Object.assign(page, { task: null, textLayer: null, pdfPage: null, scanTask: null, stopScan: null });
  page.el.replaceChildren();
  delete page.el.dataset.rendered;
  delete page.el.dataset.ocr;
  delete page.el.dataset.ocrLangs;
}

const DROPPED = new Error('The page was dropped before its turn.');

// The text of a scanned page, asked for again when the job it waited for stopped because the page was dropped
// meanwhile (scrolled away and back): the page is drawn now, so it is recognized after all.
async function recognizedText(ocr, page, current) {
  for (;;) {
    try {
      return await recognized(ocr, page);
    } catch (error) {
      if (!current() || (error !== DROPPED && error?.name !== 'RenderingCancelledException')) throw error;
    }
  }
}

// The text recognized in a scanned page in the current languages, as pdf.js text content: recognized once a document
// for each choice of languages, so a page scrolled back to waits for the same job or takes its result. A job that
// fails, or whose page was dropped (or the languages changed) before its turn, is forgotten, so the page tries again
// when it is drawn again.
function recognized(ocr, page) {
  const key = keyOf(ocrLangs);
  const id = `${key}:${page.number}`;
  let job = ocr.jobs.get(id);
  if (!job) {
    job = recognize(ocr, page, key);
    ocr.jobs.set(id, job);
    job.catch(() => ocr.jobs.delete(id));
  }
  return job;
}

// Renders the scan anew at OCR_SCALE (the page's own canvas is too coarse for small print) and has Tesseract read it.
/** @returns {Promise<Reading>} */
async function recognize(ocr, page, key) {
  await turn(ocr, page);
  try {
    if (!page.token || !page.pdfPage || key !== keyOf(ocrLangs)) throw DROPPED;
    const viewport = page.pdfPage.getViewport({ scale: OCR_SCALE });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    page.scanTask = page.pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport });
    await page.scanTask.promise;
    if (ocr.workerKey !== key) {
      ocr.worker?.then((worker) => worker.terminate()).catch(() => {});
      ocr.worker = null;
    }
    ocr.workerKey = key;
    const worker = await (ocr.worker ??= startTesseract(key));
    if (!page.token || key !== keyOf(ocrLangs)) throw DROPPED; // dropped, or the languages changed, as it started
    // A page dropped while it is read stops its job. Tesseract cannot stop one, so its worker goes, and the next job
    // starts another (in a tenth of a second) rather than wait seconds for a page no one looks at.
    const dropped = new Promise((_, reject) => {
      page.stopScan = () => {
        ocr.worker = null;
        worker.terminate();
        reject(DROPPED);
      };
    });
    page.el.dataset.ocr = 'reading';
    const { data } = await Promise.race([worker.recognize(canvas, {}, { blocks: true, text: false }), dropped]);
    canvas.width = 0; // its pixels go now, not whenever it is collected
    const content = textContentOf(data.blocks, (x, y) => viewport.convertToPdfPoint(x, y), ascentOf(OCR_FAMILY));
    return { content, confidence: data.confidence, text: content.items.map((item) => item.str).join(''), key };
  } finally {
    page.scanTask = null;
    page.stopScan = null;
    ocr.busy = false;
    nextTurn(ocr);
  }
}

// Tesseract reads one scan at a time. The next to go is the waiting page nearest the middle of the view, so the page
// being read does not wait behind the ones around it. Pages that come near together (a scroll, a jump) reach the queue
// a few milliseconds apart, so an idle Tesseract waits a tenth of a second for all of them before it picks.
const GATHER_MS = 100;

function turn(ocr, page) {
  return new Promise((go) => {
    ocr.waiting.push({ page, go });
    if (ocr.busy || ocr.gathering) return;
    ocr.gathering = true;
    setTimeout(() => {
      ocr.gathering = false;
      nextTurn(ocr);
    }, GATHER_MS);
  });
}

function nextTurn(ocr) {
  if (ocr.busy || ocr.gathering || !ocr.waiting.length) return;
  const distance = ({ page }) => {
    const box = page.el.getBoundingClientRect();
    return Math.abs((box.top + box.bottom) / 2 - innerHeight / 2);
  };
  const nearest = ocr.waiting.reduce((best, next) => (distance(next) < distance(best) ? next : best));
  ocr.waiting.splice(ocr.waiting.indexOf(nearest), 1);
  ocr.busy = true;
  nearest.go();
}

// The Tesseract worker for `key`'s languages, started when a document first needs it, its LSTM engine alone. It
// fetches nothing but files of the package: a built-in language from vendor/tesseract/, a downloaded one from its own
// cache, where lib/ocr-store.js keeps it (`cachePath`, read only). Every path is given, as tesseract.js would fetch any
// left out from a CDN. It finds the page's blocks itself (PSM.AUTO): its API's default reads the page as one block,
// lines running across columns and taking in specks of the pictures beside them.
async function startTesseract(key) {
  const { default: Tesseract } = await import('./vendor/tesseract/tesseract.esm.min.js');
  const worker = await Tesseract.createWorker(key, Tesseract.OEM.LSTM_ONLY, {
    workerPath: TESSERACT + 'worker.min.js',
    corePath: TESSERACT + 'tesseract-core-simd-lstm.js',
    langPath: TESSERACT,
    cachePath: OCR_CACHE,
    cacheMethod: 'readOnly',
    workerBlobURL: false,
    gzip: true,
  });
  // Tesseract guesses the scan's resolution (and says so on the console); giving it the real one (288) read the
  // textbook worse: list numbers and page numbers misread.
  await worker.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.AUTO });
  return worker;
}

// The text language picker shows once a document has a scanned page; the language its PDF names, when not on the
// computer, is offered then.
function showOcr(doc) {
  if (open !== doc || !ocrEl.hidden) return;
  ocrEl.hidden = false;
  const { declared } = doc.ocr;
  if (declared) offerDownload([declared], declared, `This PDF says it is in ${languageName(declared)}. `);
}

// The pickers: every language, by name; one not on the computer says its size. The second one may stay empty.
function fillPickers() {
  const codes = Object.keys(OCR_LANGUAGES).sort((a, b) => languageName(a).localeCompare(languageName(b)));
  const options = () => codes.map((code) => new Option(available(code) ? languageName(code) : `${languageName(code)} (download, ${sizeOf(code)})`, code));
  langSelect.replaceChildren(...options());
  lang2Select.replaceChildren(new Option('no other language', ''), ...options());
  setPickers(ocrLangs);
}

function setPickers(langs) {
  langSelect.value = langs[0];
  lang2Select.value = langs[1] ?? '';
}

// The user picked languages: read the scans in them, once any not on the computer is downloaded (on a click). A
// download still running is overtaken.
function pickLanguages() {
  if (open) open.ocr.chosen = true;
  downloading++;
  useOrOffer([...new Set([langSelect.value, lang2Select.value].filter(Boolean))]);
}

// Reads the scans in `langs` when they are all on the computer; else offers the first that is not.
function useOrOffer(langs) {
  const missing = langs.find((code) => !available(code));
  if (missing) offerDownload(langs, missing);
  else useLanguages(langs);
}

// Reads the scans in `langs` from now on, the ones already read again; the user's own pick is remembered for the next
// PDF, the language detector's is not.
function useLanguages(langs, { remember = true } = {}) {
  hideOffer();
  setPickers(langs);
  if (keyOf(langs) === keyOf(ocrLangs)) return;
  ocrLangs = langs;
  if (remember) {
    remembered = langs;
    chrome.storage.local.set({ ocr: { langs } });
  }
  if (open) rereadScans(open);
}

// The scanned pages drawn now, read again in the new languages: dropped (a page being read stops its job) and drawn
// anew. A job still waiting finds the languages changed at its turn and stops.
function rereadScans(doc) {
  const scans = doc.pages.filter((page) => page.token && (page.el.dataset.ocr !== undefined || page.el.querySelector('.ocr-note')));
  for (const page of scans) dropPage(page);
  doc.ocr.worker?.then((worker) => worker.terminate()).catch(() => {});
  doc.ocr.worker = null;
  for (const page of scans) renderPage(doc, page);
}

// Downloading a language is the user's to start: the offer names it, its size and where it comes from, and nothing is
// fetched before Download.
function offerDownload(langs, code, lead = '') {
  const name = languageName(code);
  showOffer(
    `${lead}Text recognition for ${name} is not on this computer yet. Download it once (${sizeOf(code)}, from cdn.jsdelivr.net)?`,
    button('Download', () => download(langs, code)),
    button('Not now', () => {
      hideOffer();
      setPickers(ocrLangs);
    }),
  );
}

// A download overtaken by a newer pick or PDF still keeps its file, but changes neither the languages nor the offer.
async function download(langs, code) {
  const ticket = ++downloading;
  const live = () => ticket === downloading;
  const name = languageName(code);
  showOffer(`Downloading text recognition for ${name}...`);
  try {
    await downloadOcrData(code, (share) => {
      if (live()) offerEl.firstElementChild.textContent = `Downloading text recognition for ${name}... ${Math.floor(share * 100)}%`;
    });
  } catch (error) {
    if (!live()) return;
    setPickers(ocrLangs);
    if (error?.reason === 'mismatch') {
      return showOffer(`The file downloaded for ${name} is not the expected one, so it was not kept.`, button('OK', hideOffer));
    }
    return showOffer(`Could not download text recognition for ${name}: ${error?.message ?? error}`, button('Try again', () => download(langs, code)), button('Not now', hideOffer));
  }
  stored.add(code);
  fillPickers();
  if (live()) useOrOffer(langs);
}

// After the first scanned page read surely with enough text, Chrome's language detector may find the scan in another language
// (lib/ocr-languages.js decides): one on the computer is used at once, one that is not is offered. Not when the PDF
// names its language, the user picked one, or two are read.
async function suggestFrom(doc, reading) {
  const { ocr } = doc;
  if (ocr.suggested || ocr.chosen || ocrLangs.length > 1 || reading.text.replace(/\s/g, '').length < 100) return;
  if (!(reading.confidence >= OCR_SURE_TEXT)) return; // a page read unsurely (a cover, icons) does not spend the one try
  ocr.suggested = true;
  const detected = (await globalThis.spotslate?.detectLanguage?.(reading.text)) ?? null;
  const code = suggestOcrLanguage({ confidence: reading.confidence, detected, current: ocrLangs });
  if (!code || open !== doc || ocr.chosen) return;
  if (available(code)) useLanguages([code], { remember: false });
  else offerDownload([code], code, `This looks like ${languageName(code)}. `);
}

function showOffer(text, ...actions) {
  const message = document.createElement('span');
  message.textContent = text;
  offerEl.replaceChildren(message, ...actions);
  offerEl.hidden = false;
}

function hideOffer() {
  offerEl.hidden = true;
  offerEl.replaceChildren();
}

// The share of a run's height pdf.js puts above its baseline in `family`, measured as pdf.js measures it (the font's
// ascent over its ascent and descent), so the runs of a recognized line cover the line exactly.
function ascentOf(family) {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = `30px ${family}`;
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = ctx.measureText('');
  return ascent ? ascent / (ascent + Math.abs(descent)) : 0.8;
}

// pdf.js makes every run of text its own absolutely positioned span, so SpotSlate's Alt over one would translate a
// piece of a line. This groups the runs into paragraphs (lib/pdf-layout.js: lines from runs on a row, paragraphs from
// lines under one another, the columns of a page apart) and wraps each paragraph in a `data-spotslate-block` element
// that carries its text read as one in `data-spotslate-text` (content/block.js translates that on Alt). The runs keep
// their place over the canvas exactly: still absolutely positioned, now relative to the wrapper.
function groupParagraphs(textLayerEl) {
  const spans = [...textLayerEl.children].filter((el) => el instanceof HTMLElement && el.tagName === 'SPAN');
  const origin = textLayerEl.getBoundingClientRect();
  const runs = spans.map((el) => {
    const box = el.getBoundingClientRect();
    const left = box.left - origin.left;
    const top = box.top - origin.top;
    return { left, top, right: left + box.width, bottom: top + box.height, text: el.textContent };
  });
  // Where each span is placed, read before any moves (a moved span measures from its wrapper).
  const placed = spans.map((el) => {
    const style = getComputedStyle(el);
    return { left: parseFloat(style.left), top: parseFloat(style.top) };
  });
  for (const paragraph of paragraphsOf(runs)) {
    const boxes = paragraph.runs.map((i) => runs[i]);
    const left = Math.min(...boxes.map((box) => box.left));
    const top = Math.min(...boxes.map((box) => box.top));
    const right = Math.max(...boxes.map((box) => box.right));
    const bottom = Math.max(...boxes.map((box) => box.bottom));
    const wrapper = document.createElement('div');
    wrapper.dataset.spotslateBlock = '';
    wrapper.dataset.spotslateText = paragraph.text;
    wrapper.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${right - left}px;height:${bottom - top}px;`;
    textLayerEl.insertBefore(wrapper, spans[Math.min(...paragraph.runs)]);
    for (const i of paragraph.runs) {
      spans[i].style.left = `${placed[i].left - left}px`;
      spans[i].style.top = `${placed[i].top - top}px`;
      wrapper.append(spans[i]);
    }
  }
}

function showName(name) {
  nameEl.textContent = name;
  document.title = `${name} - SpotSlate`;
}

function fileNameOf(url) {
  const last = url.pathname.split('/').pop() || url.hostname;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

function setSize(el, width, height) {
  el.style.width = `${Math.floor(width)}px`;
  el.style.height = `${Math.floor(height)}px`;
}

// A message in place of the pages, with the buttons that act on it.
function notice(text, ...actions) {
  const box = document.createElement('div');
  box.className = 'notice';
  const message = document.createElement('p');
  message.textContent = text;
  box.append(message, ...actions);
  pagesEl.replaceChildren(box);
}

function button(label, onClick) {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = label;
  el.addEventListener('click', onClick);
  return el;
}
