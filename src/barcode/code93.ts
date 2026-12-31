// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { bitsToModules, type EncodedBarcode, fail } from './common.ts'

//  -----------------------------------------------------------------------------------------------------

/** Characters that Code 93 encodes directly. */
export const CODE93_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%'

/** 9-module patterns for CHARSET (index 0-42), then the shift characters ($) (%) (/) (+) and `*`. */
export const CODE93_PATTERNS = [
  0x114, 0x148, 0x144, 0x142, 0x128, 0x124, 0x122, 0x150, 0x112, 0x10a, 0x1a8, 0x1a4, 0x1a2, 0x194,
  0x192, 0x18a, 0x168, 0x164, 0x162, 0x134, 0x11a, 0x158, 0x14c, 0x146, 0x12c, 0x116, 0x1b4, 0x1b2,
  0x1ac, 0x1a6, 0x196, 0x19a, 0x16c, 0x166, 0x136, 0x13a, 0x12e, 0x1d4, 0x1d2, 0x1ca, 0x16e, 0x176,
  0x1ae, 0x126, 0x1da, 0x1d6, 0x132, 0x15e,
]
/** Pattern index of the start and stop character. */
export const CODE93_START_STOP = 47

function modulesFor(index: number, out: boolean[]): void {
  bitsToModules((CODE93_PATTERNS[index] as number).toString(2).padStart(9, '0'), out)
}

function checkCharacter(indices: number[], maxWeight: number): number {
  let sum = 0
  for (let i = 0; i < indices.length; i++) {
    const weight = ((indices.length - 1 - i) % maxWeight) + 1
    sum += (indices[i] as number) * weight
  }
  return sum % 47
}

/** Code 93: digits, uppercase A-Z and `- . space $ / + %`, with the two mandatory check characters. */
export function encodeCode93(value: string): EncodedBarcode {
  if (typeof value !== 'string' || value === '') fail('code93: value must not be empty')
  const indices: number[] = []
  for (const ch of value) {
    const index = CODE93_CHARSET.indexOf(ch)
    if (index < 0) {
      fail(
        `code93: unsupported character "${ch}" (allowed: 0-9 A-Z - . space $ / + %). ` +
          'Use code128 for lowercase or other characters.',
      )
    }
    indices.push(index)
  }
  const c = checkCharacter(indices, 20)
  const k = checkCharacter([...indices, c], 15)

  const modules: boolean[] = []
  modulesFor(CODE93_START_STOP, modules)
  for (const index of [...indices, c, k]) modulesFor(index, modules)
  modulesFor(CODE93_START_STOP, modules)
  modules.push(true) // termination bar
  return { text: value, modules }
}
