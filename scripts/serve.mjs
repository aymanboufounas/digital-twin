import http from 'node:http';
import { createReadStream, statSync, existsSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../dist/', import.meta.url));
if (!existsSync(resolve(root, 'index.html'))) {
  console.error('Build the app with npm run build first.');
  process.exit(1);
}
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
  '.zip': 'application/zip',
};
const port = Number(process.env.PORT || 4173),
  host = process.env.HOST || '127.0.0.1';
const server = http
  .createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost'),
        path = resolve(
          root,
          '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname),
        );
      if (!path.startsWith(resolve(root) + sep) || !statSync(path).isFile()) throw Error();
      res.writeHead(200, {
        'Content-Type': types[extname(path)] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
      });
      if (req.method === 'HEAD') res.end();
      else createReadStream(path).pipe(res);
    } catch {
      res.writeHead(404);
      res.end('File not found');
    }
  })
  .listen(port, host, () =>
    console.log('SmartFactory Twin is listening at http://' + host + ':' + server.address().port),
  );
