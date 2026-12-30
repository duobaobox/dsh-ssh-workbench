import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const pkg = JSON.parse(readFileSync('package.json'))
const file = `dist/${pkg.name}-${pkg.version}.tgz`
const files = execFileSync('tar', ['-tzf', file], { encoding: 'utf8' }).trim().split(/\r?\n/)
for (const path of files) {
  assert.ok(path.startsWith('package/'))
  assert.doesNotMatch(path, /^package[/](scripts|test|src|node_modules)[/]|[.](node|gyp)$|[/](install[.]js|[.][.])$/)
}
for (const path of ['package.json', pkg.main, 'lib/client.js', 'cordis.patch.yml', 'vendor/ssh2/lib/index.js', 'vendor/NOTICE.md', 'vendor/node_modules/asn1/package.json']) {
  assert.ok(files.includes(`package/${path}`), path)
  const bytes = execFileSync('tar', ['-xOf', file, `package/${path}`], { maxBuffer: 16 * 1024 * 1024 })
  assert.ok(bytes.equals(readFileSync(path)), `Stale package entry: ${path}`)
}
for (const key of ['preinstall', 'install', 'postinstall']) assert.ok(!pkg.scripts[key])
assert.ok(!pkg.dependencies && !pkg.optionalDependencies)
console.log(`Verified ${file} (${files.length} files)`)
