// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

/**
 * Releases a version: checks the project, bumps the version, commits, tags and pushes.
 * The pushed tag starts `release.yml`, which publishes to npm and GitHub Packages and
 * creates the GitHub release.
 *
 * Usage: `bun run publish <patch|minor|major|tag> [--tag <dist-tag>] [--dry-run]`
 *
 * @packageDocumentation
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

//  -----------------------------------------------------------------------------------------------------

const USAGE = `Usage: bun run publish <command> [options]

  patch | minor | major   bump the version and release it
  tag                     release the version already in package.json

  --tag <name>            prerelease on an npm dist-tag, for example --tag beta
  --dry-run               run the checks and print the steps without releasing`

/**
 * Computes the next version.
 *
 * @param current - Version such as `1.2.3` or `1.2.4-beta.0`.
 * @param command - `patch`, `minor`, `major` or `tag`.
 * @param distTag - Prerelease channel, if any.
 * @returns The version to release.
 */
function nextVersion(current: string, command: string, distTag?: string): string {
  if (command === 'tag') return current
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([a-z0-9-]+)\.(\d+))?$/.exec(current)
  if (!match) throw new Error(`Unsupported version "${current}"`)
  const [major, minor, patch] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const pre = match[4]

  // A prerelease already holds its target number if it covers the requested bump.
  const covered =
    pre !== undefined &&
    (command === 'patch' || (command === 'minor' && patch === 0) || (minor === 0 && patch === 0))
  let base = `${major}.${minor}.${patch}`
  if (!covered) {
    if (command === 'major') base = `${major + 1}.0.0`
    else if (command === 'minor') base = `${major}.${minor + 1}.0`
    else base = `${major}.${minor}.${patch + 1}`
  }
  if (!distTag) return base
  const count = covered && pre === distTag ? Number(match[5]) + 1 : 0
  return `${base}-${distTag}.${count}`
}

/**
 * Runs a program and returns its trimmed output.
 *
 * @param file - Program name.
 * @param args - Arguments, passed without a shell.
 * @returns Standard output.
 */
function read(file: string, ...args: string[]): string {
  return execFileSync(file, args, { encoding: 'utf8' }).trim()
}

/**
 * Runs a program with its output shown.
 *
 * @param file - Program name.
 * @param args - Arguments, passed without a shell.
 */
function run(file: string, ...args: string[]): void {
  execFileSync(file, args, { stdio: 'inherit' })
}

/** Parses the arguments and performs the release. */
function main(): void {
  const args = process.argv.slice(2)
  // `npm publish` also runs this script as a lifecycle hook, without arguments.
  if (args.length === 0) {
    console.log(USAGE)
    return
  }

  let command: string | undefined
  let distTag: string | undefined
  let dryRun = false
  for (let index = 0; index < args.length; index++) {
    const arg = args[index] as string
    if (arg === '--dry-run') dryRun = true
    else if (arg === '--tag') distTag = args[++index] ?? ''
    else if (['patch', 'minor', 'major', 'tag'].includes(arg) && !command) command = arg
    else throw new Error(`Unknown argument "${arg}"\n\n${USAGE}`)
  }
  if (!command) throw new Error(USAGE)
  if (distTag !== undefined && (!/^[a-z][a-z0-9-]*$/.test(distTag) || distTag === 'latest')) {
    throw new Error('--tag needs a lowercase name other than "latest", such as beta')
  }
  if (distTag && command === 'tag') throw new Error('--tag works with patch, minor or major')

  const source = readFileSync('package.json', 'utf8')
  const current = (JSON.parse(source) as { version: string }).version
  const version = nextVersion(current, command, distTag)
  const gitTag = `v${version}`

  const problems: string[] = []
  if (read('git', 'status', '--porcelain'))
    problems.push('The working tree has uncommitted changes.')
  if (read('git', 'branch', '--show-current') !== 'main') problems.push('You are not on main.')
  if (read('git', 'tag', '--list', gitTag)) problems.push(`Tag ${gitTag} already exists.`)
  if (problems.length > 0) {
    if (!dryRun) throw new Error(problems.join('\n'))
    console.warn(`A real run would stop here:\n${problems.join('\n')}\n`)
  }

  run('bun', 'run', 'verify')

  const steps: [string, ...string[]][] = [
    ...(command === 'tag'
      ? []
      : ([
          ['git', 'add', 'package.json'],
          ['git', 'commit', '-m', `chore(release): ${gitTag}`],
        ] as [string, ...string[]][])),
    ['git', 'tag', '-a', gitTag, '-m', gitTag],
    ['git', 'push', '--atomic', 'origin', 'main', gitTag],
  ]

  console.log(`\nReleasing ${current} -> ${version} (npm dist-tag: ${distTag ?? 'from version'})`)
  if (dryRun) {
    for (const step of steps) console.log(`  would run: ${step.join(' ')}`)
    return
  }
  if (command !== 'tag') {
    writeFileSync(
      'package.json',
      source.replace(`"version": "${current}"`, `"version": "${version}"`),
    )
  }
  try {
    for (const [file, ...rest] of steps) run(file, ...rest)
  } catch (error) {
    // If the release commit never happened, put the old version back.
    if (command !== 'tag' && read('git', 'status', '--porcelain', 'package.json')) {
      run('git', 'restore', '--staged', '--worktree', 'package.json')
    }
    throw error
  }
  console.log('\nDone. Watch the Release workflow with: gh run watch')
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
