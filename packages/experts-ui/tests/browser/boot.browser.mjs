// Opens `dist/browser` in a browser, from a server that hosts it as
// docs/guides/hosting.md says. The handler's answers are the test's own.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
// `require` also finds a Playwright installed for the machine, by NODE_PATH.
const { chromium } = require('playwright');

const PORT = 3458;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const EMAIL = 'ana@example.com';
// Closes the attribute, the element and the page's trust, if any of it is read as markup.
const MARKUP = '</div><script>window.injected = 1</script>';
const BRAND = `"A&B" &quot; ${MARKUP}`;

// The same files under two versions: what tells them apart is where they came from.
const VERSIONS = ['1.0.0', '2.0.0'];
const manifest = require('@naturali/experts-ui/browser/manifest.json');
const file = (name) => readFileSync(require.resolve(`@naturali/experts-ui/browser/${name}`));

const TYPES = { js: 'text/javascript', css: 'text/css', txt: 'text/plain; charset=utf-8' };

const SCREENS = `
import { useState } from 'react';
import { defineApp, useExperts } from '@naturali/experts-ui/react';
const Note = ({ params }) => {
  const [read, setRead] = useState(false);
  const { auth } = useExperts();
  return (
    <article className="note">
      Note {params.id}, for {auth.actor.email}
      <button type="button" onClick={() => setRead(true)}>{read ? 'Read' : 'Mark as read'}</button>
    </article>
  );
};
export default defineApp({
  views: [{ id: 'note', title: 'Note', path: '/notes/:id', page: Note }],
  messages: { en: { 'experts.shell.brand': 'Of the bundle', 'experts.shell.newSession': 'Begin' } },
});
`;

const bundles = {
  'throws.js': 'throw new Error("at load");',
  'syntax.js': 'export default {',
  'nothing.js': 'export const app = {};',
  'refused.js': 'export default { views: [{ id: "x", title: "X", path: "/data", page: () => null }] };',
};

const escapeAttribute = (value) =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

const pageOf = ({ version, screens }) => {
  const at = (name) => `/app/shared/${version}/${name}`;
  const importMap = JSON.stringify({
    imports: Object.fromEntries(
      Object.entries(manifest.imports).map(([specifier, name]) => [specifier, at(name)]),
    ),
  });
  const settings = JSON.stringify({
    basePath: '/app/api/experts',
    mount: '/app',
    paths: { chat: '/app', data: '/app/data', mcp: '/app/mcp' },
    initialLocale: 'en',
    // Quoted: a message has tags of its own.
    messages: { en: { 'experts.shell.brand': BRAND.replace(MARKUP, `'${MARKUP}'`) } },
    screens,
  });
  const hash = createHash('sha256').update(importMap).digest('base64');
  return {
    policy: [
      "default-src 'none'",
      `script-src 'self' 'sha256-${hash}'`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "worker-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
    html: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Notes</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="${at(manifest.styles)}">
<script type="importmap">${importMap}</script>
<script type="module" src="${at(manifest.boot)}"></script>
</head>
<body><div data-experts-app="${escapeAttribute(settings)}">Loading</div></body>
</html>`,
  };
};

const session = {
  id: 'sess_1',
  name: 'Hello',
  status: 'open',
  created_at: '2026-01-05T10:00:00.000Z',
  last_activity_at: null,
};

const frame = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

let sent;

const answer = (request) => {
  const path = request.url.replace('/app/api/experts/', '').split('?')[0];
  const call = `${request.method} ${path}`;
  if (call === 'GET session') return { actor: { id: 'actor_ana', email: EMAIL, name: null } };
  if (call === 'GET chat/sessions') return { sessions: [], next_cursor: null };
  if (call === 'POST chat/sessions') return { session };
  if (call === 'GET chat/sessions/sess_1/messages') {
    return {
      session,
      messages: sent
        ? [
            { id: 'msg_1', role: 'user', content: 'Hello' },
            { id: 'msg_2', role: 'assistant', content: 'In **bold**' },
          ]
        : [],
    };
  }
  if (call === 'POST chat/sessions/sess_1/messages') {
    sent = true;
    return frame('text', { text: 'In **bold**' }) + frame('done', { status: 'completed' });
  }
  return null;
};

const serve = (request, response) => {
  const url = new URL(request.url, ORIGIN);
  const send = (status, type, body, headers) =>
    response.writeHead(status, { 'Content-Type': type, ...headers }).end(body);
  if (url.pathname.startsWith('/app/api/experts/')) {
    const body = answer(request);
    if (typeof body === 'string') return send(200, 'text/event-stream', body);
    return send(body ? 200 : 404, 'application/json', JSON.stringify(body ?? {}));
  }
  const shared = /^\/app\/shared\/([^/]+)\/([^/]+)$/.exec(url.pathname);
  if (shared) {
    const [, version, name] = shared;
    if (!VERSIONS.includes(version) || !manifest.files.includes(name)) {
      return send(404, 'text/plain', '');
    }
    return send(200, TYPES[name.split('.').at(-1)], file(name), {
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
  }
  const screens = /^\/app\/screens\/([^/]+)$/.exec(url.pathname)?.[1];
  if (screens) {
    return bundles[screens]
      ? send(200, 'text/javascript', bundles[screens])
      : send(404, 'text/plain', '');
  }
  const { html, policy } = pageOf({
    version: url.searchParams.get('version') ?? VERSIONS[0],
    screens: url.searchParams.get('screens'),
  });
  return send(200, 'text/html', html, { 'Content-Security-Policy': policy });
};

let server;
let browser;
let page;
let errors;

before(async () => {
  const { outputFiles } = await build({
    stdin: { contents: SCREENS, loader: 'tsx' },
    bundle: true,
    format: 'esm',
    jsx: 'automatic',
    minify: true,
    write: false,
    external: Object.keys(manifest.imports),
  });
  bundles['app.js'] = outputFiles[0].text;
  server = createServer(serve);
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

const openPage = async () => {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 1280, height: 800 },
  });
  const opened = await context.newPage();
  opened.setDefaultTimeout(10_000);
  opened.on('console', (message) => {
    // A route `answer` does not know; the app goes on without what it serves.
    if (message.type() !== 'error' || /status of 404/.test(message.text())) return;
    errors.push(message.text());
  });
  opened.on('pageerror', (error) => errors.push(error.message));
  return opened;
};

beforeEach(async () => {
  sent = false;
  errors = [];
  page = await openPage();
});

afterEach(() => page.context().close());

const composer = (of = page) => of.getByRole('textbox', { name: 'Message' });

test('a page without screens is the app of its settings', async () => {
  await page.goto(`${ORIGIN}/app`);
  await composer().waitFor();
  await page.getByText(BRAND).filter({ visible: true }).first().waitFor();
  assert.equal(await page.evaluate('window.injected'), undefined);
  assert.equal(await page.title(), 'Notes');
  assert.equal(await page.getByText('Loading').count(), 0);

  // The renderer of Markdown is a file of its own, asked for with the first answer.
  await composer().fill('Hello');
  await composer().press('Enter');
  await page.locator('strong', { hasText: 'bold' }).waitFor();
  assert.deepEqual(errors, []);
});

test('the screens of a bundle render under the mount, on the one React', async () => {
  await page.goto(`${ORIGIN}/app/notes/welcome?screens=/app/screens/app.js`);
  await page.getByText(`Note welcome, for ${EMAIL}`).waitFor();
  await page.getByRole('button', { name: 'Mark as read' }).click();
  await page.getByRole('button', { name: 'Read', exact: true }).waitFor();

  await page.getByRole('button', { name: 'Begin' }).click();
  await composer().waitFor();
  await page.getByText(BRAND).filter({ visible: true }).first().waitFor();
  assert.equal(await page.getByText('Of the bundle').count(), 0);
  assert.deepEqual(errors, []);
});

for (const [name, logged] of [
  ['missing.js', 'did not load'],
  ['throws.js', 'at load'],
  ['syntax.js', 'did not load'],
  ['nothing.js', 'default export'],
  ['refused.js', 'data page'],
]) {
  test(`the chat works, and the error is logged, with the bundle ${name}`, async () => {
    await page.goto(`${ORIGIN}/app?screens=/app/screens/${name}`);
    await composer().fill('Hello');
    await composer().press('Enter');
    await page.locator('strong', { hasText: 'bold' }).waitFor();
    assert.match(errors.join('\n'), new RegExp(logged));
  });
}

test('two versions open side by side, each on its own files', async () => {
  const other = await openPage();
  const url = (version) =>
    `${ORIGIN}/app/notes/${version}?screens=/app/screens/app.js&version=${version}`;
  const sources = async (of) =>
    of.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .map(({ name }) => new URL(name).pathname)
        .filter((path) => path.startsWith('/app/shared/')),
    );
  await Promise.all([page.goto(url(VERSIONS[0])), other.goto(url(VERSIONS[1]))]);
  for (const [of, version] of [
    [page, VERSIONS[0]],
    [other, VERSIONS[1]],
  ]) {
    await of.getByText(`Note ${version}, for ${EMAIL}`).waitFor();
    const paths = await sources(of);
    assert.ok(paths.length > 5);
    assert.deepEqual(
      paths.filter((path) => !path.startsWith(`/app/shared/${version}/`)),
      [],
    );
  }
  assert.deepEqual(errors, []);
  await other.context().close();
});
