// DS-p43-ask: the texts of the attachments field (D-029). No DOM here, so it is
// tested in node (test/page-scripts.test.js). The server checks every file again.
import { formatCount, formatSize } from './format.js';

export const MAX_FILES = 3;
const MAX_SIZE = 2 * 1024 * 1024;
const TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf'];
const EXTENSIONS = /\.(png|jpe?g|gif|webp|pdf)$/i;

export const TOO_MANY = 'Poți atașa cel mult 3 fișiere. Scoate unul ca să adaugi altul.';

export const chosenText = (count) => (count ? formatCount(count, 'fișier ales', 'fișiere alese') : 'Niciun fișier ales');

export const isPdf = ({ name, type }) => type === 'application/pdf' || /\.pdf$/i.test(name);

// The error for a chosen file, or null. The browser's type, or else the name's
// extension; the server decides from the bytes.
export function fileError({ name, type, size }) {
  if (!TYPES.includes(type) && !EXTENSIONS.test(name)) return 'Se pot atașa doar imagini (PNG, JPEG, GIF, WebP) sau PDF.';
  if (size > MAX_SIZE) return `Are ${formatSize(size)}; limita e 2 MB. Fă o captură de ecran sau micșorează poza.`;
  return null;
}

export const uploadingText = (n, of) => `Se trimite atașamentul ${n} din ${of}…`;

const done = (isNew) => (isNew ? 'Întrebarea a fost trimisă' : 'Modificările au fost salvate');
const quoted = (names) => names.map((name) => `„${name}”`).join(', ').replace(/, ([^,]*)$/, ' și $1');

// An upload that got no answer, or an error; it can be sent again.
export const failedAlert = (name, isNew) => [
  `${done(isNew)}, dar „${name}” nu s-a încărcat.`,
  'Verifică conexiunea și încearcă din nou, sau adaugă-l mai târziu, din „Modifică”.',
];

// A file the server refused for good (not a PDF's author): sending it again cannot work.
export const rejectedAlert = (name, isNew) => [
  `Fișierul „${name}” nu a fost atașat: serverul nu l-a acceptat.`,
  `${done(isNew)}. Scoate-l ca să continui, sau atașează alt fișier mai târziu, din „Modifică”.`,
];

// PDFs whose author the server could not blank (pdf_author).
export function refusedAlert(names, isNew) {
  if (names.length === 1) {
    return [
      `${quoted(names)} nu a fost atașat: numele autorului e scris în fișier într-un loc pe care nu îl putem șterge.`,
      `${done(isNew)}. Șterge autorul din proprietățile documentului și exportă-l din nou, sau atașează o captură de ecran.`,
    ];
  }
  return [
    `${quoted(names)} nu au fost atașate: numele autorului e scris în fișiere într-un loc pe care nu îl putem șterge.`,
    `${done(isNew)}. Șterge autorul din proprietățile documentelor și exportă-le din nou, sau atașează capturi de ecran.`,
  ];
}
