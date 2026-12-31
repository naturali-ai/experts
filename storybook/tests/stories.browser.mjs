// Opens the built Storybook in a browser: every story draws something, and the
// app of the App stories does what only a real layout or bundle can show.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { chromium } from 'playwright';

const PORT = 3457;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const EMAIL = 'ana@example.com';
const FAILED = 'This content could not be shown.';
const BUILD = new URL('../storybook-static/', import.meta.url);

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

const { entries } = JSON.parse(await readFile(new URL('index.json', BUILD), 'utf8'));
const stories = Object.values(entries).filter((entry) => entry.type === 'story');

let server;
let browser;

before(async () => {
  server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, ORIGIN);
    try {
      const file = await readFile(new URL(`.${pathname}`, BUILD));
      response.writeHead(200, {
        'Content-Type': TYPES[extname(pathname)] ?? 'application/octet-stream',
      });
      response.end(file);
    } catch {
      response.writeHead(404).end();
    }
  });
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

const newPage = async () => {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  const opened = await context.newPage();
  opened.setDefaultTimeout(10_000);
  return opened;
};

const open = (on, id) => on.goto(`${ORIGIN}/iframe.html?viewMode=story&id=${id}`);

describe('every story draws', { concurrency: 4 }, () => {
  for (const { id, title, name } of stories) {
    test(`${title}: ${name}`, async () => {
      const own = await newPage();
      const errors = [];
      own.on('pageerror', (error) => errors.push(error.message));
      try {
        await open(own, id);
        await own.locator('body.sb-show-main, body.sb-show-errordisplay').waitFor({ state: 'attached' });
        assert.equal(await own.locator('body.sb-show-errordisplay').count(), 0);
        // A part with nothing to show renders nothing: its story lacks an answer.
        await own.waitForFunction(() => {
          const root = document.querySelector('#storybook-root');
          return root.innerText.trim() !== '' || root.querySelector('button') !== null;
        });
        assert.deepEqual(errors, []);
      } finally {
        await own.context().close();
      }
    });
  }
});

describe('the app', () => {
  let page;

  beforeEach(async () => {
    page = await newPage();
  });

  afterEach(() => page.context().close());

  const composer = () => page.getByRole('textbox', { name: 'Message' });

  const chip = (name) => page.locator('a.experts-view-link', { hasText: name });

  const talk = async () => {
    await composer().fill('Hello');
    await composer().press('Enter');
    await page.getByText('This answer comes from the story').waitFor();
  };

  test('a screen renders with its styles, its state and the person', async () => {
    await open(page, 'app-expertsapp--with-screens');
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
    await open(page, 'app-expertsapp--broken-screen');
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
    await open(page, 'app-expertsapp--links-to-screens');
    await chip('Broken screen').click();
    const panel = page.getByRole('complementary', { name: 'Broken screen' });
    await panel.getByText(FAILED).waitFor();
    await composer().fill('Still here');
    assert.equal(await composer().inputValue(), 'Still here');

    await chip('Note').click();
    await page.getByRole('complementary', { name: 'Note' }).getByText(`For ${EMAIL}`).waitFor();
  });

  test('a long conversation scrolls inside the message area alone', async () => {
    await open(page, 'app-expertsapp--long-conversation');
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
    await open(page, 'app-expertsapp--conversation');
    const inHeader = page.locator('.experts-chat__new');
    await inHeader.waitFor({ state: 'attached' });
    await page.locator('.experts-shell__left').getByRole('button', { name: 'New conversation' }).waitFor();
    assert.equal(await inHeader.isVisible(), false);

    await page.setViewportSize({ width: 600, height: 800 });
    await inHeader.click();
    await page.getByText('Ask anything to start.').waitFor();
  });
});
