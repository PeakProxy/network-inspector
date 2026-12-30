import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createInspector } from '../server.mjs'
import { publicDomain, publicIP, inspectHeaders } from '../diagnostics.mjs'

async function local(t, fetcher) {
  const server = createInspector(fetcher)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const origin = `http://127.0.0.1:${server.address().port}`
  const post = (path, body, headers = {}) => fetch(origin + path, {
    method: 'POST', body, headers: { origin, 'x-inspector': 'local', ...headers },
  })
  return { origin, post }
}

test('only accepts one ASCII domain or its fully qualified form', () => {
  assert.equal(publicDomain(' Example.COM. '), 'example.com')
  assert.equal(publicDomain('www.example.net'), 'www.example.net')
  for (const invalid of ['localhost', 'desk.local', 'foo.internal', '127.0.0.1', '[::1]',
    '0x7f000001', 'user@domain.com', 'example.com:80', 'https://example.com', 'example.com/',
    'a..com', 'a-.com', '-a.com', '*.com', 'a.com b.com', 'a.com?x=1', 'a.com#x',
    'a.com\nb.net', 'a'.repeat(64) + '.com', 'x.home.arpa']) {
    assert.equal(publicDomain(invalid), null, invalid)
  }
})

test('omits sensitive, forwarded and unfamiliar headers including their names', () => {
  assert.deepEqual(inspectHeaders({
    'accept-language': 'en', Authorization: 'private', Cookie: 'private',
    'X-Api-Key': 'private', Forwarded: 'private', Referer: 'private', 'Something-Else': 'private',
  }), [['accept-language', 'en'], ['Other headers hidden', '6']])
})

test('serves only local assets and denies cross-site requests without any upstream contact', async t => {
  let calls = 0
  const { origin, post } = await local(t, () => { calls++ })
  const page = await fetch(origin)
  assert.equal(page.status, 200)
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  assert.equal(page.headers.get('cache-control'), 'no-store')
  for (const route of ['/ip', '/server.mjs', '/package.json', '/?domain=example.com']) {
    assert.equal((await fetch(origin + route)).status, 404)
  }
  assert.equal((await post('/ip', null, { origin: 'https://example.com' })).status, 403)
  assert.equal((await post('/ip', null, { 'x-inspector': '' })).status, 403)
  assert.equal((await post('/domain', 'bad.local')).status, 400)
  assert.equal((await post('/domain', 'x'.repeat(300))).status, 400)
  const headers = await post('/headers', null, { cookie: 'secret', authorization: 'secret' })
  assert.equal(headers.status, 200)
  assert.doesNotMatch(await headers.text(), /secret/)
  assert.equal(calls, 0)
})

test('accepts a single IP and rejects malformed, failed or oversized replies', async () => {
  const rows = await publicIP(async (url, options) => {
    assert.equal(url, 'https://api64.ipify.org?format=json')
    assert.equal(options.redirect, 'error')
    assert.ok(options.signal)
    return Response.json({ ip: '2001:db8::1' })
  })
  assert.deepEqual(rows, [['IPv6', '2001:db8::1']])
  await assert.rejects(publicIP(async () => Response.json({ ip: 'example.com' })), /Invalid address/)
  await assert.rejects(publicIP(async () => new Response(null, { status: 429 })), /unavailable/)
  await assert.rejects(publicIP(async () => new Response('x'.repeat(131073))), /too large/)
})

test('uses fixed origins, reports partial DNS failure and selects only registry dates', async t => {
  const calls = []
  const { post } = await local(t, async (url, options) => {
    calls.push(url)
    assert.equal(options.redirect, 'error')
    if (url.endsWith('type=AAAA')) throw new Error('private upstream details')
    if (url.endsWith('type=A')) return Response.json({ Status: 0,
      Answer: [{ type: 1, data: '192.0.2.1' }, { type: 5, data: 'private' }] })
    return Response.json({ ldhName: 'EXAMPLE.COM', entities: ['private'],
      events: [{ eventAction: 'registration', eventDate: '2000-01-02T03:04:05Z' }] })
  })
  const response = await post('/domain', 'example.com')
  assert.deepEqual(await response.json(), [
    ['Domain', 'example.com'], ['A', '192.0.2.1'], ['AAAA', 'Unavailable. Try again later.'],
    ['RDAP', 'Registered 2000-01-02 UTC'],
  ])
  assert.deepEqual(calls, [
    'https://dns.google/resolve?name=example.com&type=A',
    'https://dns.google/resolve?name=example.com&type=AAAA',
    'https://rdap.verisign.com/com/v1/domain/example.com',
  ])
  await post('/domain', 'sub.example.net')
  assert.equal(calls.length, 5)
})

test('limits concurrent external requests and allows retry after failure', async t => {
  const start = Promise.withResolvers()
  const complete = Promise.withResolvers()
  let calls = 0
  const { post } = await local(t, async () => {
    if (calls++) return Response.json({ ip: '192.0.2.1' })
    start.resolve()
    return complete.promise
  })
  const pending = post('/ip')
  await start.promise
  assert.equal((await post('/ip')).status, 429)
  complete.reject(new Error('sensitive response'))
  const failed = await pending
  assert.equal(failed.status, 502)
  assert.doesNotMatch(await failed.text(), /sensitive/)
  assert.equal((await post('/ip')).status, 200)
})
