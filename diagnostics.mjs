import { isIP } from 'node:net'

// Keep a positive list so a new credential header stays private by default.
const visibleHeaders = new Set([
  'accept', 'accept-encoding', 'accept-language', 'user-agent', 'dnt',
  'sec-ch-ua', 'sec-ch-ua-mobile', 'sec-ch-ua-platform', 'sec-fetch-mode',
  'sec-fetch-site', 'sec-fetch-dest', 'sec-gpc', 'cache-control',
])

export function inspectHeaders(headers) {
  const entries = Object.entries(headers)
  const safe = entries.filter(([name]) => visibleHeaders.has(name.toLowerCase()))
  return [
    ...safe.map(([name, value]) => [name, String(value).slice(0, 512)]),
    ['Other headers hidden', String(entries.length - safe.length)],
  ]
}

export function publicDomain(value) {
  const domain = value.trim().toLowerCase().replace(/\.$/, '')
  const labels = domain.split('.')
  const tld = labels.at(-1)
  if (domain.length > 253 || labels.length < 2 || !/^[a-z]{2,63}$/.test(tld)) return null
  if (labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null
  if (/^(?:localhost|local|internal|onion|invalid|test|example|home|lan|corp|arpa|alt)$/.test(tld)) return null
  return domain
}

async function getJSON(fetcher, url) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(7000), redirect: 'error' })
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new Error('Lookup unavailable')
  }
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.byteLength
    if (bytes > 128 * 1024) throw new Error('Response too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export async function publicIP(fetcher) {
  const { ip } = await getJSON(fetcher, 'https://api64.ipify.org?format=json')
  const family = typeof ip === 'string' && !ip.includes('%') && isIP(ip)
  if (!family) throw new Error('Invalid address')
  return [[`IPv${family}`, ip]]
}

async function addresses(domain, family, fetcher) {
  const type = family === 4 ? 'A' : 'AAAA'
  const data = await getJSON(fetcher, `https://dns.google/resolve?name=${domain}&type=${type}`)
  if (data.Status === 3) return 'Domain not found'
  if (data.Status !== 0) throw new Error('DNS unavailable')
  const results = (data.Answer || [])
    .filter(record => record.type === (family === 4 ? 1 : 28) && isIP(record.data) === family)
    .map(record => record.data)
  return results.join(', ') || 'No records'
}

async function registration(domain, fetcher) {
  const [name, tld, ...rest] = domain.split('.')
  if (rest.length || !['com', 'net'].includes(tld)) return 'Available for .com and .net root domains'
  const data = await getJSON(fetcher, `https://rdap.verisign.com/${tld}/v1/domain/${name}.${tld}`)
  if (data.ldhName?.toLowerCase() !== domain) throw new Error('Registration mismatch')
  const dates = []
  for (const [action, label] of [['registration', 'Registered'], ['expiration', 'Expires']]) {
    const date = data.events?.find(event => event.eventAction === action)?.eventDate
    if (typeof date === 'string' && Number.isFinite(Date.parse(date))) {
      dates.push(`${label} ${new Date(date).toISOString().slice(0, 10)} UTC`)
    }
  }
  return dates.join(' · ') || 'No registration dates listed'
}

export async function lookup(domain, fetcher) {
  const results = await Promise.allSettled([
    addresses(domain, 4, fetcher), addresses(domain, 6, fetcher), registration(domain, fetcher),
  ])
  return [['Domain', domain], ...results.map((result, index) => [
    ['A', 'AAAA', 'RDAP'][index],
    result.status === 'fulfilled' ? result.value : 'Unavailable. Try again later.',
  ])]
}
