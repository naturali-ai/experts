// Builds the two halves apart, as a host would: the libraries the host serves,
// and the app's own bundle, which leaves those libraries as imports.
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const out = `${root}dist`;
const common = {
  absWorkingDir: root,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  jsx: 'automatic',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
};

export const SHARED = {
  react: 'react',
  'react/jsx-runtime': 'jsx-runtime',
  'react-dom': 'react-dom',
  'react-dom/client': 'react-dom-client',
  '@naturali/experts-ui/react': 'experts-ui',
  '@naturali/expert-app': 'expert-app',
};

// esbuild sees no named exports in a CommonJS module, so each is written out.
const named = (id) =>
  `import all from '${id}';\nexport default all;\nexport const { ${Object.keys(require(id))
    .filter((key) => key !== 'default')
    .join(', ')} } = all;`;

const sources = {
  react: named('react'),
  'jsx-runtime': named('react/jsx-runtime'),
  'react-dom': named('react-dom'),
  'react-dom-client': named('react-dom/client'),
  'experts-ui': `export * from '@naturali/experts-ui/react';`,
  'expert-app': `export * from './src/client/expert-app.tsx';`,
};

await rm(out, { recursive: true, force: true });
await mkdir(`${out}/app`, { recursive: true });

await build({
  ...common,
  entryPoints: Object.keys(sources).map((name) => ({ in: `shared:${name}`, out: name })),
  outdir: `${out}/vendor`,
  splitting: true,
  plugins: [
    {
      name: 'shared',
      setup: (context) => {
        context.onResolve({ filter: /^shared:/ }, (args) => ({
          path: args.path.slice('shared:'.length),
          namespace: 'shared',
        }));
        context.onLoad({ filter: /.*/, namespace: 'shared' }, (args) => ({
          contents: sources[args.path],
          resolveDir: root,
          loader: 'js',
        }));
      },
    },
  ],
});

await build({
  ...common,
  entryPoints: ['src/client/boot.tsx'],
  outdir: `${out}/vendor`,
  external: [...Object.keys(SHARED), 'expert-app:bundle'],
});
await cp(require.resolve('@naturali/experts-ui/styles.css'), `${out}/vendor/experts-ui.css`);

const refuseServerImports = {
  name: 'refuse-server-imports',
  setup: (context) => {
    context.onResolve({ filter: /^(node:|next($|\/)|server-only$|https?:)/ }, (args) => ({
      errors: [{ text: `"${args.path}" is not available in a hosted app` }],
    }));
  },
};

await build({
  ...common,
  entryPoints: { app: process.env.APP_ENTRY ?? 'app/app.tsx' },
  outdir: `${out}/app`,
  external: Object.keys(SHARED),
  plugins: [refuseServerImports],
});
const theme = await readFile(`${root}app/styles.css`, 'utf8');
const own = await readFile(`${out}/app/app.css`, 'utf8').catch(() => '');
await writeFile(`${out}/app/app.css`, `${theme}\n${own}`);

const version = createHash('sha256')
  .update(await readFile(`${out}/app/app.js`))
  .update(await readFile(`${out}/app/app.css`))
  .digest('hex')
  .slice(0, 16);
await mkdir(`${out}/versions`);
await rename(`${out}/app`, `${out}/versions/${version}`);
await writeFile(`${out}/manifest.json`, JSON.stringify({ version, shared: SHARED }, null, 2));
console.info(`Built version ${version}`);
