// Serve the built Ctrl app on localhost. WebUSB needs a secure context, and
// http://localhost counts as one, so no certificate is needed.
const http = require('http')
const fs = require('fs')
const path = require('path')

const PORT = Number(process.env.PORT) || 4300
const ROOT = path.join(__dirname, 'dist', 'ctrl')
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.txt': 'text/plain',
}

if (!fs.existsSync(path.join(ROOT, 'index.html'))) {
  console.error('dist/ctrl not found. Run "npm run build" first.')
  process.exit(1)
}

http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0])
  let file = path.normalize(path.join(ROOT, urlPath))
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end() }
  // Unknown paths are app routes, so fall back to index.html.
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(ROOT, 'index.html')
  }
  res.writeHead(200, {'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream'})
  fs.createReadStream(file).pipe(res)
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Ctrl app running at http://localhost:${PORT}`)
  console.log('Close this window to stop it.')
})
