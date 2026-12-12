// Builds a post from the tree of allowed elements the server sends (D-015,
// src/markdown.js): createElement and text only, never HTML. A type that is not
// here makes nothing.

function element(tag, node, props = {}) {
  const el = Object.assign(document.createElement(tag), props);
  if (node.children) el.append(...buildMarkdown(node.children));
  return el;
}

const BUILD = new Map(Object.entries({
  text: (node) => node.value,
  paragraph: (node) => element('p', node),
  emphasis: (node) => element('em', node),
  strong: (node) => element('strong', node),
  blockquote: (node) => element('blockquote', node),
  listItem: (node) => element('li', node),
  break: (node) => element('br', node),
  thematicBreak: (node) => element('hr', node),
  link: (node) => element('a', node, { href: node.url }),
  // The page already has its h1 and h2.
  heading: (node) => element(`h${Math.min(node.depth + 2, 6)}`, node),
  list: (node) => (node.ordered ? element('ol', node, { start: node.start ?? 1 }) : element('ul', node)),
  inlineCode: (node) => codeElement(node),
  // tabIndex: a long line scrolls with the keyboard too.
  code: (node) => {
    const pre = element('pre', {}, { tabIndex: 0 });
    pre.append(codeElement(node));
    return pre;
  },
}));

function codeElement(node) {
  const code = element('code', {});
  code.append(node.value);
  return code;
}

// The elements and strings to append for a list of nodes.
export function buildMarkdown(nodes) {
  return nodes.filter((node) => BUILD.has(node.type)).map((node) => BUILD.get(node.type)(node));
}
