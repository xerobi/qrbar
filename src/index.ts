// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

export type { BarcodeLabel, BarcodeOptions, BarcodeResult, BarcodeType } from './barcode/index.ts'
export { BARCODE_TYPES, encodeBarcode } from './barcode/index.ts'
export type {
  ContactOptions,
  CryptoOptions,
  EmailOptions,
  EpcOptions,
  EventOptions,
  GeoOptions,
  OtpOptions,
  SmsOptions,
  WhatsAppOptions,
  WifiOptions,
} from './payload.ts'
export { payload } from './payload.ts'
export type { QrInput, QrOptions, QrResult } from './qr/encode.ts'
export { encodeQR } from './qr/encode.ts'
export { ModuleType } from './qr/matrix.ts'
export type { QrEcc } from './qr/tables.ts'
export type {
  BarcodeScan,
  ImageLike,
  Point,
  QrScan,
  ReadBarcodeOptions,
  ReadOptions,
  ReadQrOptions,
} from './read/index.ts'
export { decode, decodeBarcode, decodePNG, decodeQR } from './read/index.ts'
export type { Code, RenderInput, RenderOptions } from './render/input.ts'
export type { PngLogo, PngOptions } from './render/png.ts'
export { renderPNG, renderPNGDataURL, svgToDataURL } from './render/png.ts'
export type { DotStyle, LogoPlacement, StyleOptions } from './render/style.ts'
export { DOT_STYLES } from './render/style.ts'
export type { SvgLogo, SvgOptions } from './render/svg.ts'
export { renderSVG } from './render/svg.ts'
export type { CompactOptions, TextOptions, UnicodeOptions } from './render/text.ts'
export { renderANSI, renderUnicode, renderUnicodeCompact } from './render/text.ts'
