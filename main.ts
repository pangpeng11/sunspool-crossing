import { chmodSync, copyFileSync, lstatSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildDossier } from './vendor/makefun-game.ts'

// The grader mounts the source read-only and reads the output as a different user.
process.umask(0o022)
const outputPath = process.env.MAKEFUN_OUTPUT_DIR ?? '/output'
mkdirSync(outputPath, { recursive: true })
const output = realpathSync(outputPath)
if (readdirSync(output).length) throw Error('Use an empty output directory')

function copyTree(source: string, target: string) {
  const entry = lstatSync(source)
  if (entry.isFile()) {
    copyFileSync(source, target)
    chmodSync(target, 0o644)
    return
  }
  if (!entry.isDirectory()) throw Error(`Expected a plain file or directory at ${source}`)
  if (source === output) throw Error('Keep output outside the input trees')

  mkdirSync(target)
  for (const name of readdirSync(source)) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(name)) throw Error(`Invalid output name: ${name}`)
    copyTree(join(source, name), join(target, name))
  }
}

for (const tree of ['game', 'screenshots']) {
  copyTree(join(import.meta.dirname, tree), join(output, tree))
}

const dossier = buildDossier(output, {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
})
if (dossier.byteLength > 1536 * 1024) throw Error('Dossier exceeds 1.5 MiB')
writeFileSync(join(output, 'dossier.json'), dossier)
