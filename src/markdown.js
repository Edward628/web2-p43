// Markdown → a tree of allowed elements, which the page builds with
// createElement and textContent (D-015). There is no HTML at any point: raw
// HTML in a post becomes text.
import { fromMarkdown } from 'mdast-util-from-markdown';

// Deeper than this, the rest is shown as its markdown source. Without a limit,
// a post of 10,000 ">" overflows the stack.
const MAX_DEPTH = 20;
const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

const text = (value) => ({ type: 'text', value });

// The absolute URL if it is safe to link to, else null.
function safeUrl(url) {
  try {
    const parsed = new URL(url);
    return LINK_PROTOCOLS.has(parsed.protocol) ? parsed.href : null;
  } catch {
    return null; // relative or malformed
  }
}

// [label]: url lines, by label. The first one wins, as in CommonMark.
function findDefinitions(root) {
  const urls = new Map();
  const queue = [root];
  for (const node of queue) {
    if (node.type === 'definition' && !urls.has(node.identifier)) urls.set(node.identifier, node.url);
    for (const child of node.children ?? []) queue.push(child);
  }
  return urls;
}

// Between blocks, text (from an HTML block or the depth limit) gets a paragraph.
const inParagraphs = (nodes) => nodes.map((node) => (node.type === 'text' ? { type: 'paragraph', children: [node] } : node));

// A list holds only items, also where the depth limit turned one into text.
const inItems = (nodes) => nodes.map((node) => (
  node.type === 'listItem' ? node : { type: 'listItem', children: inParagraphs([node]) }
));

export function renderMarkdown(source) {
  const root = fromMarkdown(source);
  const definitions = findDefinitions(root);

  const convertAll = (nodes, depth, inLink) => nodes.flatMap((node) => convert(node, depth, inLink));

  // A link, or only its text when the URL is not safe or it is inside a link.
  const link = (url, children, inLink) => {
    const href = inLink ? null : safeUrl(url);
    return href ? [{ type: 'link', url: href, children }] : children;
  };

  function convert(node, depth, inLink) {
    if (depth > MAX_DEPTH) {
      return [text(source.slice(node.position.start.offset, node.position.end.offset))];
    }
    const children = (childrenInLink = inLink) => convertAll(node.children, depth + 1, childrenInLink);
    switch (node.type) {
      case 'blockquote':
      case 'listItem':
        return [{ type: node.type, children: inParagraphs(children()) }];
      case 'paragraph':
      case 'emphasis':
      case 'strong':
        return [{ type: node.type, children: children() }];
      case 'heading':
        return [{ type: 'heading', depth: node.depth, children: children() }];
      case 'list':
        return [{ type: 'list', ordered: node.ordered === true, start: node.start ?? null, children: inItems(children()) }];
      case 'text':
      case 'inlineCode':
      case 'code':
        return [{ type: node.type, value: node.value }];
      case 'break':
      case 'thematicBreak':
        return [{ type: node.type }];
      case 'link':
        return link(node.url, children(true), inLink);
      case 'linkReference':
        return link(definitions.get(node.identifier), children(true), inLink);
      // An image is never loaded: its server would learn who reads the post.
      case 'image':
        return link(node.url, [text(node.alt || node.url)], inLink);
      case 'imageReference': {
        const url = definitions.get(node.identifier);
        return link(url, [text(node.alt || url)], inLink);
      }
      case 'html':
        return [text(node.value)];
      default:
        return []; // a definition (already read); the parser has no other element
    }
  }

  return inParagraphs(convertAll(root.children, 0, false));
}
