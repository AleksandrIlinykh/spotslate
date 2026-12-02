import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, fakeBuiltInAI, ENGLISH_OCR_DATA, GERMAN_OCR_DATA } from './fixtures.js';
import { openScans } from './pdf-maker.js';

// The PDF reader's text recognition in languages: the language picker, the languages that come with SpotSlate
// (German, English), one downloaded on a click (French, from a stand-in for jsDelivr), the suggestion of Chrome's
// language detector (a stand-in too), and the downloaded languages in the settings.

const SAMPLE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/sample.pdf');
const lines = (texts) => texts.map((text, i) => [30, 40 + 18 * i, text]);
const ENGLISH = lines([
  'The small boy looks at the sea for a long time.',
  'He thinks of his family, who live far away now.',
  'Where is the way to the station, he asks a man.',
  'The man shows him the road along the old harbour.',
]);
const GERMAN = lines(['Der kleine Junge schaut lange aufs Meer hinaus.', 'Er denkt an seine Familie, die weit weg wohnt.']);

const picker = (page) => page.locator('#ocr-lang');
const second = (page) => page.locator('#ocr-lang2');
const offer = (page) => page.locator('#ocr-offer');
// The first page once its text, recognized in `langs` (Tesseract codes joined by +), is laid.
const readIn = (page, langs) => expect(page.locator(`.page[data-ocr=""][data-ocr-langs="${langs}"]`).first()).toBeVisible({ timeout: 30000 });

// Serves French text recognition from a stand-in for jsDelivr: the English data, which the test copy of SpotSlate
// names French by (tests/e2e/fixtures.js), or `file`. Returns the addresses asked for.
async function serveFrench(context, file = ENGLISH_OCR_DATA, { delayMs = 0 } = {}) {
  const asked = [];
  await context.route('https://cdn.jsdelivr.net/npm/@tesseract.js-data/fra@*/**', async (route) => {
    asked.push(route.request().url());
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    route.fulfill({ body: fs.readFileSync(file), headers: { 'access-control-allow-origin': '*', 'content-type': 'application/gzip' } });
  });
  return asked;
}

// The languages downloaded and kept, read on an extension page.
const stored = (page) => page.evaluate(() => import('./lib/ocr-store.js').then((store) => store.storedOcrLanguages()));

test('a scanned PDF shows the text language picker, on German to start with; a PDF with text shows none', async ({ page, extensionId }) => {
  await openScans(page, extensionId, [GERMAN]);
  await readIn(page, 'deu');
  await expect(picker(page)).toBeVisible();
  await expect(picker(page)).toHaveValue('deu');
  await page.locator('#file').setInputFiles(SAMPLE);
  await expect(page.locator('.textLayer')).toContainText('Schritt');
  await expect(picker(page)).toBeHidden();
});

test('a scan whose PDF names its language is read in it', async ({ page, extensionId }) => {
  await openScans(page, extensionId, [ENGLISH], undefined, { lang: 'en-GB' });
  await readIn(page, 'eng');
  await expect(picker(page)).toHaveValue('eng');
});

test('picking another language that comes with SpotSlate reads the scan again in it, and the next PDF starts in it', async ({ page, extensionId }) => {
  await openScans(page, extensionId, [ENGLISH]);
  await readIn(page, 'deu');
  await picker(page).selectOption('eng');
  await readIn(page, 'eng');
  await expect(offer(page)).toBeHidden();
  await openScans(page, extensionId, [ENGLISH]);
  await expect(picker(page)).toHaveValue('eng');
  await readIn(page, 'eng');
});

test('a language not on the computer is offered for download with its size, nothing is fetched before the click, and once downloaded it is read with no request', async ({ page, context, extensionId }) => {
  const asked = await serveFrench(context);
  await openScans(page, extensionId, [ENGLISH]);
  await readIn(page, 'deu');
  await picker(page).selectOption('fra');
  await expect(offer(page)).toContainText('French');
  await expect(offer(page)).toContainText('3.0 MB'); // the size the table names (the English data's, in the test copy)
  await expect(offer(page)).toContainText('cdn.jsdelivr.net');
  expect(asked).toEqual([]);
  await offer(page).getByRole('button', { name: 'Download' }).click();
  await readIn(page, 'fra');
  await expect(offer(page)).toBeHidden();
  await expect(picker(page)).toHaveValue('fra');
  expect(asked).toHaveLength(1);
  expect(await stored(page)).toEqual(['fra']);
  // Another reader later: French is there, read without a request.
  const later = await context.newPage();
  await openScans(later, extensionId, [ENGLISH]);
  await expect(picker(later)).toHaveValue('fra');
  await readIn(later, 'fra');
  expect(asked).toHaveLength(1);
});

test('a downloaded file that is not the expected one is refused and not kept, and the scan stays in its language', async ({ page, context, extensionId }) => {
  const asked = await serveFrench(context, GERMAN_OCR_DATA);
  await openScans(page, extensionId, [ENGLISH]);
  await readIn(page, 'deu');
  await picker(page).selectOption('fra');
  await offer(page).getByRole('button', { name: 'Download' }).click();
  await expect(offer(page)).toContainText('not the expected');
  expect(asked).toHaveLength(1);
  expect(await stored(page)).toEqual([]);
  await expect(picker(page)).toHaveValue('deu');
});

test('a scan the language detector finds in another language that comes with SpotSlate is read in it by itself, not remembered', async ({ page, extensionId }) => {
  await page.addInitScript(fakeBuiltInAI({ language: 'en' }));
  await openScans(page, extensionId, [ENGLISH]);
  await readIn(page, 'eng');
  await expect(picker(page)).toHaveValue('eng');
  await expect(offer(page)).toBeHidden();
  // Only the user's own pick is remembered for the next PDF, not the detector's guess.
  expect(await page.evaluate(() => chrome.storage.local.get('ocr'))).toEqual({});
});

test('a scan the language detector finds in a language not on the computer: the reader offers it and fetches nothing', async ({ page, context, extensionId }) => {
  const asked = await serveFrench(context);
  await page.addInitScript(fakeBuiltInAI({ language: 'fr' }));
  await openScans(page, extensionId, [ENGLISH]);
  await readIn(page, 'deu');
  await expect(offer(page)).toContainText('looks like French');
  await expect(picker(page)).toHaveValue('deu');
  expect(asked).toEqual([]);
});

test('a second language: the scan is read in both', async ({ page, extensionId }) => {
  await openScans(page, extensionId, [GERMAN]);
  await readIn(page, 'deu');
  await second(page).selectOption('eng');
  await readIn(page, 'deu+eng');
});

test('the language changed while a page is being read: the text laid is read in the new one', async ({ page, extensionId }) => {
  const full = lines(Array.from({ length: 28 }, (_, i) => `Viel Text auf der ersten Seite, Zeile ${i + 1}.`));
  await openScans(page, extensionId, [full], { width: 420, height: 600 });
  await expect(page.locator('.page').first()).toHaveAttribute('data-ocr', 'reading', { timeout: 30000 });
  await picker(page).selectOption('eng');
  await readIn(page, 'eng');
});

test('the settings list the languages downloaded for text recognition, and remove one', async ({ page, context, extensionId }) => {
  await serveFrench(context);
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  await expect(page.locator('#ocr-stored-empty')).toBeVisible();
  await page.evaluate(() => import('./lib/ocr-store.js').then((store) => store.downloadOcrData('fra')));
  await page.reload();
  await expect(page.locator('#ocr-stored li')).toHaveCount(1);
  await expect(page.locator('#ocr-stored li')).toContainText('French');
  await page.locator('#ocr-stored li').getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('#ocr-stored li')).toHaveCount(0);
  await expect(page.locator('#ocr-stored-empty')).toBeVisible();
  expect(await stored(page)).toEqual([]);
});

test('a download overtaken by another pick keeps its file but changes nothing the user picked since', async ({ page, context, extensionId }) => {
  await serveFrench(context, ENGLISH_OCR_DATA, { delayMs: 1500 });
  await openScans(page, extensionId, [ENGLISH]);
  await readIn(page, 'deu');
  await picker(page).selectOption('fra');
  await offer(page).getByRole('button', { name: 'Download' }).click();
  await expect(offer(page)).toContainText('Downloading');
  await picker(page).selectOption('eng');
  await readIn(page, 'eng');
  await expect.poll(() => stored(page)).toEqual(['fra']);
  await expect(picker(page)).toHaveValue('eng');
  await expect(offer(page)).toBeHidden();
  await readIn(page, 'eng');
});

test('two languages not on the computer: after the first is downloaded the second is offered, and neither is used before', async ({ page, context, extensionId }) => {
  await serveFrench(context);
  await openScans(page, extensionId, [ENGLISH]);
  await readIn(page, 'deu');
  await picker(page).selectOption('fra');
  await offer(page).getByRole('button', { name: 'Not now' }).click();
  await picker(page).selectOption('fra');
  await second(page).selectOption('rus');
  await offer(page).getByRole('button', { name: 'Download' }).click();
  await expect(offer(page)).toContainText('Russian');
  await expect(page.locator('.page').first()).toHaveAttribute('data-ocr-langs', 'deu');
  expect(await page.evaluate(() => chrome.storage.local.get('ocr'))).toEqual({});
});
