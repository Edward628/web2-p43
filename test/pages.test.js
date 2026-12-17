// The pages in public/ (DS-p43-*): served with a strict CSP,
// no inline code anywhere, no HTML injection from scripts, and the tokens of
// DESIGN.md copied into tokens.css unchanged.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { migrate, startApp, request } from './helpers.js';

const PUBLIC = new URL('../public/', import.meta.url);

async function filesIn(dir, ext) {
  const names = await readdir(new URL(dir, PUBLIC));
  return names.filter((n) => n.endsWith(ext)).map((n) => new URL(`${dir}${n}`, PUBLIC));
}

let app;
before(async () => {
  await migrate('up');
  app = await startApp();
});
after(async () => {
  await app.stop();
});

for (const path of ['/', '/ask.html', '/course.html', '/join.html', '/login.html', '/question.html', '/queue.html', '/settings.html', '/stats.html', '/unanswered.html']) {
  test(`${path} is an HTML page with a CSP that allows no inline scripts or styles`, async () => {
    const res = await request(app.baseUrl, path);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/html/);
    const csp = res.headers.get('content-security-policy');
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /style-src 'self'(;|$)/);
    assert.doesNotMatch(csp, /unsafe-inline/);
  });
}

test('the pages are the ones of the screen registry', async () => {
  const names = (await filesIn('', '.html')).map((u) => u.pathname.split('/').pop()).sort();
  assert.deepEqual(names, ['ask.html', 'course.html', 'index.html', 'join.html', 'login.html', 'question.html', 'queue.html', 'settings.html', 'stats.html', 'unanswered.html']);
});

test('no page has an inline script, a <style>, a style attribute or an event-handler attribute', async () => {
  for (const file of await filesIn('', '.html')) {
    const html = await readFile(file, 'utf8');
    const name = file.pathname;
    for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) {
      assert.match(tag, /\ssrc="\/js\/[\w-]+\.js"/, `${name}: inline script ${tag}`);
    }
    // A body is anything but whitespace before the closing tag.
    assert.doesNotMatch(html, /<script\b[^>]*>\s*[^<\s]/i, `${name}: script with a body`);
    assert.doesNotMatch(html, /<style\b/i, `${name}: <style>`);
    assert.doesNotMatch(html, /\sstyle\s*=/i, `${name}: style attribute`);
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i, `${name}: event-handler attribute`);
    assert.doesNotMatch(html, /javascript:/i, `${name}: javascript: URL`);
  }
});

test('a page that asks for anonymity offers the three levels, with none chosen', async () => {
  const levels = ['anonymous_to_classmates', 'anonymous_to_professor', 'public'];
  for (const page of ['ask.html', 'question.html']) {
    const html = await readFile(new URL(page, PUBLIC), 'utf8');
    const radios = html.match(/<input\b[^>]*type="radio"[^>]*>/g) ?? [];
    assert.deepEqual(radios.map((tag) => tag.match(/value="(\w+)"/)[1]).sort(), levels, page);
    for (const tag of radios) assert.doesNotMatch(tag, /checked/, page);
  }
});

test('the comment form asks for the level in a list, with none chosen', async () => {
  const html = await readFile(new URL('question.html', PUBLIC), 'utf8');
  const select = html.match(/<select\b[\s\S]*?<\/select>/)?.[0] ?? '';
  assert.deepEqual([...select.matchAll(/<option value="(\w*)"/g)].map((m) => m[1]),
    ['', 'public', 'anonymous_to_classmates', 'anonymous_to_professor']);
  assert.doesNotMatch(select, /selected/);
});

test('the question page has the follow button, hidden until the page knows the viewer may follow (D-030)', async () => {
  const html = await readFile(new URL('question.html', PUBLIC), 'utf8');
  const button = html.match(/<button\b[^>]*id="follow"[^>]*>/)?.[0] ?? '';
  assert.match(button, /type="button"/);
  assert.match(button, /aria-pressed="false"/);
  assert.match(button, /\bhidden\b/);
  assert.match(html, /id="follow-help"[^>]*hidden[^>]*>Primești un email când cineva răspunde\. Nimeni nu vede cine urmărește\.</);
});

test('the course page has the announcements block, hidden until the page knows there is something to show (D-031)', async () => {
  const html = await readFile(new URL('course.html', PUBLIC), 'utf8');
  assert.match(html, /<section\b[^>]*id="announcements"[^>]*\bhidden\b/);
  assert.match(html, /<button\b[^>]*id="write-announcement"[^>]*\bhidden\b[^>]*>Scrie un anunț</);
  assert.match(html, /<label for="announcement-text">Anunțul<\/label>/);
  assert.match(html, />Îl văd toți membrii cursului, cu numele tău\. Poți folosi markdown\. Nu se trimite pe email\.</);
  assert.match(html, /<button class="button" type="submit">Publică anunțul<\/button>/);
  assert.match(html, /<strong>Ștergi anunțul\?<\/strong> Nu se poate anula\./);
});

test('tokens.css has the code font of DESIGN.md', async () => {
  const css = await readFile(new URL('css/tokens.css', PUBLIC), 'utf8');
  assert.ok(hasToken(css, 'font-mono', 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'));
  assert.ok(hasToken(css, 'text-code', '400 14px/20px var(--font-mono)'));
});

test('no page script writes HTML: no innerHTML, outerHTML, insertAdjacentHTML or document.write', async () => {
  const scripts = await filesIn('js/', '.js');
  assert.ok(scripts.length >= 2, 'expected public/js/login.js and public/js/home.js');
  for (const file of scripts) {
    const js = await readFile(file, 'utf8');
    assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, file.pathname);
  }
});

// Rows of a DESIGN.md token table: | name | value | ... |
function tableRows(markdown, heading) {
  const start = markdown.indexOf(heading);
  assert.ok(start >= 0, `DESIGN.md has no "${heading}"`);
  const rows = [];
  for (const line of markdown.slice(start).split('\n').slice(1)) {
    if (line.startsWith('#')) break;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length >= 2 && /^[a-z][a-z0-9-]*$/.test(cells[0])) rows.push(cells);
  }
  return rows;
}

function hasToken(css, name, value) {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`--${name}:\\s*${escaped}\\s*;`, 'i').test(css);
}

test('tokens.css has every color of DESIGN.md, light and dark, and the system dark theme', async () => {
  const design = await readFile(new URL('../docs/design/DESIGN.md', import.meta.url), 'utf8');
  const css = await readFile(new URL('css/tokens.css', PUBLIC), 'utf8');
  const split = css.indexOf('@media (prefers-color-scheme: dark)');
  assert.ok(split > 0, 'tokens.css has no prefers-color-scheme: dark block');
  const light = css.slice(0, split);
  const dark = css.slice(split);
  const colors = tableRows(design, '### Color');
  assert.ok(colors.length >= 11);
  for (const [name, lightValue, darkValue] of colors) {
    assert.ok(hasToken(light, name, lightValue), `light --${name}: ${lightValue}`);
    assert.ok(hasToken(dark, name, darkValue), `dark --${name}: ${darkValue}`);
  }
});

test('tokens.css has every spacing, radius and motion token of DESIGN.md', async () => {
  const design = await readFile(new URL('../docs/design/DESIGN.md', import.meta.url), 'utf8');
  const css = await readFile(new URL('css/tokens.css', PUBLIC), 'utf8');
  const rows = [...tableRows(design, '### Spacing'), ...tableRows(design, '### Radius, shadow, motion')]
    .filter(([name]) => name !== 'shadow-card');
  assert.ok(rows.length >= 11);
  for (const [name, value] of rows) {
    assert.ok(hasToken(css, name, value), `--${name}: ${value}`);
  }
});

test('the course page links to its office hours', async () => {
  const html = await readFile(new URL('course.html', PUBLIC), 'utf8');
  assert.match(html, /<a class="button-secondary" id="queue-link">Consultații<\/a>/);
  const script = await readFile(new URL('js/course.js', PUBLIC), 'utf8');
  assert.match(script, /queueUrl\(course\.id\)/);
});

test('the home page links to the email settings (DS-p43-settings)', async () => {
  const html = await readFile(new URL('index.html', PUBLIC), 'utf8');
  assert.match(html, /<a class="button-secondary" href="\/settings\.html">Notificări prin email<\/a>/);
});

test('the settings page: the answer switch, the three digest choices, one save button (D-028)', async () => {
  const html = await readFile(new URL('settings.html', PUBLIC), 'utf8');
  assert.match(html, /<input type="checkbox" id="notify-answers" name="notifyAnswers">/);
  const digests = [...html.matchAll(/<input type="radio" name="digest" value="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(digests, ['off', 'daily', 'weekly']);
  assert.doesNotMatch(html, /\schecked\b/, 'the choices come from the server');
  assert.equal(html.match(/type="submit"/g).length, 1);
  const script = await readFile(new URL('js/settings.js', PUBLIC), 'utf8');
  assert.match(script, /'\/api\/me\/notifications'/);
});
