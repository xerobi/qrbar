// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { type BarcodeScan, decodeBarcode, type ReadBarcodeOptions } from './barcode.ts'
import type { ImageLike } from './image.ts'
import { decodeQR, type QrScan, type ReadQrOptions } from './qr.ts'

//  -----------------------------------------------------------------------------------------------------

export type { BarcodeScan, ReadBarcodeOptions } from './barcode.ts'
export { decodeBarcode } from './barcode.ts'
export type { ImageLike, Point } from './image.ts'
export { decodePNG } from './png.ts'
export type { QrScan, ReadQrOptions } from './qr.ts'
export { decodeQR } from './qr.ts'

/** Options for `decode`: the QR and barcode options combined. */
export type ReadOptions = ReadQrOptions & ReadBarcodeOptions

/**
 * Reads whatever code is in the image: a QR code first, then a linear barcode.
 *
 * @returns the decoded symbol, or `null` if nothing could be read.
 */
export function decode(image: ImageLike, options: ReadOptions = {}): QrScan | BarcodeScan | null {
  return decodeQR(image, options) ?? decodeBarcode(image, options)
}
