// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

// Smoke test of the built package under plain Node (no Bun): run after `bun run build`.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

//  -----------------------------------------------------------------------------------------------------

const root = new URL('../', import.meta.url)
const lib = await import(new URL('dist/index.js', root))

const svg = lib.renderSVG('https://xerobi.com')
assert.ok(svg.startsWith('<svg'), 'svg output')
assert.equal(lib.encodeQR('hello').version, 1)
assert.equal(lib.encodeBarcode('ean13', '590123412345').text, '5901234123457')
assert.equal(lib.payload.wifi({ ssid: 'A', password: 'b' }), 'WIFI:T:WPA;S:A;P:b;;')
assert.equal(lib.renderPNG('x')[1], 0x50, 'png signature')

// Reading: generate, rasterise to PNG, decode the PNG, read it back
const qrPng = lib.renderPNG(lib.payload.wifi({ ssid: 'Smoke', password: 'test' }), {
  moduleSize: 5,
})
const qrScan = lib.decodeQR(await lib.decodePNG(qrPng))
assert.equal(qrScan?.text, 'WIFI:T:WPA;S:Smoke;P:test;;', 'QR read back')
const barPng = lib.renderPNG(lib.encodeBarcode('code128', 'Smoke-42'), {
  moduleSize: 3,
  height: 40,
})
const barScan = lib.decode(await lib.decodePNG(barPng))
assert.equal(barScan?.kind, 'barcode')
assert.equal(barScan?.text, 'Smoke-42', 'barcode read back')

// The library bundle must stay runtime-agnostic: no Node built-ins.
const bundle = readFileSync(new URL('dist/index.js', root), 'utf8')
assert.ok(!/from\s+["'](node:|fs|path|zlib|buffer)/.test(bundle), 'library imports a Node built-in')
assert.ok(!/\bBuffer\b|process\./.test(bundle), 'library references a Node global')

// require() of an ES module (Node >= 20.19 / 22.12)
const required = createRequire(import.meta.url)('../dist/index.js')
assert.equal(typeof required.encodeQR, 'function', 'require() works')

// CLI binary
const cli = new URL('dist/cli.js', root).pathname
const run = (...args) => execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8' })
assert.match(run('--version'), /^\d+\.\d+\.\d+/)
assert.ok(run('qr', 'hello').startsWith('<svg'))
assert.ok(run('barcode', 'code128', 'Hello', '-f', 'unicode').includes('Hello'))
const dir = mkdtempSync(join(tmpdir(), 'qrbar-smoke-'))
run('qr', 'cli round trip', '-o', join(dir, 'x.png'))
assert.equal(run('read', join(dir, 'x.png')).trim(), 'cli round trip', 'CLI read')
rmSync(dir, { recursive: true })

console.log(`smoke ok on node ${process.version}`)
