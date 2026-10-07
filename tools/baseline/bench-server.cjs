const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const page = path.join(__dirname, 'photo-benchmark.html');
const server = http.createServer((req, res) => {
  if (req.method !== 'GET' || !['/', '/photo-benchmark.html'].includes(req.url)) {
    res.writeHead(404); res.end(); return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  fs.createReadStream(page).pipe(res);
});
server.listen(8887, '127.0.0.1', () => console.log('Photo baseline page: http://127.0.0.1:8887 (local-only)'));
