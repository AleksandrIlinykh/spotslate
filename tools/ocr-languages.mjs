// Writes the table of languages the PDF reader can recognize scanned pages in (OCR_LANGUAGES in
// extension/lib/ocr-languages.js): for each, its language tag and the size and SHA-256 of its Tesseract data as
// jsDelivr serves it (@tesseract.js-data/<code>, the version pinned there). The reader downloads a language only on
// the user's click and keeps it only when it matches. Languages written in the Latin, Cyrillic and Greek scripts for
// now. Run `npm run ocr-languages` after changing the list or the pinned version; a language jsDelivr does not have is
// left out and named.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ocrDataUrl } from '../extension/lib/ocr-languages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'extension', 'lib', 'ocr-languages.js');

// Tesseract's code for each language, and its language tag (BCP 47) as Chrome's language detector names it.
const LANGUAGES = {
  // Latin script
  afr: 'af', aze: 'az', bos: 'bs', bre: 'br', cat: 'ca', ceb: 'ceb', ces: 'cs', cos: 'co', cym: 'cy', dan: 'da',
  deu: 'de', eng: 'en', epo: 'eo', est: 'et', eus: 'eu', fao: 'fo', fil: 'fil', fin: 'fi', fra: 'fr', fry: 'fy',
  gla: 'gd', gle: 'ga', glg: 'gl', hat: 'ht', hrv: 'hr', hun: 'hu', ind: 'id', isl: 'is', ita: 'it', jav: 'jv',
  lat: 'la', lav: 'lv', lit: 'lt', ltz: 'lb', mlt: 'mt', mri: 'mi', msa: 'ms', nld: 'nl', nor: 'no', oci: 'oc',
  pol: 'pl', por: 'pt', que: 'qu', ron: 'ro', slk: 'sk', slv: 'sl', spa: 'es', sqi: 'sq', srp_latn: 'sr-Latn',
  sun: 'su', swa: 'sw', swe: 'sv', ton: 'to', tur: 'tr', uzb: 'uz', vie: 'vi', yor: 'yo',
  // Cyrillic script
  aze_cyrl: 'az-Cyrl', bel: 'be', bul: 'bg', kaz: 'kk', kir: 'ky', mkd: 'mk', mon: 'mn', rus: 'ru', srp: 'sr',
  tat: 'tt', tgk: 'tg', ukr: 'uk', uzb_cyrl: 'uz-Cyrl',
  // Greek script
  ell: 'el',
};

const rows = [];
const missing = [];
for (const [code, tag] of Object.entries(LANGUAGES)) {
  const response = await fetch(ocrDataUrl(code));
  if (!response.ok) {
    missing.push(`${code} (${response.status})`);
    continue;
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  rows.push(`  ${code}: ['${tag}', ${bytes.length}, '${crypto.createHash('sha256').update(bytes).digest('hex')}'],`);
  process.stdout.write('.');
}
const source = fs.readFileSync(FILE, 'utf8');
const start = source.indexOf('// <languages>\n');
const end = source.indexOf('  // </languages>');
if (start < 0 || end < 0) throw new Error('The markers of the table are missing in ' + FILE);
fs.writeFileSync(FILE, source.slice(0, start + '// <languages>\n'.length) + rows.join('\n') + '\n' + source.slice(end));
console.log(`\n${rows.length} languages written${missing.length ? `; not on jsDelivr: ${missing.join(', ')}` : ''}`);
