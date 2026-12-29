// Opens `screens/app.tsx` in the production build of this app, in a browser.
// The handler's answers are the test's own, so it needs no naturali project.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import next from 'next';
import { chromium } from 'playwright';

const PORT = 3457;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const EMAIL = 'ana@example.com';
const FAILED = 'This content could not be shown.';

const session = {
  id: 'sess_1',
  name: 'Hello',
  status: 'open',
  created_at: '2026-01-05T10:00:00.000Z',
  last_activity_at: null,
};

const messages = [
  { id: 'msg_1', role: 'user', content: 'Hello' },
  { id: 'msg_2', role: 'assistant', content: `See ${ORIGIN}/notes/next and ${ORIGIN}/broken here` },
];

const frame = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

let server;
let browser;
let page;
let sent;

const answer = (route) => {
  const request = route.request();
  const path = new URL(request.url()).pathname.replace('/api/experts/', '');
  const call = `${request.method()} ${path}`;
  if (call === 'GET session') {
    return route.fulfill({ json: { actor: { id: 'actor_ana', email: EMAIL, name: null } } });
  }
  if (call === 'GET chat/sessions') {
    return route.fulfill({ json: { sessions: sent.length ? [session] : [], next_cursor: null } });
  }
  if (call === 'POST chat/sessions') return route.fulfill({ status: 201, json: { session } });
  if (call === 'GET chat/sessions/sess_1/messages') {
    return route.fulfill({ json: { session, messages: sent.length ? messages : [] } });
  }
  if (call === 'POST chat/sessions/sess_1/messages') {
    sent.push(request.postDataJSON().message);
    return route.fulfill({
      headers: { 'Content-Type': 'text/event-stream' },
      body: frame('text', { text: messages[1].content }) + frame('done', { status: 'completed' }),
    });
  }
  return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: call } } });
};

before(async () => {
  const app = next({ dir: fileURLToPath(new URL('..', import.meta.url)), port: PORT, dev: false });
  await app.prepare();
  server = createServer(app.getRequestHandler());
  await new Promise((resolve, reject) => {
    server.once('error', reject).listen(PORT, '127.0.0.1', resolve);
  });
  browser = await chromium.launch({ args: ['--no-proxy-server'] });
});

after(async () => {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
});

beforeEach(async () => {
  sent = [];
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.route('**/api/experts/**', answer);
});

afterEach(() => page.context().close());

const composer = () => page.getByRole('textbox', { name: 'Message' });

const chip = (name) => page.locator('a.experts-view-link', { hasText: name });

const talk = async () => {
  await composer().fill('Hello');
  await composer().press('Enter');
  await chip('Broken screen').waitFor();
  assert.deepEqual(sent, ['Hello']);
};

test('a screen renders with its styles, its state and the person', async () => {
  await page.goto(`${ORIGIN}/notes`);
  await page.getByRole('heading', { name: 'Notes' }).waitFor();
  await page.getByRole('link', { name: 'welcome' }).click();
  await page.waitForURL(`${ORIGIN}/notes/welcome`);
  await page.getByText(`For ${EMAIL}`).waitFor();
  const border = await page
    .getByRole('article')
    .evaluate((node) => getComputedStyle(node).borderLeftColor);
  assert.equal(border, 'rgb(0, 128, 96)');
  await page.getByRole('button', { name: 'Mark as read' }).click();
  await page.getByRole('button', { name: 'Read', exact: true }).waitFor();
});

test('a screen that throws leaves the chat in reach and working', async () => {
  await page.goto(`${ORIGIN}/broken`);
  await page.getByText(FAILED).waitFor();
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByText(FAILED).waitFor();
  await page.getByRole('heading', { name: 'Broken screen' }).waitFor();

  await page.getByRole('button', { name: 'New conversation' }).click();
  await page.getByText('Ask about your notes.').waitFor();
  assert.equal(await page.getByText(FAILED).count(), 0);
  await talk();
});

test('a panel that throws leaves the chat beside it working', async () => {
  await page.goto(ORIGIN);
  await talk();
  await chip('Broken screen').click();
  const panel = page.getByRole('complementary', { name: 'Broken screen' });
  await panel.getByText(FAILED).waitFor();
  await composer().fill('Still here');
  assert.equal(await composer().inputValue(), 'Still here');

  await chip('Note').click();
  await page.getByRole('complementary', { name: 'Note' }).getByText(`For ${EMAIL}`).waitFor();
});

test('a long conversation scrolls inside the message area alone', async () => {
  sent = ['Hello'];
  await page.route('**/api/experts/chat/sessions/sess_1/messages', (route) =>
    route.fulfill({
      json: {
        session,
        messages: Array.from({ length: 30 }, (_, index) => ({
          id: `msg_${index}`,
          role: index % 2 ? 'assistant' : 'user',
          content: `Line ${index}\n\nAnother`,
        })),
      },
    }),
  );
  await page.goto(`${ORIGIN}/?session=sess_1`);
  await page.getByText('Line 29').waitFor();
  const { scrolls, stretched } = await page.locator('.experts-chat__scroll').evaluate((node) => {
    const taller = (element) => element.scrollHeight > element.clientHeight;
    const around = [];
    for (let at = node.parentElement; at; at = at.parentElement) {
      if (taller(at)) around.push(at.className || at.tagName);
    }
    return { scrolls: taller(node), stretched: around };
  });
  assert.equal(scrolls, true);
  assert.deepEqual(stretched, []);
});

test('the header offers a new conversation only where the sidebar is not in view', async () => {
  sent = ['Hello'];
  await page.goto(`${ORIGIN}/?session=sess_1`);
  const inHeader = page.locator('.experts-chat__new');
  await inHeader.waitFor({ state: 'attached' });
  await page.locator('.experts-shell__left').getByRole('button', { name: 'New conversation' }).waitFor();
  assert.equal(await inHeader.isVisible(), false);

  await page.setViewportSize({ width: 600, height: 800 });
  await inHeader.click();
  await page.getByText('Ask about your notes.').waitFor();
});
