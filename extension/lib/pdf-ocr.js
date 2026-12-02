// The text of a scanned PDF page, for SpotSlate's PDF reader. A scan has no text of its own, so the reader recognizes
// it with Tesseract (pdf-view.js) and turns the words found into pdf.js text content: the page then gets the same
// selectable text layer and the same paragraphs (lib/pdf-layout.js) as a page with text. Pure, so it is tested
// without Tesseract.

const FONT = 'spotslate-ocr';
/** The font family of the runs, which pdf.js measures their ascent in. */
export const OCR_FAMILY = 'sans-serif';

/**
 * pdf.js text content from Tesseract's blocks: a run for every word, as wide as the word and as tall as its line's
 * font, in PDF space through `toPdfPoint` (from the scan's pixels, as pdf.js's viewport `convertToPdfPoint` of the
 * viewport the scan was rendered at). A line is as tall as its row (its font's height, descenders included) and sits
 * on its baseline, so lines in one font are of one height whatever their letters reach, as lib/pdf-layout.js expects
 * of a paragraph; without the row's measures it is its box (rowOf). Specks read as marks are left out (speck). Every
 * word is followed by a space, a line's last too (which also ends the line), so a selection reads as text, across
 * lines as well. `ascent` is where pdf.js puts a run's baseline: that part of its height below its top.
 * @param {{ paragraphs: { lines: Line[] }[] }[] | null} blocks
 * @param {(x: number, y: number) => number[]} toPdfPoint
 * @param {number} ascent
 * @typedef {{ x0: number, y0: number, x1: number, y1: number }} Box
 * @typedef {{ bbox: Box, baseline?: Box, rowAttributes?: { rowHeight: number, descenders: number }, words: { text: string, bbox: Box, confidence?: number }[] }} Line
 */
export function textContentOf(blocks, toPdfPoint, ascent) {
  const items = [];
  for (const line of (blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines))) {
    const words = line.words.filter((word) => word.text.trim() && !speck(word, line.words.length === 1));
    const { top, height } = rowOf(line);
    if (!(height > 0)) continue;
    words.forEach((word, i) => {
      const last = i === words.length - 1;
      const baseline = top + ascent * height;
      const origin = toPdfPoint(word.bbox.x0, baseline);
      const along = minus(toPdfPoint(word.bbox.x1, baseline), origin);
      const up = minus(toPdfPoint(word.bbox.x0, baseline - height), origin);
      const width = Math.hypot(...along);
      const size = Math.hypot(...up);
      const [ux, uy] = width ? along.map((d) => d / width) : [1, 0];
      const [vx, vy] = up.map((d) => d / size);
      items.push({
        str: `${word.text.trim()} `,
        dir: 'ltr',
        width,
        height: size,
        transform: [ux * size, uy * size, vx * size, vy * size, ...origin],
        fontName: FONT,
        hasEOL: last,
      });
    });
  }
  return { items, styles: { [FONT]: { fontFamily: OCR_FAMILY, ascent, descent: ascent - 1, vertical: false } }, lang: null };
}

// A line's top and height: its row's height, from the middle of its baseline less the part above the baseline, or
// else its box. One top for the whole line, even where the scan slopes a little: words a hair higher one way would be
// taken in that order (lib/pdf-layout.js reads runs top down), and a word could be left a line of its own. Never above
// the line's box, though: a big mark on the line (a page number at its end) makes Tesseract's row too tall, and the
// line would reach into the one above and be read as one row with it.
/** @param {Line} line */
function rowOf({ bbox, baseline, rowAttributes }) {
  const rowHeight = rowAttributes?.rowHeight;
  if (!baseline || !(rowHeight > 0)) return { top: bbox.y0, height: bbox.y1 - bbox.y0 };
  const base = (baseline.y0 + baseline.y1) / 2;
  const top = Math.max(bbox.y0, base - (rowHeight - rowAttributes.descenders));
  return { top, height: base + rowAttributes.descenders - top };
}

// A speck of a picture or of the paper, an icon or the edge of a box, read as text. A bar alone ("|"), however sure
// Tesseract is: the edge of a box or a speech bubble, never a word. Marks alone ("." "=") read with less than half its
// confidence: real marks of the text are read surely (a slash, a dash, "..." at 80 to 90 in a textbook's scan). Or a
// reading of at most three letters with less than a third of it ("EEE" for a stripe, "AG" or "Ka" for an icon),
// unless it could be a short word among others: in lower case with a vowel, on a line with more words ("du", "an",
// "äh", read at 0 to 21 in the same scan; "su" alone was an icon). Longer words read badly stay: they are mostly real.
const SURE = 50;
const SURE_SHORT = 30;
// The vowels of the Latin, Cyrillic and Greek scripts, their accents taken off (the word is decomposed first):
// a e i o u y; Cyrillic a, ie, i, o, u, yeru, e, yu, ya, Ukrainian i, yi, ie, short u; Greek alpha, epsilon, eta, iota,
// omicron, upsilon, omega.
const VOWEL = /[aeiouy\u0430\u0435\u0438\u043e\u0443\u044b\u044d\u044e\u044f\u0456\u0457\u0454\u045e\u03b1\u03b5\u03b7\u03b9\u03bf\u03c5\u03c9]/;
/** @param {{ text: string, confidence?: number }} word @param {boolean} alone */
function speck({ text, confidence }, alone) {
  if (/^[|¦]+$/.test(text)) return true;
  if (!(confidence < SURE)) return false;
  const letters = text.match(/\p{L}/gu) ?? [];
  if (!letters.length && !/\p{N}/u.test(text)) return true;
  const word = letters.join('');
  const shortWord = !alone && word === word.toLowerCase() && VOWEL.test(word.normalize('NFD'));
  return confidence < SURE_SHORT && letters.length <= 3 && !shortWord;
}

const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
