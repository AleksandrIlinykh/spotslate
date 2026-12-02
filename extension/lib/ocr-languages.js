// The languages the PDF reader recognizes scanned pages in, for Tesseract (pdf-view.js). German and English come with
// SpotSlate (vendor/tesseract/); any other is downloaded on the user's click from one pinned version on jsDelivr, kept
// only when it is the very file this table names (its size and SHA-256), and then read without the network
// (lib/ocr-store.js). Languages written in the Latin, Cyrillic and Greek scripts for now. Pure, so it is tested
// without a browser; the table is written by tools/ocr-languages.mjs.

/** The languages in the package, German first: the one read when nothing says otherwise. */
export const OCR_BUILT_IN = Object.freeze(['deu', 'eng']);
export const OCR_DEFAULT = 'deu';

/**
 * Tesseract's code of each language: its language tag (BCP 47), and the size and SHA-256 of its data
 * (`<code>.traineddata.gz`, the LSTM model `4.0.0_best_int`).
 * @type {Readonly<Record<string, [string, number, string]>>}
 */
export const OCR_LANGUAGES = Object.freeze({
  // <languages>
  afr: ['af', 1834273, 'a2a9ec1631e4d1a80f89518bd60c680464d3b87afa1483178859c1af19fdc9df'],
  aze: ['az', 1664212, '2652f2c25d74582f4dce0dec6fe6f9c4f0ce445c931642cc69db707af04de8a3'],
  bos: ['bs', 1155304, '3304de098dbdf006ebb365d4f5187686e8eb7e773899ac1d1d2d65a60462ec7c'],
  bre: ['br', 3384720, '547c86a19b8e9b1eb2aeaf3b21c57160ee467f65f4eba1c066b687f7c8b6a7ff'],
  cat: ['ca', 639438, '1003ea7490d8c88b9308ed5dead936910a662fc9a4222cd536b92a17178e41eb'],
  ceb: ['ceb', 487818, '331aeeb921acc5d2e6b14f099c59bc1d7fe7fb3355f34ac0c730606319c5cca3'],
  ces: ['cs', 2225029, '1ea33a8b6f9a9c18a6aae44a71eda06bbfdc206fe53cf1fc8121fb74def99166'],
  cos: ['co', 1380581, '29a7c7261444d58519db48f9bbdd77a5a4b543b573007f9f24acc0ef22f5a38c'],
  cym: ['cy', 1363985, '9aa1e5a953c3241b74f9894252de51637c5d1ba1a11c1cf772f6db7cff0ca935'],
  dan: ['da', 1845116, '6af1a07c22894b728ebc75f0fd0c8519eca002cfab6da903eb4d62e24f163abc'],
  deu: ['de', 1333102, '306c4280d0cbed46fbff727486bd43b92730181bae80f56941a091f363bdf28b'],
  eng: ['en', 2952873, '45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91'],
  epo: ['eo', 2144471, '34e89c4f626c87fda7fe1769b748775b321869b2cbcb17944942a503b398f15c'],
  est: ['et', 3101722, '27a3ddb4ec40348c36277463285221c8638de4ac126e7da88af36837d2db9a4a'],
  eus: ['eu', 2240649, 'e5a4ba32654272462f3a87965ae9812a98b787f4d437dd63914b85b1c2bf8ea7'],
  fao: ['fo', 1927747, '074c9a917520412ec00a34593805c55f5e75bab5b1a8ea519e0cb360ae11079f'],
  fil: ['fil', 1506936, '73e2af0cad8544a533581f6a036ca312ca3c45bc9d51451b19979ae4313da003'],
  fin: ['fi', 3795323, '138c59f6a0bef68fd98d8baf565477f5cdb5198bfc4a68e558efd3b6a57acadd'],
  fra: ['fr', 707406, 'd611139672b3752c7097e671e4a1d9209dfd37f2aeb081ef6487fba3351e9255'],
  fry: ['fy', 1258612, '6f7780fb411199451ed95e8a0e4bf77c879402e55f3ff8ac6607d7241cc22a01'],
  gla: ['gd', 1741804, '3820983a484c7f079cfe5b6454d5f4aec458d519d920469a247f55e8cd0a6245'],
  gle: ['ga', 678843, '89a1eca11aff0e62280bdaa6c0344eb1de765b67058a7cbace95bf5b8b4b7be4'],
  glg: ['gl', 1743024, '950fe77dd9218d2bf642eeb423ab78fc2b3c7dab47c54cac6ccae2d1f81817f8'],
  hat: ['ht', 1515839, 'e8e31b94b546c840739d69e9066633cd336c939ad5ffdaf81acac5e40ff6a2e2'],
  hrv: ['hr', 2290948, '3256cd52165cb82f5f136264daf68ee54320ee68fad6a4a9ddfd1bc1861f806a'],
  hun: ['hu', 2854466, '99feb1ac618ddd39942d646f1df792e5bd4504df45e1ef68e47df51db476a2ed'],
  ind: ['id', 1194182, 'a8896d2f584a5baae73d658b86b765acc7b15b7ba05e014f62b1a2a23b699a91'],
  isl: ['is', 1696807, '002a0b366f0e96c06a65896033b0aabb313c6cc4c6d9c9cca0969dee11ff1f56'],
  ita: ['it', 1660998, 'f702fcfad297ce028ede3626d1467b67939f23ff23595f9badd54681cf25a4d3'],
  jav: ['jv', 1645119, '2a4f959dd02bc2013f958297c1c897b259f8c3b104659265d457c849b268a2bc'],
  lat: ['la', 1739234, '22101c28f8f9b3e0b08a526a3e7895bb319d1e876684a150901c2e8580060e31'],
  lav: ['lv', 1318441, '08bc2d5fd9c66a1893f2c4e131e3410321f4079e6d41810898706be49ae02a9c'],
  lit: ['lt', 1901451, 'b8dd9f13ee6570cd791b6e074176823f00fcf2c8102c0d37b665e7723933cd91'],
  ltz: ['lb', 1816965, '2b33cc540a20d5ace6c73b6a081a220333f0dc3b0b903d30f6aa65df93ab0114'],
  mlt: ['mt', 1164274, '756b8c1962b8d68dd5a3868b6106f49004d4f66b877c9c018c88a9a1d9ff07ac'],
  mri: ['mi', 545094, 'e31d5b0810182f6181f00e9ed5121f858e0f1c40f972c59b0c6b6fbbd1b29a08'],
  msa: ['ms', 1177136, '35ae490b99462d04cf4e2a7985d98f0ba5e10ca62adb13aeda070c6f1783f097'],
  nld: ['nl', 3005696, 'a2d904b6ddc4feb0d31ecfcd7361a554102e7aa2e278c54f4fc029e0d0815571'],
  nor: ['no', 2490241, '6c5d91a5b684da387bfcf16b38bae8d94771812dc9ef706b413c728ca1d37c93'],
  oci: ['oc', 3192816, '1221f848173d4626711a2a16179ce427e06488795001e8dde6a2c11e40b46eca'],
  pol: ['pl', 2642356, 'a20fdec4ff99d8f8e84c708da3e42a4e935c26863055a0ed88aef5c66a59b91b'],
  por: ['pt', 1392239, 'dacebc1386ddaaf8389f81094236cca0d690897cde693d48cbdaa881c86e2b4c'],
  que: ['qu', 2581676, 'bb275fda63b001b2f23e255e7d124af31f34f145a5e55773bf349923cc82ae02'],
  ron: ['ro', 1692160, '3c2f550b6369f43254adf637cfe1088c7b6faff3d0382555219315112a24582a'],
  slk: ['sk', 2377899, '839350509c06e498448e35ce9faf13e24b28150b2d5cc39b900a751c5009127f'],
  slv: ['sl', 1346857, '23550808c5ae045a2c6cabcb8a03a52239ffeaf45571d1120135ddc632d021f1'],
  spa: ['es', 2100190, '40be52f97b5d4eb7460073dc1f94cd546b27150333c0bf854ed7e7132db6bceb'],
  sqi: ['sq', 962962, 'a84023c64e1c0910f8fddc25d13f2dbe1157ce2f478abb48adc8013de9b108f1'],
  srp_latn: ['sr-Latn', 1774421, 'db283bbbb4802a2f9c271bf00c15eec71c8a8cf045297f5b172a8dfcd3fbedd9'],
  sun: ['su', 762181, '04038b68475bf03e2a98c339485b4d5ab62e08967b15d281ab5a787b31e3a330'],
  swa: ['sw', 1094930, '74c7bd51f173a3f174fbc8aaf8738819aa36000566857929ba6679ad5a2cf71f'],
  swe: ['sv', 2503095, 'b60d9fea7e570d11d6fdf26c8d0ef1d63b49222313773ce66777ed08fa20dc5a'],
  ton: ['to', 586622, 'b812a327cccd7bf60ec9e10ddbae38c0c464ff593f7529d0091a8f1751762bdb'],
  tur: ['tr', 2141291, '384ba0dc28040451b7818d7d60e0a88df0d3003fa5a01d713a468779bc3d8c04'],
  uzb: ['uz', 3116151, '16d7f4a0af8722227ea447c99a2159f1a186af137c392ff8caeb69f2d4ceee20'],
  vie: ['vi', 1423003, '2284f610f262a1b19ec8df9f196b9ff6ce38ddb4a66329e998941df4b8961c8d'],
  yor: ['yo', 591178, 'fde674f3f9592f192eae548cbef0958059780da82658524bbdc62c1ed892af58'],
  aze_cyrl: ['az-Cyrl', 996769, 'af2b210c3bcc12f3dd0d9ddf88ceb247717d4324467301433d5a4ae20beb805d'],
  bel: ['be', 2106984, '642fd20eb04ae62b217800cb39d09bee030554ccee37751cc4e4edaaca51cac2'],
  bul: ['bg', 1411343, 'a38fdba9367316dad1d595427a975756e8c31367fc94a6530d012827833db8d7'],
  kaz: ['kk', 2137822, '3c93708c240722194d473931c097e09f02510fe8b7593fa0c33ceb90ee87095a'],
  kir: ['ky', 4448704, '31c9579841744bc53dcf59392a63eb77e3ea648f67ef53106720c39d23281256'],
  mkd: ['mk', 719182, '043ca096871a4b58bb1b3bca34c6793187e060a12f3d1384ab4e6d8d77e8b802'],
  mon: ['mn', 1318327, '75abf4620220c6a9f84bbc25e548f1c3408ce2c3abd5904dfc1cc00f9d5ce3b2'],
  rus: ['ru', 2679598, 'f51f5edc992249ff9b70a227b22f242dfa47b2b1bbc7ae0ea74908640c101f6a'],
  srp: ['sr', 1537929, '4a864eba46de4a7c264fc3c34b63db6889218eb51eefc5d38c5eaac548d58c96'],
  tat: ['tt', 900603, '028a9c7efc932b833a7846e47332c62c8ef1a5bb7b685a2ecdfb03b0a7debb81'],
  tgk: ['tg', 1164174, '660f8476c5635c93f83955f7bdce7c2c45bc685463a9c139b292c7f5853de0e9'],
  ukr: ['uk', 2114206, 'ea2789a0ad99ff84bfd252a7410a1e8661a7bc5acaa41573d23b54b71446aa4c'],
  uzb_cyrl: ['uz-Cyrl', 832890, '800d22c59b525b715015e1bf3aba49e98a0d6309305e245490f67698685f8842'],
  ell: ['el', 1324749, 'e8a293abb398ec479176c1575aef24e2bacb0611c713f3fa996f97f0cd996fb3'],
  // </languages>
});

const VERSION = '1.0.0';

/** Where a language's data is downloaded from: @tesseract.js-data/<code>, one version. */
export const ocrDataUrl = (code) => `https://cdn.jsdelivr.net/npm/@tesseract.js-data/${code}@${VERSION}/4.0.0_best_int/${code}.traineddata.gz`;

// Tags that name a language by another code than the table's.
const ALIASES = { nb: 'no', nn: 'no', tl: 'fil' };

/**
 * The Tesseract code for a language tag ("de-AT", "sr-Latn"), or null when the reader does not offer it.
 * @param {string | undefined} tag
 */
export function ocrLanguageOf(tag) {
  if (typeof tag !== 'string' || !tag) return null;
  const [language, ...rest] = tag.split(/[-_]/);
  const base = ALIASES[language.toLowerCase()] ?? language.toLowerCase();
  const script = rest.find((part) => part.length === 4);
  const tags = Object.entries(OCR_LANGUAGES).map(([code, [entry]]) => [code, entry.toLowerCase()]);
  const wanted = script ? `${base}-${script.toLowerCase()}` : base;
  return (tags.find(([, entry]) => entry === wanted) ?? tags.find(([, entry]) => entry === base))?.[0] ?? null;
}

/**
 * Whether downloaded bytes are the very data the table names for `code`: its size and its SHA-256.
 * @param {string} code
 * @param {Uint8Array} bytes
 */
export async function isOcrData(code, bytes) {
  const entry = OCR_LANGUAGES[code];
  if (!entry || bytes.length !== entry[1]) return false;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', /** @type {BufferSource} */ (bytes)));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('') === entry[2];
}

/** Tesseract's mean confidence a reading needs to be judged: French read with German data scores 88, Russian (as Latin)
 * 57; the textbook's real pages read with English data 83 to 90. */
export const OCR_SURE_TEXT = 75;
const SURE_LANGUAGE = 0.8; // the language detector's confidence, as content/language.js trusts it

/**
 * The language to suggest after a scanned page is read: the one Chrome's language detector finds in the text, when
 * Tesseract read the text surely (text in another script comes out as Latin noise that the detector may name a
 * language for) and the detector is sure, the reader offers it and is not reading it yet. Else null.
 * @param {{ confidence: number, detected: { detectedLanguage: string, confidence: number }[] | null, current: string[] }} reading
 */
export function suggestOcrLanguage({ confidence, detected, current }) {
  const top = detected?.[0];
  if (!(confidence >= OCR_SURE_TEXT) || !top || !(top.confidence >= SURE_LANGUAGE)) return null;
  const code = ocrLanguageOf(top.detectedLanguage);
  return code && !current.includes(code) ? code : null;
}
