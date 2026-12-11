// Smoke test of the built package under plain Node (no Bun): run after `bun run build`.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const root = new URL('../', import.meta.url)
const lib = await import(new URL('dist/index.js', root))

const svg = lib.renderSVG('https://xerobi.com')
assert.ok(svg.startsWith('<svg'), 'svg output')
assert.equal(lib.encodeQR('hello').version, 1)
assert.equal(lib.encodeBarcode('ean13', '590123412345').text, '5901234123457')
assert.equal(lib.payload.wifi({ ssid: 'A', password: 'b' }), 'WIFI:T:WPA;S:A;P:b;;')
assert.equal(lib.renderPNG('x')[1], 0x50, 'png signature')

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

console.log(`smoke ok on node ${process.version}`)
