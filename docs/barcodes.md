---
title: Barcodes
---
{% raw %}
# Barcodes

## Barcodes

```ts
import { encodeBarcode, renderSVG } from 'qrbar'

const code = encodeBarcode('ean13', '590123412345')
code.text // '5901234123457' - the data actually encoded, with the check digit
code.modules // boolean[] - true for a bar, false for a space
renderSVG(code, { height: 100 })
```

| Type      | Input                                                                                | Check digit                         |
| --------- | ------------------------------------------------------------------------------------ | ----------------------------------- |
| `code128` | any ASCII (0-127). Switches between sets A/B/C automatically for the shortest symbol | always added                        |
| `code39`  | `0-9 A-Z - . space $ / + %`                                                          | optional (`checksum: true`, mod 43) |
| `code93`  | `0-9 A-Z - . space $ / + %`                                                          | always added (two characters)       |
| `ean13`   | 12 digits, or 13 with the check digit verified                                       | added/verified                      |
| `ean8`    | 7 or 8 digits                                                                        | added/verified                      |
| `upca`    | 11 or 12 digits                                                                      | added/verified                      |
| `upce`    | 6 digits (number system 0), 7 (system + 6), or 8 (verified)                          | added/verified                      |
| `itf`     | digits; odd length is padded with a leading `0`                                      | optional (`checksum: true`, mod 10) |
| `itf14`   | 13 digits, or 14 with the check digit verified                                       | added/verified                      |
| `codabar` | `0-9 - $ : / . +`, framed by start/stop `A`-`D` (`A`…`B` added if missing)           | none                                |

Wrong length, unsupported characters or a bad check digit throw a `RangeError` that says what is wrong (for example Code 39 points you to Code 128 for lowercase).

EAN and UPC symbols get the standard layout: extended guard bars and digits placed under each half, with the outer digits in the quiet zone. ITF-14 is encoded without bearer bars.
{% endraw %}
