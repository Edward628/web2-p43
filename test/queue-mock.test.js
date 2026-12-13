// The mock DS-p43-queue shows the order, the passes and the explanations that
// orderQueue (D-021) gives for the mock's entries, so the two cannot drift.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderMock } from '../scripts/queue-mock.js';

const MOCK = new URL('../docs/design/mocks/DS-p43-queue.html', import.meta.url);

test('the mock is what scripts/queue-mock.js generates from orderQueue', async () => {
  const html = await readFile(MOCK, 'utf8');
  assert.equal(renderMock(html), html, 'run: node scripts/queue-mock.js');
});

test('with Examen as the priority subject, Vlad is a priority entry and nobody passes him', async () => {
  const html = await readFile(MOCK, 'utf8');
  const list = html.split('<!-- generated:staff-rows -->')[1].split('<!-- /generated:staff-rows -->')[0];
  const names = [...list.matchAll(/<b>([^<]+)<\/b>/g)].map((m) => m[1]);
  assert.deepEqual(names, ['Vlad Stan', 'Ioana Radu', 'Andrei Pop', 'Mara Ilie']);
  assert.match(list.split('Ioana Radu')[0], /subiect prioritar/);
});
