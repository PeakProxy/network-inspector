import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { inspectHeaders, lookup, publicDomain, publicIP } from './diagnostics.mjs'

const assets = new Map([
  ['/', 'index.html', 'text/html'],
  ['/app.mjs', 'app.mjs', 'text/javascript'],
  ['/style.css', 'style.css', 'text/css'],
].map(([path, file, type]) => [path, { type, body: readFileSync(new URL(file, import.meta.url)) }]))

export function createInspector(fetcher = fetch) {
  let busy = false
  return createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (req, res) => {
    const host = `127.0.0.1:${req.socket.localPort}`
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'")
    function json(status, data) {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(data))
    }

    if (req.headers.host !== host) return json(403, { error: 'Use the local address.' })
    if (req.method === 'GET') {
      if (req.url === '/favicon.ico') return res.writeHead(204).end()
      const file = assets.get(req.url)
      if (!file) return json(404, { error: 'Not found.' })
      res.writeHead(200, { 'Content-Type': `${file.type}; charset=utf-8` })
      return res.end(file.body)
    }
    if (req.method !== 'POST' || req.headers.origin !== `http://${host}` ||
        req.headers['x-inspector'] !== 'local') {
      return json(403, { error: 'Open the inspector locally.' })
    }
    if (req.url === '/headers') return json(200, inspectHeaders(req.headers))
    if (!['/ip', '/domain'].includes(req.url)) return json(404, { error: 'Not found.' })
    let domain
    if (req.url === '/domain') {
      if (!req.headers['content-length'] || Number(req.headers['content-length']) > 256) {
        return json(400, { error: 'Enter one domain up to 253 characters.' })
      }
      let raw = ''
      try {
        for await (const chunk of req) raw += chunk
      } catch {
        return json(400, { error: 'Incomplete domain.' })
      }
      domain = publicDomain(raw)
      if (!domain) return json(400, { error: 'Enter a public domain such as example.com, without a URL or port.' })
    }
    if (busy) return json(429, { error: 'Wait for the current lookup to finish.' })
    busy = true
    try {
      json(200, domain ? await lookup(domain, fetcher) : await publicIP(fetcher))
    } catch {
      json(502, { error: 'Lookup unavailable. Check your connection and try again.' })
    } finally {
      busy = false
    }
  })
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = createInspector()
  server.listen(0, '127.0.0.1', () => {
    console.log(`Open http://127.0.0.1:${server.address().port}/ in your browser. Press Ctrl+C to stop.`)
  })
}
