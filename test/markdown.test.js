// src/markdown.js: markdown becomes a tree of allowed elements, never HTML (D-015).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

const render = async (source) => (await import('../src/markdown.js')).renderMarkdown(source);
const p = (...children) => ({ type: 'paragraph', children });
const t = (value) => ({ type: 'text', value });

function nodes(tree) {
  return tree.flatMap((node) => [node, ...nodes(node.children ?? [])]);
}

test('the usual elements', async () => {
  assert.deepEqual(await render('# Titlu\n\nUn *text* **tare** cu `cod`.'), [
    { type: 'heading', depth: 1, children: [t('Titlu')] },
    p(t('Un '), { type: 'emphasis', children: [t('text')] }, t(' '), { type: 'strong', children: [t('tare')] },
      t(' cu '), { type: 'inlineCode', value: 'cod' }, t('.')),
  ]);
  assert.deepEqual(await render('> citat\n\n---\n\na\\\nb'), [
    { type: 'blockquote', children: [p(t('citat'))] }, { type: 'thematicBreak' }, p(t('a'), { type: 'break' }, t('b')),
  ]);
  assert.deepEqual(await render('3. trei\n4. patru'), [{
    type: 'list', ordered: true, start: 3,
    children: [{ type: 'listItem', children: [p(t('trei'))] }, { type: 'listItem', children: [p(t('patru'))] }],
  }]);
  assert.equal((await render('- unu'))[0].ordered, false);
});

test('code keeps its text exactly, HTML included', async () => {
  const code = '<script>alert(1)</script>\n  if (a < b && c) {}';
  assert.deepEqual(await render(`\`\`\`js\n${code}\n\`\`\``), [{ type: 'code', value: code }]);
});

test('HTML is shown as plain text', async () => {
  assert.deepEqual(await render('<img src=x onerror=alert(1)>'), [p(t('<img src=x onerror=alert(1)>'))]);
  assert.deepEqual(await render('> <div>'), [{ type: 'blockquote', children: [p(t('<div>'))] }]);
  assert.deepEqual(await render('a <b onclick="x()">c</b>'), [p(t('a '), t('<b onclick="x()">'), t('c'), t('</b>'))]);
});

test('links work only with http, https and mailto', async () => {
  for (const url of ['https://example.test/a?b=1', 'http://example.test/', 'mailto:a@example.test']) {
    assert.deepEqual(await render(`[x](${url})`), [p({ type: 'link', url, children: [t('x')] })], url);
  }
  const bad = [
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java&#x73;cript:alert(1)', 'java&#10;script:alert(1)', '&#1;javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>', 'vbscript:x', 'file:///etc/passwd', 'blob:https://example.test/1', '//example.test', '/login.html', '#x',
  ];
  for (const url of bad) {
    for (const source of [`[x](<${url}>)`, `[x][r]\n\n[r]: <${url}>`, `![x](<${url}>)`]) {
      const tree = await render(source);
      assert.ok(!nodes(tree).some((n) => n.type === 'link' || 'url' in n), source);
      assert.ok(nodes(tree).some((n) => n.value?.includes('x')), `${source} lost its text`);
    }
  }
});

test('an image becomes a link, so reading a post calls no other server', async () => {
  assert.deepEqual(await render('![o captură](https://example.test/p.png)'),
    [p({ type: 'link', url: 'https://example.test/p.png', children: [t('o captură')] })]);
  assert.deepEqual(await render('![](https://example.test/p.png)'),
    [p({ type: 'link', url: 'https://example.test/p.png', children: [t('https://example.test/p.png')] })]);
});

test('reference links are resolved', async () => {
  assert.deepEqual(await render('[x][R]\n\n[r]: https://example.test/'),
    [p({ type: 'link', url: 'https://example.test/', children: [t('x')] })]);
});

test('every node of any input has an allowed type and only the expected fields', async () => {
  const FIELDS = {
    paragraph: ['children'], heading: ['depth', 'children'], blockquote: ['children'], list: ['ordered', 'start', 'children'],
    listItem: ['children'], thematicBreak: [], code: ['value'], text: ['value'], emphasis: ['children'], strong: ['children'],
    inlineCode: ['value'], break: [], link: ['url', 'children'],
  };
  const source = '# a\n\n> b\n\n- c\n\n1. d\n\n---\n\n```x y\ne\n```\n\n*f* **g** `h` [i](http://j) ![k](http://l) [m][n] <o>\n\n<div>\n\n[n]: http://q "r"\n';
  for (const node of nodes(await render(source))) {
    assert.ok(Object.hasOwn(FIELDS, node.type), node.type);
    assert.deepEqual(Object.keys(node).sort(), ['type', ...FIELDS[node.type]].sort(), node.type);
  }
});

test('hostile nesting neither crashes nor loses text', async () => {
  for (const unit of ['>', '> - ', '- ', '[', '*a ', '***a', '*a_b*', '[a](', '![', '`a``b', '<a ', '&#']) {
    const source = `${unit.repeat(10_000 / unit.length)}`;
    const started = performance.now();
    const tree = await render(source);
    for (const list of nodes(tree).filter((n) => n.type === 'list')) {
      assert.ok(list.children.every((n) => n.type === 'listItem'), `${unit}: a list holds only items`);
    }
    const json = JSON.stringify(tree);
    assert.ok(json.length < 1_000_000, unit);
    assert.ok(performance.now() - started < 2000, `${unit} took too long`);
  }
  // Here the depth limit falls exactly on a list item.
  const cut = nodes(await render(`>${'> - '.repeat(100)}capat`)).filter((n) => n.type === 'list').at(-1);
  assert.deepEqual(cut.children.map((n) => n.type), ['listItem']);
  assert.match(JSON.stringify(cut), /capat/);
  const deep = JSON.stringify(await render(`${'>'.repeat(5000)} capat`));
  assert.match(deep, /capat/);
});
