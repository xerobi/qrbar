// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

/**
 * Builders for structured QR Code content ("QR types"): Wi-Fi, vCard, URLs, calendar events…
 *
 * Every builder returns a plain string, so the result goes straight into `encodeQR()` or any
 * renderer. Inputs are validated and escaped according to each format's rules.
 */

// ---------------------------------------------------------------------------------------------
// Helpers

function fail(message: string): never {
  throw new RangeError(message)
}

function requireText(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.trim() === '') fail(`${name} is required`)
  return value as string
}

/** Escapes `\ ; , :` and `"` with a backslash (Wi-Fi and MeCard syntax). */
function escapeBackslash(value: string, chars: string): string {
  let out = ''
  for (const ch of value) out += ch === '\\' || chars.includes(ch) ? `\\${ch}` : ch
  return out
}

/** Escapes a TEXT value for vCard / iCalendar. */
function escapeIcal(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
}

function query(params: Record<string, string | undefined>): string {
  const parts: string[] = []
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') parts.push(`${key}=${encodeURIComponent(value)}`)
  }
  return parts.length ? `?${parts.join('&')}` : ''
}

const EMAIL_REGEX = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/

function checkEmail(address: string): string {
  const trimmed = address.trim()
  if (!EMAIL_REGEX.test(trimmed)) fail(`Invalid email address: "${address}"`)
  return trimmed
}

/** Decimal number without exponent notation, trimmed of trailing zeros. */
function decimal(value: number, places: number): string {
  let s = value.toFixed(places)
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '')
  return s
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0')
}

// ---------------------------------------------------------------------------------------------
// Plain text and URLs

/** Plain text, validated to be non-empty. */
export function text(value: string): string {
  return requireText(value, 'text')
}

/**
 * A web address. A missing scheme defaults to `https://`.
 * @throws {RangeError} if the result is not a valid absolute URL.
 */
export function url(value: string): string {
  const trimmed = requireText(value, 'url').trim()
  // "scheme://…" and "mailto:x"-style schemes count; "host:8080/path" is a host and port.
  const hasScheme = /^[a-z][a-z0-9+.-]*:(?:\/\/|(?!\d+(?:\/|$)))/i.test(trimmed)
  const withScheme = hasScheme ? trimmed : `https://${trimmed}`
  try {
    new URL(withScheme)
  } catch {
    fail(`Invalid URL: "${value}"`)
  }
  return withScheme
}

// ---------------------------------------------------------------------------------------------
// Communication

/** Fields of a `mailto:` payload. */
export interface EmailOptions {
  /** One or more recipients. */
  to: string | string[]
  /** Carbon copy recipients. */
  cc?: string | string[]
  /** Blind carbon copy recipients. */
  bcc?: string | string[]
  /** Subject line. */
  subject?: string
  /** Message text. */
  body?: string
}

const list = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value]

/** A `mailto:` link that opens a pre-filled draft. */
export function email(options: EmailOptions): string {
  const to = list(options.to).map(checkEmail)
  if (to.length === 0) fail('email: at least one recipient is required')
  const cc = list(options.cc).map(checkEmail)
  const bcc = list(options.bcc).map(checkEmail)
  return `mailto:${to.join(',')}${query({
    cc: cc.join(',') || undefined,
    bcc: bcc.join(',') || undefined,
    subject: options.subject,
    body: options.body,
  })}`
}

function normalizePhone(value: string, name: string): string {
  const trimmed = requireText(value, name).trim()
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) fail(`Invalid ${name}: "${value}"`)
  const digits = trimmed.replace(/\D/g, '')
  if (digits.length < 3 || digits.length > 15) fail(`Invalid ${name}: "${value}"`)
  return (trimmed.startsWith('+') ? '+' : '') + digits
}

/** A `tel:` link. Use the international format (`+8801…`) for best results. */
export function phone(number: string): string {
  return `tel:${normalizePhone(number, 'phone number')}`
}

/** Fields of an SMS payload. */
export interface SmsOptions {
  number: string
  message?: string
  /**
   * `smsto` (`SMSTO:+1555:hi`) is the form most generators and scanners use; `sms` is the
   * RFC 5724 URI (`sms:+1555?body=hi`).
   * @default 'smsto'
   */
  scheme?: 'smsto' | 'sms'
}

/** A pre-filled text message. */
export function sms(options: SmsOptions): string {
  const number = normalizePhone(options.number, 'phone number')
  const message = options.message ?? ''
  return options.scheme === 'sms'
    ? `sms:${number}${query({ body: message })}`
    : `SMSTO:${number}:${message}`
}

/** Fields of a WhatsApp chat link. */
export interface WhatsAppOptions {
  /** International number; digits only after normalisation. */
  number: string
  message?: string
}

/** A `wa.me` link that opens a WhatsApp chat. */
export function whatsapp(options: WhatsAppOptions): string {
  const digits = normalizePhone(options.number, 'phone number').replace(/\D/g, '')
  return `https://wa.me/${digits}${query({ text: options.message })}`
}

// ---------------------------------------------------------------------------------------------
// Wi-Fi

/** Credentials of a Wi-Fi network to join by scanning. */
export interface WifiOptions {
  /** Network name. */
  ssid: string
  password?: string
  /**
   * `WPA` covers WPA/WPA2/WPA3-personal for virtually all phones; `SAE` marks WPA3-only.
   * Defaults to `WPA` when a password is given and `nopass` otherwise.
   */
  security?: 'WPA' | 'WEP' | 'SAE' | 'nopass'
  /** Set for networks that do not broadcast their SSID. */
  hidden?: boolean
}

/** Join-a-network code understood by the iOS and Android camera apps. */
export function wifi(options: WifiOptions): string {
  const ssid = requireText(options.ssid, 'ssid')
  const security = options.security ?? (options.password ? 'WPA' : 'nopass')
  if (!['WPA', 'WEP', 'SAE', 'nopass'].includes(security)) {
    fail(`security must be WPA, WEP, SAE or nopass (got "${security}")`)
  }
  if (security !== 'nopass' && !options.password) {
    fail(`wifi: a password is required for ${security} networks`)
  }
  const esc = (v: string) => escapeBackslash(v, ';,:"')
  let out = `WIFI:T:${security};S:${esc(ssid)};`
  if (security !== 'nopass') out += `P:${esc(options.password as string)};`
  if (options.hidden) out += 'H:true;'
  return `${out};`
}

// ---------------------------------------------------------------------------------------------
// Contacts

/** Contact card fields, shared by `vcard` and `mecard`. */
export interface ContactOptions {
  firstName?: string
  lastName?: string
  /** Display name. Derived from first and last name when omitted. */
  fullName?: string
  organization?: string
  jobTitle?: string
  phones?: Array<string | { number: string; type?: 'cell' | 'work' | 'home' | 'fax' }>
  emails?: Array<string | { address: string; type?: 'work' | 'home' }>
  urls?: string[]
  address?: {
    street?: string
    city?: string
    region?: string
    postalCode?: string
    country?: string
  }
  note?: string
  /** `YYYY-MM-DD` */
  birthday?: string
}

function checkContact(c: ContactOptions): string {
  const fullName =
    c.fullName?.trim() || [c.firstName, c.lastName].filter(Boolean).join(' ').trim() || undefined
  if (!fullName && !c.organization) fail('contact: a name or organization is required')
  if (c.birthday !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(c.birthday)) {
    fail('contact: birthday must be YYYY-MM-DD')
  }
  return fullName ?? (c.organization as string)
}

/** A vCard 3.0 contact: scanning it offers to add the person to the address book. */
export function vcard(contact: ContactOptions): string {
  const fullName = checkContact(contact)
  const e = escapeIcal
  const lines = ['BEGIN:VCARD', 'VERSION:3.0']
  lines.push(`N:${e(contact.lastName ?? '')};${e(contact.firstName ?? '')};;;`)
  lines.push(`FN:${e(fullName)}`)
  if (contact.organization) lines.push(`ORG:${e(contact.organization)}`)
  if (contact.jobTitle) lines.push(`TITLE:${e(contact.jobTitle)}`)
  for (const p of contact.phones ?? []) {
    const { number, type } = typeof p === 'string' ? { number: p, type: undefined } : p
    lines.push(`TEL${type ? `;TYPE=${type.toUpperCase()}` : ''}:${normalizePhone(number, 'phone')}`)
  }
  for (const m of contact.emails ?? []) {
    const { address, type } = typeof m === 'string' ? { address: m, type: undefined } : m
    lines.push(`EMAIL${type ? `;TYPE=${type.toUpperCase()}` : ''}:${checkEmail(address)}`)
  }
  for (const u of contact.urls ?? []) lines.push(`URL:${url(u)}`)
  const a = contact.address
  if (a) {
    lines.push(
      `ADR:;;${[a.street, a.city, a.region, a.postalCode, a.country].map((v) => e(v ?? '')).join(';')}`,
    )
  }
  if (contact.birthday) lines.push(`BDAY:${contact.birthday}`)
  if (contact.note) lines.push(`NOTE:${e(contact.note)}`)
  lines.push('END:VCARD')
  return lines.join('\r\n')
}

/**
 * A MeCard contact (NTT DoCoMo). Much more compact than a vCard, so the QR code is smaller
 * and easier to scan. Supports one address and drops phone/email type labels.
 */
export function mecard(contact: ContactOptions): string {
  const fullName = checkContact(contact)
  const e = (v: string) => escapeBackslash(v, ';,:"')
  const name =
    contact.lastName || contact.firstName
      ? `${e(contact.lastName ?? '')},${e(contact.firstName ?? '')}`
      : e(fullName)
  let out = `MECARD:N:${name};`
  if (contact.organization) out += `ORG:${e(contact.organization)};`
  for (const p of contact.phones ?? []) {
    out += `TEL:${normalizePhone(typeof p === 'string' ? p : p.number, 'phone')};`
  }
  for (const m of contact.emails ?? []) {
    out += `EMAIL:${checkEmail(typeof m === 'string' ? m : m.address)};`
  }
  for (const u of contact.urls ?? []) out += `URL:${e(url(u))};`
  const a = contact.address
  if (a) {
    out += `ADR:,,${[a.street, a.city, a.region, a.postalCode, a.country].map((v) => e(v ?? '')).join(',')};`
  }
  if (contact.birthday) out += `BDAY:${contact.birthday.replace(/-/g, '')};`
  if (contact.note) out += `NOTE:${e(contact.note)};`
  return `${out};`
}

// ---------------------------------------------------------------------------------------------
// Location and calendar

/** A geographic location. */
export interface GeoOptions {
  /** Latitude, -90 to 90. */
  latitude: number
  /** Longitude, -180 to 180. */
  longitude: number
  /** Metres above sea level. */
  altitude?: number
  /** Label or search query shown by map apps (a widely supported extension). */
  query?: string
}

/** A `geo:` location that opens in the default maps app. */
export function geo(options: GeoOptions): string {
  const { latitude, longitude, altitude, query: q } = options
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    fail('latitude must be between -90 and 90')
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    fail('longitude must be between -180 and 180')
  }
  let out = `geo:${decimal(latitude, 7)},${decimal(longitude, 7)}`
  if (altitude !== undefined) {
    if (!Number.isFinite(altitude)) fail('altitude must be a number')
    out += `,${decimal(altitude, 2)}`
  }
  return out + query({ q })
}

/** A calendar event. */
export interface EventOptions {
  title: string
  /**
   * A `Date` or ISO string. Date-only strings (`2026-12-31`) make an all-day event;
   * strings without a zone (`2026-12-31T18:00`) are floating local time; anything else
   * (a `Date`, or a string with `Z`/offset) is converted to UTC.
   */
  start: Date | string
  /**
   * Same formats as `start`. For all-day events the end date is exclusive (per iCalendar);
   * omit it for a single day.
   */
  end?: Date | string
  location?: string
  description?: string
}

interface IcalTime {
  value: string
  allDay: boolean
}

function icalTime(input: Date | string, name: string): IcalTime {
  if (typeof input === 'string') {
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input)
    if (dateOnly) return { value: `${dateOnly[1]}${dateOnly[2]}${dateOnly[3]}`, allDay: true }
    const floating = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(input)
    if (floating) {
      const [, y, mo, d, h, mi, s] = floating
      return { value: `${y}${mo}${d}T${h}${mi}${s ?? '00'}`, allDay: false }
    }
  }
  const date = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(date.getTime())) fail(`event: ${name} is not a valid date: "${String(input)}"`)
  const v =
    `${pad(date.getUTCFullYear(), 4)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  return { value: v, allDay: false }
}

/** A calendar event (iCalendar VEVENT): scanning it offers to add it to the calendar. */
export function event(options: EventOptions): string {
  const title = requireText(options.title, 'title')
  const start = icalTime(options.start, 'start')
  const end = options.end === undefined ? undefined : icalTime(options.end, 'end')
  if (end && end.allDay !== start.allDay) {
    fail('event: start and end must both be all-day dates or both be date-times')
  }
  const dt = (name: string, t: IcalTime) => `${name}${t.allDay ? ';VALUE=DATE' : ''}:${t.value}`
  const lines = ['BEGIN:VEVENT', `SUMMARY:${escapeIcal(title)}`, dt('DTSTART', start)]
  if (end) lines.push(dt('DTEND', end))
  if (options.location) lines.push(`LOCATION:${escapeIcal(options.location)}`)
  if (options.description) lines.push(`DESCRIPTION:${escapeIcal(options.description)}`)
  lines.push('END:VEVENT')
  return lines.join('\r\n')
}

// ---------------------------------------------------------------------------------------------
// Payments and security

/** A cryptocurrency payment request. */
export interface CryptoOptions {
  /** URI scheme, e.g. `bitcoin`, `litecoin`, `bitcoincash`, `dogecoin`. @default 'bitcoin' */
  coin?: string
  address: string
  /** Amount in whole coins (BIP 21). */
  amount?: number | string
  label?: string
  message?: string
}

/** A BIP 21 payment request for Bitcoin-style coins. */
export function crypto(options: CryptoOptions): string {
  const coin = (options.coin ?? 'bitcoin').toLowerCase()
  if (!/^[a-z][a-z0-9+.-]*$/.test(coin)) fail(`Invalid coin scheme: "${coin}"`)
  const address = requireText(options.address, 'address').trim()
  if (/\s/.test(address)) fail('address must not contain whitespace')
  let amount: string | undefined
  if (options.amount !== undefined) {
    const n = Number(options.amount)
    if (!Number.isFinite(n) || n <= 0) fail('amount must be a positive number')
    amount = typeof options.amount === 'string' ? options.amount.trim() : decimal(n, 8)
    if (!/^\d+(\.\d+)?$/.test(amount)) fail('amount must be a plain decimal such as 0.015')
  }
  return `${coin}:${address}${query({ amount, label: options.label, message: options.message })}`
}

/** A one-time password account for authenticator apps. */
export interface OtpOptions {
  /** @default 'totp' */
  type?: 'totp' | 'hotp'
  /** Base32 shared secret. Spaces and case are ignored. */
  secret: string
  /** Account name, usually an email address. */
  account: string
  issuer?: string
  algorithm?: 'SHA1' | 'SHA256' | 'SHA512'
  digits?: 6 | 7 | 8
  /** Seconds per code (TOTP). Authenticator apps default to 30. */
  period?: number
  /** Initial counter (required for HOTP). */
  counter?: number
}

/** An `otpauth://` URI for authenticator apps (Google Authenticator key URI format). */
export function otp(options: OtpOptions): string {
  const type = options.type ?? 'totp'
  if (type !== 'totp' && type !== 'hotp') fail('otp type must be totp or hotp')
  const secret = requireText(options.secret, 'secret').replace(/[\s-]/g, '').toUpperCase()
  if (!/^[A-Z2-7]+=*$/.test(secret)) fail('otp secret must be base32 (A-Z and 2-7)')
  const account = requireText(options.account, 'account')
  const label = options.issuer
    ? `${encodeURIComponent(options.issuer)}:${encodeURIComponent(account)}`
    : encodeURIComponent(account)
  if (type === 'hotp' && options.counter === undefined) fail('otp: counter is required for hotp')
  if (
    options.counter !== undefined &&
    (!Number.isInteger(options.counter) || options.counter < 0)
  ) {
    fail('otp counter must be a non-negative integer')
  }
  if (options.period !== undefined && (!Number.isInteger(options.period) || options.period < 1)) {
    fail('otp period must be a positive integer')
  }
  const params: Record<string, string | undefined> = {
    secret,
    issuer: options.issuer,
    algorithm: options.algorithm,
    digits: options.digits === undefined ? undefined : String(options.digits),
    period: type === 'totp' && options.period !== undefined ? String(options.period) : undefined,
    counter: type === 'hotp' ? String(options.counter) : undefined,
  }
  return `otpauth://${type}/${label}${query(params)}`
}

/** A SEPA credit transfer (EPC QR code). */
export interface EpcOptions {
  /** Beneficiary name, up to 70 characters. */
  name: string
  iban: string
  bic?: string
  /** Amount in euros, 0.01 to 999999999.99. */
  amount?: number
  /** Free-text purpose of payment, up to 140 characters. Exclusive with `reference`. */
  remittance?: string
  /** Structured creditor reference (e.g. ISO 11649), up to 35 characters. */
  reference?: string
  /** Beneficiary-to-originator information, up to 70 characters. */
  info?: string
}

function ibanValid(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false
  const rearranged = iban.slice(4) + iban.slice(0, 4)
  let remainder = 0
  for (const ch of rearranged) {
    const digits = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch
    for (const d of digits) remainder = (remainder * 10 + Number(d)) % 97
  }
  return remainder === 1
}

/** A SEPA credit transfer (EPC "GiroCode") understood by most European banking apps. */
export function epc(options: EpcOptions): string {
  const name = requireText(options.name, 'name').trim()
  if (name.length > 70) fail('epc: name must be at most 70 characters')
  const iban = requireText(options.iban, 'iban').replace(/\s/g, '').toUpperCase()
  if (!ibanValid(iban)) fail('epc: invalid IBAN (checksum failed)')
  const bic = options.bic?.replace(/\s/g, '').toUpperCase() ?? ''
  if (bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)) fail('epc: invalid BIC')
  let amount = ''
  if (options.amount !== undefined) {
    if (
      !Number.isFinite(options.amount) ||
      options.amount < 0.01 ||
      options.amount > 999999999.99
    ) {
      fail('epc: amount must be between 0.01 and 999999999.99')
    }
    amount = `EUR${options.amount.toFixed(2)}`
  }
  if (options.remittance && options.reference) {
    fail('epc: use either remittance or reference, not both')
  }
  if ((options.remittance?.length ?? 0) > 140)
    fail('epc: remittance must be at most 140 characters')
  if ((options.reference?.length ?? 0) > 35) fail('epc: reference must be at most 35 characters')
  if ((options.info?.length ?? 0) > 70) fail('epc: info must be at most 70 characters')
  const out = [
    'BCD',
    '002',
    '1',
    'SCT',
    bic,
    name,
    iban,
    amount,
    '',
    options.reference ?? '',
    options.remittance ?? '',
    options.info ?? '',
  ].join('\n')
  if (new TextEncoder().encode(out).length > 331) fail('epc: payload exceeds 331 bytes')
  return out
}

/** All QR type builders, grouped for convenient access: `payload.wifi({ … })`. */
export const payload = {
  text,
  url,
  email,
  phone,
  sms,
  whatsapp,
  wifi,
  vcard,
  mecard,
  geo,
  event,
  crypto,
  otp,
  epc,
} as const
