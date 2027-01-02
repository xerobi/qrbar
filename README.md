# qrbar

QR codes and barcodes for any JavaScript runtime: **generate and read them, with zero dependencies.** SVG, PNG, Unicode and ANSI output, ready-made payloads for Wi-Fi, vCard, calendar events and more, a reader with error correction, and a command-line tool.

```sh
npx qrbar wifi --ssid "Home" --password "hunter22" -o wifi.png
npx qrbar read wifi.png
```

- **QR Code** (Model 2): versions 1-40, all four error-correction levels, numeric/alphanumeric/byte modes with automatic mode switching, optional UTF-8 ECI, GS1 (FNC1 first position).
- **QR types**: URL, Wi-Fi, email, phone, SMS, WhatsApp, geo location, vCard, MeCard, calendar event, crypto payment, authenticator (OTP), SEPA payment (EPC).
- **Barcodes**: Code 128, Code 39, Code 93, EAN-13, EAN-8, UPC-A, UPC-E, Interleaved 2 of 5, ITF-14, Codabar.
- **Output**: SVG, PNG (no canvas, no native code), Unicode/ANSI for terminals, `data:` URLs.
- **Reading**: decode QR codes (any rotation, perspective, damage within the error-correction limit) and all of the barcodes above, from raw pixels or a PNG file.
- **Universal**: the library uses no Node or Bun APIs, so it runs in browsers, Cloudflare Workers, Deno, Bun and Node.
- **Typed**: written in TypeScript, ships declarations.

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
| `fnc1`                      | `false`    | Mark the symbol as GS1 (FNC1 in first position); see below                                     |

Data that does not fit throws a `RangeError` explaining how many bits it needs. Empty input also throws, because a QR code with no content cannot be scanned.

**Compact encoding.** Text is split into numeric, alphanumeric and byte segments with a dynamic-programming search, so a URL with a long order number, or text with long digit runs, can fit a smaller version than single-mode encoding (for example 33x33 instead of 37x37). The result is never larger than encoding in a single mode.

### GS1 (FNC1)

Pass `fnc1: true` with a raw GS1 element string: application identifiers and values, with ASCII 29 (`\x1D`, "GS") after each variable-length field that is not the last one.

```ts
const raw = '010950600013435210ABC123\x1d21XYZ' // GTIN, batch, serial
const qr = encodeQR(raw, { fnc1: true })
```

qrbar does not build or validate element strings; use a GS1 library for that. When reading, `symbology` is the AIM identifier, and GS1 parsers usually take it in front of the text:

```ts
const scan = decodeQR(image)
if (scan?.symbology === ']Q3') parseScanData(scan.symbology + scan.text) // your GS1 parser
```

| `symbology`           | Meaning                                                  |
| --------------------- | -------------------------------------------------------- |
| `]Q1`                 | plain QR code                                            |
| `]Q3`                 | GS1 QR code (FNC1 first position)                        |
| `]Q5`                 | FNC1 second position (indicator not kept in `text`)      |
| `]Q2` `]Q4` `]Q6`     | as above, with an ECI header (`text` is already decoded) |
| `]C0` / `]C1` / `]C2` | Code 128 / GS1-128 / FNC1 second position                |

Other barcodes report `]A0` (Code 39), `]G0` (Code 93), `]E0` (EAN-13, UPC), `]E4` (EAN-8), `]I0`/`]I1` (ITF) and `]F0` (Codabar). UPC `text` is not padded to 13 digits. GS1-128 can be read but not yet generated.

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

## Rendering

| Function                                | Returns                                                 |
| --------------------------------------- | ------------------------------------------------------- |
| `renderSVG(input, options?)`            | SVG string                                              |
| `renderPNG(input, options?)`            | `Uint8Array` of a PNG (1-bit unless styled)             |
| `renderPNGDataURL(input, options?)`     | `data:image/png;base64,…`                               |
| `svgToDataURL(svg)`                     | `data:image/svg+xml;charset=utf-8,…`                    |
| `renderUnicodeCompact(input, options?)` | half-block text, two rows per line (best for terminals) |
| `renderUnicode(input, options?)`        | full-block text                                         |
| `renderANSI(input, options?)`           | ANSI background colours, readable on any theme          |

All renderers accept `border` (quiet zone in modules; **default 4 for QR, 10 for barcodes**) and `invert`. When given raw text, QR options such as `ecc` also apply.

**SVG** (`renderSVG`): `moduleSize` (px per module; default 10 for QR, 2 for barcodes), `foreground` (`'black'`), `background` (`'white'`, or `null`/`'transparent'`), `responsive` (omit `width`/`height`). Barcodes also take `height` (80), `text` (true), `fontSize` (14), `fontFamily` (`'monospace'`), `margin` (4).

**PNG** (`renderPNG`): `moduleSize` (8 for QR, 2 for barcodes), `foreground` and `background` as hex colours (`#rgb`, `#rrggbb`, with alpha, or `'transparent'`), and `height` for barcodes. Barcode PNGs contain the bars only, with no text; use SVG when you want the digits printed.

**Terminal**: `renderUnicodeCompact` and `renderUnicode` draw light modules with ink, which looks right on dark terminals; pass `invert: true` for light terminals, or use `renderUnicodeCompact(code, { ansi: true })` / `renderANSI` for explicit black-on-white colours that work everywhere. `renderUnicode` also takes `darkChar` and `lightChar`. Barcodes take `height` (lines) and `text`.

### Scanning tips

- Keep the quiet zone. The default (4 modules for QR) follows the standard; going below 2 makes some scanners fail.
- Keep strong contrast. Dark foreground on a light background scans best.
- Use `ecc: 'Q'` or `'H'` if the code will be printed on something that may wear, or overlaid with a logo. Use `L` or `M` for screens.
- For contact details, `mecard` gives a smaller (so easier to scan) code than `vcard`.

## Styling and logos (QR)

`renderSVG` and `renderPNG` can shape the modules and corner patterns, colour them, and put a logo in the middle.

```ts
import { decodePNG, renderPNG, renderSVG } from 'qrbar'

const style = {
  dotStyle: 'rounded',
  cornerStyle: 'extra-rounded',
  cornerDotStyle: 'dots',
  foreground: '#14213d',
  cornerColor: '#b00020',
  background: '#fff4e6',
} as const

const svg = renderSVG('https://xerobi.com', { ...style, logo: { src: logoDataUrl } })

const image = await decodePNG(logoPngBytes) // or a canvas ImageData
const png = renderPNG('https://xerobi.com', { ...style, logo: { image } })
```

| Option                                         | Default            | Description                                                                          |
| ---------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------ |
| `dotStyle`, `cornerStyle`, `cornerDotStyle`    | `'square'`         | `square`, `dots`, `rounded`, `classy`, `classy-rounded`, `extra-rounded`             |
| `cornerColor`, `cornerDotColor`                | foreground         | Colours of the corner rings and centres                                              |
| `background`                                   | white              | A hex colour or `'transparent'`                                                      |
| `logo.src` (SVG) / `logo.image` (PNG)          |                    | URL or `data:` URL / pixels                                                          |
| `logo.size`, `logo.padding`, `logo.background` | `0.2`, `0.5`, none | Width as a fraction of the code, clear space in modules, colour of a plate behind it |
| `logo.radius`                                  | `0.2`              | Logo and plate corner rounding: `0` sharp, `0.5` circle                              |

In SVG output `logo.radius` rounds the square logo box, so use a square logo there. With a logo, text input defaults to ECC `H` and at least version 2. A logo too large for the error-correction level throws a `RangeError`. Keep the foreground much darker than the background, and test with the phones you care about. Styled PNGs are anti-aliased RGBA. Barcodes and terminal output cannot be styled.

```sh
qrbar url xerobi.com --dot-style classy-rounded --corner-style extra-rounded \
  --corner-color "#b00020" --bg "#fff4e6" --logo logo.png -o code.png
```

## Reading codes

The reader is part of the same package and has no dependencies either. It works on pixels, so it runs anywhere: feed it `ImageData` from a `<canvas>`, a camera frame, or a PNG you decode.

```ts
import { decode, decodeQR, decodeBarcode, decodePNG } from 'qrbar'

// In a browser: pixels from a canvas (ImageData works as-is)
const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
const scan = decode(pixels) // QR first, then barcodes; null if nothing is found

// In Node, Bun or Deno: decode a PNG file first
const image = await decodePNG(new Uint8Array(await Bun.file('ticket.png').arrayBuffer()))
const qr = decodeQR(image)
if (qr) {
  qr.text // 'https://…'
  qr.symbology // ']Q1' (']Q3' for GS1)
  qr.bytes // Uint8Array of the raw payload
  qr.version // 1-40
  qr.ecc // 'L' | 'M' | 'Q' | 'H'
  qr.correctedErrors // codewords repaired by error correction
  qr.corners // [topLeft, topRight, bottomRight, bottomLeft] in image pixels
}

const bar = decodeBarcode(image) // { kind: 'barcode', type: 'ean13', text: '5901234123457', symbology: ']E0' }
```

| Function                         | Returns                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| `decode(image, options?)`        | `QrScan \| BarcodeScan \| null`: tries QR, then barcodes                              |
| `decodeQR(image, options?)`      | `QrScan \| null`                                                                      |
| `decodeBarcode(image, options?)` | `BarcodeScan \| null`                                                                 |
| `decodePNG(bytes)`               | `Promise<{ data, width, height }>` (RGBA), using the platform's `DecompressionStream` |

`image` is any `{ data, width, height }`: RGBA (like `ImageData`), RGB, or one byte per pixel for grayscale.

| Option    | Applies to | Description                                                                                               |
| --------- | ---------- | --------------------------------------------------------------------------------------------------------- |
| `invert`  | both       | `'auto'` (default) also tries light-on-dark codes when the normal pass finds nothing; `'never'`; `'only'` |
| `types`   | barcodes   | Restrict reading to some symbologies, e.g. `['ean13', 'code128']`                                         |
| `upscale` | both       | Retry on enlarged copies for very small codes (default `true`). Set `false` for live video frames         |

**What it handles.** QR codes at any rotation, with perspective distortion, uneven lighting, blur, noise, JPEG artifacts, low contrast and light-on-dark printing, down to about two pixels per module (and smaller with `upscale`). Damaged symbols are repaired with Reed-Solomon error correction, and `correctedErrors` tells you how much was repaired. Byte, numeric, alphanumeric, Kanji and ECI segments are decoded; text that is not valid UTF-8 falls back to ISO-8859-1, as the standard specifies. All ten barcode types above are read, upright, upside down or turned 90 degrees (small tilts are tolerated). Barcodes need their standard quiet zone on both sides.

**What it does not handle.** Micro QR, mirrored QR codes, and barcodes at arbitrary angles (only multiples of 90 degrees plus small tilts). Several codes in one image: the first readable one is returned. JPEG and other formats are not decoded by this package; in a browser use a canvas, elsewhere decode the image with the tool of your choice and pass the pixels in.

**Never wrong, sometimes silent.** QR results are verified by error-correction checksums, and barcode results by check digits, quiet-zone checks and agreement between several scan lines. When a code cannot be read reliably the reader returns `null` rather than guessing.

**Speed.** A frame containing a code is typically read in a few milliseconds. A frame with no code costs more, roughly 25-300 ms at 640-1280 px with `upscale: false` (the retry ladder for tiny codes multiplies that), so for live scanning pass `{ upscale: false }` and sample a few frames per second.

**Accuracy.** On 719 images of codes produced by independent encoders (segno, zxing-cpp) and degraded in 21 ways, the QR reader decoded 708 (98.5%) with no wrong results; zxing-cpp decoded 683 of the same set. On 200 barcode images (zxing-cpp, python-barcode) it decoded 194 (97%) with no wrong results. It never returned a result for 183 images of noise, stripes and checkerboards, nor when QR codes were fed to the barcode reader and the reverse. Treat these as a guide, not a guarantee: the reader is solid but less battle-tested than ZXing, and the remaining failures are extreme cases (strong warping combined with noise, codes under 2 pixels per module, large areas painted over).

## CLI

```sh
npx qrbar --help          # or install globally: bun add -g qrbar  ->  qrbar
```

```sh
qrbar qr "https://xerobi.com"                      # SVG on stdout (terminal output on a TTY)
qrbar qr "hello" -f terminal                       # draw in the terminal
qrbar qr "hello" -o hello.png --size 12            # format inferred from the extension
echo "from a pipe" | qrbar qr - -o pipe.svg

qrbar wifi --ssid Home --password hunter22 -o wifi.png
qrbar url xerobi.com
qrbar email a@b.co --subject "Hello" --body "Hi there"
qrbar geo 23.8103 90.4125 --query Dhaka
qrbar vcard --first-name Anis --last-name Rahman --phone +8801700000000 --email a@xerobi.com
qrbar event --title Launch --start 2026-12-31T18:00 --end 2026-12-31T19:00
qrbar otp --secret JBSWY3DPEHPK3PXP --account me@x.co --issuer Xerobi

qrbar barcode ean13 590123412345 -o ean.svg
qrbar barcode code128 "Hello-123" -f terminal
qrbar types                                        # list QR types and barcode types

qrbar read ticket.png                              # print what a QR code or barcode says
qrbar read ticket.png --json                       # type, text, version, corners, ...
cat ticket.png | qrbar read -                      # from stdin
```

| Flag                                                       | Meaning                                                                                               |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `-f, --format`                                             | `svg`, `png`, `terminal`, `unicode`, `ansi`, `compact`. Default: `terminal` on a TTY, otherwise `svg` |
| `-o, --output`                                             | Write to a file; format inferred from `.svg`, `.png`, `.txt`                                          |
| `--size`, `--border`, `--fg`, `--bg`, `--invert`           | Appearance (`--fg`/`--bg` must be hex colours for PNG)                                                |
| `--height`, `--no-text`                                    | Barcode bar height and the printed text                                                               |
| `--ecc`, `--boost-ecc`, `--min-version`, `--eci`, `--fnc1` | QR options                                                                                            |
| `--checksum`                                               | Add a check character (Code 39, ITF)                                                                  |

PNG data is never written to a terminal; use `-o`. `qrbar read` accepts PNG files only. Exit codes: `0` success, `1` the data cannot be encoded or no code was found, `2` usage error.

## Error handling

Encoding problems throw `RangeError` (data too long, invalid value, bad check digit) or `TypeError` (wrong input type). Messages say what to fix, so they are safe to show to users.

```ts
try {
  encodeBarcode('ean13', '5901234123450')
} catch (e) {
  // RangeError: ean13: invalid check digit (expected 7, got 0)
}
```

## Migrating from `@xerobi/qr` 0.1.x

This package replaces `@xerobi/qr`. Most calls keep working (`renderSVG('text')`, `renderANSI`, `renderUnicode`, `renderUnicodeCompact`), but a few behaviours changed on purpose:

| Before                                                                | Now                                                                                        |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `encode(data, { border })` returned the grid with the border baked in | `encodeQR(data)` returns the bare grid; the quiet zone is added by the renderer (`border`) |
| Default `border: 1`, `ecc: 'L'`                                       | Default quiet zone 4 (the standard), `ecc: 'M'`                                            |
| `renderSVG` options `pixelSize`, `blackColor`, `whiteColor`           | `moduleSize`, `foreground`, `background`                                                   |
| `renderUnicode` options `blackChar`, `whiteChar`                      | `darkChar`, `lightChar`                                                                    |
| `onEncoded` callback, `QrCodeDataType.Border`                         | removed; use the returned object                                                           |
| `Uint8Array` input threw, lone surrogates threw `URIError`            | both work                                                                                  |
| Empty input produced an unscannable symbol                            | throws `RangeError`                                                                        |
| CommonJS build                                                        | ESM only (`require()` works on Node 20.19+)                                                |

## Development

This project uses [Bun](https://bun.sh) for installs, tests and builds, and [Biome](https://biomejs.dev) for linting and formatting.

```sh
bun install            # also enables the pre-commit hook (lint + format check on staged files)
bun test               # run the tests  (bun test --coverage for coverage)
bun run check          # Biome lint + format check   (bun run fix to apply fixes)
bun run typecheck      # tsc
bun run build          # bundle with Bun, emit declarations -> dist/
bun run smoke          # exercise the built package on Node
bun run verify         # everything above, as CI does
```

The only dev dependencies are Biome, TypeScript (type-checking and `.d.ts` output) and the Bun types. There are no runtime dependencies, and there must not be any: the library has to stay runtime-agnostic, so `src/` (apart from `src/cli.ts`) must not import Node or Bun built-ins. `bun run smoke` enforces this. (The PNG decoder uses the web-standard `DecompressionStream`, which Node 18+, Bun, Deno and browsers all provide.)

### How output is verified

Unit tests cover structure, capacity limits, validation and exact payload strings. Beyond that, the encoders were checked against independent software: every QR configuration and every barcode type was decoded with ZXing (zxing-cpp), the PNG encoder's output was decoded from real image bytes, and EAN/UPC/Code 39 bit patterns were compared with an unrelated encoder (python-barcode). Golden hashes in `test/fixtures` guard QR output against regressions.

The reader is checked the other way round: `test/fixtures/read` holds images made by independent encoders (segno, zxing-cpp, python-barcode), rotated, warped, noisy, blurred, shadowed, JPEG-compressed and inverted, and the tests also round-trip everything this package generates, inject damage to prove error correction works, and check that noise never decodes to anything.

## Releasing

Releases are published to npm by GitHub Actions using [trusted publishing](https://docs.npmjs.com/trusted-publishers): there is no npm token in the repository, and every release carries a provenance attestation.

**One-time setup**

1. The repository must be `github.com/xerobi/qrbar` (the `repository.url` in `package.json` has to match the repo exactly).
2. On npmjs.com open the package, then Settings, Trusted publisher, and add **GitHub Actions** with: owner `xerobi`, repository `qrbar`, workflow filename `release.yml`, no environment, and _allow `npm publish`_.
3. A new trusted-publisher configuration must complete its first successful publish within 2 days, or it expires.
4. Afterwards set Publishing access to _Require two-factor authentication and disallow tokens_.

**Each release**, from a clean `main`:

```sh
bun run publish patch --dry-run     # run the checks and print the steps
bun run publish patch               # or minor / major
bun run publish minor --tag beta    # prerelease such as 1.4.0-beta.0 on the "beta" dist-tag
bun run publish tag                 # release the version already in package.json
```

The script runs `bun run verify`, bumps the version, commits, tags `vX.Y.Z` and pushes. The tag starts `release.yml`, which checks it against `package.json`, publishes to npm and GitHub Packages, and creates the GitHub release. Use `bun run publish`, not `bun publish`.

## Credits and license

MIT. The QR encoding core derives from [Project Nayuki's QR Code generator library](https://www.nayuki.io/page/qr-code-generator-library) via [`uqr`](https://github.com/unjs/uqr) by Anthony Fu; both copyright notices are kept in [LICENSE](./LICENSE).
