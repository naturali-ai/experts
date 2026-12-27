// A customer's own site, which rewrites `/app` to the host as `vercel.json`
// does. `CUT_AFTER_MS` ends each proxied response early, as a proxy's limit would.
import { createServer, request } from 'node:http';

const port = Number(process.env.PORT ?? 4200);
const target = new URL(process.env.HOST_URL ?? 'http://poc.localhost:4100');
const cut = Number(process.env.CUT_AFTER_MS ?? 0);

createServer((incoming, outgoing) => {
  if (incoming.url !== '/app' && !/^\/app[/?]/.test(incoming.url)) {
    outgoing.writeHead(200, { 'Content-Type': 'text/html' });
    outgoing.end('<h1>The customer\'s site</h1><a href="/app">Open the app</a>');
    return;
  }
  const upstream = request(
    {
      host: '127.0.0.1',
      port: target.port,
      path: incoming.url,
      method: incoming.method,
      headers: { ...incoming.headers, host: target.host, 'x-forwarded-host': incoming.headers.host },
    },
    (response) => {
      outgoing.writeHead(response.statusCode, response.headers);
      // Held headers would hide the stream's start from the browser until its first text.
      outgoing.flushHeaders();
      response.pipe(outgoing);
      if (cut && response.headers['content-type']?.startsWith('text/event-stream')) {
        setTimeout(() => {
          upstream.destroy();
          outgoing.destroy();
        }, cut);
      }
    },
  );
  upstream.on('error', () => outgoing.destroy());
  outgoing.on('close', () => upstream.destroy());
  incoming.pipe(upstream);
}).listen(port, () => console.info(`Site on ${port}, /app from ${target.href}`));
