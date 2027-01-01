#!/usr/bin/env node
// card-precheck.mjs: finds done-whens that cannot work, before an implementer pays for them.
// Copied to scripts/. No dependencies.
//
//   node scripts/card-precheck.mjs            every unticked card in PROGRESS.md
//   node scripts/card-precheck.mjs T-171 ...  these cards
//
// ERROR (exit 1): the card is very likely to block or to pass while wrong. WARN: read the line.
// Each rule comes from a card that really blocked. It reads commands; it never runs them,
// except grep, against the stub.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const SPEC = 'docs/spec'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const section = (text, name) => text.split(new RegExp(`^## ${name}\\s*$`, 'm'))[1]?.split(/^## /m)[0] ?? ''
const files = existsSync(join(SPEC, 'tasks')) ? readdirSync(join(SPEC, 'tasks')).filter((f) => /^[A-Z]-\d{3}-.*\.md$/.test(f)) : []
let wanted = process.argv.slice(2).filter((a) => /^[A-Z]-\d{3}$/.test(a))
if (wanted.length === 0) wanted = [...read(join(SPEC, 'PROGRESS.md')).matchAll(/^- \[ \] (?:⛔ )?([A-Z]-\d{3})\b/gm)].map((m) => m[1])
const scripts = Object.keys(JSON.parse(read('package.json') || '{}').scripts ?? {})
const allCards = files.map((f) => read(join(SPEC, 'tasks', f))).join('\n')
const migratesOnDeploy = /migrat/i.test(JSON.parse(read('package.json') || '{}').scripts?.build ?? '')
const inlineTypes = /"verbatimModuleSyntax"\s*:\s*true/.test(read('tsconfig.json'))

// Splits one shell command into words, keeping quote style: enough for a grep line.
function words(cmd) {
  const out = []
  for (const m of cmd.matchAll(/'([^']*)'|"((?:\\.|[^"\\])*)"|([^\s'"]+)/g)) {
    if (m[1] !== undefined) out.push({ text: m[1], q: "'" })
    else if (m[2] !== undefined) out.push({ text: m[2].replace(/\\(["\\$`])/g, '$1'), q: '"', raw: m[2] })
    else out.push({ text: m[3], q: '' })
  }
  return out
}
const isComment = (line) => /^\s*(?:\/\/|\/\*|\*|--|#(?![0-9a-fA-F]{3}))/.test(line)

let errors = 0
let warnings = 0
for (const id of wanted) {
  const name = files.find((f) => f.startsWith(`${id}-`))
  if (!name) { console.log(`ERROR ${id}: no card file`); errors++; continue }
  const text = read(join(SPEC, 'tasks', name))
  const done = section(text, 'Done when')
  const table = section(text, 'Files')
  const say = (level, msg) => { console.log(`${level.padEnd(5)} ${id}: ${msg}`); if (level === 'ERROR') errors++; else warnings++ }
  const paths = [...table.matchAll(/^\|\s*`?([^|`]+?)`?\s*\|\s*([^|]*)\|/gm)].map((m) => ({ path: m[1], action: m[2] })).filter((r) => /[./]/.test(r.path))

  for (const line of done.split('\n')) {
    const g = line.match(/^\s*(grep\s.*?)(?:\s+#\s*(.*))?$/)
    if (g && !/[|;&]\s/.test(g[1].replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, ''))) {
      const w = words(g[1]).slice(1)
      const flags = w.filter((x) => !x.q && /^-[A-Za-z]+$/.test(x.text)).map((x) => x.text.slice(1)).join('')
      const rest = w.filter((x) => x.q || !x.text.startsWith('-'))
      const [pat, ...targets] = rest
      if (pat && flags.includes('c') && !flags.includes('r')) {
        const expect = g[2]?.match(/(?:prints?\s+)?(\d+)\b/)?.[1]
        if (expect === undefined) say('WARN', `grep -c with no expected number: ${g[1]}`)
        const fixed = flags.includes('F')
        if (!fixed && pat.q === '"' && /(?<!\\)\$[{(A-Za-z]/.test(pat.raw)) say('ERROR', `the shell expands $ inside double quotes; use grep -cF '...': ${g[1]}`)
        // A $ that is neither escaped nor an end anchor means different things to different greps.
        else if (!fixed && /(?<!\\)\$(?!$|\\?[|)])/.test(pat.text)) say('ERROR', `an unescaped $ inside the pattern is not portable; use grep -cF '...': ${g[1]}`)
        for (const t of targets) {
          const stub = join(SPEC, 'stubs', t.text)
          const row = paths.find((p) => p.path === t.text)
          // Only a file that starts as its stub keeps the stub's comments.
          const base = existsSync(stub) && (!row || /stub/i.test(row.action)) ? stub : null
          if (!base || expect === undefined) continue
          const args = [...(flags.replace(/[cq]/g, '') ? [`-${flags.replace(/[cq]/g, '')}`] : []), '-e', pat.text, base]
          const hits = spawnSync('grep', args, { encoding: 'utf8' }).stdout.split('\n').filter(Boolean)
          const comments = hits.filter((h) => isComment(h.replace(/^\d+:/, ''))).length
          if (comments > 0) {
            if (Number(expect) < comments) say('ERROR', `expects ${expect}, but ${comments} comment line(s) in the stub already match: ${g[1]}`)
            else if (Number(expect) === comments) say('ERROR', `expects ${expect}, and the stub's comments alone give that, so real code makes it fail: ${g[1]}`)
            else if (!/comment/i.test(g[2] ?? '')) say('WARN', `${comments} of the ${expect} expected lines are stub comments; say so or match code only: ${g[1]}`)
          }
        }
      }
    }
    for (const m of line.matchAll(/npm run ([\w:-]+)/g)) {
      if (line.trim().startsWith('#')) break
      if (scripts.length && !scripts.includes(m[1]) && !new RegExp(`"${m[1]}"\\s*:`).test(allCards)) say('ERROR', `npm run ${m[1]} is not in package.json and no card adds it`)
    }
  }
  const redGroup = /red-tsc|tsc --noEmit[^\n]*\|\s*grep/.test(text)
  if (redGroup && done.split('\n').some((l) => !l.trim().startsWith('#') && /\bcurl\b|next (?:dev|start)|npm run (?:dev|start|build|smoke)/.test(l))) {
    say('ERROR', 'runtime check in a card whose repo does not typecheck yet; move it to the card that turns tsc green')
  }
  if (inlineTypes && /import \{\s*type [^,}]+(?:,\s*type [^,}]+)*\s*\} from/.test(text)) say('WARN', 'every name in an import is an inline type: with verbatimModuleSyntax the module still loads. Use import type { ... }')
  if (paths.some((p) => /migrations?\/|^drizzle\/.*\.sql$/.test(p.path)) && !migratesOnDeploy && !/production|deploy/i.test(text)) say('ERROR', 'adds a migration but never says how it reaches production')
}
console.log(`\ncard-precheck: ${wanted.length} card(s), ${errors} error(s), ${warnings} warning(s)`)
process.exit(errors ? 1 : 0)
