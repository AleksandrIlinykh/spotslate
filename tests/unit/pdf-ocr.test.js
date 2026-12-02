import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textContentOf } from '../../extension/lib/pdf-ocr.js';

// Tesseract's result for a scan rendered at twice the PDF's size: blocks of paragraphs of lines of words, each with
// its box in the scan's pixels. A page 300 points high, not rotated: pixels down from the top, points up from the bottom.
// A line has its baseline (a segment) and its row's height and descenders: the height of its font, whatever letters
// the line holds. The lines here have their baseline 8 px over their box's bottom and are 40 px high, 32 above it.
const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
const word = (text, x0, x1, y0 = 205, y1 = 238) => ({ text, bbox: box(x0, y0, x1, y1) });
const line = (bbox, words, { baseline = bbox.y1 - 8, rise = 0, rowHeight = 40, descenders = 8 } = {}) => ({
  bbox,
  baseline: box(bbox.x0, baseline, bbox.x1, baseline + rise),
  rowAttributes: { rowHeight, descenders, ascenders: 10 },
  words,
});
const blocksOf = (...lines) => [{ paragraphs: [{ lines }] }];
const upright = (x, y) => [x / 2, 300 - y / 2];

test('each recognized word becomes a text run over its word, as tall as its line, followed by a space, the last ending the line', () => {
  // The space after a line's last word keeps a selection over two lines from gluing their words together.
  const blocks = blocksOf(line(box(100, 200, 400, 240), [word('Der', 100, 160), word('Hund', 180, 260, 200, 240)]));
  // The line is 40 px, 20 points, high, from 200 px down; pdf.js puts a run's top at its baseline less 0.75 of its
  // height (the ascent given), so the run's baseline sits 30 px under the line's top, at 230 px: 185 points up.
  assert.deepEqual(textContentOf(blocks, upright, 0.75).items, [
    { str: 'Der ', dir: 'ltr', width: 30, height: 20, transform: [20, 0, 0, 20, 50, 185], fontName: 'spotslate-ocr', hasEOL: false },
    { str: 'Hund ', dir: 'ltr', width: 40, height: 20, transform: [20, 0, 0, 20, 90, 185], fontName: 'spotslate-ocr', hasEOL: true },
  ]);
});

test('a run keeps to its word, so a wide gap on a recognized line (two columns) stays a gap', () => {
  const blocks = blocksOf(line(box(100, 200, 900, 240), [word('links', 100, 200), word('rechts', 700, 820)]));
  const [left, right] = textContentOf(blocks, upright, 0.75).items;
  assert.equal(left.width, 50);
  assert.equal(right.transform[4], 350);
});

test('lines in one font are as tall as each other, though one has no letter reaching below its baseline', () => {
  // "Spalte" reaches down to the box's bottom; "links Ende." stops at its baseline, so its box is 8 px shorter.
  const blocks = blocksOf(
    line(box(100, 200, 400, 240), [word('Spalte', 100, 220)]),
    line(box(100, 250, 400, 282), [word('Ende.', 100, 200)], { baseline: 282 }),
  );
  const [spalte, ende] = textContentOf(blocks, upright, 0.75).items;
  assert.equal(spalte.height, 20);
  assert.equal(ende.height, 20);
  assert.equal(ende.transform[5], 300 - (282 - 32 + 30) / 2); // the run's top 32 px over the baseline, as above
});

test('a row Tesseract makes too tall (a big number at the line\'s end) starts no higher than the line\'s letters', () => {
  // The row says 65 px, 57 above the baseline, which would reach into the line above; the letters start 32 above it.
  const blocks = blocksOf(line(box(100, 250, 400, 290), [word('Tipp:', 100, 180)], { baseline: 282, rowHeight: 65 }));
  const [run] = textContentOf(blocks, upright, 0.75).items;
  assert.equal(run.height, 20);
  assert.equal(run.transform[5], 300 - (250 + 30) / 2);
});

test('the words of a line that slopes sit on one row, at the middle of its baseline', () => {
  // The baseline falls 8 px from x 100 to x 500, so it is 4 px lower in the middle. Words a hair higher to the right
  // would be read right to left (lib/pdf-layout.js takes runs top down), and a word could end up a line of its own.
  const blocks = blocksOf(line(box(100, 200, 500, 244), [word('eins', 100, 160), word('zwei', 300, 360)], { baseline: 232, rise: 8 }));
  const [eins, zwei] = textContentOf(blocks, upright, 0.75).items;
  assert.equal(eins.transform[5], 183);
  assert.equal(zwei.transform[5], 183);
});

test('a line without its row\'s measures is as tall as its box', () => {
  const blocks = blocksOf({ bbox: box(100, 200, 400, 240), words: [word('Der', 100, 160)] });
  const [run] = textContentOf(blocks, upright, 0.75).items;
  assert.equal(run.height, 20);
  assert.equal(run.transform[5], 185);
});

test('marks alone read with little confidence (specks of a picture) are left out, words and sure marks stay', () => {
  const sure = (w, confidence) => ({ ...w, confidence });
  const blocks = blocksOf(
    line(box(100, 200, 900, 240), [
      sure(word('.', 100, 110), 7),
      sure(word('Ihrer', 120, 200), 0),
      sure(word('/', 210, 220), 91),
      sure(word('|', 230, 240), 49),
      sure(word('Partnerin', 250, 400), 95),
    ]),
  );
  assert.deepEqual(textContentOf(blocks, upright, 0.75).items.map((item) => item.str), ['Ihrer ', '/ ', 'Partnerin ']);
});

test('short unsure readings of icons and pictures are left out, short words and longer unsure words stay', () => {
  // As Tesseract read them in the textbook: an icon as "AG" or "Ka", a stripe as "EEE", next to real words it was
  // unsure of ("du/" in "Was hast du/ haben Sie", "an", "TIPP" on a coloured label, "Ihrer").
  const read = [['EEE', 5], ['AG', 28], ['Ka', 27], ['nn', 27], ['ON', 4], ['du/', 5], ['an', 21], ['äh', 0], ['TIPP', 27], ['Ihrer', 0], ['Do', 43]];
  const blocks = blocksOf(line(box(100, 200, 900, 240), read.map(([text, confidence], i) => ({ ...word(text, 100 + 60 * i, 150 + 60 * i), confidence }))));
  const kept = textContentOf(blocks, upright, 0.75).items.map((item) => item.str.trim());
  assert.deepEqual(kept, ['du/', 'an', 'äh', 'TIPP', 'Ihrer', 'Do']);
});

test('short unsure words in Cyrillic and Greek stay as Latin ones do, their icon readings go', () => {
  // Russian "na", "i", "eshchyo" (with its yo) and Greek "kai" are words; "ZhZh" and "SigmaSigma" are icons.
  const [na, i, eshchyo, kai] = ['\u043d\u0430', '\u0438', '\u0435\u0449\u0451', '\u03ba\u03b1\u03b9'];
  const read = [[na, 10], [i, 5], [eshchyo, 20], [kai, 12], ['\u0416\u0416', 8], ['\u03a3\u03a3', 3]];
  const blocks = blocksOf(line(box(100, 200, 900, 240), read.map(([text, confidence], n) => ({ ...word(text, 100 + 60 * n, 150 + 60 * n), confidence }))));
  assert.deepEqual(textContentOf(blocks, upright, 0.75).items.map((item) => item.str.trim()), [na, i, eshchyo, kai]);
});

test('a bar alone (the edge of a box or a speech bubble) is left out however sure, and a short unsure word alone on its line', () => {
  const sure = (w, confidence) => ({ ...w, confidence });
  const blocks = blocksOf(
    line(box(100, 200, 900, 240), [sure(word('|', 100, 110), 94), sure(word('Bei', 120, 180), 83), sure(word('ie', 190, 230), 0)]),
    line(box(100, 300, 300, 340), [sure(word('su', 100, 140, 305, 338), 10)]),
    line(box(100, 400, 300, 440), [sure(word('vor|kommen', 100, 280, 405, 438), 90)]),
  );
  const kept = textContentOf(blocks, upright, 0.75).items.map((item) => item.str.trim());
  assert.deepEqual(kept, ['Bei', 'ie', 'vor|kommen']);
});

test('every line of every paragraph and block comes through in order, each ending its line', () => {
  const blocks = [
    { paragraphs: [{ lines: [line(box(100, 200, 300, 240), [word('Eins', 100, 180)])] }, { lines: [line(box(100, 300, 300, 340), [word('Zwei', 100, 180, 305, 338)])] }] },
    { paragraphs: [{ lines: [line(box(500, 200, 700, 240), [word('Drei', 500, 580)])] }] },
  ];
  const items = textContentOf(blocks, upright, 0.75).items;
  assert.deepEqual(items.map((item) => [item.str, item.hasEOL]), [['Eins ', true], ['Zwei ', true], ['Drei ', true]]);
});

test('blank words are left out, and the last word with text ends the line', () => {
  const blocks = blocksOf(line(box(100, 200, 400, 240), [word(' Der ', 100, 160), word('Hund', 180, 260), word('  ', 280, 300)]));
  const items = textContentOf(blocks, upright, 0.75).items;
  assert.deepEqual(items.map((item) => [item.str, item.hasEOL]), [['Der ', false], ['Hund ', true]]);
});

test('on a rotated page the run turns with the page, so it reads across the scan', () => {
  // A page turned a quarter: a step right in the scan is a step up the page, a step up in the scan a step left.
  const turned = (x, y) => [y / 2, x / 2];
  const blocks = blocksOf(line(box(100, 200, 400, 240), [word('Der', 100, 160)]));
  const [run] = textContentOf(blocks, turned, 0.75).items;
  assert.deepEqual(run.transform, [0, 20, -20, 0, 115, 50]);
  assert.equal(run.width, 30);
});

test('the runs are set in the sans-serif font, read left to right, with no language given', () => {
  const content = textContentOf(blocksOf(line(box(100, 200, 400, 240), [word('Der', 100, 160)])), upright, 0.75);
  assert.deepEqual(content.styles, { 'spotslate-ocr': { fontFamily: 'sans-serif', ascent: 0.75, descent: -0.25, vertical: false } });
  assert.equal(content.lang, null);
});

test('a scan with nothing recognized gives no runs', () => {
  assert.deepEqual(textContentOf(null, upright, 0.75).items, []);
  assert.deepEqual(textContentOf([], upright, 0.75).items, []);
});
