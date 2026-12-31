// Builds docs/ (GitHub Pages) from README.md and the JSDoc in dist/*.d.ts.
// Run after `bun run build`.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

//  -----------------------------------------------------------------------------------------------------

const PAGES = {
  'getting-started': ['Install', 'Quick start'],
  'qr-codes': ['QR codes', 'QR types'],
  barcodes: ['Barcodes'],
  rendering: ['Rendering', 'Styling and logos (QR)'],
  reading: ['Reading codes'],
  cli: ['CLI', 'Error handling'],
}
// Keeps GitHub Pages' Liquid from interpreting braces in code.
const page = (title, body) =>
  `---\ntitle: ${title}\n---\n{% raw %}\n# ${title}\n\n${body.trim()}\n{% endraw %}\n`
const slug = (h) =>
  h
    .toLowerCase()
    .replace(/[^\w\- ]/g, '')
    .replaceAll(' ', '-')
const sections = readFileSync('README.md', 'utf8').split(/^(?=## )/m)
const section = (name) => sections.find((s) => s.startsWith(`## ${name}\n`)) ?? ''

const anchors = {}
for (const [file, names] of Object.entries(PAGES)) {
  for (const h of names.flatMap((n) => section(n).match(/^##+ .+$/gm) ?? [])) {
    anchors[slug(h.replace(/^#+ /, ''))] = file
  }
}

mkdirSync('docs', { recursive: true })
writeFileSync('docs/_config.yml', 'title: qrbar\ntheme: jekyll-theme-primer\n')
const index = []
for (const [file, names] of Object.entries(PAGES)) {
  const title = names[0]
  const body = names
    .map(section)
    .join('\n')
    .replace(/\]\(#([\w-]+)\)/g, (m, a) => (anchors[a] ? `](${anchors[a]}.md#${a})` : m))
  writeFileSync(`docs/${file}.md`, page(title, body))
  index.push(`- [${title}](${file}.md)`)
}

const entry = readFileSync('src/index.ts', 'utf8')
const exported = new Set(
  [...entry.matchAll(/\{([^}]*)\}/g)].flatMap((m) => m[1].split(',').map((n) => n.trim())),
)
const api = []
const DECL =
  /^(\/\*\*(?:(?!\*\/)[\s\S])*\*\/\n)?export (?:declare )?(?:async )?(?:function|const|interface|type) (\w+)[\s\S]*?(?=\n\/\*\*|\nexport |\ndeclare |(?![\s\S]))/gm
for (const file of readdirSync('dist', { recursive: true })
  .filter((f) => f.endsWith('.d.ts'))
  .sort()) {
  for (const [block, , name] of readFileSync(`dist/${file}`, 'utf8').matchAll(DECL)) {
    const isPayload = file === 'payload.d.ts'
    if (!exported.has(name) && !isPayload) continue
    const label = isPayload && !exported.has(name) && name !== 'payload' ? `payload.${name}` : name
    api.push(`## ${label}\n\n\`\`\`ts\n${block.trim()}\n\`\`\``)
  }
}
writeFileSync('docs/api.md', page('API reference', api.join('\n\n')))
index.push('- [API reference](api.md)')
writeFileSync(
  'docs/index.md',
  page('qrbar', `${sections[0].replace(/^# .*\n/, '')}\n\n${index.join('\n')}`),
)
console.log(`docs: ${Object.keys(PAGES).length + 2} pages, ${api.length} API entries`)
