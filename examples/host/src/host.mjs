// One server for every hosted app: the request's host names the app, whose
// record gives the handler its configuration.
import { createHash, createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createExpertsHandler } from '@naturali/experts-ui/server';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.PORT ?? 4100);
const apiKey = process.env.NATURALI_API_KEY ?? process.env.NATURALI_TOKEN;
const master = process.env.HOST_SECRET ?? 'local-only-secret-of-at-least-32-characters';
if (!apiKey) throw new Error('Set NATURALI_API_KEY.');
if (process.env.NODE_ENV === 'production' && !process.env.HOST_SECRET) {
  throw new Error('Set HOST_SECRET.');
}

const readJson = async (path) => JSON.parse(await readFile(`${root}${path}`, 'utf8'));
const records = await readJson('.poc/apps.json');
const { version, shared } = await readJson('dist/manifest.json');

const refuse = (status, code) => Response.json({ error: { code, message: code } }, { status });

const createApp = (record) => {
  const publicUrl = process.env.PUBLIC_URL ?? record.public_url;
  const experts = createExpertsHandler({
    apiKey,
    projectId: record.project_id,
    expertId: record.expert_id,
    // The sealed cookie is bound only to its name, so each app has its own key.
    sessionSecret: createHmac('sha256', master).update(record.id).digest('hex'),
    basePath: '/app/api/experts',
    publicUrl,
    secureCookie: publicUrl.startsWith('https:'),
  });

  // The Expert's own actor policy grants no tool, so a token of the app's
  // tools policy is made for the person, and kept until it is near its end.
  const tokens = new Map();
  const toolToken = async (actorId) => {
    const kept = tokens.get(actorId);
    if (kept && kept.until > Date.now()) return kept.token;
    const response = await fetch(
      `https://api.naturali.ai/v1/projects/${record.project_id}/actor-tokens`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actor_id: actorId,
          audience: 'https://api.naturali.ai',
          policy_ids: [record.tools_policy_id],
        }),
      },
    );
    if (!response.ok) throw new Error(`actor token: ${response.status}`);
    const issued = await response.json();
    tokens.set(actorId, {
      token: issued.access_token,
      until: Date.now() + (issued.expires_in - 60) * 1000,
    });
    return issued.access_token;
  };

  const callTool = async (request, name) => {
    if (!request.headers.get('content-type')?.startsWith('application/json')) {
      return refuse(415, 'UNSUPPORTED_MEDIA_TYPE');
    }
    const toolId = Object.hasOwn(record.tools, name) ? record.tools[name] : null;
    if (!toolId) return refuse(404, 'TOOL_NOT_FOUND');
    const body = await request.json().catch(() => null);
    return experts.withActor(request, async ({ actorId }) => {
      const response = await fetch(
        `https://api.naturali.ai/v1/projects/${record.project_id}/tools/${toolId}/call`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${await toolToken(actorId)}`,
            'Content-Type': 'application/json',
          },
          // Only `input`: the browser never names an actor or a context.
          body: JSON.stringify({ input: body?.input ?? {} }),
        },
      );
      return new Response(response.body, {
        status: response.status,
        headers: { 'Content-Type': 'application/json' },
      });
    });
  };

  return { record, experts, callTool };
};

const apps = new Map(
  records.flatMap((record) => {
    const app = createApp(record);
    return record.hosts.map((host) => [host, app]);
  }),
);

const importMap = JSON.stringify({
  imports: {
    ...Object.fromEntries(
      Object.entries(shared).map(([id, file]) => [id, `/app/assets/vendor/${file}.js`]),
    ),
    'expert-app:bundle': `/app/assets/versions/${version}/app.js`,
  },
});
const importMapHash = createHash('sha256').update(importMap).digest('base64');
const csp = [
  "default-src 'none'",
  `script-src 'self' 'sha256-${importMapHash}'`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const page = (record) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${record.title}</title>
<link rel="stylesheet" href="/app/assets/vendor/experts-ui.css">
<link rel="stylesheet" href="/app/assets/versions/${version}/app.css">
<script type="importmap">${importMap}</script>
<script type="module" src="/app/assets/vendor/boot.js"></script>
</head>
<body style="margin:0"><div id="root"></div></body>
</html>`;

const asset = async (path) => {
  if (!/^(vendor|versions\/[a-f0-9]{16})\/[\w.-]+\.(js|css)$/.test(path)) return null;
  const body = await readFile(`${root}dist/${path}`).catch(() => null);
  return body
    ? new Response(body, {
        headers: {
          'Content-Type': path.endsWith('.js') ? 'text/javascript' : 'text/css',
          'Cache-Control': path.startsWith('versions/')
            ? 'public, max-age=31536000, immutable'
            : 'no-cache',
        },
      })
    : null;
};

// Costs no model call, so a proxy's time limit is measured with it.
const heartbeat = (seconds) => {
  let timer;
  return new Response(
    new ReadableStream({
      start: (controller) => {
        let beat = 0;
        const encoder = new TextEncoder();
        timer = setInterval(() => {
          beat += 1;
          controller.enqueue(encoder.encode(`event: beat\ndata: ${beat}\n\n`));
          if (beat >= seconds) {
            clearInterval(timer);
            controller.close();
          }
        }, 1000);
      },
      cancel: () => clearInterval(timer),
    }),
    { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform' } },
  );
};

const serve = async (request) => {
  const url = new URL(request.url);
  const app = apps.get(url.hostname);
  if (!app) return refuse(404, 'APP_NOT_FOUND');
  const { pathname } = url;
  if (pathname.startsWith('/app/api/experts/')) return app.experts.handler(request);
  if (pathname.startsWith('/app/api/tools/') && request.method === 'POST') {
    return app.callTool(request, decodeURIComponent(pathname.slice('/app/api/tools/'.length)));
  }
  if (pathname === '/app/api/heartbeat') {
    return heartbeat(Math.min(Number(url.searchParams.get('seconds')) || 10, 600));
  }
  if (pathname.startsWith('/app/api/')) return refuse(404, 'NOT_FOUND');
  if (pathname.startsWith('/app/assets/')) {
    return (await asset(pathname.slice('/app/assets/'.length))) ?? refuse(404, 'NOT_FOUND');
  }
  if (pathname !== '/app' && !pathname.startsWith('/app/')) return refuse(404, 'NOT_FOUND');
  return new Response(page(app.record), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': csp,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
    },
  });
};

createServer(async (incoming, outgoing) => {
  try {
    const body = incoming.method === 'GET' || incoming.method === 'HEAD' ? undefined : incoming;
    const response = await serve(
      new Request(`http://${incoming.headers.host}${incoming.url}`, {
        method: incoming.method,
        headers: Object.entries(incoming.headers).flatMap(([name, value]) =>
          (Array.isArray(value) ? value : [value]).map((item) => [name, item]),
        ),
        ...(body ? { body: Readable.toWeb(body), duplex: 'half' } : {}),
      }),
    );
    const headers = Object.fromEntries(response.headers);
    const cookies = response.headers.getSetCookie();
    outgoing.writeHead(response.status, { ...headers, ...(cookies.length ? { 'set-cookie': cookies } : {}) });
    outgoing.flushHeaders();
    if (response.body) await pipeline(Readable.fromWeb(response.body), outgoing);
    else outgoing.end();
  } catch (error) {
    if (error?.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(error);
    if (!outgoing.headersSent) outgoing.writeHead(500);
    outgoing.end();
  }
}).listen(port, () => console.info(`Host on ${port}, version ${version}: ${[...apps.keys()].join(', ')}`));
