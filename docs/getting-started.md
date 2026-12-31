---
title: Install
---
{% raw %}
# Install

## Install

```sh
bun add qrbar     # or: npm i qrbar / pnpm add qrbar / yarn add qrbar
```

Requires Node 20.19+ (or any current Bun, Deno or browser). The package is ESM; `require()` also works on Node 20.19+ and 22.12+.


## Quick start

```ts
import { encodeQR, encodeBarcode, renderSVG, renderPNG, payload } from 'qrbar'

// A QR code from text
const svg = renderSVG('https://xerobi.com')

// A QR code that joins a Wi-Fi network when scanned
const wifi = renderSVG(encodeQR(payload.wifi({ ssid: 'Home', password: 'hunter22' })))

// A barcode, with human-readable text
const ean = renderSVG(encodeBarcode('ean13', '590123412345')) // check digit is added for you

// PNG bytes (Uint8Array)
const png = renderPNG('https://xerobi.com', { moduleSize: 8 })
```

Every renderer accepts either an encoded symbol (from `encodeQR` / `encodeBarcode`) or plain text/bytes, which is encoded as a QR code for you.
{% endraw %}
