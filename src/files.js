// The files attached to questions (D-029). The type comes from the first bytes,
// never from a name or a browser's header. Images lose their metadata (EXIF,
// XMP, text chunks, comments): an image is copied part by part, keeping only
// the parts that draw it. In a PDF, the author fields are blanked with spaces of
// the same length, so every offset in the file stays right; a PDF whose author
// fields cannot be blanked for sure is refused.
//
// cleanFile(buffer) → { type: { ext, mime }, data } or { error }, where error is
// 'unsupported_type', 'malformed' (an image that does not parse) or 'pdf_author'.
import { inflateSync } from 'node:zlib';

export const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2 MB (Q-009)

const TYPES = {
  png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf',
};

const startsWith = (buffer, text, at = 0) => buffer.subarray(at, at + text.length).equals(Buffer.from(text, 'latin1'));

function typeOf(buffer) {
  if (startsWith(buffer, '\x89PNG\r\n\x1a\n')) return 'png';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (startsWith(buffer, 'GIF87a') || startsWith(buffer, 'GIF89a')) return 'gif';
  if (startsWith(buffer, 'RIFF') && startsWith(buffer, 'WEBP', 8)) return 'webp';
  if (startsWith(buffer, '%PDF-')) return 'pdf';
  return null;
}

const CLEANERS = { png: cleanPng, jpg: cleanJpeg, gif: cleanGif, webp: cleanWebp, pdf: cleanPdf };

// Thrown by a cleaner when the file does not parse.
class Malformed extends Error {}
const check = (ok) => {
  if (!ok) throw new Malformed();
};

export function cleanFile(buffer) {
  const ext = typeOf(buffer);
  if (!ext) return { error: 'unsupported_type' };
  try {
    const data = CLEANERS[ext](buffer);
    return data ? { type: { ext, mime: TYPES[ext] }, data } : { error: 'pdf_author' };
  } catch (err) {
    if (!(err instanceof Malformed) && !(err instanceof RangeError)) throw err;
    return { error: ext === 'pdf' ? 'pdf_author' : 'malformed' };
  }
}

// ---- PNG: chunks; the ones that draw the image are kept (tEXt, zTXt, iTXt, eXIf, tIME and unknown ones are not).

const PNG_KEPT = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'pHYs', 'bKGD', 'acTL', 'fcTL', 'fdAT']);

function cleanPng(buffer) {
  const kept = [buffer.subarray(0, 8)];
  let at = 8;
  let first = true;
  for (;;) {
    check(at + 12 <= buffer.length);
    const size = buffer.readUInt32BE(at);
    const type = buffer.toString('latin1', at + 4, at + 8);
    const end = at + 12 + size;
    check(end <= buffer.length && (!first || type === 'IHDR'));
    first = false;
    if (PNG_KEPT.has(type)) kept.push(buffer.subarray(at, end));
    at = end;
    if (type === 'IEND') return Buffer.concat(kept); // what follows is not the image
  }
}

// ---- JPEG: segments; APP0 (JFIF), APP2 (color profile) and APP14 (Adobe color) are
// kept, other APPn and comments are not. Of the EXIF, only the orientation is kept, so
// a phone photo is not shown on its side. Nothing after the end of the image.

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;
const COM = 0xfe;
const isApp = (marker) => marker >= 0xe0 && marker <= 0xef;
const JPEG_APPS_KEPT = new Set([0xe0, 0xe2, 0xee]);
const standalone = (marker) => marker === 0x01 || (marker >= 0xd0 && marker <= SOI); // TEM, RSTn, SOI: no length

function cleanJpeg(buffer) {
  const kept = [buffer.subarray(0, 2)];
  let at = 2;
  let inScan = false;
  for (;;) {
    if (inScan) { // entropy-coded data, up to the next marker that is not data
      // FF 00 is a data byte, FF D0–D7 a restart marker, FF FF a fill byte.
      const start = at;
      for (; at + 1 < buffer.length; at++) {
        const next = buffer[at + 1];
        if (buffer[at] === 0xff && next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break;
      }
      check(at + 1 < buffer.length);
      kept.push(buffer.subarray(start, at));
      inScan = false;
    }
    check(at + 1 < buffer.length && buffer[at] === 0xff);
    const marker = buffer[at + 1];
    if (marker === 0xff) { // fill byte
      at++;
      continue;
    }
    if (marker === EOI) {
      kept.push(buffer.subarray(at, at + 2));
      return Buffer.concat(kept);
    }
    if (standalone(marker)) {
      check(marker !== SOI);
      kept.push(buffer.subarray(at, at + 2));
      at += 2;
      continue;
    }
    check(at + 4 <= buffer.length);
    const end = at + 2 + buffer.readUInt16BE(at + 2);
    check(end <= buffer.length && end >= at + 4);
    const payload = buffer.subarray(at + 4, end);
    if (marker === 0xe1 && startsWith(payload, 'Exif\0\0')) {
      const orientation = exifOrientation(payload.subarray(6));
      if (orientation) kept.push(orientationSegment(orientation));
    } else if (!(isApp(marker) && !JPEG_APPS_KEPT.has(marker)) && marker !== COM) {
      kept.push(buffer.subarray(at, end));
    }
    at = end;
    if (marker === SOS) inScan = true;
  }
}

// The orientation (2–8) in an EXIF's first IFD, or null.
function exifOrientation(tiff) {
  try {
    const little = startsWith(tiff, 'II');
    if (!little && !startsWith(tiff, 'MM')) return null;
    const u16 = (at) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
    const u32 = (at) => (little ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
    const ifd = u32(4);
    const count = u16(ifd);
    for (let i = 0; i < count; i++) {
      const at = ifd + 2 + i * 12;
      if (u16(at) === 0x0112 && u16(at + 2) === 3) {
        const value = u16(at + 8);
        return value >= 2 && value <= 8 ? value : null;
      }
    }
  } catch (err) {
    if (!(err instanceof RangeError)) throw err;
  }
  return null;
}

// An APP1 Exif segment with one entry: the orientation.
function orientationSegment(orientation) {
  const segment = Buffer.alloc(36);
  segment.writeUInt16BE(0xffe1, 0);
  segment.writeUInt16BE(34, 2);
  segment.write('Exif\0\0MM\0*', 4, 'latin1');
  segment.writeUInt32BE(8, 14); // the IFD follows the header
  segment.writeUInt16BE(1, 18); // one entry
  segment.writeUInt16BE(0x0112, 20); // Orientation
  segment.writeUInt16BE(3, 22); // SHORT
  segment.writeUInt32BE(1, 24);
  segment.writeUInt16BE(orientation, 28);
  return segment; // the next IFD: 0
}

// ---- GIF: blocks; comments, plain-text and application extensions are dropped,
// except the loop count (NETSCAPE2.0, ANIMEXTS1.0). Nothing after the trailer.

const GIF_APPS_KEPT = new Set(['NETSCAPE2.0', 'ANIMEXTS1.0']);

function cleanGif(buffer) {
  check(buffer.length >= 13);
  const flags = buffer[10];
  let at = 13 + (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  check(at <= buffer.length);
  const kept = [buffer.subarray(0, at)];
  // Data sub-blocks: a size byte, that many bytes, until a size of 0. Returns the end.
  const subBlocks = (from) => {
    let p = from;
    for (;;) {
      check(p < buffer.length);
      if (buffer[p] === 0) return p + 1;
      p += 1 + buffer[p];
    }
  };
  for (;;) {
    check(at < buffer.length);
    const block = buffer[at];
    if (block === 0x3b) {
      kept.push(buffer.subarray(at, at + 1));
      return Buffer.concat(kept);
    }
    if (block === 0x2c) { // an image: descriptor, local color table, LZW code size, data
      check(at + 10 <= buffer.length);
      const local = buffer[at + 9];
      const start = at + 10 + (local & 0x80 ? 3 * 2 ** ((local & 7) + 1) : 0) + 1;
      const end = subBlocks(start);
      kept.push(buffer.subarray(at, end));
      at = end;
    } else {
      check(block === 0x21 && at + 2 < buffer.length);
      const label = buffer[at + 1];
      const end = subBlocks(at + 2);
      const app = label === 0xff && buffer[at + 2] === 11 ? buffer.toString('latin1', at + 3, at + 14) : null;
      if (label === 0xf9 || GIF_APPS_KEPT.has(app)) kept.push(buffer.subarray(at, end));
      at = end;
    }
  }
}

// ---- WebP: RIFF chunks; EXIF, XMP and unknown chunks are dropped, and VP8X stops
// saying it has them.

const WEBP_KEPT = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);

function cleanWebp(buffer) {
  check(buffer.length >= 12 && buffer.readUInt32LE(4) + 8 <= buffer.length);
  const end = buffer.readUInt32LE(4) + 8;
  const kept = [];
  for (let at = 12; at < end;) {
    check(at + 8 <= end);
    const type = buffer.toString('latin1', at, at + 4);
    const next = at + 8 + buffer.readUInt32LE(at + 4) + (buffer.readUInt32LE(at + 4) % 2);
    check(next <= end);
    if (WEBP_KEPT.has(type)) {
      const chunk = Buffer.from(buffer.subarray(at, next));
      if (type === 'VP8X') chunk[8] &= ~(0x08 | 0x04); // EXIF, XMP
      kept.push(chunk);
    }
    at = next;
  }
  const head = Buffer.from(buffer.subarray(0, 12));
  const body = Buffer.concat(kept);
  head.writeUInt32LE(4 + body.length, 4);
  return Buffer.concat([head, body]);
}

// ---- PDF ----
// The file is read object by object (not its cross-reference table, which an
// incremental update can make lie): every dictionary outside a stream, and the
// insides of object streams and metadata streams. Blanked: Author and Creator in
// any dictionary; Title, Subject and Keywords in the document information
// dictionary (/Info), not in bookmarks; the author (/T) of every annotation
// except form fields, whose /T is the field's name; and the same fields in the
// XMP. Returns the blanked copy, or null when one of them cannot be blanked for
// sure (D-029).

const ANYWHERE = ['Author', 'Creator'];
const INFO = ['Author', 'Creator', 'Title', 'Subject', 'Keywords'];
const ANNOTATIONS = new Set([
  'Text', 'FreeText', 'Line', 'Square', 'Circle', 'Polygon', 'PolyLine', 'Highlight', 'Underline', 'Squiggly',
  'StrikeOut', 'Stamp', 'Caret', 'Ink', 'Popup', 'FileAttachment', 'Sound', 'Movie', 'Screen', 'Redact',
  'Watermark', 'Projection', 'RichMedia', '3D',
]);

function isAnnotation(dict) {
  const subtype = nameOf(dict.entries.get('Subtype'));
  return subtype !== 'Widget' && (nameOf(dict.entries.get('Type')) === 'Annot' || ANNOTATIONS.has(subtype));
}

// The values to blank in a dictionary; a key may be written twice (/Author, /Auth#6fr).
function fieldsOf(dict, info) {
  const keys = new Set([...ANYWHERE, ...(info.has(dict) ? INFO : []), ...(isAnnotation(dict) ? ['T'] : [])]);
  return dict.pairs.filter(([key]) => keys.has(key)).map(([, value]) => value);
}

// A stream's data as stored, or inflated; undefined when the filter is not read here.
function streamData(data, { dict, start, end }) {
  const filter = dict.entries.get('Filter');
  if (filter === undefined) return { inside: null };
  if (!isFlate(filter) || dict.entries.has('DecodeParms')) return undefined;
  try {
    return { inside: inflateSync(data.subarray(start, end)) };
  } catch {
    return undefined;
  }
}

const integerOf = (value) => (value?.kind === 'word' && /^\d+$/.test(value.word) ? Number(value.word) : null);

function cleanPdf(buffer) {
  const data = Buffer.from(buffer);
  const main = parsePdf(data, { withStreams: true });
  // The object streams, with the number of each object in them.
  const packs = [];
  for (const stream of main.streams) {
    if (nameOf(stream.dict.entries.get('Type')) !== 'ObjStm') continue;
    const read = streamData(data, stream);
    const count = integerOf(stream.dict.entries.get('N'));
    const first = integerOf(stream.dict.entries.get('First'));
    if (!read || count === null || first === null) return null;
    const source = read.inside ?? data;
    const base = read.inside ? 0 : stream.start;
    const to = read.inside ? read.inside.length : stream.end;
    const head = source.toString('latin1', base, base + first).trim().split(/\s+/).filter(Boolean).map(Number);
    const parsed = parsePdf(source, { from: base + first, to });
    if (head.length !== 2 * count || parsed.values.length !== count) return null;
    const objects = parsed.values.map((value, i) => ({ number: head[2 * i], value }));
    packs.push({ compressed: Boolean(read.inside), source, dicts: parsed.dicts, objects });
  }
  // The document information dictionaries: every /Info of every revision.
  const info = new Set();
  const allDicts = [...main.dicts, ...packs.flatMap((pack) => pack.dicts)];
  const allObjects = [...main.objects, ...packs.flatMap((pack) => pack.objects)];
  for (const dict of allDicts) {
    const value = dict.entries.get('Info');
    if (value === undefined) continue;
    if (value.kind === 'dict') info.add(value);
    else if (value.kind !== 'reference') return null;
    else {
      const found = allObjects.filter(({ number }) => number === value.number);
      if (!found.length || found.some((object) => object.value.kind !== 'dict')) return null; // not found for sure
      for (const object of found) info.add(object.value);
    }
  }
  for (const dict of allDicts) if (dict.entries.has('Encrypt')) return null; // the strings are not readable
  for (const dict of main.dicts) {
    for (const value of fieldsOf(dict, info)) {
      if (value.kind !== 'string') return null; // e.g. a reference, maybe to a compressed object
      blankString(data, value);
    }
  }
  // Compressed: refused when a field is not blank; stored as it is: blanked like the rest.
  for (const pack of packs) {
    for (const dict of pack.dicts) {
      for (const value of fieldsOf(dict, info)) {
        if (value.kind !== 'string') return null;
        if (pack.compressed && !isBlank(pack.source, value)) return null;
        if (!pack.compressed) blankString(data, value);
      }
    }
  }
  for (const stream of main.streams) {
    const isMetadata = nameOf(stream.dict.entries.get('Type')) === 'Metadata' || nameOf(stream.dict.entries.get('Subtype')) === 'XML';
    if (!isMetadata) continue;
    const read = streamData(data, stream);
    if (!read) return null; // a filter not read here
    const xml = read.inside ?? data.subarray(stream.start, stream.end);
    const ranges = xmpAuthorRanges(xml);
    if (!ranges) return null;
    if (read.inside) {
      if (ranges.some(([from, to]) => /\S/.test(xml.toString('latin1', from, to)))) return null;
    } else {
      for (const [from, to] of ranges) blankText(data, stream.start + from, stream.start + to);
    }
  }
  return data;
}

const nameOf = (value) => (value?.kind === 'name' ? value.name : null);
const isFlate = (filter) => nameOf(filter) === 'FlateDecode'
  || (filter.kind === 'array' && filter.items.length === 1 && nameOf(filter.items[0]) === 'FlateDecode');

// Spaces in place of every byte that is not white space.
function blankText(data, from, to) {
  for (let i = from; i < to; i++) if (!isWhite(data[i])) data[i] = 0x20;
}

// A string's bytes become spaces: ( ) in a literal string, the digits 20 in a hex one.
function blankString(data, { start, end, hex }) {
  if (!hex) {
    data.fill(0x20, start, end);
    return;
  }
  for (let i = start; i < end; i++) data[i] = (i - start) % 2 ? 0x30 : 0x32;
}

// Whether a string holds only spaces (also as UTF-16), or nothing.
function isBlank(source, { start, end, hex }) {
  let bytes;
  if (hex) {
    const digits = source.toString('latin1', start, end).replace(/\s/g, '');
    bytes = Buffer.from(digits.length % 2 ? `${digits}0` : digits, 'hex');
  } else {
    bytes = Buffer.from(source.toString('latin1', start, end).replace(/\\(\d{1,3}|.)/gs, (all, c) => (/\d/.test(c) ? String.fromCharCode(parseInt(c, 8) & 0xff) : c)), 'latin1');
  }
  const text = bytes[0] === 0xfe && bytes[1] === 0xff ? bytes.subarray(2) : bytes;
  return text.every((byte) => byte === 0x20 || byte === 0x00);
}

const isWhite = (byte) => byte === 0x00 || byte === 0x09 || byte === 0x0a || byte === 0x0c || byte === 0x0d || byte === 0x20;
const DELIMITERS = new Set([...'()<>[]{}/%'].map((c) => c.charCodeAt(0)));
const isRegular = (byte) => !isWhite(byte) && !DELIMITERS.has(byte);

// A small reader of PDF syntax. Returns every dictionary found (with string
// values located by their content's start and end), the values at the top and
// the numbered objects, and, with withStreams, every stream with its dictionary
// and data. from/to: a part of the buffer only.
function parsePdf(buffer, { withStreams = false, from = 0, to = buffer.length } = {}) {
  const dicts = [];
  const streams = [];
  let at = from;

  const skipSpace = () => {
    for (;;) {
      while (at < to && isWhite(buffer[at])) at++;
      if (buffer[at] !== 0x25 || at >= to) return; // %: a comment, to the end of the line
      while (at < to && buffer[at] !== 0x0a && buffer[at] !== 0x0d) at++;
    }
  };

  const readLiteral = () => {
    const start = ++at;
    let depth = 1;
    for (; at < to; at++) {
      const byte = buffer[at];
      if (byte === 0x5c) at++; // backslash: the next byte is escaped
      else if (byte === 0x28) depth++;
      else if (byte === 0x29 && --depth === 0) return { kind: 'string', start, end: at++, hex: false };
    }
    throw new Malformed();
  };

  const readHex = () => {
    const start = ++at;
    while (at < to && buffer[at] !== 0x3e) {
      check(isWhite(buffer[at]) || /[0-9a-f]/i.test(String.fromCharCode(buffer[at])));
      at++;
    }
    check(at < to);
    return { kind: 'string', start, end: at++, hex: true };
  };

  const readName = () => {
    const start = ++at;
    while (at < to && isRegular(buffer[at])) at++;
    const raw = buffer.toString('latin1', start, at);
    return { kind: 'name', name: raw.replace(/#([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))) };
  };

  // One value, or a keyword ({ kind: 'word' }); null at the end.
  const readValue = () => {
    skipSpace();
    if (at >= to) return null;
    const byte = buffer[at];
    if (byte === 0x28) return readLiteral();
    if (byte === 0x2f) return readName();
    if (byte === 0x3c && buffer[at + 1] === 0x3c) return readDict();
    if (byte === 0x3c) return readHex();
    if (byte === 0x5b) return readArray();
    if (byte === 0x5d || byte === 0x3e || byte === 0x29 || byte === 0x7b || byte === 0x7d) {
      at += byte === 0x3e && buffer[at + 1] === 0x3e ? 2 : 1;
      return { kind: 'word', word: String.fromCharCode(byte) };
    }
    const start = at;
    while (at < to && isRegular(buffer[at])) at++;
    return { kind: 'word', word: buffer.toString('latin1', start, at) };
  };

  // A value inside a dictionary or array: a number followed by "0 R" is a reference.
  const readItem = () => {
    const value = readValue();
    check(value !== null);
    if (value.kind === 'word' && /^\d+$/.test(value.word)) {
      const back = at;
      const generation = readValue();
      const r = generation?.kind === 'word' && /^\d+$/.test(generation.word) ? readValue() : null;
      if (r?.kind === 'word' && r.word === 'R') return { kind: 'reference', number: Number(value.word) };
      at = back;
    }
    return value;
  };

  const readArray = () => {
    at++;
    const items = [];
    for (;;) {
      skipSpace();
      check(at < to);
      if (buffer[at] === 0x5d) {
        at++;
        return { kind: 'array', items };
      }
      items.push(readItem());
    }
  };

  function readDict() {
    at += 2;
    const pairs = [];
    for (;;) {
      skipSpace();
      check(at < to);
      if (buffer[at] === 0x3e && buffer[at + 1] === 0x3e) {
        at += 2;
        const dict = { kind: 'dict', pairs, entries: new Map(pairs) }; // entries: the last value of each key
        dicts.push(dict);
        return dict;
      }
      const key = readValue();
      check(key?.kind === 'name');
      pairs.push([key.name, readItem()]);
    }
  }

  // values: every value at the top, in order (an object stream's objects);
  // objects: the value after each "<number> <generation> obj".
  const values = [];
  const objects = [];
  let last = null;
  let before = null; // the value before last
  let number = null; // of the object whose value comes next
  for (;;) {
    const value = readValue();
    if (value === null) break;
    if (value.kind === 'word' && value.word === 'obj' && integerOf(before) !== null && integerOf(last) !== null) {
      number = integerOf(before);
      before = last;
      last = value;
      continue;
    }
    if (number !== null && !(value.kind === 'word' && ['endobj', 'stream'].includes(value.word))) objects.push({ number, value });
    number = null;
    values.push(value);
    if (withStreams && value.kind === 'word' && value.word === 'stream') {
      check(last?.kind === 'dict');
      if (buffer[at] === 0x0d) at++;
      check(buffer[at] === 0x0a);
      const start = ++at;
      const length = last.entries.get('Length');
      const known = length?.kind === 'word' && /^\d+$/.test(length.word) ? start + Number(length.word) : -1;
      const endstream = Buffer.from('endstream', 'latin1');
      let end;
      if (known >= start && known <= to && /^\s*endstream/.test(buffer.toString('latin1', known, Math.min(to, known + 12)))) {
        end = known;
      } else { // a Length elsewhere in the file, or a wrong one
        end = buffer.indexOf(endstream, start);
        check(end !== -1 && end < to);
      }
      streams.push({ dict: last, start, end });
      at = buffer.indexOf(endstream, end) + endstream.length;
      before = null;
      last = null;
      continue;
    }
    before = last;
    last = value;
  }
  return { dicts, streams, values, objects };
}

// ---- XMP: where the author fields' text is, as [from, to] ranges of the
// packet, or null when the packet cannot be read for sure.

// The XMP copies of the fields blanked in the PDF: creator, title, subject
// (dc:description) and keywords (dc:subject, pdf:Keywords).
const XMP_AUTHOR_FIELDS = {
  'http://purl.org/dc/elements/1.1/': ['creator', 'title', 'description', 'subject'],
  'http://ns.adobe.com/xap/1.0/': ['CreatorTool'],
  'http://ns.adobe.com/pdf/1.3/': ['Author', 'Keywords'],
};

function xmpAuthorRanges(bytes) {
  // UTF-16 or UTF-32 XMP: the names below would not be found in it.
  if (bytes.includes(0) || startsWith(bytes, '\xfe\xff') || startsWith(bytes, '\xff\xfe')) return null;
  const xml = bytes.toString('latin1');
  const names = [];
  for (const [, prefix, , uri] of xml.matchAll(/\sxmlns(?::([\w.-]+))?\s*=\s*(["'])(.*?)\2/g)) {
    const locals = XMP_AUTHOR_FIELDS[uri];
    if (!locals) continue;
    if (prefix === undefined) return null; // a default namespace: names without a prefix
    names.push(...locals.map((local) => `${prefix}:${local}`));
  }
  const ranges = [];
  const escape = (text) => text.replace(/[.-]/g, '\\$&');
  for (const name of names) {
    // As an attribute: name="…"
    for (const match of xml.matchAll(new RegExp(`\\s${escape(name)}\\s*=\\s*(["'])`, 'g'))) {
      const from = match.index + match[0].length;
      const to = xml.indexOf(match[1], from);
      if (to === -1) return null;
      ranges.push([from, to]);
    }
    // As an element: the text between <name …> and </name>, not its markup.
    for (const match of xml.matchAll(new RegExp(`<${escape(name)}(?=[\\s/>])[^>]*>`, 'g'))) {
      if (match[0].endsWith('/>')) continue;
      const from = match.index + match[0].length;
      const close = xml.slice(from).search(new RegExp(`</${escape(name)}\\s*>`));
      if (close === -1) return null;
      const inside = xml.slice(from, from + close);
      if (inside.includes('<![CDATA[') || inside.includes('<!--')) return null;
      // The text before the first tag and after each one; the tags are markup.
      for (const text of inside.matchAll(/(?:^|>)([^<]*)/g)) {
        const textFrom = from + text.index + text[0].length - text[1].length;
        ranges.push([textFrom, textFrom + text[1].length]);
      }
    }
  }
  return ranges;
}
