// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import pkg from '../package.json'
import { renderPNG } from '../src/index.ts'

//  -----------------------------------------------------------------------------------------------------

function cli(args: string[], stdin?: string) {
  const proc = Bun.spawnSync([process.execPath, 'src/cli.ts', ...args], {
    cwd: join(import.meta.dir, '..'),
    stdin: stdin === undefined ? 'ignore' : new TextEncoder().encode(stdin),
  })
  return {
    code: proc.exitCode,
    out: proc.stdout.toString(),
    err: proc.stderr.toString(),
    raw: proc.stdout,
  }
}

describe('cli', () => {
  test('--version and --help', () => {
    expect(cli(['--version']).out.trim()).toBe(pkg.version)
    const help = cli(['--help'])
    expect(help.code).toBe(0)
    expect(help.out).toContain('Usage')
    expect(cli([]).out).toContain('Usage')
  })

  test('types lists everything', () => {
    const out = cli(['types']).out
    expect(out).toContain('wifi')
    expect(out).toContain('ean13')
  })

  test('qr to svg when piped', () => {
    const r = cli(['qr', 'hello'])
    expect(r.code).toBe(0)
    expect(r.out).toStartWith('<svg')
  })

  test('reads stdin', () => {
    const fromStdin = cli(['qr', '-'], 'hello\n').out
    expect(fromStdin).toBe(cli(['qr', 'hello']).out)
  })

  test('barcode in text form', () => {
    const r = cli(['barcode', 'ean13', '590123412345', '-f', 'unicode'])
    expect(r.code).toBe(0)
    expect(r.out).toContain('5901234123457')
  })

  test('writes a PNG file and infers the format from the extension', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qrbar-'))
    try {
      const file = join(dir, 'wifi.png')
      expect(cli(['wifi', '--ssid', 'Home', '--password', 'pw', '-o', file]).code).toBe(0)
      expect([...readFileSync(file).subarray(0, 4)]).toEqual([137, 80, 78, 71])
    } finally {
      rmSync(dir, { recursive: true })
    }
  })

  test('structured types produce the same code as the API', () => {
    const viaCli = cli(['wifi', '--ssid', 'Home', '--password', 'pw']).out
    const viaQr = cli(['qr', 'WIFI:T:WPA;S:Home;P:pw;;']).out
    expect(viaCli).toBe(viaQr)
  })

  test('vcard with repeated flags', () => {
    const out = cli([
      'vcard',
      '--first-name',
      'A',
      '--phone',
      '+8801700000000',
      '--phone',
      '+8801800000000',
      '-f',
      'compact',
    ]).out
    expect(out.length).toBeGreaterThan(0)
  })

  test('data errors exit 1, usage errors exit 2', () => {
    const data = cli(['barcode', 'ean13', '123'])
    expect(data.code).toBe(1)
    expect(data.err).toContain('qrbar:')
    expect(cli(['nope']).code).toBe(2)
    expect(cli(['barcode', 'bogus', '1']).code).toBe(2)
    expect(cli(['wifi']).code).toBe(2)
    expect(cli(['qr', 'x', '-f', 'bmp']).code).toBe(2)
  })
})

describe('cli read', () => {
  const dir = () => mkdtempSync(join(tmpdir(), 'qrbar-read-'))

  test('reads back what it generates', () => {
    const d = dir()
    try {
      const qr = join(d, 'qr.png')
      const bar = join(d, 'bar.png')
      cli(['wifi', '--ssid', 'Home', '--password', 'pw', '-o', qr])
      cli(['barcode', 'ean13', '590123412345', '-o', bar, '--size', '3'])
      expect(cli(['read', qr]).out.trim()).toBe('WIFI:T:WPA;S:Home;P:pw;;')
      expect(cli(['read', bar]).out.trim()).toBe('5901234123457')
      const json = JSON.parse(cli(['read', bar, '--json']).out)
      expect(json).toMatchObject({ kind: 'barcode', type: 'ean13', text: '5901234123457' })
      const qrJson = JSON.parse(cli(['read', qr, '--json']).out)
      expect(qrJson).toMatchObject({ kind: 'qr', version: 2, ecc: 'M' })
    } finally {
      rmSync(d, { recursive: true })
    }
  })

  test('reads from stdin', () => {
    const png = renderPNG('from stdin')
    const proc = Bun.spawnSync([process.execPath, 'src/cli.ts', 'read', '-'], {
      cwd: join(import.meta.dir, '..'),
      stdin: png,
    })
    expect(proc.stdout.toString().trim()).toBe('from stdin')
  })

  test('exit codes: 1 when nothing is found, 2 for unusable input', () => {
    const d = dir()
    try {
      const blank = join(d, 'blank.png')
      Bun.write(blank, renderPNG(' ', { foreground: '#ffffff' }))
      expect(cli(['read', blank]).code).toBe(1)
      expect(cli(['read']).code).toBe(2)
      expect(cli(['read', join(d, 'missing.png')]).code).not.toBe(0)
    } finally {
      rmSync(d, { recursive: true })
    }
  })
})
