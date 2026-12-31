// Opens the built Storybook in a browser: every story draws something, and the
// app of the App stories does what only a real layout or bundle can show.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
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

const PACKAGE_STYLES = new URL('../../packages/experts-ui/styles.css', import.meta.url);
const THEMES = new URL('../src/themes/', import.meta.url);
const themes = (await readdir(THEMES))
  .filter((file) => file.endsWith('.css'))
  .map((file) => file.replace('.css', ''));

const colorsOf = (css) =>
  Object.fromEntries(
    [...css.matchAll(/(--experts-color-[a-z-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]),
  );

/** WCAG's contrast of two `#rrggbb` colors. */
const contrast = (...colors) => {
  const [low, high] = colors
    .map((color) => {
      const [r, g, b] = color
        .match(/[0-9a-f]{2}/gi)
        .map((part) => parseInt(part, 16) / 255)
        .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    })
    .sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
};

// What a person reads, on what it is drawn over.
const READ = [
  ...['text', 'muted', 'signal', 'error'].flatMap((name) => [
    [name, 'background'],
    [name, 'surface'],
  ]),
  ['accent-text', 'accent'],
  ['user-bubble-text', 'user-bubble'],
  ['inverse-text', 'inverse'],
];

describe('every theme', () => {
  for (const theme of themes) {
    test(`${theme} sets every color, and what is read has contrast`, async () => {
      const defaults = await readFile(PACKAGE_STYLES, 'utf8');
      const root = colorsOf(defaults.slice(defaults.indexOf(':root {'), defaults.indexOf('\n}')));
      const own = colorsOf(await readFile(new URL(`${theme}.css`, THEMES), 'utf8'));
      const missing = Object.keys(root).filter((name) => !(name in own));
      assert.deepEqual(missing, []);
      const faint = READ.map(([over, under]) => ({
        over,
        under,
        ratio: contrast(own[`--experts-color-${over}`], own[`--experts-color-${under}`]),
      })).filter(({ ratio }) => ratio < 4.5);
      assert.deepEqual(faint, []);
    });

    test(`${theme} paints the page and the app when chosen`, async () => {
      const own = colorsOf(await readFile(new URL(`${theme}.css`, THEMES), 'utf8'));
      const page = await newPage();
      try {
        await open(page, `app-expertsapp--conversation&globals=theme:${theme}`);
        await page.locator('.experts-shell').waitFor();
        const painted = await page.evaluate(() =>
          [document.body, document.querySelector('.experts-shell')].map((node) => {
            const [r, g, b] = getComputedStyle(node).backgroundColor.match(/\d+/g).map(Number);
            return `#${[r, g, b].map((part) => part.toString(16).padStart(2, '0')).join('')}`;
          }),
        );
        const ground = own['--experts-color-background'];
        assert.deepEqual(painted, [ground, ground]);
      } finally {
        await page.context().close();
      }
    });
  }
});

describe('a theme of the person', () => {
  const EDITOR = 'your-theme--paste-or-upload';
  let page;

  beforeEach(async () => {
    page = await newPage();
  });

  afterEach(() => page.context().close());

  const accent = (selector) =>
    page
      .locator(selector)
      .first()
      .evaluate((node) => getComputedStyle(node).getPropertyValue('--experts-color-accent').trim());

  test('pasted, it paints the preview, says what it read and lasts in every story', async () => {
    await open(page, EDITOR);
    await page.evaluate(() => window.localStorage.setItem('of-the-site', 'kept'));
    await page.getByRole('textbox', { name: 'CSS' }).fill(`
      :root { --brand: rgb(1, 2, 3); --experts-color-accent: var(--brand); --experts-nope: 1px; }
      .dark { --experts-color-accent: rgb(9, 9, 9); }
      body { display: none; }
    `);
    await page.getByText('1 variable applied').waitFor();
    await page.getByText('Not in the package: --experts-nope.').waitFor();
    assert.equal(await accent('[data-theme="custom"]'), 'rgb(1, 2, 3)');
    // The editor keeps the default, and no other rule of the file is used.
    assert.notEqual(await accent('textarea'), 'rgb(1, 2, 3)');

    await open(page, 'app-expertsapp--conversation&globals=theme:custom');
    await page.locator('.experts-shell').waitFor();
    assert.equal(await accent('.experts-shell'), 'rgb(1, 2, 3)');
    assert.equal(await page.evaluate(() => window.localStorage.getItem('of-the-site')), 'kept');
  });

  test('the prompt carries the brand and every variable; the answer is pasted whole', async () => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, EDITOR);
    await page.getByRole('textbox', { name: 'Your brand' }).fill('acme.com, dark');
    await page.getByRole('button', { name: 'Copy prompt' }).click();
    await page.getByRole('button', { name: 'Copied' }).waitFor();
    const prompt = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(prompt, /acme\.com, dark/);
    const variables = new Set((await readFile(PACKAGE_STYLES, 'utf8')).match(/--experts-[a-z-]*[a-z]\b/g));
    assert.deepEqual([...variables].filter((name) => !name.endsWith('-') && !prompt.includes(name)), []);

    await page
      .getByRole('textbox', { name: 'CSS' })
      .fill('Here it is:\n```css\n:root {\n  --experts-color-accent: rgb(7, 8, 9);\n}\n```\nWarm.');
    await page.getByText('1 variable applied').waitFor();
    assert.equal(await accent('[data-theme="custom"]'), 'rgb(7, 8, 9)');
  });

  test('uploaded, it is read from the file; without variables, it says so', async () => {
    await open(page, EDITOR);
    const upload = (css) =>
      page
        .locator('input[type=file]')
        .setInputFiles({ name: 'theme.css', mimeType: 'text/css', buffer: Buffer.from(css) });
    await upload(':root { --experts-color-accent: rgb(4, 5, 6); }');
    await page.getByText('1 variable applied').waitFor();
    assert.equal(await accent('[data-theme="custom"]'), 'rgb(4, 5, 6)');
    await upload('p { color: red; }');
    await page.getByText('No variable of the package here.').waitFor();
  });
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
