// Builds what a page loads without a bundler of its own: `node buildBrowser.mjs [folder]`.
// The manifest's type, `src/boot/contract.ts`, documents what it writes.
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

// React picks its build by it, and so the names it exports.
process.env.NODE_ENV = 'production';

const root = resolve(import.meta.dirname, '..');
const out = resolve(process.argv[2] ?? join(root, 'dist/browser'));
const require = createRequire(import.meta.url);

/** The file of each specifier a bundle of screens leaves to the page. */
const IMPORTS = {
  react: 'react.js',
  'react/jsx-runtime': 'react-jsx-runtime.js',
  'react-dom': 'react-dom.js',
  'react-dom/client': 'react-dom-client.js',
  '@naturali/experts-ui/react': 'experts-ui-react.js',
};
const OWN = '@naturali/experts-ui/react';
const BOOT = 'boot.js';
const STYLES = 'styles.css';
const LICENSES = 'LICENSES.txt';

// React is CommonJS: an ES module has its names only when they are written out.
const namedExports = (specifier) => {
  const names = Object.keys(require(specifier)).filter((name) => name !== 'default');
  return `import all from '${specifier}';\nexport default all;\nexport const { ${names.join(', ')} } = all;\n`;
};

const reactModules = {
  name: 'react-modules',
  setup: ({ onResolve, onLoad }) => {
    onResolve({ filter: /^exports-of:/ }, ({ path }) => ({
      path: path.slice('exports-of:'.length),
      namespace: 'exports-of',
    }));
    onLoad({ filter: /.*/, namespace: 'exports-of' }, ({ path }) => ({
      contents: namedExports(path),
      resolveDir: root,
      loader: 'js',
    }));
  },
};

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));

/** The notice of every package with code in `outputs`, as their licenses ask. */
const noticesOf = async (outputs) => {
  const folders = new Set(
    Object.values(outputs)
      .flatMap(({ inputs }) => Object.entries(inputs))
      .filter(([, { bytesInOutput }]) => bytesInOutput > 0)
      .map(([path]) => /^.*node_modules\/(?:@[^/]+\/)?[^/]+/.exec(path)?.[0])
      .filter(Boolean),
  );
  const notices = await Promise.all(
    [...folders].map(async (folder) => {
      const path = resolve(root, folder);
      const { name, version, license } = await readJson(join(path, 'package.json'));
      const file = (await readdir(path)).sort().find((entry) => /^licen[cs]e/i.test(entry));
      if (!file) throw new Error(`${name}@${version} (${license}) has no license file to ship.`);
      return `${name}@${version}\n\n${(await readFile(join(path, file), 'utf8')).trim()}\n`;
    }),
  );
  return [...new Set(notices)].sort().join(`\n${'-'.repeat(80)}\n\n`);
};

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const sourceOf = (specifier) =>
  specifier === OWN ? 'src/react/index.ts' : `exports-of:${specifier}`;

const entryPoints = [
  ...Object.entries(IMPORTS).map(([specifier, file]) => [sourceOf(specifier), file]),
  ['src/boot/boot.ts', BOOT],
].map(([source, file]) => ({ in: source, out: file.replace(/\.js$/, '') }));

const { metafile } = await build({
  absWorkingDir: root,
  entryPoints,
  outdir: out,
  chunkNames: 'chunk-[hash]',
  bundle: true,
  // One copy of React, in a chunk every entry imports.
  splitting: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  minify: true,
  legalComments: 'eof',
  define: { 'process.env.NODE_ENV': '"production"' },
  metafile: true,
  plugins: [reactModules],
});

await writeFile(join(out, STYLES), await readFile(join(root, 'styles.css')));
await writeFile(join(out, LICENSES), await noticesOf(metafile.outputs));

const manifest = {
  format: 1,
  version: (await readJson(join(root, 'package.json'))).version,
  react: require('react').version,
  imports: IMPORTS,
  boot: BOOT,
  styles: STYLES,
  files: (await readdir(out)).sort(),
};
await writeFile(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
