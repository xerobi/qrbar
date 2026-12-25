// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from 'bun:test'

import { payload } from '../src/index.ts'

//  -----------------------------------------------------------------------------------------------------

describe('wifi', () => {
  test('WPA network', () => {
    expect(payload.wifi({ ssid: 'Home', password: 'secret123' })).toBe(
      'WIFI:T:WPA;S:Home;P:secret123;;',
    )
  })
  test('open and hidden networks', () => {
    expect(payload.wifi({ ssid: 'Cafe' })).toBe('WIFI:T:nopass;S:Cafe;;')
    expect(payload.wifi({ ssid: 'X', password: 'p', hidden: true })).toBe(
      'WIFI:T:WPA;S:X;P:p;H:true;;',
    )
  })
  test('escapes special characters', () => {
    expect(payload.wifi({ ssid: 'a;b:c,d"e\\f', password: 'p;w' })).toBe(
      'WIFI:T:WPA;S:a\\;b\\:c\\,d\\"e\\\\f;P:p\\;w;;',
    )
  })
  test('validates', () => {
    expect(() => payload.wifi({ ssid: '' })).toThrow(RangeError)
    expect(() => payload.wifi({ ssid: 'x', security: 'WPA' })).toThrow(/password/)
    expect(() => payload.wifi({ ssid: 'x', password: 'p', security: 'BAD' as 'WPA' })).toThrow(
      RangeError,
    )
  })
})

describe('url', () => {
  test('adds https when the scheme is missing', () => {
    expect(payload.url('example.com/a')).toBe('https://example.com/a')
    expect(payload.url('example.com:8080/x')).toBe('https://example.com:8080/x')
    expect(payload.url('localhost:3000')).toBe('https://localhost:3000')
  })
  test('keeps existing schemes', () => {
    expect(payload.url('http://a.b')).toBe('http://a.b')
    expect(payload.url('myapp://open?id=1')).toBe('myapp://open?id=1')
    expect(payload.url('mailto:a@b.co')).toBe('mailto:a@b.co')
  })
  test('rejects garbage', () => {
    expect(() => payload.url('')).toThrow(RangeError)
    expect(() => payload.url('https://')).toThrow(RangeError)
  })
})

describe('email / phone / sms / whatsapp', () => {
  test('email', () => {
    expect(payload.email({ to: 'a@b.co', subject: 'Hi there', body: 'x&y' })).toBe(
      'mailto:a@b.co?subject=Hi%20there&body=x%26y',
    )
    expect(payload.email({ to: ['a@b.co', 'c@d.co'], cc: 'e@f.co' })).toBe(
      'mailto:a@b.co,c@d.co?cc=e%40f.co',
    )
    expect(() => payload.email({ to: 'nope' })).toThrow(RangeError)
    expect(() => payload.email({ to: [] })).toThrow(RangeError)
  })
  test('phone', () => {
    expect(payload.phone('+880 1700-000000')).toBe('tel:+8801700000000')
    expect(() => payload.phone('abc')).toThrow(RangeError)
    expect(() => payload.phone('12')).toThrow(RangeError)
  })
  test('sms', () => {
    expect(payload.sms({ number: '+15551234', message: 'hello' })).toBe('SMSTO:+15551234:hello')
    expect(payload.sms({ number: '+15551234', message: 'a b', scheme: 'sms' })).toBe(
      'sms:+15551234?body=a%20b',
    )
  })
  test('whatsapp', () => {
    expect(payload.whatsapp({ number: '+880 1700 000000', message: 'Hi!' })).toBe(
      'https://wa.me/8801700000000?text=Hi!',
    )
  })
})

describe('contacts', () => {
  test('vcard', () => {
    const v = payload.vcard({
      firstName: 'Anis',
      lastName: 'Rahman',
      organization: 'Xerobi Labs',
      phones: [{ number: '+8801700000000', type: 'cell' }],
      emails: ['a@xerobi.com'],
      urls: ['xerobi.com'],
      note: 'a;b,c\nd',
    })
    expect(v.split('\r\n')).toEqual([
      'BEGIN:VCARD',
      'VERSION:3.0',
      'N:Rahman;Anis;;;',
      'FN:Anis Rahman',
      'ORG:Xerobi Labs',
      'TEL;TYPE=CELL:+8801700000000',
      'EMAIL:a@xerobi.com',
      'URL:https://xerobi.com',
      'NOTE:a\\;b\\,c\\nd',
      'END:VCARD',
    ])
  })
  test('mecard', () => {
    expect(
      payload.mecard({
        firstName: 'Anis',
        lastName: 'Rahman',
        phones: ['+8801700000000'],
        emails: ['a@b.co'],
      }),
    ).toBe('MECARD:N:Rahman,Anis;TEL:+8801700000000;EMAIL:a@b.co;;')
  })
  test('requires a name or organization', () => {
    expect(() => payload.vcard({})).toThrow(RangeError)
    expect(() => payload.vcard({ firstName: 'A', birthday: '1/1/2000' })).toThrow(RangeError)
  })
})

describe('geo', () => {
  test('formats coordinates', () => {
    expect(payload.geo({ latitude: 23.8103, longitude: 90.4125 })).toBe('geo:23.8103,90.4125')
    expect(payload.geo({ latitude: 0.0000001, longitude: -1, query: 'Dhaka City' })).toBe(
      'geo:0.0000001,-1?q=Dhaka%20City',
    )
  })
  test('validates ranges', () => {
    expect(() => payload.geo({ latitude: 91, longitude: 0 })).toThrow(RangeError)
    expect(() => payload.geo({ latitude: 0, longitude: 181 })).toThrow(RangeError)
    expect(() => payload.geo({ latitude: Number.NaN, longitude: 0 })).toThrow(RangeError)
  })
})

describe('event', () => {
  test('floating local time, UTC, and all-day', () => {
    expect(
      payload
        .event({ title: 'Launch', start: '2026-12-31T18:00', end: '2026-12-31T19:30' })
        .split('\r\n'),
    ).toEqual([
      'BEGIN:VEVENT',
      'SUMMARY:Launch',
      'DTSTART:20261231T180000',
      'DTEND:20261231T193000',
      'END:VEVENT',
    ])
    expect(payload.event({ title: 't', start: new Date(Date.UTC(2026, 0, 2, 3, 4, 5)) })).toContain(
      'DTSTART:20260102T030405Z',
    )
    expect(payload.event({ title: 't', start: '2026-05-01' })).toContain(
      'DTSTART;VALUE=DATE:20260501',
    )
  })
  test('validates', () => {
    expect(() => payload.event({ title: 't', start: 'not a date' })).toThrow(RangeError)
    expect(() =>
      payload.event({ title: 't', start: '2026-05-01', end: '2026-05-02T10:00' }),
    ).toThrow(RangeError)
    expect(() => payload.event({ title: '', start: '2026-05-01' })).toThrow(RangeError)
  })
})

describe('crypto / otp / epc', () => {
  test('crypto (BIP 21)', () => {
    expect(payload.crypto({ address: 'bc1qxyz', amount: 0.015, label: 'Tea shop' })).toBe(
      'bitcoin:bc1qxyz?amount=0.015&label=Tea%20shop',
    )
    expect(payload.crypto({ coin: 'Litecoin', address: 'L123' })).toBe('litecoin:L123')
    expect(() => payload.crypto({ address: 'x', amount: -1 })).toThrow(RangeError)
    expect(() => payload.crypto({ address: 'has space' })).toThrow(RangeError)
  })
  test('otp', () => {
    expect(
      payload.otp({ secret: 'jbsw y3dp ehpk 3pxp', account: 'a@b.co', issuer: 'Xerobi Labs' }),
    ).toBe('otpauth://totp/Xerobi%20Labs:a%40b.co?secret=JBSWY3DPEHPK3PXP&issuer=Xerobi%20Labs')
    expect(payload.otp({ type: 'hotp', secret: 'JBSWY3DP', account: 'x', counter: 5 })).toBe(
      'otpauth://hotp/x?secret=JBSWY3DP&counter=5',
    )
    expect(() => payload.otp({ secret: 'not base32!', account: 'x' })).toThrow(RangeError)
    expect(() => payload.otp({ type: 'hotp', secret: 'JBSWY3DP', account: 'x' })).toThrow(/counter/)
  })
  test('epc validates the IBAN checksum', () => {
    const out = payload.epc({
      name: 'Red Cross',
      iban: 'DE89 3704 0044 0532 0130 00',
      amount: 12.5,
      remittance: 'Donation',
    })
    expect(out.split('\n')).toEqual([
      'BCD',
      '002',
      '1',
      'SCT',
      '',
      'Red Cross',
      'DE89370400440532013000',
      'EUR12.50',
      '',
      '',
      'Donation',
      '',
    ])
    expect(() => payload.epc({ name: 'x', iban: 'DE89370400440532013001' })).toThrow(/IBAN/)
    expect(() =>
      payload.epc({ name: 'x', iban: 'DE89370400440532013000', remittance: 'a', reference: 'b' }),
    ).toThrow(RangeError)
  })
})
