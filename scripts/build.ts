// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

/**
 * Builds dist/: bundled ESM for the library and the CLI (Bun's bundler),
 * plus type declarations (tsc).
 */
import { chmodSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

//  -----------------------------------------------------------------------------------------------------

const root = new URL('../', import.meta.url).pathname
const dist = `${root}dist`

rmSync(dist, { recursive: true, force: true })

const library = await Bun.build({
  entrypoints: [`${root}src/index.ts`],
  outdir: dist,
  target: 'browser', // no Node or Bun APIs: runs in browsers, workers, Deno, Node and Bun
  format: 'esm',
  minify: { syntax: true, whitespace: false, identifiers: false },
})

const cli = await Bun.build({
  entrypoints: [`${root}src/cli.ts`],
  outdir: dist,
  target: 'node',
  format: 'esm',
  minify: { syntax: true, whitespace: false, identifiers: false },
})

for (const result of [library, cli]) {
  if (!result.success) {
    for (const log of result.logs) console.error(log)
    process.exit(1)
  }
}

const dts = Bun.spawnSync(['bunx', 'tsc', '-p', `${root}tsconfig.build.json`], {
  stdout: 'inherit',
  stderr: 'inherit',
})
if (dts.exitCode !== 0) process.exit(dts.exitCode ?? 1)

// tsc leaves "./x.ts" specifiers in declarations; consumers need "./x.js".
function rewriteDeclarations(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) rewriteDeclarations(path)
    else if (entry.name.endsWith('.d.ts')) {
      const source = readFileSync(path, 'utf8')
      writeFileSync(path, source.replace(/(from\s+['"]\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1.js$2'))
    }
  }
}
rewriteDeclarations(dist)

chmodSync(`${dist}/cli.js`, 0o755)
console.log('built dist/')
