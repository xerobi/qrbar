#!/usr/bin/env node
import { spawnSync } from 'node:child_process'

//  -----------------------------------------------------------------------------------------------------

const diff = spawnSync('git', ['diff', '--cached', '--no-ext-diff', '--unified=0', '--binary'], {
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
})

if (diff.error || diff.status !== 0) {
  console.error('Unable to read staged Git diff.')
  process.exit(2)
}

if (!diff.stdout.trim()) process.exit(0)

const scan = spawnSync('gitleaks', ['stdin', '--redact', '--no-banner'], {
  input: diff.stdout,
  encoding: 'utf8',
  stdio: ['pipe', 'inherit', 'inherit'],
  maxBuffer: 32 * 1024 * 1024,
})

if (scan.error?.code === 'ENOENT') {
  console.error('Gitleaks is required but was not found on PATH.')
  console.error('Install: https://github.com/gitleaks/gitleaks#installing')
  process.exit(2)
}

process.exit(scan.status ?? 2)
