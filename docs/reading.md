# Reading codes

::: v-pre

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

:::
