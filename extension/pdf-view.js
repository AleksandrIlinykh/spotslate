// SpotSlate's own PDF reader: a PDF rendered with pdf.js, each page with a selectable text layer, so the page's
// gestures (select text and hold Alt) translate it like any other page. The PDF is a file the user picks or drops
// here, or the one a tab shows (?src=, from the toolbar popup), downloaded again without cookies once the user allows
// SpotSlate on its host. Nothing is uploaded. Pages render as they come near the view and are dropped once far from
// it, so a long PDF opens at once and stays light. A scanned page, with no text of its own, has its text recognized
// on the computer (Tesseract, German), so it reads like any other.
import * as pdfjs from './vendor/pdfjs/pdf.min.mjs';
import { paragraphsOf } from './lib/pdf-layout.js';
import { OCR_FAMILY, textContentOf } from './lib/pdf-ocr.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;

const SCALE = 1.5;
const NEAR = '150% 0px'; // pages up to one and a half screens above or below the view are rendered, the rest dropped
const OCR_SCALE = 4; // a scan is recognized at 288 dpi (4 pixels a point): Tesseract reads small print best near 300
const TESSERACT = new URL('./vendor/tesseract/', import.meta.url).href;
const fileInput = /** @type {HTMLInputElement} */ (document.getElementById('file'));
const pagesEl = document.getElementById('pages');
const nameEl = document.getElementById('name');

/** @typedef {{ number: number, el: HTMLElement, token: object | null, pdfPage: any, task: any, textLayer: any, scanTask: any, stopScan: (() => void) | null }} PageView */
/** @typedef {{ worker: Promise<any> | null, busy: boolean, gathering: boolean, waiting: { page: PageView, go: () => void }[], jobs: Map<number, Promise<any>> }} Ocr */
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
  if (ticket !== opening) return void pdf.destroy();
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
  const doc = { pdf, pages, observer: null, ocr: { worker: null, busy: false, gathering: false, waiting: [], jobs: new Map() } };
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
  if (!open) return;
  open.observer.disconnect();
  for (const page of open.pages) dropPage(page);
  open.ocr.worker?.then((worker) => worker.terminate()).catch(() => {});
  open.pdf.destroy();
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
    if (!textContentSource.items.some((item) => item.str?.trim())) {
      const note = document.createElement('div');
      note.className = 'ocr-note';
      note.textContent = 'Recognizing the text of this scanned page...';
      page.el.append(note);
      try {
        textContentSource = await recognizedText(doc.ocr, page, current);
      } catch (error) {
        note.textContent = 'Could not recognize the text of this page.';
        delete page.el.dataset.ocr; // no longer being read
        throw error;
      }
      if (!current()) return;
      note.remove();
      page.el.dataset.ocr = '';
    }
    page.textLayer = new pdfjs.TextLayer(/** @type {any} */ ({ textContentSource, container: textLayerEl, viewport }));
    await page.textLayer.render();
    if (!current()) return;
    groupParagraphs(textLayerEl);
    page.el.dataset.rendered = '';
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

// The text recognized in a scanned page, as pdf.js text content: recognized once a document, so a page scrolled
// back to waits for the same job or takes its result. A job that fails, or whose page was dropped before its turn,
// is forgotten, so the page tries again when it is drawn again.
function recognized(ocr, page) {
  let job = ocr.jobs.get(page.number);
  if (!job) {
    job = recognize(ocr, page);
    ocr.jobs.set(page.number, job);
    job.catch(() => ocr.jobs.delete(page.number));
  }
  return job;
}

// Renders the scan anew at OCR_SCALE (the page's own canvas is too coarse for small print) and has Tesseract read it.
async function recognize(ocr, page) {
  await turn(ocr, page);
  try {
    if (!page.token || !page.pdfPage) throw DROPPED;
    const viewport = page.pdfPage.getViewport({ scale: OCR_SCALE });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    page.scanTask = page.pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport });
    await page.scanTask.promise;
    const worker = await (ocr.worker ??= startTesseract());
    if (!page.token) throw DROPPED; // dropped while the worker started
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
    return textContentOf(data.blocks, (x, y) => viewport.convertToPdfPoint(x, y), ascentOf(OCR_FAMILY));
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

// The Tesseract worker, started when a document first needs it: German, its LSTM engine alone, from the files in
// vendor/tesseract/ only. Every path is given, as tesseract.js would fetch any left out from a CDN. It finds the
// page's blocks itself (PSM.AUTO): its API's default reads the page as one block, lines running across columns and
// taking in specks of the pictures beside them.
async function startTesseract() {
  const { default: Tesseract } = await import('./vendor/tesseract/tesseract.esm.min.js');
  const worker = await Tesseract.createWorker('deu', Tesseract.OEM.LSTM_ONLY, {
    workerPath: TESSERACT + 'worker.min.js',
    corePath: TESSERACT + 'tesseract-core-simd-lstm.js',
    langPath: TESSERACT,
    workerBlobURL: false,
    cacheMethod: 'none',
    gzip: true,
  });
  // Tesseract guesses the scan's resolution (and says so on the console); giving it the real one (288) read the
  // textbook worse: list numbers and page numbers misread.
  await worker.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.AUTO });
  return worker;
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
