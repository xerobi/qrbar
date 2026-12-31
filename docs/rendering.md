---
title: Rendering
---
{% raw %}
# Rendering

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
{% endraw %}
