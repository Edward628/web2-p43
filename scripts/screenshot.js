// Screenshots of the pages (DESIGN.md → Procedure, step 5): DS-p43-login,
// DS-p43-join and DS-p43-home, light and dark, at 360px and 1440px.
//
//   npm run screenshot                     default states → docs/design/screens/
//   npm run screenshot -- --all-states DIR every state → DIR (not committed)
//
// The app is started in this process (needs DATABASE_URL and SESSION_SECRET,
// read from .env); the API answers are stubbed in the browser, so every state
// (401, 429, server unreachable, loading, long text) can be reproduced.
// First time: npx playwright install chromium (and its system libraries).
import { mkdir } from 'node:fs/promises';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';

const SCREENS_DIR = 'docs/design/screens';
const WIDTHS = [360, 1440];
const HEIGHT = 800;
const THEMES = ['light', 'dark'];
const LONG_EMAIL = 'alexandra-maria.constantinescu-popovici.student.anul3@ulbsibiu.ro';
const LONG_NAME = 'Alexandra-Maria Constantinescu-Popovici Wolfeschlegelsteinhausenbergerdorff';

const json = (status, body) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const me = (displayName, role) => json(200, { user: { id: 1, email: 'a@example.test', displayName, role } });
const courses = (...list) => json(200, { courses: list.map(([name, role], i) => ({ id: i + 1, name, role })) });
const PILOT = ['Ingineria sistemelor de programare', 'student'];
const LONG_COURSE = 'Metode și instrumente pentru proiectarea, verificarea și întreținerea sistemelor informatice de dimensiuni mari';
const never = () => new Promise(() => {});

async function submitLogin(page, email = 'ana.popescu@ulbsibiu.ro') {
  await page.fill('#email', email);
  await page.fill('#password', 'parola-exemplu');
  await page.click('#submit');
}

async function submitJoin(page, { name = 'Ana Popescu', password = 'parola-exemplu' } = {}) {
  await page.fill('#name', name);
  await page.fill('#email', 'ana.popescu@example.test');
  await page.fill('#password', password);
  await page.click('#submit');
}

// Each state: the API stubs, then what to do on the page before the screenshot.
const SCREENS = {
  'DS-p43-login': {
    path: '/login.html',
    states: {
      default: {},
      focus: { act: (page) => page.keyboard.press('Tab') },
      'empty-field': {
        act: async (page) => {
          await page.fill('#email', 'ana.popescu@ulbsibiu.ro');
          await page.click('#submit');
        },
      },
      loading: { login: never, act: (page) => submitLogin(page) },
      'error-401': { login: () => json(401, { error: 'invalid_credentials' }), act: (page) => submitLogin(page) },
      'rate-limited-429': { login: () => json(429, { error: 'too_many_attempts' }), act: (page) => submitLogin(page) },
      'server-unreachable': { login: 'abort', act: (page) => submitLogin(page) },
      'long-text': { login: () => json(401, { error: 'invalid_credentials' }), act: (page) => submitLogin(page, LONG_EMAIL) },
    },
  },
  'DS-p43-join': {
    path: `/join.html#${'x'.repeat(43)}`, // looks like a token; the answers are stubbed
    states: {
      default: {},
      sending: { register: never, act: (page) => submitJoin(page) },
      'bad-link': { register: () => json(404, { error: 'invalid_invite' }), act: (page) => submitJoin(page) },
      'email-taken': { register: () => json(409, { error: 'email_taken' }), act: (page) => submitJoin(page) },
      'short-password': { act: (page) => submitJoin(page, { password: 'scurta' }) },
      unreachable: { register: 'abort', act: (page) => submitJoin(page) },
      'long-text': { register: 'abort', act: (page) => submitJoin(page, { name: LONG_NAME }) },
    },
  },
  'DS-p43-home': {
    path: '/',
    states: {
      default: { me: () => me('Ana Popescu', 'user') },
      'long-name': {
        me: () => me(LONG_NAME, 'user'),
        courses: () => courses([PILOT[0], 'professor'], [LONG_COURSE, 'student'], ['Curs de test', 'assistant']),
      },
      empty: { me: () => me('Ana Popescu', 'user'), courses: () => courses() },
      admin: { me: () => me('Admin de test', 'admin'), courses: () => courses() },
      loading: { me: never },
      'load-error': { me: () => json(500, { error: 'server_error' }) },
      'logout-error': {
        me: () => me('Ana Popescu', 'user'),
        logout: 'abort',
        act: (page) => page.click('#logout'),
      },
    },
  },
};

async function stub(page, path, answer) {
  if (!answer) return;
  await page.route(`**${path}`, async (route) => {
    if (answer === 'abort') return route.abort('connectionrefused');
    return route.fulfill(await answer());
  });
}

async function shoot(browser, baseUrl, id, screen, state, theme, width, file) {
  const page = await browser.newPage({ viewport: { width, height: HEIGHT }, colorScheme: theme, reducedMotion: 'reduce' });
  const s = screen.states[state];
  await stub(page, '/api/auth/login', s.login);
  await stub(page, '/api/me', s.me);
  await stub(page, '/api/auth/logout', s.logout);
  await stub(page, '/api/register', s.register);
  await stub(page, '/api/courses', s.courses ?? (() => courses(PILOT)));
  await page.goto(baseUrl + screen.path);
  if (s.act) await s.act(page);
  await page.waitForTimeout(150); // let the stubbed answer render
  await page.screenshot({ path: file, fullPage: true });
  await page.close();
  console.log(`${file}`);
}

async function main() {
  const i = process.argv.indexOf('--all-states');
  const allStatesDir = i >= 0 ? process.argv[i + 1] : null;
  if (i >= 0 && !allStatesDir) throw new Error('usage: npm run screenshot -- --all-states <dir>');

  const { app, close } = createApp(loadConfig(process.env));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    const outDir = allStatesDir ?? SCREENS_DIR;
    await mkdir(outDir, { recursive: true });
    for (const [id, screen] of Object.entries(SCREENS)) {
      const states = allStatesDir ? Object.keys(screen.states) : ['default'];
      for (const state of states) {
        for (const theme of THEMES) {
          for (const width of WIDTHS) {
            // Default state: <DS-id>.<theme>.png at 1440px, <DS-id>.<theme>.360.png at 360px.
            const file = allStatesDir
              ? `${outDir}/${id}.${state}.${theme}.${width}.png`
              : `${outDir}/${id}.${theme}${width === 360 ? '.360' : ''}.png`;
            await shoot(browser, baseUrl, id, screen, state, theme, width, file);
          }
        }
      }
    }
  } finally {
    await browser.close();
    server.closeAllConnections();
    server.close();
    await close();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
