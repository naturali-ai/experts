// Drives the app in a browser through the customer's site. Needs Playwright.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = fileURLToPath(new URL('../.poc/', import.meta.url));
const site = process.env.SITE_URL ?? 'http://localhost:4200';
const { email, code } = JSON.parse(await readFile(`${dir}person.json`, 'utf8'));

const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
const passed = (name, detail = '') => console.info(`ok  ${name}${detail ? `: ${detail}` : ''}`);

try {
  await page.goto(`${site}/app/note`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('button[type=submit]').click();
  await page.locator('input[autocomplete=one-time-code]').first().fill(code);
  await page.locator('button[type=submit]').click();
  const actor = page.getByTestId('actor');
  await actor.waitFor({ timeout: 20_000 });
  const actorId = await actor.textContent();
  assert.equal(page.url(), `${site}/app/note`);
  passed('signs in and lands on the app\'s own view', actorId);

  const [cookie] = await page.context().cookies();
  assert.equal(cookie.domain, new URL(site).hostname);
  assert.equal(cookie.httpOnly, true);
  passed('the cookie is the site\'s, httpOnly');

  await page.getByRole('button', { name: 'Call the tool' }).click();
  await page.getByTestId('answer').waitFor({ timeout: 20_000 });
  assert.equal((await page.getByTestId('answer').textContent())?.trim(), `Hello, Ada (${actorId})`);
  passed('a view calls a tool as the person');

  const post = (path, body) =>
    page.evaluate(
      async ([to, sent]) => {
        const response = await fetch(to, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(sent),
        });
        return { status: response.status, body: await response.json() };
      },
      [path, body],
    );
  const forged = await post('/app/api/tools/greet', {
    input: { name: 'Eve', actor_id: 'actor_forged' },
    actor_id: 'actor_forged',
    tool_context: { actor_id: 'actor_forged' },
  });
  assert.equal(forged.status, 200);
  assert.equal(forged.body.actor_id, actorId);
  passed('a forged actor is ignored');
  assert.equal((await post('/app/api/tools/other', { input: {} })).status, 404);
  assert.equal((await post('/app/api/tools/greet', { input: { name: 7 } })).status, 400);
  passed('an unlisted tool is 404, a wrong input 400');

  const outside = await page.evaluate(() =>
    fetch('https://api.naturali.ai/v1/models').then(
      () => 'reached',
      () => 'blocked',
    ),
  );
  assert.equal(outside, 'blocked');
  passed('the page reaches no other origin');

  await page.goto(`${site}/app/broken`);
  await page.getByText('This page could not be shown.').waitFor();
  assert.ok(await page.locator('.experts-shell').first().isVisible());
  passed('a view that throws leaves the shell');

  await page.goto(`${site}/app`);
  const accent = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--experts-color-accent').trim(),
  );
  assert.equal(accent, '#0a7d5a');
  passed('the app\'s theme applies');

  const stream = await page.evaluate(async () => {
    const json = { 'Content-Type': 'application/json' };
    const opened = await fetch('/app/api/experts/chat/sessions', {
      method: 'POST',
      headers: json,
      body: '{}',
    }).then((response) => response.json());
    const start = performance.now();
    const response = await fetch(`/app/api/experts/chat/sessions/${opened.session.id}/messages`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ message: 'Write the numbers from 1 to 150 in words, one per line.' }),
    });
    const reader = response.body.getReader();
    const at = [];
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      at.push(Math.round(performance.now() - start));
      text += new TextDecoder().decode(value);
    }
    return { at, done: text.includes('event: done') };
  });
  assert.ok(stream.done);
  assert.ok(stream.at.length > 3, `arrived in ${stream.at.length} pieces`);
  passed(
    'the answer streams through the rewrite',
    `${stream.at.length} pieces, first ${stream.at[0]} ms, last ${stream.at.at(-1)} ms`,
  );
} catch (error) {
  await page.screenshot({ path: `${dir}failure.png` });
  console.error(`At ${page.url()}\n${(await page.locator('body').innerText()).slice(0, 800)}`);
  throw error;
} finally {
  if (errors.length) console.info(`Browser errors:\n${errors.join('\n').slice(0, 2500)}`);
  await browser.close();
}
