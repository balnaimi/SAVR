#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'

const candidateFiles = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8' }
)
  .split('\0')
  .filter(Boolean)

const forbiddenPaths = [
  /(^|\/)\.cache(\/|$)/,
  /(^|\/)\.reference(\/|$)/,
  /(^|\/)\.scratch(\/|$)/,
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)dist(\/|$)/,
  /(^|\/)coverage(\/|$)/,
  /(^|\/)test-results(\/|$)/,
  /(^|\/)playwright-report(\/|$)/
]

const forbiddenNames = [
  /^\.env(\.|$)/,
  /^\.envrc$/,
  /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/,
  /\.(pem|key|p12|pfx)$/i,
  /^github-token$/,
  /^\.forgejo-token$/
]

const secretPatterns = [
  {
    name: 'GitHub token',
    pattern: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/
  },
  {
    name: 'GitHub fine-grained token',
    pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/
  },
  {
    name: 'Private key block',
    pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/
  },
  {
    name: 'AWS access key',
    pattern: /\bAKIA[0-9A-Z]{16}\b/
  },
  {
    name: 'Slack token',
    pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/
  }
]

const failures = []
for (const file of candidateFiles) {
  if (forbiddenPaths.some((pattern) => pattern.test(file))) {
    failures.push(`${file}: private or generated path must not be committed`)
  }
  if (forbiddenNames.some((pattern) => pattern.test(basename(file)))) {
    failures.push(`${file}: credential file name must not be committed`)
  }
}

const tokenPath = '.cache/github-token'
const localToken = existsSync(tokenPath) ? readFileSync(tokenPath, 'utf8').trim() : null

let scanned = 0
for (const file of candidateFiles) {
  if (forbiddenPaths.some((pattern) => pattern.test(file))) continue
  let content
  try {
    const buffer = readFileSync(file)
    if (buffer.includes(0)) continue
    content = buffer.toString('utf8')
  } catch {
    continue
  }
  scanned += 1

  if (localToken && localToken.length >= 16 && content.includes(localToken)) {
    failures.push(`${file}: contains the local GitHub token from ${tokenPath}`)
  }
  for (const rule of secretPatterns) {
    if (rule.pattern.test(content)) failures.push(`${file}: looks like a ${rule.name}`)
  }
}

if (failures.length > 0) {
  console.error('Security check failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}

console.log(
  `Security check passed: ${scanned} text files scanned, ${candidateFiles.length} candidate files checked.`
)
