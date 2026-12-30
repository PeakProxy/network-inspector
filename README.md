# PeakProxy Network Inspector

Check your public IP, inspect headers and browser settings, or look up a domain from a local page. No packages, API key or account required.

## Use the online tools

| PeakProxy tool | Local equivalent |
| --- | --- |
| [What’s my IP?](https://peakproxy.io/tools/whats-my-ip) | See the IPv4 or IPv6 address used by Node.js. |
| [HTTP header inspector](https://peakproxy.io/tools/http-header-inspector) | Inspect selected headers on a request to your own machine. |
| [DNS and RDAP lookup](https://peakproxy.io/tools/dns-rdap-lookup) | Look up A and AAAA records and supported registration dates. |
| [Browser fingerprint](https://peakproxy.io/tools/browser-fingerprint) | View language, time zone, display settings and user agent in this tab. |

## Run locally

Install [Node.js](https://nodejs.org/) 22.16 or newer. In PowerShell on Windows or Terminal on macOS and Linux, run

```sh
git clone https://github.com/PeakProxy/network-inspector.git
cd network-inspector
node server.mjs
```

Alternatively, download the repository ZIP, extract it, open a terminal in the extracted folder and run `npm start`. Open the exact `http://127.0.0.1:PORT/` address printed in the terminal. The port changes each time. Press Ctrl+C to stop.

Try **Inspect browser** offline. For a public lookup, enter `example.com` and select **Look up**. Run `npm test` to exercise local HTTP requests and simulated provider responses without internet access.

## What leaves your device

- The interface loads from IPv4 loopback. Browser settings stay in the tab. Header inspection sends a separate local request with credentials omitted. Only selected headers are shown. The server stores no results, sets no cookies and writes no request logs.
- **Check my IP** asks [ipify](https://www.ipify.org/) for the public address seen on the Node.js connection. A browser-only proxy can give a different result on the hosted tool.
- **Look up** sends one public ASCII domain to [Google Public DNS](https://developers.google.com/speed/public-dns/docs/doh/json). For two-label `.com` and `.net` names it also requests [Verisign RDAP](https://rdap.verisign.com/com/v1/help) registration and expiration dates. Providers see the connecting IP. Do not enter internal names. The inspector never connects to the submitted domain or addresses in replies.
- Clear results before sharing your screen. Keep the server on loopback and stop it when finished. Other programs on your machine may be able to access it.

## Troubleshooting

- **Page unavailable**. Keep the terminal open and use the exact printed address, including its port. Opening the HTML file directly bypasses the local server.
- **Domain rejected**. Enter a bare public name without a protocol, path, port or wildcard. Use ASCII Punycode for non-ASCII labels under a supported alphabetic suffix.
- **Unavailable**. A provider may have timed out, rate limited a request or returned an unsupported reply. Retry later. No records means the resolver returned no addresses of that family. Subdomains and other suffixes have DNS results only.

Related PeakProxy tools include the [CIDR subnet calculator](https://peakproxy.io/tools/cidr-subnet-calculator) and [proxy format converter](https://peakproxy.io/tools/proxy-format-converter).

[Documentation](https://docs.peakproxy.io/) · [PeakProxy](https://peakproxy.io/)
