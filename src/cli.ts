#!/usr/bin/env node
// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

import pkg from '../package.json' with { type: 'json' }
import {
  BARCODE_TYPES,
  type BarcodeType,
  type ContactOptions,
  DOT_STYLES,
  type DotStyle,
  decode,
  decodePNG,
  encodeBarcode,
  encodeQR,
  payload,
  renderANSI,
  renderPNG,
  renderSVG,
  renderUnicode,
  renderUnicodeCompact,
} from './index.ts'

//  -----------------------------------------------------------------------------------------------------

const HELP = `qrbar ${pkg.version} - QR code and barcode generator

Usage
  qrbar qr <text>                    QR code from text ("-" or no text reads stdin)
  qrbar barcode <type> <value>       barcode (see "qrbar types")
  qrbar <qr-type> [args] [options]   structured QR code (see below)
  qrbar read <image.png>             read a QR code or barcode from a PNG ("-" = stdin)
  qrbar types                        list QR types and barcode types

QR types
  url <url>                          qrbar url example.com
  wifi --ssid <name> [--password <pw>] [--security WPA|WEP|SAE|nopass] [--hidden]
  email <to...> [--cc --bcc --subject --body]
  phone <number>
  sms <number> [--message <text>] [--scheme smsto|sms]
  whatsapp <number> [--message <text>]
  geo <lat> <lng> [--altitude <m>] [--query <label>]
  vcard | mecard [--first-name --last-name --full-name --org --job-title
                  --phone (repeatable) --email (repeatable) --url (repeatable)
                  --street --city --region --postal-code --country --note --birthday]
  event --title <t> --start <date> [--end <date> --location <l> --description <d>]
  crypto <address> [--coin bitcoin] [--amount <n> --label <l> --message <m>]
  otp --secret <base32> --account <name> [--issuer --algorithm --digits --period]
  epc --name <beneficiary> --iban <iban> [--bic --amount --reference --remittance --info]

Output
  -f, --format <fmt>     svg | png | terminal | unicode | ansi | compact
                         (default: terminal on a TTY, otherwise svg)
  -o, --output <file>    write to a file; format is inferred from .svg / .png / .txt
      --size <px>        pixels per module (svg, png)
      --border <n>       quiet zone in modules (QR default 4, barcode default 10)
      --fg <color>       foreground colour      --bg <color>   background colour
      --invert           swap dark and light
      --height <n>       barcode bar height (px for svg/png, lines for text)
      --no-text          omit the human-readable text under a barcode

Style options (QR, svg and png only)
      --dot-style <s>    square | dots | rounded | classy | classy-rounded | extra-rounded
      --corner-style <s> shape of the corner rings (same values)
      --corner-dot-style <s>   shape of the corner centres (same values)
      --corner-color <color>   --corner-dot-color <color>
      --logo <file>      centre logo; png output needs a PNG logo (ECC defaults to H)
      --logo-size <n>    logo width as a fraction of the code (default 0.2)
      --logo-padding <n> clear space around the logo in modules (default 0.5)
      --logo-bg <color>  plate behind the logo
      --logo-radius <n>  logo corner rounding, 0 (sharp) to 0.5 (circle), default 0.2

QR options
      --ecc <L|M|Q|H>    error correction level (default M)
      --boost-ecc        raise the level when it costs no extra size
      --min-version <n>  smallest symbol version (1-40)
      --eci              prefix a UTF-8 ECI header
      --fnc1             mark as GS1 (separate variable-length fields with ASCII 29)

Barcode options
      --checksum         add a check character (code39, itf)

  -h, --help             show this help
  -v, --version          show the version

Read options
      --json             print the full result as JSON (type, text, version, corners, ...)

Examples
  qrbar read ticket.png
  qrbar qr "https://xerobi.com" -o site.svg
  qrbar wifi --ssid Home --password hunter22 -o wifi.png
  qrbar barcode ean13 590123412345 -f terminal
  echo "hello" | qrbar qr - -f unicode
`

const QR_TYPES = [
  'url',
  'wifi',
  'email',
  'phone',
  'sms',
  'whatsapp',
  'geo',
  'vcard',
  'mecard',
  'event',
  'crypto',
  'otp',
  'epc',
] as const

const str = { type: 'string' } as const
const many = { type: 'string', multiple: true } as const
const flag = { type: 'boolean' } as const

const options = {
  format: { type: 'string', short: 'f' },
  output: { type: 'string', short: 'o' },
  size: str,
  border: str,
  fg: str,
  bg: str,
  invert: flag,
  height: str,
  'no-text': flag,
  'dot-style': str,
  'corner-style': str,
  'corner-dot-style': str,
  'corner-color': str,
  'corner-dot-color': str,
  logo: str,
  'logo-size': str,
  'logo-padding': str,
  'logo-bg': str,
  'logo-radius': str,
  ecc: str,
  'boost-ecc': flag,
  'min-version': str,
  eci: flag,
  fnc1: flag,
  checksum: flag,
  json: flag,
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
  // QR type fields
  ssid: str,
  password: str,
  security: str,
  hidden: flag,
  cc: many,
  bcc: many,
  subject: str,
  body: str,
  message: str,
  scheme: str,
  altitude: str,
  query: str,
  'first-name': str,
  'last-name': str,
  'full-name': str,
  org: str,
  'job-title': str,
  phone: many,
  email: many,
  url: many,
  street: str,
  city: str,
  region: str,
  'postal-code': str,
  country: str,
  note: str,
  birthday: str,
  title: str,
  start: str,
  end: str,
  location: str,
  description: str,
  coin: str,
  amount: str,
  label: str,
  secret: str,
  account: str,
  issuer: str,
  algorithm: str,
  digits: str,
  period: str,
  counter: str,
  'otp-type': str,
  name: str,
  iban: str,
  bic: str,
  reference: str,
  remittance: str,
  info: str,
} as const

type Values = ReturnType<
  typeof parseArgs<{ options: typeof options; allowPositionals: true }>
>['values']

class UsageError extends Error {}

function need<T>(value: T | undefined, what: string): T {
  if (value === undefined || value === '') throw new UsageError(`missing ${what}`)
  return value
}

function int(value: string | undefined, name: string): number | undefined {
  if (value === undefined) return undefined
  const n = Number(value)
  if (!Number.isFinite(n)) throw new UsageError(`${name} must be a number (got "${value}")`)
  return n
}

function contact(v: Values): ContactOptions {
  const has = (...k: (string | undefined)[]) => k.some((x) => x !== undefined)
  return {
    firstName: v['first-name'],
    lastName: v['last-name'],
    fullName: v['full-name'],
    organization: v.org,
    jobTitle: v['job-title'],
    phones: v.phone,
    emails: v.email,
    urls: v.url,
    address: has(v.street, v.city, v.region, v['postal-code'], v.country)
      ? {
          street: v.street,
          city: v.city,
          region: v.region,
          postalCode: v['postal-code'],
          country: v.country,
        }
      : undefined,
    note: v.note,
    birthday: v.birthday,
  }
}

type Builder = (v: Values, p: string[]) => string

const BUILDERS: Record<(typeof QR_TYPES)[number], Builder> = {
  url: (_, p) => payload.url(need(p[0], 'URL')),
  wifi: (v) =>
    payload.wifi({
      ssid: need(v.ssid, '--ssid'),
      password: v.password,
      security: v.security as 'WPA' | 'WEP' | 'SAE' | 'nopass' | undefined,
      hidden: v.hidden,
    }),
  email: (v, p) => {
    if (p.length === 0) throw new UsageError('missing recipient')
    return payload.email({ to: p, cc: v.cc, bcc: v.bcc, subject: v.subject, body: v.body })
  },
  phone: (_, p) => payload.phone(need(p[0], 'phone number')),
  sms: (v, p) =>
    payload.sms({
      number: need(p[0], 'phone number'),
      message: v.message,
      scheme: v.scheme as 'smsto' | 'sms' | undefined,
    }),
  whatsapp: (v, p) => payload.whatsapp({ number: need(p[0], 'phone number'), message: v.message }),
  geo: (v, p) =>
    payload.geo({
      latitude: need(int(p[0], 'latitude'), 'latitude'),
      longitude: need(int(p[1], 'longitude'), 'longitude'),
      altitude: int(v.altitude, '--altitude'),
      query: v.query,
    }),
  vcard: (v) => payload.vcard(contact(v)),
  mecard: (v) => payload.mecard(contact(v)),
  event: (v) =>
    payload.event({
      title: need(v.title, '--title'),
      start: need(v.start, '--start'),
      end: v.end,
      location: v.location,
      description: v.description,
    }),
  crypto: (v, p) =>
    payload.crypto({
      address: need(p[0], 'address'),
      coin: v.coin,
      amount: v.amount,
      label: v.label,
      message: v.message,
    }),
  otp: (v) =>
    payload.otp({
      type: v['otp-type'] as 'totp' | 'hotp' | undefined,
      secret: need(v.secret, '--secret'),
      account: need(v.account, '--account'),
      issuer: v.issuer,
      algorithm: v.algorithm as 'SHA1' | 'SHA256' | 'SHA512' | undefined,
      digits: int(v.digits, '--digits') as 6 | 7 | 8 | undefined,
      period: int(v.period, '--period'),
      counter: int(v.counter, '--counter'),
    }),
  epc: (v) =>
    payload.epc({
      name: need(v.name, '--name'),
      iban: need(v.iban, '--iban'),
      bic: v.bic,
      amount: int(v.amount, '--amount'),
      reference: v.reference,
      remittance: v.remittance,
      info: v.info,
    }),
}

const FORMATS = ['svg', 'png', 'terminal', 'unicode', 'ansi', 'compact'] as const
type Format = (typeof FORMATS)[number]

function pickFormat(v: Values): Format {
  const explicit = v.format
  if (explicit) {
    if (!(FORMATS as readonly string[]).includes(explicit)) {
      throw new UsageError(`unknown format "${explicit}" (use ${FORMATS.join(', ')})`)
    }
    return explicit as Format
  }
  const out = v.output?.toLowerCase()
  if (out?.endsWith('.png')) return 'png'
  if (out?.endsWith('.svg')) return 'svg'
  if (out?.endsWith('.txt')) return 'compact'
  return process.stdout.isTTY && !out ? 'terminal' : 'svg'
}

const LOGO_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  gif: 'image/gif',
}

function styleFlags(v: Values) {
  const style = (name: 'dot-style' | 'corner-style' | 'corner-dot-style') => {
    const value = v[name]
    if (value !== undefined && !(DOT_STYLES as readonly string[]).includes(value)) {
      throw new UsageError(`unknown --${name} "${value}" (use ${DOT_STYLES.join(', ')})`)
    }
    return value as DotStyle | undefined
  }
  return {
    dotStyle: style('dot-style'),
    cornerStyle: style('corner-style'),
    cornerDotStyle: style('corner-dot-style'),
    cornerColor: v['corner-color'],
    cornerDotColor: v['corner-dot-color'],
  }
}

function logoPlacement(v: Values) {
  return {
    size: int(v['logo-size'], '--logo-size'),
    padding: int(v['logo-padding'], '--logo-padding'),
    background: v['logo-bg'],
    radius: int(v['logo-radius'], '--logo-radius'),
  }
}

function svgLogo(v: Values) {
  if (!v.logo) return undefined
  const type = LOGO_TYPES[v.logo.split('.').pop()?.toLowerCase() ?? '']
  if (!type) throw new UsageError(`--logo must be a ${Object.keys(LOGO_TYPES).join(', ')} file`)
  const src = `data:${type};base64,${readFileSync(v.logo).toString('base64')}`
  return { ...logoPlacement(v), src }
}

async function pngLogo(v: Values) {
  if (!v.logo) return undefined
  const image = await decodePNG(new Uint8Array(readFileSync(v.logo))).catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error)
    throw new UsageError(`png output needs a PNG logo (${reason})`)
  })
  return { ...logoPlacement(v), image }
}

function readStdin(): string {
  const text = readFileSync(0, 'utf8')
  return text.replace(/\r?\n$/, '')
}

async function run(argv: string[]): Promise<void> {
  const { values: v, positionals } = parseArgs({ args: argv, options, allowPositionals: true })
  if (v.help || argv.length === 0) {
    process.stdout.write(HELP)
    return
  }
  if (v.version) {
    process.stdout.write(`${pkg.version}\n`)
    return
  }

  const [command, ...rest] = positionals
  if (command === 'types') {
    process.stdout.write(
      `QR types:      ${QR_TYPES.join(', ')}, qr (plain text)\nBarcode types: ${BARCODE_TYPES.join(', ')}\n`,
    )
    return
  }

  if (command === 'read') {
    const source = need(rest[0], 'image file')
    const bytes = new Uint8Array(source === '-' ? readFileSync(0) : readFileSync(source))
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      throw new UsageError('JPEG is not supported; convert the image to PNG first')
    }
    const image = await decodePNG(bytes).catch((error: unknown) => {
      throw new UsageError(error instanceof Error ? error.message : String(error))
    })
    const scan = decode(image, { invert: v.invert ? 'only' : 'auto' })
    if (!scan) {
      process.stderr.write('qrbar: no QR code or barcode found\n')
      process.exitCode = 1
      return
    }
    if (v.json) {
      const { bytes: raw, ...rest } = scan as typeof scan & { bytes?: Uint8Array }
      const out = raw ? { ...rest, bytes: Array.from(raw) } : rest
      process.stdout.write(`${JSON.stringify(out, null, 2)}\n`)
    } else {
      process.stdout.write(`${scan.text}\n`)
    }
    return
  }

  const qrOptions = {
    ecc: (v.ecc ?? (v.logo ? 'H' : undefined)) as 'L' | 'M' | 'Q' | 'H' | undefined,
    boostEcc: v['boost-ecc'],
    minVersion: int(v['min-version'], '--min-version') ?? (v.logo ? 2 : undefined),
    eci: v.eci,
    fnc1: v.fnc1,
  }
  const border = int(v.border, '--border')
  const size = int(v.size, '--size')
  const height = int(v.height, '--height')
  const showText = v['no-text'] ? false : undefined

  let code: ReturnType<typeof encodeQR> | ReturnType<typeof encodeBarcode>
  if (command === 'barcode') {
    const type = need(rest[0], 'barcode type')
    if (!(BARCODE_TYPES as readonly string[]).includes(type)) {
      throw new UsageError(`unknown barcode type "${type}" (use ${BARCODE_TYPES.join(', ')})`)
    }
    code = encodeBarcode(type as BarcodeType, need(rest[1], 'barcode value'), {
      checksum: v.checksum,
    })
  } else if (command === 'qr') {
    const text = rest.length === 0 || rest[0] === '-' ? readStdin() : rest.join(' ')
    code = encodeQR(need(text, 'text'), qrOptions)
  } else if (command && command in BUILDERS) {
    code = encodeQR(BUILDERS[command as keyof typeof BUILDERS](v, rest), qrOptions)
  } else {
    throw new UsageError(command ? `unknown command "${command}"` : 'missing command')
  }

  const format = pickFormat(v)
  const common = { border, invert: v.invert }
  const styles = styleFlags(v)
  const styled = Boolean(v.logo) || Object.values(styles).some((x) => x !== undefined)
  if (styled && format !== 'svg' && format !== 'png') {
    throw new UsageError('logo and style options need svg or png output (use -f or -o)')
  }
  let output: string | Uint8Array
  switch (format) {
    case 'svg':
      output = renderSVG(code, {
        ...common,
        ...styles,
        logo: svgLogo(v),
        moduleSize: size,
        foreground: v.fg,
        background: v.bg,
        height,
        text: showText,
      })
      break
    case 'png':
      output = renderPNG(code, {
        ...common,
        ...styles,
        logo: await pngLogo(v),
        moduleSize: size,
        foreground: v.fg,
        background: v.bg,
        height,
      })
      break
    case 'unicode':
      output = renderUnicode(code, { ...common, height, text: showText })
      break
    case 'ansi':
      output = renderANSI(code, { ...common, height, text: showText })
      break
    case 'compact':
      output = renderUnicodeCompact(code, { ...common, height, text: showText })
      break
    default:
      output = renderUnicodeCompact(code, { ...common, height, text: showText, ansi: true })
  }

  if (v.output) {
    writeFileSync(v.output, output)
    return
  }
  if (typeof output !== 'string') {
    if (process.stdout.isTTY)
      throw new UsageError('refusing to write PNG data to a terminal; use -o <file>')
    process.stdout.write(output)
    return
  }
  process.stdout.write(output.endsWith('\n') ? output : `${output}\n`)
}

try {
  await run(process.argv.slice(2))
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write(`qrbar: ${message}\n`)
  if (error instanceof UsageError) process.stderr.write('Run "qrbar --help" for usage.\n')
  process.exitCode = error instanceof UsageError ? 2 : 1
}
