import { execFileSync } from 'node:child_process'
import { accessSync, constants, copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const candidates = process.env.CHROME_BIN ? [process.env.CHROME_BIN] : [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ...(process.env.PATH || '').split(delimiter).flatMap(dir =>
    ['google-chrome', 'chromium', 'chromium-browser', 'chrome.exe'].map(name => join(dir, name))),
]
const chrome = candidates.find(file => {
  try { accessSync(file, constants.X_OK); return true } catch { return false }
})
if (!chrome) throw new Error('Chrome/Chromium not found. Set CHROME_BIN to its executable.')

const modules = process.env.DSH_BROWSER_MODULES || join(here, '../../scripts/node_modules')
const dir = mkdtempSync(join(tmpdir(), 'workbench-browser-'))
try {
  for (const name of ['react', 'react-dom']) {
    const file = join(modules, name, 'umd', name + '.production.min.js')
    try { copyFileSync(file, join(dir, name + '.js')) } catch (cause) {
      throw new Error('Set DSH_BROWSER_MODULES to node_modules containing React and ReactDOM 18 (see test/browser/README.md)', { cause })
    }
  }
  // Expose the private components in this temporary copy only. Keep the factory intact.
  const source = readFileSync(join(here, '../../lib/client.js'), 'utf8')
  const marker = 'return module.exports'
  if (source.split(marker).length !== 2) throw new Error('Client factory export changed')
  writeFileSync(join(dir, 'client.js'), source.replace(marker,
    'Object.assign(exports, { ServersManager, RemoteFilesPanel, SshGuideEntry, WorkbenchPage, WorkbenchTerminal, createDownloadActions, filesTransferPercent }); return module.exports'))
  copyFileSync(join(here, 'scenarios.js'), join(dir, 'scenarios.js'))
  const page = join(dir, 'index.html')
  writeFileSync(page, `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'">
    <body><pre id="result">No result</pre><main></main>
    <script src="react.js"></script><script src="react-dom.js"></script>
    <script src="scenarios.js"></script><script src="client.js"></script>`)
  const html = execFileSync(chrome, [
    '--headless', '--disable-background-networking', '--disable-component-update', '--no-first-run',
    '--no-default-browser-check', '--user-data-dir=' + join(dir, 'profile'),
    '--dump-dom', '--virtual-time-budget=15000', pathToFileURL(page).href,
  ], { stdio: 'pipe', encoding: 'utf8', timeout: 30000, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024 })
  const result = html.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]
  if (!result?.startsWith('PASS:')) throw new Error(result || 'Missing test report')
  console.log(result)
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}
