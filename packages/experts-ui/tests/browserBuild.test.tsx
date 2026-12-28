// @vitest-environment jsdom
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BrowserManifest } from '../src/boot/contract.js';
import * as entry from '../src/react/index.js';

const SCRIPT = join(import.meta.dirname, '../scripts/buildBrowser.mjs');
// Vitest leaves what is in node_modules to Node, which loads the files as they are.
const CACHE = join(import.meta.dirname, '../node_modules/.cache');
const PACKAGE = createRequire(import.meta.url)('../package.json') as {
  version: string;
  exports: Record<string, unknown>;
};

let root: string;
let out: string;
let manifest: BrowserManifest;

const buildInto = (name: string, cwd: string) => {
  const dir = join(root, name);
  execFileSync(process.execPath, [SCRIPT, dir], { cwd, stdio: 'pipe' });
  return dir;
};

const importFile = (path: string): Promise<Record<string, unknown>> =>
  import(/* @vite-ignore */ pathToFileURL(path).href);

const shared = (specifier: keyof BrowserManifest['imports']) =>
  importFile(join(out, manifest.imports[specifier]));

beforeAll(() => {
  mkdirSync(CACHE, { recursive: true });
  root = mkdtempSync(join(CACHE, 'browser-'));
  writeFileSync(join(root, 'package.json'), '{ "type": "module" }');
  out = buildInto('one', process.cwd());
  manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
}, 60_000);

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('the browser files', () => {
  it('are named by the manifest', () => {
    const react = createRequire(import.meta.url)('react/package.json') as { version: string };
    expect(manifest).toEqual({
      format: 1,
      version: PACKAGE.version,
      react: react.version,
      imports: {
        react: 'react.js',
        'react/jsx-runtime': 'react-jsx-runtime.js',
        'react-dom': 'react-dom.js',
        'react-dom/client': 'react-dom-client.js',
        '@naturali/experts-ui/react': 'experts-ui-react.js',
      },
      boot: 'boot.js',
      styles: 'styles.css',
      files: readdirSync(out)
        .filter((name) => name !== 'manifest.json')
        .sort(),
    });
    for (const name of [...Object.values(manifest.imports), manifest.boot, manifest.styles]) {
      expect(manifest.files).toContain(name);
    }
    for (const name of manifest.files) expect(name).toMatch(/^[A-Za-z0-9][A-Za-z0-9_-]*\.(js|css|txt)$/);
  });

  it('are the same bytes for the same input', () => {
    const again = buildInto('two', root);
    expect(readdirSync(again).sort()).toEqual(readdirSync(out).sort());
    for (const name of readdirSync(out)) {
      expect(readFileSync(join(again, name)).equals(readFileSync(join(out, name))), name).toBe(true);
    }
  }, 60_000);

  it('have every public export of ./react', async () => {
    const browser = await shared('@naturali/experts-ui/react');
    expect(Object.keys(browser).sort()).toEqual(Object.keys(entry).sort());
  });

  it("have React's hooks, elements and roots, in production", async () => {
    const react = await shared('react');
    expect(react).toMatchObject({ version: manifest.react, useState: expect.any(Function) });
    expect(react.default).toHaveProperty('useState', react.useState);
    // Only a development build has it.
    expect(react.captureOwnerState).toBeUndefined();
    expect(await shared('react/jsx-runtime')).toMatchObject({
      jsx: expect.any(Function),
      jsxs: expect.any(Function),
      Fragment: react.Fragment,
    });
    expect(await shared('react-dom')).toMatchObject({ createPortal: expect.any(Function) });
    expect(await shared('react-dom/client')).toMatchObject({ createRoot: expect.any(Function) });
  });

  it('keep the notice of every package in them', () => {
    const notices = readFileSync(join(out, 'LICENSES.txt'), 'utf8');
    for (const name of ['react', 'react-dom', 'scheduler', 'react-markdown']) {
      expect(notices).toMatch(new RegExp(`^${name}@\\d`, 'm'));
    }
    const scripts = manifest.files.filter((name) => name.endsWith('.js'));
    expect(scripts.some((name) => readFileSync(join(out, name), 'utf8').includes('@license React')))
      .toBe(true);
  });

  it('are reachable through the package', () => {
    expect(PACKAGE.exports['./browser/*']).toBe('./dist/browser/*');
    expect(PACKAGE.exports['./browser']).toEqual({ types: './dist/boot/contract.d.ts' });
  });
});

const SCREENS = `
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { defineApp, useExperts } from '@naturali/experts-ui/react';

const Note = () => {
  const [count, setCount] = useState(0);
  const { auth } = useExperts();
  return (
    <button type="button" onClick={() => setCount(count + 1)}>
      {auth.actor.email} {count}
      {createPortal(<i>portal</i>, document.body)}
    </button>
  );
};
export { React, createRoot };
export default defineApp({ views: [{ id: 'note', title: 'Note', path: '/note', page: Note }] });
`;

// esbuild's own API refuses jsdom's globals, so its command runs.
const bundle = (code: string) =>
  execFileSync(
    process.execPath,
    [
      createRequire(import.meta.url).resolve('esbuild/bin/esbuild'),
      '--bundle',
      '--format=esm',
      '--jsx=automatic',
      '--loader=tsx',
      ...Object.keys(manifest.imports).map((specifier) => `--external:${specifier}`),
    ],
    { input: code, encoding: 'utf8' },
  );

// Node has no import map: the specifiers the bundle left become the files' URLs.
const mapImports = (code: string) =>
  code.replace(/ from "([^"]+)";/g, (_, specifier: string) => {
    const file = new Map(Object.entries(manifest.imports)).get(specifier);
    if (!file) throw new Error(`"${specifier}" is not in the manifest.`);
    return ` from ${JSON.stringify(pathToFileURL(join(out, file)).href)};`;
  });

describe('a bundle of screens', () => {
  it('shares the React of the files that render it', async () => {
    const code = bundle(SCREENS);
    expect(code).not.toContain('@license React');
    const screens = join(root, 'screens.js');
    writeFileSync(screens, mapImports(code));

    vi.stubGlobal('fetch', async (input: string) =>
      Response.json(
        input.endsWith('/session')
          ? { actor: { id: 'actor_ana', email: 'ana@example.com' } }
          : { sessions: [], next_cursor: null },
      ),
    );
    window.history.replaceState(null, '', '/note');
    const page = document.createElement('div');
    page.dataset.expertsApp = JSON.stringify({ screens: pathToFileURL(screens).href });
    document.body.append(page);
    await importFile(join(out, manifest.boot));

    const button = await vi.waitFor(() => {
      const found = page.querySelector<HTMLButtonElement>('main button');
      if (!found?.textContent?.includes('ana@example.com 0')) throw new Error(page.innerHTML);
      return found;
    });
    button.click();
    await vi.waitFor(() => expect(button.textContent).toContain('ana@example.com 1'));
    expect(document.body.textContent).toContain('portal');

    const loaded = await importFile(screens);
    expect(loaded.React).toBe((await shared('react')).default);
    expect(loaded.createRoot).toBe((await shared('react-dom/client')).createRoot);
    vi.unstubAllGlobals();
  });
});
