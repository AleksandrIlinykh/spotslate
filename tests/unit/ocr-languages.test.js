import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { OCR_LANGUAGES, OCR_BUILT_IN, OCR_DEFAULT, ocrDataUrl, ocrLanguageOf, isOcrData, suggestOcrLanguage } from '../../extension/lib/ocr-languages.js';

const VENDOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../extension/vendor/tesseract');
const builtIn = (code) => fs.readFileSync(path.join(VENDOR, `${code}.traineddata.gz`));

test('every language has its tag, its size and its SHA-256; German and English are among them, built in, German first', () => {
  assert.ok(Object.keys(OCR_LANGUAGES).length > 50);
  for (const [code, [tag, bytes, sha256]] of Object.entries(OCR_LANGUAGES)) {
    assert.match(code, /^[a-z]{3}(_[a-z]{4})?$/, code);
    assert.match(tag, /^[a-z]{2,3}(-[A-Z][a-z]{3})?$/, code);
    assert.ok(bytes > 100_000, code);
    assert.match(sha256, /^[0-9a-f]{64}$/, code);
  }
  assert.deepEqual(OCR_BUILT_IN, ['deu', 'eng']);
  assert.equal(OCR_DEFAULT, 'deu');
});

test('the built-in languages are in the package, the very files the table names', () => {
  for (const code of OCR_BUILT_IN) {
    const bytes = builtIn(code);
    const [, size, sha256] = OCR_LANGUAGES[code];
    assert.equal(bytes.length, size, code);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), sha256, code);
  }
});

test('a language tag finds its Tesseract code, with a region or a script, and none for a language not offered', () => {
  const cases = { de: 'deu', 'de-AT': 'deu', en: 'eng', 'en-US': 'eng', ru: 'rus', 'sr-Latn': 'srp_latn', 'sr-Latn-RS': 'srp_latn', sr: 'srp', 'uz-Cyrl': 'uzb_cyrl', 'pt-BR': 'por', nb: 'nor', nn: 'nor', tl: 'fil', EL: 'ell', zh: null, ar: null, xx: null, '': null };
  for (const [tag, code] of Object.entries(cases)) assert.equal(ocrLanguageOf(tag), code, tag);
  assert.equal(ocrLanguageOf(undefined), null);
});

test('the data of a language is fetched from one pinned version', () => {
  assert.equal(ocrDataUrl('rus'), 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/rus@1.0.0/4.0.0_best_int/rus.traineddata.gz');
});

test('downloaded data is good only when it is the very file the table names', async () => {
  const deu = new Uint8Array(builtIn('deu'));
  assert.equal(await isOcrData('deu', deu), true);
  const changed = deu.slice();
  changed[1000] ^= 1;
  assert.equal(await isOcrData('deu', changed), false);
  assert.equal(await isOcrData('deu', deu.slice(0, deu.length - 1)), false);
  assert.equal(await isOcrData('eng', deu), false);
  assert.equal(await isOcrData('xyz', deu), false);
});

test('a language is suggested only when the text was read surely and the detector is sure of a language not read yet', () => {
  const detected = (tag, confidence = 0.95) => [{ detectedLanguage: tag, confidence }];
  // French read with German data comes out readable (88); Russian comes out as Latin letters (57).
  assert.equal(suggestOcrLanguage({ confidence: 88, detected: detected('fr'), current: ['deu'] }), 'fra');
  assert.equal(suggestOcrLanguage({ confidence: 88, detected: detected('en-US'), current: ['deu'] }), 'eng');
  assert.equal(suggestOcrLanguage({ confidence: 57, detected: detected('ru'), current: ['deu'] }), null);
  assert.equal(suggestOcrLanguage({ confidence: 88, detected: detected('fr', 0.6), current: ['deu'] }), null);
  assert.equal(suggestOcrLanguage({ confidence: 95, detected: detected('de'), current: ['deu'] }), null);
  assert.equal(suggestOcrLanguage({ confidence: 95, detected: detected('de'), current: ['eng', 'deu'] }), null);
  assert.equal(suggestOcrLanguage({ confidence: 95, detected: detected('zh'), current: ['deu'] }), null);
  assert.equal(suggestOcrLanguage({ confidence: 95, detected: null, current: ['deu'] }), null);
  assert.equal(suggestOcrLanguage({ confidence: 95, detected: [], current: ['deu'] }), null);
});
