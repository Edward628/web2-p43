// Quoting on DS-p43-question (D-032): an answer or a comment becomes markdown to
// paste into another question, answer or announcement. The quote is built from
// the post's text only and never has its author, whatever the level and whoever
// quotes: the readers of the other thread may not be allowed to see the name.
// test/page-scripts.test.js checks that the server's parser gives back the post.

// Text as markdown that reads back as the same text: punctuation markdown acts on
// is escaped everywhere, and what starts a block only at the start of a line.
function escapeLine(line) {
  const escaped = line.replace(/[\\`*_[\]<>&#~]/g, '\\$&');
  if (/^[-+=]/.test(escaped)) return `\\${escaped}`;
  return escaped.replace(/^(\d+)([.)])/, '$1\\$2');
}
const escapeText = (value) => value.split('\n').map(escapeLine).join('\n');

// The server gives only absolute http, https or mailto URLs, without spaces or
// angle brackets. Most are written as they are; one with parentheses, a
// backslash or something that reads as an entity (&copy;) is escaped.
const destination = (url) => (/[()\\]|&#?\w+;/.test(url) ? `<${url.replace(/[\\&]/g, '\\$&')}>` : url);

function inlineCode(value) {
  const longest = Math.max(0, ...(value.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const pad = /^`|`$/.test(value) || /^ [^]*[^ ][^]* $/.test(value) ? ' ' : '';
  return `${fence}${pad}${value}${pad}${fence}`;
}

const INLINE = {
  text: (node) => escapeText(node.value),
  emphasis: (node) => `*${inline(node.children)}*`,
  strong: (node) => `**${inline(node.children)}**`,
  inlineCode: (node) => inlineCode(node.value),
  break: () => '\\\n',
  link: (node) => `[${inline(node.children)}](${destination(node.url)})`,
};
function inline(nodes) {
  return nodes.map((node) => INLINE[node.type]?.(node) ?? '').join('');
}

// A list item: the marker on the first line, the others indented under it.
const prefixLines = (text, first, rest) => text.split('\n')
  .map((line, i) => (i === 0 ? first + line : line && rest + line))
  .join('\n');

function codeBlock(value) {
  const longest = Math.max(2, ...(value.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  return value === '' ? `${fence}\n${fence}` : `${fence}\n${value}\n${fence}`;
}

// Two lists one after the other stay two lists only with different markers.
function list(node, otherMarker) {
  const start = node.start ?? 1;
  return node.children.map((item, i) => {
    const marker = node.ordered ? `${start + i}${otherMarker ? ')' : '.'}` : (otherMarker ? '*' : '-');
    const content = blocks(item.children);
    return content === '' ? marker : prefixLines(content, `${marker} `, ' '.repeat(marker.length + 1));
  }).join('\n');
}

function blocks(nodes) {
  let previous = null;
  return nodes.map((node) => {
    const otherMarker = node.type === 'list' && previous?.type === 'list' && previous.ordered === node.ordered && !previous.otherMarker;
    previous = { type: node.type, ordered: node.ordered, otherMarker };
    switch (node.type) {
      case 'paragraph': return inline(node.children);
      case 'heading': return `${'#'.repeat(node.depth)} ${inline(node.children)}`.trimEnd();
      case 'code': return codeBlock(node.value);
      case 'blockquote': return quoteLines(blocks(node.children));
      case 'list': return list(node, otherMarker);
      case 'thematicBreak': return '***';
      default: return '';
    }
  }).filter((text) => text !== '').join('\n\n');
}

const quoteLines = (text) => text.split('\n').map((line) => (line === '' ? '>' : `> ${line}`)).join('\n');

const attribution = (label, title, url) => `— [${escapeText(`${label} „${title}”`)}](${destination(url)})`;

// answer: as the page has it (body = the tree, D-015). title: the question's.
// url: the absolute link to the answer.
export function quoteAnswer(answer, { title, url }) {
  return quoteLines(`${blocks(answer.body)}\n\n${attribution('Răspuns la', title, url)}`);
}

// A comment is plain text, shown with its line breaks; it links to its answer,
// as comments have no link of their own.
export function quoteComment(comment, { title, url }) {
  const paragraphs = comment.body.split('\n').map((line) => line.trim()).join('\n')
    .split(/\n{2,}/).filter(Boolean)
    .map((paragraph) => paragraph.split('\n').map(escapeLine).join('\\\n'));
  return quoteLines([...paragraphs, attribution('Comentariu la', title, url)].join('\n\n'));
}

const PASTE = 'Lipește-l într-o altă întrebare, într-un răspuns sau într-un anunț.';

// [title, text] of the note under the post. post.author is set when the viewer
// sees the name, which the quote still leaves out.
export function quoteNote(post, copied) {
  const noName = post.author ? 'Nu conține numele autorului, nici când tu îl vezi: nu-l adăuga tu.' : 'Nu conține numele autorului: nu-l adăuga tu.';
  return copied
    ? ['Citatul a fost copiat.', `${PASTE} ${noName}`]
    : ['Nu am putut copia automat.', `Selectează textul de mai jos și copiază-l. ${noName}`];
}
