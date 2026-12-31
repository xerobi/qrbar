---
title: QR codes
---
{% raw %}
# QR codes

## QR codes

```ts
import { encodeQR } from 'qrbar'

const qr = encodeQR('Hello', { ecc: 'Q' })
qr.version // 1-40
qr.size // modules per side (version * 4 + 17), without the quiet zone
qr.ecc // 'L' | 'M' | 'Q' | 'H'
qr.data // boolean[][]    qr.data[y][x] is true for a dark module
qr.types // ModuleType[][] what each module is (data, finder, timing, alignment, ...)
```

Input can be a string, a `Uint8Array`, or an array of integers 0-255. Strings are encoded as UTF-8, so Bangla, CJK and emoji work.

| Option                      | Default    | Description                                                                                    |
| --------------------------- | ---------- | ---------------------------------------------------------------------------------------------- |
| `ecc`                       | `'M'`      | Error correction: `L` ~7%, `M` ~15%, `Q` ~25%, `H` ~30% of the symbol can be damaged           |
| `boostEcc`                  | `false`    | Raise the level as far as possible without making the symbol bigger                            |
| `minVersion` / `maxVersion` | `1` / `40` | Bound the symbol size                                                                          |
| `maskPattern`               | `-1`       | Force a mask 0-7, or `-1` to pick the best automatically                                       |
| `eci`                       | `false`    | Prefix a UTF-8 ECI header. Helps some scanners with non-ASCII text; some old ones mishandle it |

Data that does not fit throws a `RangeError` explaining how many bits it needs. Empty input also throws, because a QR code with no content cannot be scanned.

**Compact encoding.** Text is split into numeric, alphanumeric and byte segments with a dynamic-programming search, so a URL with a long order number, or text with long digit runs, can fit a smaller version than single-mode encoding (for example 33x33 instead of 37x37). The result is never larger than encoding in a single mode.

### Reading the module grid

`qr.data` and `qr.types` let you draw the code yourself (canvas, WebGL, custom dot shapes):

```ts
import { encodeQR, ModuleType } from 'qrbar'

const qr = encodeQR('custom')
for (let y = 0; y < qr.size; y++)
  for (let x = 0; x < qr.size; x++)
    if (qr.data[y][x] && qr.types[y][x] === ModuleType.Position) {
      // part of a finder pattern: draw it as a rounded square, say
    }
```


## QR types

Builders return a plain string, so they go straight into `encodeQR()` or any renderer. Inputs are validated and escaped according to each format.

```ts
import { payload, renderSVG } from 'qrbar'

renderSVG(payload.url('xerobi.com'))
renderSVG(payload.wifi({ ssid: 'Home', password: 'hunter22', hidden: true }))
renderSVG(payload.vcard({ firstName: 'Anis', lastName: 'Rahman', phones: ['+8801700000000'] }))
```

| Builder                                                                                                                              | Produces               | Notes                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------- |
| `payload.text(s)`                                                                                                                    | plain text             | non-empty                                                                                               |
| `payload.url(s)`                                                                                                                     | URL                    | adds `https://` if there is no scheme                                                                   |
| `payload.wifi({ ssid, password?, security?, hidden? })`                                                                              | `WIFI:T:WPA;S:…;P:…;;` | escapes `\ ; , : "`; `security` is `WPA` (default with a password), `WEP`, `SAE` or `nopass`            |
| `payload.email({ to, cc?, bcc?, subject?, body? })`                                                                                  | `mailto:`              | recipients validated; text percent-encoded                                                              |
| `payload.phone(number)`                                                                                                              | `tel:`                 | use international format (`+880…`)                                                                      |
| `payload.sms({ number, message?, scheme? })`                                                                                         | `SMSTO:+1555:hi`       | `scheme: 'sms'` gives the RFC 5724 form `sms:+1555?body=hi`                                             |
| `payload.whatsapp({ number, message? })`                                                                                             | `https://wa.me/…`      |                                                                                                         |
| `payload.geo({ latitude, longitude, altitude?, query? })`                                                                            | `geo:lat,lng`          | ranges validated                                                                                        |
| `payload.vcard({ firstName?, lastName?, fullName?, organization?, jobTitle?, phones?, emails?, urls?, address?, note?, birthday? })` | vCard 3.0              | phones and emails may carry a `type`                                                                    |
| `payload.mecard(…)`                                                                                                                  | MeCard                 | same fields as `vcard`; much smaller, so a more scannable code                                          |
| `payload.event({ title, start, end?, location?, description? })`                                                                     | iCalendar `VEVENT`     | `'2026-12-31'` = all-day, `'2026-12-31T18:00'` = local time, a `Date` or a string with `Z`/offset = UTC |
| `payload.crypto({ address, coin?, amount?, label?, message? })`                                                                      | BIP 21 (`bitcoin:…`)   | for Bitcoin-style coins; `coin` is the URI scheme                                                       |
| `payload.otp({ secret, account, issuer?, type?, algorithm?, digits?, period?, counter? })`                                           | `otpauth://`           | secret must be base32; HOTP needs `counter`                                                             |
| `payload.epc({ name, iban, bic?, amount?, remittance?, reference?, info? })`                                                         | SEPA "GiroCode"        | IBAN checksum validated; euros only                                                                     |

Invalid input throws a `RangeError` with a specific message (bad email, out-of-range latitude, wrong IBAN checksum, ...).
{% endraw %}
