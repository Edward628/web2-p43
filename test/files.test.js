// The attachments' files (D-029): the type comes from the first bytes, images
// lose their metadata, and a PDF's author fields are blanked with spaces of the
// same length, or the PDF is refused when that cannot be done for sure.
// The images and PDFs in test/fixtures/attachments were made on this machine
// (see the README there); the rest are built here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';

const { cleanFile } = await import('../src/files.js').catch(() => ({ cleanFile: () => { throw new Error('src/files.js is missing'); } }));

const fixture = (name) => readFile(new URL(`fixtures/attachments/${name}`, import.meta.url));
const NAME = 'Popescu Ana';
const has = (buffer, text) => buffer.includes(Buffer.from(text, 'latin1'));
const utf16Hex = (text) => Buffer.from(`\ufeff${text}`, 'utf16le').swap16().toString('hex').toUpperCase();

// ---- types ----

test('the type comes from the first bytes, never from a name', async () => {
  for (const [file, ext, mime] of [
    ['tiny.png', 'png', 'image/png'], ['tiny.jpg', 'jpg', 'image/jpeg'], ['tiny.webp', 'webp', 'image/webp'],
    ['chromium.pdf', 'pdf', 'application/pdf'],
  ]) {
    const { type } = cleanFile(await fixture(file));
    assert.deepEqual(type, { ext, mime }, file);
  }
  assert.deepEqual(cleanFile(gif()).type, { ext: 'gif', mime: 'image/gif' });
});

test('HTML, SVG, a Word file, text and an empty file are refused', () => {
  for (const text of [
    '<!doctype html><script>alert(1)</script>',
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    'PK\u0003\u0004word/document.xml',
    'just text',
    '',
  ]) {
    assert.deepEqual(cleanFile(Buffer.from(text)), { error: 'unsupported_type' }, text);
  }
});

// ---- PNG ----

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, crc]);
}

test('a PNG loses its text chunks, EXIF and time, and is otherwise the same file', async () => {
  const original = await fixture('tiny.png');
  const ihdrEnd = 8 + 8 + 13 + 4;
  const tagged = Buffer.concat([
    original.subarray(0, ihdrEnd),
    pngChunk('tEXt', Buffer.from(`Author\0${NAME}`, 'latin1')),
    pngChunk('zTXt', Buffer.concat([Buffer.from('Comment\0\0', 'latin1'), deflateSync(NAME)])),
    pngChunk('iTXt', Buffer.from(`XML:com.adobe.xmp\0\0\0\0\0<dc:creator>${NAME}</dc:creator>`, 'latin1')),
    pngChunk('eXIf', Buffer.from(`MM\0*${NAME}`, 'latin1')),
    pngChunk('tIME', Buffer.from([7, 234, 12, 19, 8, 0, 0])),
    original.subarray(ihdrEnd),
  ]);
  const { data } = cleanFile(tagged);
  assert.ok(!has(data, NAME));
  assert.deepEqual(data, original);
});

test('a PNG with a broken chunk, or without its end, is refused', async () => {
  const original = await fixture('tiny.png');
  assert.deepEqual(cleanFile(original.subarray(0, original.length - 12)), { error: 'malformed' });
  const broken = Buffer.from(original);
  broken.writeUInt32BE(0x7fffffff, 8); // IHDR says it is 2 GB long
  assert.deepEqual(cleanFile(broken), { error: 'malformed' });
});

// ---- JPEG ----

function segment(marker, payload) {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

// An Exif segment (big- or little-endian) with IFD0 entries [tag, type, count, value].
function exif(entries, littleEndian = false) {
  const strings = entries.reduce((sum, [, , , value]) => sum + (typeof value === 'string' ? value.length + 1 : 0), 0);
  const tiff = Buffer.alloc(8 + 2 + entries.length * 12 + 4 + strings);
  const u16 = (v, at) => (littleEndian ? tiff.writeUInt16LE(v, at) : tiff.writeUInt16BE(v, at));
  const u32 = (v, at) => (littleEndian ? tiff.writeUInt32LE(v, at) : tiff.writeUInt32BE(v, at));
  tiff.write(littleEndian ? 'II' : 'MM', 0, 'latin1');
  u16(42, 2);
  u32(8, 4);
  u16(entries.length, 8);
  let extra = 8 + 2 + entries.length * 12 + 4;
  entries.forEach(([tag, type, count, value], i) => {
    const at = 10 + i * 12;
    u16(tag, at);
    u16(type, at + 2);
    u32(count, at + 4);
    if (typeof value === 'string') { // ASCII, out of line
      tiff.write(value, extra, 'latin1');
      u32(extra, at + 8);
      extra += value.length + 1;
    } else {
      u16(value, at + 8);
    }
  });
  return segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]));
}

const ARTIST = [0x013b, 2, NAME.length + 1, NAME];
const GPS = [0x8825, 4, 1, 0x40];
// What is kept of the EXIF: the orientation only, so a phone photo is not shown on its side.
const ORIENTATION_ONLY = (value) => exif([[0x0112, 3, 1, value]]);

test('a JPEG loses EXIF, XMP, IPTC, comments and what follows its end, and keeps its color profile', async () => {
  const original = await fixture('tiny.jpg'); // SOI, APP0 JFIF, APP2 ICC, …
  const at = original.indexOf(Buffer.from([0xff, 0xe2]));
  const tagged = Buffer.concat([
    original.subarray(0, at),
    exif([ARTIST, GPS], true),
    segment(0xe1, Buffer.from(`http://ns.adobe.com/xap/1.0/\0<dc:creator>${NAME}</dc:creator>`, 'latin1')),
    segment(0xed, Buffer.from(`Photoshop 3.0\0${NAME}`, 'latin1')),
    segment(0xfe, Buffer.from(NAME, 'latin1')),
    original.subarray(at),
    Buffer.from(`trailer ${NAME}`, 'latin1'),
  ]);
  const { data } = cleanFile(tagged);
  assert.ok(!has(data, NAME));
  assert.deepEqual(data, original);
});

test('a JPEG keeps its EXIF orientation, alone', async () => {
  const original = await fixture('tiny.jpg');
  const at = original.indexOf(Buffer.from([0xff, 0xe2]));
  for (const littleEndian of [true, false]) {
    const tagged = Buffer.concat([
      original.subarray(0, at), exif([ARTIST, [0x0112, 3, 1, 6], GPS], littleEndian), original.subarray(at),
    ]);
    const { data } = cleanFile(tagged);
    assert.ok(!has(data, NAME));
    assert.deepEqual(data, Buffer.concat([original.subarray(0, at), ORIENTATION_ONLY(6), original.subarray(at)]));
  }
});

test('a JPEG cut short is refused', async () => {
  const original = await fixture('tiny.jpg');
  assert.deepEqual(cleanFile(original.subarray(0, 40)), { error: 'malformed' });
});

// ---- GIF ----

function gif({ tagged = false } = {}) {
  const parts = [
    Buffer.from('GIF89a', 'latin1'),
    Buffer.from([1, 0, 1, 0, 0x80, 0, 0]), // 1×1, a global table of 2 colors
    Buffer.from([0, 0, 0, 255, 255, 255]),
    Buffer.from([0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0]), // loops: kept
  ];
  if (tagged) {
    parts.push(Buffer.from([0x21, 0xfe, NAME.length, ...Buffer.from(NAME), 0])); // comment
    const xmp = Buffer.from(`<dc:creator>${NAME}</dc:creator>`);
    parts.push(Buffer.from([0x21, 0xff, 11, ...Buffer.from('XMP DataXMP'), xmp.length, ...xmp, 0]));
  }
  parts.push(
    Buffer.from([0x21, 0xf9, 4, 0, 0, 0, 0, 0]), // graphic control: kept
    Buffer.from([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0]), // the image
    Buffer.from([0x3b]),
  );
  if (tagged) parts.push(Buffer.from(NAME));
  return Buffer.concat(parts);
}

test('a GIF loses its comments, XMP and what follows its end', () => {
  const { data } = cleanFile(gif({ tagged: true }));
  assert.ok(!has(data, NAME));
  assert.deepEqual(data, gif());
});

test('a GIF cut short is refused', () => {
  assert.deepEqual(cleanFile(gif().subarray(0, 20)), { error: 'malformed' });
});

// ---- WebP ----

function riffChunk(fourcc, data) {
  const head = Buffer.alloc(8);
  head.write(fourcc, 0, 'latin1');
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
}

test('a WebP loses its EXIF and XMP chunks and their flags', async () => {
  const original = await fixture('tiny.webp'); // VP8X, ICCP, VP8
  const tagged = Buffer.concat([
    original.subarray(0, original.length),
    riffChunk('EXIF', Buffer.from(`MM\0*${NAME}`, 'latin1')),
    riffChunk('XMP ', Buffer.from(`<dc:creator>${NAME}</dc:creator>`, 'latin1')),
  ]);
  tagged.writeUInt32LE(tagged.length - 8, 4);
  tagged[20] |= 0x08 | 0x04; // VP8X: has EXIF, has XMP
  const { data } = cleanFile(tagged);
  assert.ok(!has(data, NAME));
  assert.deepEqual(data, original);
});

test('a WebP whose chunks run past its end is refused', async () => {
  const original = Buffer.from(await fixture('tiny.webp'));
  original.writeUInt32LE(0xffff, 16); // VP8X says it is 64 KB long
  assert.deepEqual(cleanFile(original), { error: 'malformed' });
});

// ---- PDF ----

// Only blanking happened: the same length, and every changed byte is now a
// space, or in a hex string the digits of a space.
function assertOnlyBlanked(before, after) {
  assert.equal(after.length, before.length);
  for (let i = 0; i < before.length; i++) {
    if (before[i] !== after[i]) assert.ok([0x20, 0x32, 0x30].includes(after[i]), `byte ${i} is ${after[i]}`);
  }
}

test('a LibreOffice PDF, plain and PDF/A: Author, Creator and the XMP creator are blanked', async () => {
  for (const file of ['libreoffice.pdf', 'libreoffice-pdfa.pdf']) {
    const original = await fixture(file);
    assert.ok(has(original, utf16Hex(NAME)) && has(original, `<rdf:li>${NAME}</rdf:li>`), `${file} names its author`);
    const { type, data } = cleanFile(original);
    assert.equal(type.ext, 'pdf');
    assertOnlyBlanked(original, data);
    assert.ok(!has(data, utf16Hex(NAME)) && !has(data, NAME), file);
    assert.match(data.toString('latin1'), /\/Author<(20)+>/);
    assert.match(data.toString('latin1'), /\/Creator<(20)+>/);
    assert.match(data.toString('latin1'), /<xmp:CreatorTool> +<\/xmp:CreatorTool>/);
    assert.match(data.toString('latin1'), /\/Title<(20)+>/);
    assert.match(data.toString('latin1'), /<rdf:li xml:lang="x-default"> +<\/rdf:li>/, 'the XMP title');
    assert.ok(has(data, '<pdf:Producer>LibreOffice'), 'the producer is no author field');
  }
});

test('a Chromium PDF: the Creator and the title (the page title) are blanked', async () => {
  const original = await fixture('chromium.pdf');
  assert.ok(has(original, `/Title (Tema 3 ${NAME})`));
  const { data } = cleanFile(original);
  assertOnlyBlanked(original, data);
  assert.ok(has(data, '/Creator (        )'));
  assert.ok(has(data, `/Title (${' '.repeat(`Tema 3 ${NAME}`.length)})`));
  assert.ok(has(data, '/Producer (Skia/PDF'), 'the producer is no author field');
});

test('a LibreOffice PDF with a comment: the comment author, Title, Subject and Keywords are blanked', async () => {
  const original = await fixture('libreoffice-comment.pdf');
  assert.ok(has(original, '/T <FEFF0050006F00700065'), 'the comment names its author');
  const { data } = cleanFile(original);
  assertOnlyBlanked(original, data);
  const text = data.toString('latin1');
  assert.ok(!text.includes('0050006F0070006500730063007500200041006E0061') && !text.includes(NAME));
  for (const key of ['T ', 'Title', 'Subject', 'Keywords', 'Author', 'Creator']) assert.match(text, new RegExp(`/${key}<?\\s*<?(20)+>`), key);
  assert.ok(has(data, '/Contents <FEFF004400650020'), 'the comment text stays (the form warns about text)');
});

// A PDF built here. objects: { <number>: body }; packed: objects that go into a
// compressed object stream; the xref is then a stream too (PDF 1.5).
function pdf({ objects, packed = {}, trailer = '', compressStream = true }) {
  const parts = ['%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'];
  const offsets = {};
  const length = () => Buffer.byteLength(parts.join(''), 'latin1');
  const all = {
    1: '<< /Type /Catalog /Pages 2 0 R >>',
    2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    3: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>',
    ...objects,
  };
  for (const [number, body] of Object.entries(all)) {
    offsets[number] = length();
    parts.push(`${number} 0 obj\n${body}\nendobj\n`);
  }
  const numbers = Object.keys(packed);
  if (!numbers.length) {
    const xref = length();
    const count = Math.max(...Object.keys(all).map(Number)) + 1;
    const rows = Array.from({ length: count }, (_, n) => (n === 0 ? '0000000000 65535 f \n' : `${String(offsets[n]).padStart(10, '0')} 00000 n \n`));
    parts.push(`xref\n0 ${count}\n${rows.join('')}trailer\n<< /Size ${count} /Root 1 0 R ${trailer} >>\nstartxref\n${xref}\n%%EOF\n`);
    return Buffer.from(parts.join(''), 'latin1');
  }
  // The object stream: "number offset" pairs, then the objects.
  let body = '';
  const index = [];
  for (const number of numbers) {
    index.push(`${number} ${body.length}`);
    body += `${packed[number]}\n`;
  }
  const head = `${index.join(' ')}\n`;
  const raw = Buffer.from(head + body, 'latin1');
  const data = compressStream ? deflateSync(raw) : raw;
  const stmNumber = Math.max(...Object.keys(all).map(Number), ...numbers.map(Number)) + 1;
  offsets[stmNumber] = length();
  parts.push(`${stmNumber} 0 obj\n<< /Type /ObjStm /N ${numbers.length} /First ${head.length} /Length ${data.length}${compressStream ? ' /Filter /FlateDecode' : ''} >>\nstream\n`);
  parts.push(data.toString('latin1'), '\nendstream\nendobj\n');
  // The xref stream, uncompressed: type 1 = at an offset, type 2 = in the object stream.
  const xrefNumber = stmNumber + 1;
  offsets[xrefNumber] = length();
  const size = xrefNumber + 1;
  const rows = Buffer.alloc(size * 7);
  for (let n = 0; n < size; n++) {
    const at = n * 7;
    if (offsets[n] !== undefined) { rows[at] = 1; rows.writeUInt32BE(offsets[n], at + 1); }
    else if (packed[n] !== undefined) { rows[at] = 2; rows.writeUInt32BE(stmNumber, at + 1); rows.writeUInt16BE(numbers.indexOf(String(n)), at + 5); }
    else { rows[at] = 0; rows.writeUInt16BE(65535, at + 5); }
  }
  parts.push(`${xrefNumber} 0 obj\n<< /Type /XRef /Size ${size} /W [1 4 2] /Root 1 0 R ${trailer} /Length ${rows.length} >>\nstream\n`);
  parts.push(rows.toString('latin1'), `\nendstream\nendobj\nstartxref\n${offsets[xrefNumber]}\n%%EOF\n`);
  return Buffer.from(parts.join(''), 'latin1');
}

const PDF_REFUSED = { error: 'pdf_author' };

test('a built PDF with the author in a compressed object stream is refused', () => {
  const file = pdf({ packed: { 4: `<< /Author (${NAME}) /Producer (test) >>` }, trailer: '/Info 4 0 R' });
  assert.ok(!has(file, NAME), 'the name is compressed');
  assert.deepEqual(cleanFile(file), PDF_REFUSED);
  // In UTF-16, or as the Creator, the same.
  assert.deepEqual(cleanFile(pdf({ packed: { 4: `<< /Author <${utf16Hex(NAME)}> >>` }, trailer: '/Info 4 0 R' })), PDF_REFUSED);
  assert.deepEqual(cleanFile(pdf({ packed: { 4: `<< /Creator (${NAME}) >>` }, trailer: '/Info 4 0 R' })), PDF_REFUSED);
});

test('a built PDF with a compressed object stream but no author in it is kept as it is', () => {
  for (const info of ['<< /Producer (test) >>', '<< /Author () /Creator (   ) >>', '<< /Author <FEFF00200020> >>']) {
    const file = pdf({ packed: { 4: info }, trailer: '/Info 4 0 R' });
    assert.deepEqual(cleanFile(file).data, file, info);
  }
});

test('an object stream that is not compressed is blanked like the rest', () => {
  const file = pdf({ packed: { 4: `<< /Author (${NAME}) >>` }, trailer: '/Info 4 0 R', compressStream: false });
  const { data } = cleanFile(file);
  assertOnlyBlanked(file, data);
  assert.ok(!has(data, NAME));
});

const xmp = (inside) => `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${inside}</rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
const metadata = (text, filter = '') => {
  const data = filter ? deflateSync(Buffer.from(text, 'latin1')).toString('latin1') : text;
  return `<< /Type /Metadata /Subtype /XML /Length ${Buffer.byteLength(data, 'latin1')}${filter} >>\nstream\n${data}\nendstream`;
};

test('a compressed XMP that names the author is refused; one that does not is kept', () => {
  const named = xmp(`<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator><rdf:Seq><rdf:li>${NAME}</rdf:li></rdf:Seq></dc:creator></rdf:Description>`);
  assert.deepEqual(cleanFile(pdf({ objects: { 4: metadata(named, ' /Filter /FlateDecode') } })), PDF_REFUSED);
  const unnamed = xmp('<rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Producer>test</pdf:Producer></rdf:Description>');
  const file = pdf({ objects: { 4: metadata(unnamed, ' /Filter /FlateDecode') } });
  assert.deepEqual(cleanFile(file).data, file);
  // A filter the server does not read: it cannot know.
  assert.deepEqual(cleanFile(pdf({ objects: { 4: metadata(unnamed, ' /Filter /LZWDecode') } })), PDF_REFUSED);
});

test('XMP author fields are blanked under any prefix, as elements or attributes', () => {
  const inside = '<rdf:Description rdf:about="" xmlns:d="http://purl.org/dc/elements/1.1/" xmlns:x2="http://ns.adobe.com/xap/1.0/" xmlns:p="http://ns.adobe.com/pdf/1.3/"'
    + ` x2:CreatorTool="${NAME}" p:Author='${NAME}'><d:creator><rdf:Seq><rdf:li xml:lang="x-default">${NAME}</rdf:li></rdf:Seq></d:creator>`
    + `<d:title><rdf:Alt><rdf:li xml:lang="x-default">Tema 3 ${NAME}</rdf:li></rdf:Alt></d:title><d:format>application/pdf</d:format></rdf:Description>`;
  const file = pdf({ objects: { 4: metadata(xmp(inside)) } });
  const { data } = cleanFile(file);
  assertOnlyBlanked(file, data);
  assert.ok(!has(data, NAME));
  assert.ok(has(data, '<d:format>application/pdf</d:format>'), 'other fields stay');
  assert.ok(has(data, '<rdf:li xml:lang="x-default">'), 'the markup stays');
});

test('XMP the server cannot read for sure is refused: CDATA, UTF-16, a default namespace', () => {
  const dc = 'xmlns:dc="http://purl.org/dc/elements/1.1/"';
  for (const inside of [
    `<rdf:Description ${dc}><dc:creator><rdf:Seq><rdf:li><![CDATA[${NAME}]]></rdf:li></rdf:Seq></dc:creator></rdf:Description>`,
    `<rdf:Description><creator xmlns="http://purl.org/dc/elements/1.1/">${NAME}</creator></rdf:Description>`,
  ]) {
    assert.deepEqual(cleanFile(pdf({ objects: { 4: metadata(xmp(inside)) } })), PDF_REFUSED, inside);
  }
  const utf16 = Buffer.from(`\ufeff${xmp(`<dc:creator ${dc}>${NAME}</dc:creator>`)}`, 'utf16le').toString('latin1');
  assert.deepEqual(cleanFile(pdf({ objects: { 4: metadata(utf16) } })), PDF_REFUSED);
});

test('PDF strings: escapes, nested parentheses, hex with spaces and escaped key names are blanked', () => {
  const info = '<< /Author (Pop\\)escu \\(Ana\\) (and (more))) /Auth#6fr (Ion) /Creator <FEFF 0049 006F 006E> >>';
  const file = pdf({ objects: { 4: info }, trailer: '/Info 4 0 R' });
  const { data } = cleanFile(file);
  assertOnlyBlanked(file, data);
  const text = data.toString('latin1');
  assert.ok(text.includes(`/Author (${' '.repeat(30)}) /Auth#6fr (   ) /Creator <${'20'.repeat(9)}2> >>`), text);
});

test('"/Author" inside a string or a stream is not a key, and is left alone', () => {
  const content = '/Author (x) Tj';
  const file = pdf({
    objects: {
      4: '<< /Producer (see /Author \\(here\\)) /Custom <2F417574686F72> >>',
      5: `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    },
    trailer: '/Info 4 0 R',
  });
  assert.deepEqual(cleanFile(file).data, file);
});

test('an author the server cannot blank for sure is refused: a reference, an encrypted file, a broken string', () => {
  assert.deepEqual(cleanFile(pdf({ objects: { 4: '<< /Author 5 0 R >>', 5: `(${NAME})` }, trailer: '/Info 4 0 R' })), PDF_REFUSED);
  assert.deepEqual(cleanFile(pdf({ objects: { 4: '<< /Filter /Standard /V 1 >>' }, trailer: '/Encrypt 4 0 R' })), PDF_REFUSED);
  assert.deepEqual(cleanFile(pdf({ objects: { 4: `<< /Author (${NAME} >>` }, trailer: '/Info 4 0 R' })), PDF_REFUSED);
  assert.deepEqual(cleanFile(Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Author (${NAME}`)), PDF_REFUSED);
});

test('Title, Subject and Keywords are blanked in the document information only, not in bookmarks', () => {
  const file = pdf({
    objects: {
      4: `<< /Title (Tema 3 ${NAME}) /Subject <${utf16Hex(NAME)}> /Keywords (${NAME}) /Producer (test) >>`,
      5: '<< /Title (Capitolul 1) /Parent 6 0 R /Dest [3 0 R /Fit] >>',
      6: '<< /Type /Outlines /First 5 0 R /Last 5 0 R /Count 1 >>',
    },
    trailer: '/Info 4 0 R',
  });
  const { data } = cleanFile(file);
  assertOnlyBlanked(file, data);
  assert.ok(!has(data, NAME) && !has(data, utf16Hex(NAME)));
  assert.ok(has(data, '/Producer (test)') && has(data, '/Title (Capitolul 1)'), 'the bookmark keeps its title');
});

test('every revision\'s /Info is blanked, also one written in the trailer itself', () => {
  const file = Buffer.concat([
    pdf({ objects: { 4: `<< /Title (${NAME}) >>` }, trailer: '/Info 4 0 R' }),
    Buffer.from(`4 0 obj\n<< /Title (Alt ${NAME}) >>\nendobj\ntrailer\n<< /Info << /Subject (${NAME}) >> >>\n%%EOF\n`, 'latin1'),
  ]);
  const { data } = cleanFile(file);
  assertOnlyBlanked(file, data);
  assert.ok(!has(data, NAME));
});

test('a title in a compressed object stream: refused for /Info, kept for a bookmark', () => {
  assert.deepEqual(cleanFile(pdf({ packed: { 4: `<< /Title (Tema 3 ${NAME}) >>` }, trailer: '/Info 4 0 R' })), PDF_REFUSED);
  assert.deepEqual(cleanFile(pdf({ packed: { 4: `<< /Keywords <${utf16Hex(NAME)}> >>` }, trailer: '/Info 4 0 R' })), PDF_REFUSED);
  const bookmark = pdf({ packed: { 4: '<< /Producer (test) >>', 5: '<< /Title (Capitolul 1) /Parent 6 0 R >>' }, trailer: '/Info 4 0 R' });
  assert.deepEqual(cleanFile(bookmark).data, bookmark);
});

test('an /Info that cannot be found for sure is refused', () => {
  assert.deepEqual(cleanFile(pdf({ objects: {}, trailer: '/Info 9 0 R' })), PDF_REFUSED);
  assert.deepEqual(cleanFile(pdf({ objects: { 4: '(not a dictionary)' }, trailer: '/Info 4 0 R' })), PDF_REFUSED);
});

test('annotation authors (/T) are blanked; a form field keeps its name', () => {
  const file = pdf({
    objects: {
      4: `<< /Type /Annot /Subtype /Text /Rect [0 0 10 10] /T (${NAME}) /Contents (De verificat) >>`,
      5: `<< /Subtype /Highlight /Rect [0 0 10 10] /T <${utf16Hex(NAME)}> >>`,
      6: '<< /Type /Annot /Subtype /Widget /FT /Tx /Rect [0 0 10 10] /T (nume_student) >>',
    },
  });
  const { data } = cleanFile(file);
  assertOnlyBlanked(file, data);
  assert.ok(!has(data, NAME) && !has(data, utf16Hex(NAME)));
  assert.ok(has(data, '/T (nume_student)') && has(data, '/Contents (De verificat)'));
});

test('an annotation author in a compressed object stream is refused; a blank one is kept', () => {
  assert.deepEqual(cleanFile(pdf({ packed: { 4: `<< /Type /Annot /Subtype /Text /T (${NAME}) >>` } })), PDF_REFUSED);
  assert.deepEqual(cleanFile(pdf({ packed: { 4: '<< /Type /Annot /Subtype /Text /T 7 0 R >>' } })), PDF_REFUSED);
  const blank = pdf({ packed: { 4: '<< /Type /Annot /Subtype /Text /T () >>' } });
  assert.deepEqual(cleanFile(blank).data, blank);
});

test('an object stream whose objects cannot be counted for sure is refused', () => {
  const file = pdf({ packed: { 4: '<< /Producer (test) >>' }, trailer: '/Info 4 0 R' });
  const broken = Buffer.from(file.toString('latin1').replace('/N 1', '/N 2'), 'latin1');
  assert.deepEqual(cleanFile(broken), PDF_REFUSED);
});
