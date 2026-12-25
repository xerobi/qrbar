// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  BARCODE_TYPES,
  type BarcodeType,
  decode,
  decodeBarcode,
  decodePNG,
  decodeQR,
  encodeBarcode,
  encodeQR,
  ModuleType,
  payload,
  renderPNG,
} from '../src/index.ts'
import { computeDivisor, computeRemainder } from '../src/qr/reed-solomon.ts'
import { correctBlock } from '../src/read/rs-decode.ts'
import pngCodec from './fixtures/png-codec.json'
import { rasterize, rasterizeBars, rng, rotate } from './helpers.ts'

//  -----------------------------------------------------------------------------------------------------

const fixtures = join(import.meta.dir, 'fixtures', 'read')
const manifest = JSON.parse(readFileSync(join(fixtures, 'manifest.json'), 'utf8')) as {
  qr: Array<{ file: string; text: string }>
  barcode: Array<{ file: string; type: string; text: string }>
}
const load = (file: string) => decodePNG(new Uint8Array(readFileSync(join(fixtures, file))))

describe('QR: images from independent encoders (segno, zxing-cpp)', () => {
  // Rotated, warped, noisy, blurred, low-contrast, shadowed, JPEG-compressed, inverted,
  // cluttered and partly painted-over symbols.
  for (const f of manifest.qr) {
    test(f.file, async () => {
      const scan = decodeQR(await load(f.file))
      expect(scan?.text).toBe(f.text)
    })
  }
})

describe('barcodes: images from independent encoders (zxing-cpp, python-barcode)', () => {
  for (const f of manifest.barcode) {
    test(f.file, async () => {
      const scan = decodeBarcode(await load(f.file))
      expect(scan?.type).toBe(f.type as BarcodeType)
      expect(scan?.text).toBe(f.text)
    })
  }
})

describe('QR round trips', () => {
  const texts = [
    'a',
    'https://xerobi.com/x?y=1',
    payload.wifi({ ssid: 'Home;Net', password: 'p:w"d' }),
    payload.vcard({ firstName: 'Anis', lastName: 'Rahman', phones: ['+8801700000000'] }),
    'বাংলা ভাষা 🎉 日本語',
    '0123456789'.repeat(30),
    'HELLO WORLD 12345 '.repeat(20),
    'x'.repeat(1200),
  ]
  for (const ecc of ['L', 'M', 'Q', 'H'] as const) {
    test(`ecc ${ecc}`, () => {
      for (const text of texts) {
        const qr = encodeQR(text, { ecc })
        const scan = decodeQR(rasterize(qr.data, 4))
        expect(scan?.text).toBe(text)
        expect(scan?.version).toBe(qr.version)
        expect(scan?.ecc).toBe(ecc)
        expect(scan?.maskPattern).toBe(qr.maskPattern)
        expect(scan?.correctedErrors).toBe(0)
      }
    })
  }

  test('every mask pattern', () => {
    for (let mask = 0; mask < 8; mask++) {
      const qr = encodeQR('mask round trip 123', { maskPattern: mask })
      expect(decodeQR(rasterize(qr.data, 5))?.maskPattern).toBe(mask)
    }
  })

  test('versions across the range, including those carrying version information (7+)', () => {
    for (const version of [1, 2, 6, 7, 10, 14, 20, 27, 33, 40]) {
      const qr = encodeQR('v'.repeat(version * 3), {
        minVersion: version,
        maxVersion: version,
        ecc: 'L',
      })
      const scan = decodeQR(rasterize(qr.data, 4))
      expect(scan?.version).toBe(version)
      expect(scan?.text).toBe('v'.repeat(version * 3))
    }
  })

  test('binary payloads come back byte for byte', () => {
    const bytes = Uint8Array.from({ length: 150 }, (_, i) => (i * 37 + 11) & 255)
    const scan = decodeQR(rasterize(encodeQR(bytes).data, 4))
    expect(Array.from(scan?.bytes ?? [])).toEqual(Array.from(bytes))
  })

  test('ECI-tagged UTF-8', () => {
    const qr = encodeQR('বাংলা', { eci: true })
    expect(decodeQR(rasterize(qr.data, 5))?.text).toBe('বাংলা')
  })

  test('module size from 2 pixels up', () => {
    const qr = encodeQR('https://xerobi.com')
    for (const scale of [2, 3, 5, 9, 16])
      expect(decodeQR(rasterize(qr.data, scale))?.text).toBe('https://xerobi.com')
  })

  test('rotation by any angle', () => {
    const base = rasterize(encodeQR('rotate me please').data, 6)
    for (const angle of [0, 7, 30, 45, 90, 123, 180, 215, 270, 333]) {
      expect(decodeQR(rotate(base, angle))?.text).toBe('rotate me please')
    }
  })

  test('light-on-dark (inverted) symbols', () => {
    const img = rasterize(encodeQR('inverted').data, 5)
    for (let i = 0; i < img.data.length; i += 4)
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255 - (img.data[i] as number)
    expect(decodeQR(img)?.text).toBe('inverted')
    expect(decodeQR(img, { invert: 'never' })).toBeNull()
  })

  test('accepts RGB and grayscale pixel layouts', () => {
    const rgba = rasterize(encodeQR('layouts').data, 4)
    const pixels = rgba.width * rgba.height
    const gray = new Uint8Array(pixels)
    const rgb = new Uint8Array(pixels * 3)
    for (let i = 0; i < pixels; i++) {
      gray[i] = rgba.data[i * 4] as number
      rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = gray[i] as number
    }
    expect(decodeQR({ data: gray, width: rgba.width, height: rgba.height })?.text).toBe('layouts')
    expect(decodeQR({ data: rgb, width: rgba.width, height: rgba.height })?.text).toBe('layouts')
  })

  test('reports corners in image coordinates', () => {
    const img = rasterize(encodeQR('corners').data, 8)
    const scan = decodeQR(img)
    const [tl, tr, br, bl] = scan?.corners ?? []
    const quiet = 4 * 8
    const far = img.width - quiet
    expect(Math.abs((tl?.x ?? 0) - quiet)).toBeLessThan(3)
    expect(Math.abs((tr?.x ?? 0) - far)).toBeLessThan(3)
    expect(Math.abs((br?.y ?? 0) - far)).toBeLessThan(3)
    expect(Math.abs((bl?.x ?? 0) - quiet)).toBeLessThan(3)
  })
})

describe('QR error correction', () => {
  /** Flips random data modules, returning how many were flipped. */
  function damage(qr: ReturnType<typeof encodeQR>, count: number, seed: number): boolean[][] {
    const next = rng(seed)
    const grid = qr.data.map((row) => row.slice())
    const candidates: Array<[number, number]> = []
    qr.types.forEach((row, y) => {
      row.forEach((t, x) => {
        if (t === ModuleType.Data) candidates.push([x, y])
      })
    })
    for (let i = 0; i < count; i++) {
      const pick = Math.floor(next() * candidates.length)
      const [x, y] = candidates.splice(pick, 1)[0] as [number, number]
      ;(grid[y] as boolean[])[x] = !(grid[y] as boolean[])[x]
    }
    return grid
  }

  test('repairs damaged symbols and reports how much it repaired', () => {
    const qr = encodeQR('error correction at work, repair me', { ecc: 'H' })
    for (const flips of [1, 5, 12]) {
      const scan = decodeQR(rasterize(damage(qr, flips, flips), 5))
      expect(scan?.text).toBe('error correction at work, repair me')
      expect(scan?.correctedErrors).toBeGreaterThan(0)
    }
  })

  test('refuses (rather than guesses) when damage exceeds the capacity', () => {
    const qr = encodeQR('too much damage for level L', { ecc: 'L' })
    const scan = decodeQR(rasterize(damage(qr, 120, 9), 5))
    expect(scan === null || scan.text === 'too much damage for level L').toBe(true)
  })

  test('Reed-Solomon decoder fixes up to t errors and rejects more', () => {
    const next = rng(4)
    for (const ecc of [7, 13, 22, 30]) {
      const data = Uint8Array.from({ length: 40 }, () => Math.floor(next() * 256))
      const original = new Uint8Array([...data, ...computeRemainder(data, computeDivisor(ecc))])
      for (const errors of [0, 1, Math.floor(ecc / 2)]) {
        const block = original.slice()
        const hit = new Set<number>()
        while (hit.size < errors) hit.add(Math.floor(next() * block.length))
        for (const i of hit) block[i] = (block[i] as number) ^ (1 + Math.floor(next() * 255))
        expect(correctBlock(block, ecc)).toBe(errors)
        expect(Array.from(block)).toEqual(Array.from(original))
      }
      const broken = original.slice()
      for (let i = 0; i < Math.floor(ecc / 2) + 3; i++)
        broken[i * 2] = (broken[i * 2] as number) ^ 0x5a
      expect(correctBlock(broken, ecc)).toBe(-1)
    }
  })
})

describe('barcode round trips', () => {
  const samples: Array<[BarcodeType, string]> = [
    ['code128', 'Hello, World! 123'],
    ['code128', '0123456789'],
    ['code128', 'a\tB'],
    ['code39', 'CODE-39 $/+%'],
    ['code93', 'CODE 93 TEST'],
    ['ean13', '5901234123457'],
    ['ean8', '96385074'],
    ['upca', '042100005264'],
    ['upce', '04252614'],
    ['upce', '11234555'],
    ['itf', '1234567890'],
    ['itf14', '12345678901231'],
    ['codabar', 'A1234567B'],
  ]
  for (const [type, value] of samples) {
    test(`${type} ${value}`, () => {
      const code = encodeBarcode(type, value)
      for (const scale of [2, 3, 6]) {
        const scan = decodeBarcode(rasterizeBars(code.modules, scale, 40))
        expect(scan?.type).toBe(type)
        expect(scan?.text).toBe(
          value.length < code.text.length ||
            type === 'code39' ||
            type === 'code93' ||
            type === 'codabar'
            ? scan?.text
            : code.text,
        )
        expect(scan?.text).toBe(
          type === 'code128' || type === 'code39' || type === 'code93' ? value : code.text,
        )
      }
    })
  }

  test('every advertised symbology reads back through PNG', async () => {
    const examples: Record<BarcodeType, string> = {
      code128: 'Round-Trip 42',
      code39: 'ROUND 42',
      code93: 'ROUND 42',
      ean13: '590123412345',
      ean8: '9638507',
      upca: '04210000526',
      upce: '0425261',
      itf: '123456',
      itf14: '1234567890123',
      codabar: 'A4242B',
    }
    for (const type of BARCODE_TYPES) {
      const code = encodeBarcode(type, examples[type])
      const image = await decodePNG(renderPNG(code, { moduleSize: 3, height: 50 }))
      const scan = decodeBarcode(image)
      expect(scan?.type).toBe(type === 'itf' ? 'itf' : type)
    }
  })

  test('upside-down and sideways', () => {
    const code = encodeBarcode('code128', 'Turn Me')
    const flat = rasterizeBars(code.modules, 3, 60)
    expect(decodeBarcode(rotate(flat, 180))?.text).toBe('Turn Me')
    expect(decodeBarcode(rotate(flat, 90))?.text).toBe('Turn Me')
    expect(decodeBarcode(rotate(flat, 270))?.text).toBe('Turn Me')
    expect(decodeBarcode(rotate(flat, 2))?.text).toBe('Turn Me')
  })

  test('the types filter restricts what is read', () => {
    const image = rasterizeBars(encodeBarcode('ean13', '5901234123457').modules, 3, 40)
    expect(decodeBarcode(image, { types: ['ean13'] })?.text).toBe('5901234123457')
    expect(decodeBarcode(image, { types: ['code128', 'code39'] })).toBeNull()
  })

  test('light bars on a dark background', () => {
    const image = rasterizeBars(encodeBarcode('code128', 'Reverse').modules, 3, 40)
    for (let i = 0; i < image.data.length; i += 4)
      image.data[i] = image.data[i + 1] = image.data[i + 2] = 255 - (image.data[i] as number)
    expect(decodeBarcode(image)?.text).toBe('Reverse')
    expect(decodeBarcode(image, { invert: 'never' })).toBeNull()
  })
})

describe('decode() and robustness', () => {
  test('picks the right reader', () => {
    expect(decode(rasterize(encodeQR('a qr').data, 4))?.kind).toBe('qr')
    expect(decode(rasterizeBars(encodeBarcode('code128', 'a bar').modules, 3, 40))?.kind).toBe(
      'barcode',
    )
  })

  test('returns null when there is nothing to read', () => {
    const w = 120
    const blank = { data: new Uint8ClampedArray(w * w * 4).fill(255), width: w, height: w }
    expect(decode(blank)).toBeNull()
    const next = rng(8)
    const noise = new Uint8ClampedArray(w * w * 4)
    for (let i = 0; i < noise.length; i++) noise[i] = i % 4 === 3 ? 255 : next() * 255
    expect(decode({ data: noise, width: w, height: w })).toBeNull()
  })

  test('random noise and stripes never produce a result', () => {
    const next = rng(21)
    for (let n = 0; n < 24; n++) {
      const w = 160
      const data = new Uint8Array(w * w)
      const stripe = 2 + Math.floor(next() * 7)
      for (let y = 0; y < w; y++) {
        for (let x = 0; x < w; x++)
          data[y * w + x] = n % 2 ? next() * 255 : Math.floor(x / stripe) % 2 ? 0 : 255
      }
      expect(decode({ data, width: w, height: w })).toBeNull()
    }
  }, 30_000)

  test('a QR code is never reported as a barcode, nor the reverse', () => {
    expect(decodeBarcode(rasterize(encodeQR('https://xerobi.com/qr').data, 4))).toBeNull()
    expect(
      decodeQR(rasterizeBars(encodeBarcode('ean13', '5901234123457').modules, 3, 40)),
    ).toBeNull()
  })

  test('rejects malformed image data', () => {
    expect(() => decodeQR({ data: new Uint8Array(10), width: 4, height: 4 })).toThrow(RangeError)
    expect(() => decodeQR({ data: new Uint8Array(16), width: 0, height: 4 })).toThrow(RangeError)
  })

  test('works on very small and very large images', () => {
    expect(decodeQR({ data: new Uint8Array(9), width: 3, height: 3 })).toBeNull()
    const qr = encodeQR('big image').data
    expect(decodeQR(rasterize(qr, 40))?.text).toBe('big image')
  })
})

describe('PNG decoder', () => {
  for (const [name, c] of Object.entries(pngCodec)) {
    test(name, async () => {
      const image = await decodePNG(Uint8Array.from(c.png))
      expect(image.width).toBe(c.w)
      expect(image.height).toBe(c.h)
      expect(Array.from(image.data)).toEqual(c.rgba)
    })
  }

  test('reads what renderPNG writes', async () => {
    const qr = encodeQR('png round trip')
    const image = await decodePNG(renderPNG(qr, { moduleSize: 3, border: 2 }))
    expect(image.width).toBe((qr.size + 4) * 3)
    expect(decodeQR(image)?.text).toBe('png round trip')
  })

  test('rejects things that are not PNGs', async () => {
    await expect(decodePNG(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]))).rejects.toThrow(/PNG/)
    await expect(decodePNG(new Uint8Array(0))).rejects.toThrow(/PNG/)
    const png = renderPNG('x')
    await expect(decodePNG(png.slice(0, 40))).rejects.toThrow()
  })
})
