'use strict';

// Serves the game on this computer only:  node tools/serve.js [port]   (then open http://localhost:8768)

const fs = require('fs');
const http = require('http');
const path = require('path');

const root = path.join(__dirname, '..');
const port = Number(process.argv[2] || 8768);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

http.createServer((request, response) => {
  let name;
  try {
    name = decodeURIComponent(request.url.split('?')[0]);
  } catch (error) {
    name = null;
  }
  const file = name === null ? null : path.join(root, name.endsWith('/') ? `${name}index.html` : name);
  // Nothing outside the project, and none of its hidden folders.
  if (!file || !file.startsWith(root + path.sep) || path.relative(root, file).split(path.sep).some((part) => part.startsWith('.'))) {
    response.writeHead(404).end();
    return;
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      response.writeHead(404).end('No existe');
      return;
    }
    response.writeHead(200, { 'Content-Type': `${TYPES[path.extname(file)] || 'application/octet-stream'}; charset=utf-8`, 'Cache-Control': 'no-store' });
    response.end(data);
  });
}).listen(port, '127.0.0.1', () => console.log(`Custon Hero en http://localhost:${port}`));
