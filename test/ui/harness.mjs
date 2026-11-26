// UI smoke harness — drives a real DSH desktop window through CDP.
//
// The plugin's client half only proves itself in a live window: slot
// registration, the workbench split pane and the right-sidebar tabs are all
// wired by the host at load time. `test/client-bundle.test.js` can only assert
// source text, so every UI change used to need an ad-hoc script. This harness
// makes that script reusable.
//
// Usage:
//   node test/ui/smoke.mjs                # run every scenario
//   node test/ui/smoke.mjs files grid     # run scenarios whose name matches
//
// Environment:
//   DSH_UI_PORT     override the detected DSH web port
//   DSH_UI_HEADLESS set to 0 to watch the run in a visible Chrome window
//   DSH_UI_KEEP     set to 1 to keep the Chrome profile for inspection
//
// Requirements: macOS + Google Chrome + a running DSH Desktop instance. The
// auth cookie is minted from ~/.dsh/.credentials.yaml, so this never needs a
// manual browser login.

import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const CREDENTIALS = path.join(os.homedir(), '.dsh', '.credentials.yaml')
const CDP_TIMEOUT_MS = 20000
const PORT_PROBE_TRIES = 40

export const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

export function fail(message) {
  const error = new Error(message)
  error.isAssertion = true
  throw error
}

export function assert(condition, message) {
  if (!condition) fail(message)
}

export function assertEqual(actual, expected, message) {
  if (actual !== expected) fail(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
}

function listeningPorts() {
  const { stdout } = spawnSync('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN'], { encoding: 'utf8' })
  const ports = new Set()
  for (const line of String(stdout || '').split('\n')) {
    if (!/DeepSeek/i.test(line)) continue
    const match = line.match(/127\.0\.0\.1:(\d+)\s+\(LISTEN\)/)
    if (match) ports.add(Number(match[1]))
  }
  return [...ports].sort((a, b) => a - b)
}

/** Read the browser-session secret out of the credential store. */
export function readBrowserSecret(file = CREDENTIALS) {
  const text = fs.readFileSync(file, 'utf8')
  const lines = text.split('\n')
  let inRecord = false
  for (const line of lines) {
    if (/^\s{2}client-connection\/browser-session:\s*$/.test(line)) { inRecord = true; continue }
    if (!inRecord) continue
    const match = line.match(/^\s+secret:\s*(\S+)\s*$/)
    if (match) return match[1]
    if (/^\s{2}\S/.test(line) && !/^\s{2}client-connection/.test(line)) break
  }
  throw new Error(`browser-session secret not found in ${file}`)
}

/** Mint the `dsh-auth-<hash>` cookie the desktop web shell accepts. */
export function mintCookie(authority, secret) {
  const key = Buffer.from(secret, 'base64url')
  const name = 'dsh-auth-' + crypto.createHash('sha256').update(authority).digest('base64url')
  const now = Date.now()
  const body = Buffer.from(JSON.stringify({
    version: 1,
    authority,
    issuedAt: now,
    expiresAt: now + 7 * 24 * 3600 * 1000,
  })).toString('base64url')
  const signature = crypto.createHmac('sha256', key).update(body).digest('base64url')
  return { name, value: `v1.${body}.${signature}` }
}

/** Poll the port until `GET /` answers 200 with a cookie. */
export async function probeAuthority(port, secret) {
  for (let attempt = 0; attempt < PORT_PROBE_TRIES; attempt += 1) {
    const authority = `127.0.0.1:${port}`
    const signed = mintCookie(authority, secret)
    try {
      const response = await fetch(`http://${authority}/`, {
        headers: { cookie: `${signed.name}=${signed.value}` },
      })
      if (response.ok) {
        const body = await response.text()
        return { authority, cookie: `${signed.name}=${signed.value}`, bytes: body.length }
      }
    } catch { /* the port may still be starting up */ }
    await sleep(250)
  }
  return null
}

/** Detect the live DSH web port and return a ready-to-use session. */
export async function connect(portHint) {
  const secret = readBrowserSecret()
  const ports = []
  if (portHint) ports.push(Number(portHint))
  else if (process.env.DSH_UI_PORT) ports.push(Number(process.env.DSH_UI_PORT))
  else ports.push(...listeningPorts())
  if (ports.length === 0) throw new Error('no DeepSeek Harness listener found; is DSH Desktop running?')
  for (const port of ports) {
    const found = await probeAuthority(port, secret)
    if (found) return found
  }
  throw new Error(`could not authenticate to any DSH port: ${ports.join(', ')}`)
}

/** Minimal CDP client over the browser-level WebSocket. */
class Cdp {
  constructor(socket) {
    this.socket = socket
    this.nextId = 1
    this.pending = new Map()
    this.events = []
    socket.addEventListener('message', (event) => {
      const payload = JSON.parse(event.data)
      if (payload.id && this.pending.has(payload.id)) {
        const { resolve, reject } = this.pending.get(payload.id)
        this.pending.delete(payload.id)
        if (payload.error) reject(new Error(payload.error.message || JSON.stringify(payload.error)))
        else resolve(payload.result)
        return
      }
      if (payload.method) this.events.push(payload)
    })
  }

  static async open(url) {
    const socket = new WebSocket(url)
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`CDP socket timeout: ${url}`)), CDP_TIMEOUT_MS)
      socket.addEventListener('open', () => { clearTimeout(timer); resolve() }, { once: true })
      socket.addEventListener('error', (event) => { clearTimeout(timer); reject(new Error(`CDP socket error: ${event.message || url}`)) }, { once: true })
    })
    return new Cdp(socket)
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId
    this.nextId += 1
    const payload = { id, method, params }
    if (sessionId) payload.sessionId = sessionId
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`CDP ${method} timed out after ${CDP_TIMEOUT_MS}ms`))
      }, CDP_TIMEOUT_MS)
      this.pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolve(value) },
        reject: (error) => { clearTimeout(timer); reject(error) },
      })
      this.socket.send(JSON.stringify(payload))
    })
  }

  close() {
    try { this.socket.close() } catch { /* already closed */ }
  }
}

async function httpJson(url, options) {
  const response = await fetch(url, options)
  if (!response.ok) throw new Error(`${options?.method || 'GET'} ${url} -> ${response.status}`)
  return response.json()
}

/** Launch Chrome with remote debugging and attach to its first page target. */
export async function launchBrowser({ profileDir, headless = true } = {}) {
  const dir = profileDir || fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ui-'))
  const port = 9400 + Math.floor(Math.random() * 400)
  const args = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${dir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-features=Translate,MediaRouter',
    '--window-size=1440,900',
  ]
  if (headless) args.push('--headless=new')
  args.push('about:blank')
  const child = spawn(CHROME, args, { stdio: 'ignore', detached: false })
  let version = null
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      version = await httpJson(`http://127.0.0.1:${port}/json/version`)
      break
    } catch { await sleep(250) }
  }
  if (!version) {
    child.kill('SIGKILL')
    throw new Error('Chrome did not expose a CDP endpoint')
  }
  // Always attach to the first page target: creating extra targets leaks and
  // eventually stalls Page.navigate.
  let page = null
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const targets = await httpJson(`http://127.0.0.1:${port}/json/list`)
    page = targets.find((entry) => entry.type === 'page')
    if (page) break
    await sleep(150)
  }
  if (!page) {
    child.kill('SIGKILL')
    throw new Error('Chrome exposed no page target')
  }
  const cdp = await Cdp.open(page.webSocketDebuggerUrl)
  return { cdp, child, port, profileDir: dir }
}

/** Attach to a page-level session and enable the domains scenarios use. */
export async function attachPage(browser) {
  const { targetId } = await browser.cdp.send('Target.getTargets').then((result) => {
    const page = result.targetInfos.find((entry) => entry.type === 'page')
    if (!page) throw new Error('no page target')
    return { targetId: page.targetId }
  })
  const { sessionId } = await browser.cdp.send('Target.attachToTarget', { targetId, flatten: true })
  const page = {
    sessionId,
    send: (method, params) => browser.cdp.send(method, params, sessionId),
  }
  await page.send('Page.enable')
  await page.send('Runtime.enable')
  await page.send('Network.enable')
  return page
}

/** Install the auth cookie, then navigate. */
export async function openApp(browser, page, session) {
  const [name, ...rest] = session.cookie.split('=')
  await page.send('Network.setCookie', {
    name,
    value: rest.join('='),
    domain: '127.0.0.1',
    path: '/',
    httpOnly: false,
    secure: false,
  })
  await page.send('Page.navigate', { url: `http://${session.authority}/` })
  await waitForApp(page)
}

/** Wait until the SPA shell has mounted its sidebar. */
export async function waitForApp(page, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const ready = await evaluate(page, `Boolean(document.querySelector('button[aria-label]')) && document.body.innerText.length > 60`)
    if (ready) return
    await sleep(200)
  }
  throw new Error('the DSH shell did not mount in time')
}

/** Evaluate an expression in the page and return its JSON value. */
export async function evaluate(page, expression) {
  const result = await page.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  })
  if (result.exceptionDetails) {
    const description = result.exceptionDetails.exception?.description || result.exceptionDetails.text
    throw new Error(`page exception: ${description}`)
  }
  return result.result.value
}

/** Poll `expression` until it returns truthy. */
export async function waitFor(page, expression, { timeoutMs = 15000, label = expression } = {}) {
  const deadline = Date.now() + timeoutMs
  let last
  while (Date.now() < deadline) {
    last = await evaluate(page, expression)
    if (last) return last
    await sleep(150)
  }
  throw new Error(`timed out waiting for ${label}`)
}

/** Screenshot into `dir` and return the file path. */
export async function screenshot(page, dir, name) {
  const result = await page.send('Page.captureScreenshot', { format: 'png' })
  const file = path.join(dir, `${name}.png`)
  fs.writeFileSync(file, Buffer.from(result.data, 'base64'))
  return file
}

/**
 * Click an element by selector using real mouse input.
 *
 * `element.click()` is not equivalent: the workbench tab menu and some
 * overlay panels attach handlers that assume a trusted pointer sequence, and
 * a synthetic click can leave the CDP session waiting on a Promise that never
 * resolves.
 */
export async function click(page, selector, { index = 0, timeoutMs = 15000 } = {}) {
  const point = await waitFor(
    page,
    `(() => {
      const nodes = document.querySelectorAll(${JSON.stringify(selector)})
      const node = nodes[${index}]
      if (!node) return null
      const rect = node.getBoundingClientRect()
      if (!rect.width || !rect.height) return null
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    })()`,
    { timeoutMs, label: selector },
  )
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 })
  await sleep(120)
}

/** Hover an element, so hover-only affordances become measurable. */
export async function hover(page, selector, { index = 0 } = {}) {
  const point = await waitFor(
    page,
    `(() => {
      const node = document.querySelectorAll(${JSON.stringify(selector)})[${index}]
      if (!node) return null
      const rect = node.getBoundingClientRect()
      if (!rect.width) return null
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    })()`,
    { label: selector },
  )
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await sleep(200)
}

/** Press a key inside the page. */
export async function press(page, key, { keyCode, modifiers = 0 } = {}) {
  const params = { key, modifiers, type: 'keyDown' }
  if (keyCode) params.windowsVirtualKeyCode = keyCode
  await page.send('Input.dispatchKeyEvent', params)
  await page.send('Input.dispatchKeyEvent', { ...params, type: 'keyUp' })
  await sleep(100)
}

/** Type text into whatever currently has focus. */
export async function typeText(page, text) {
  await page.send('Input.insertText', { text })
  await sleep(100)
}

/**
 * Leave the app before the browser dies, so the page can run its unload hooks.
 *
 * The workbench closes open terminal sessions from `pagehide` through
 * `navigator.sendBeacon`. Killing Chrome outright skips that hook, so every run
 * would leak one PTY into the host; after twelve the host refuses to open any
 * more terminals and the next run fails with "too many terminals". Navigating
 * to about:blank first gives the beacon a window to leave.
 */
export async function releasePage(page) {
  if (!page) return
  try {
    await page.send('Page.navigate', { url: 'about:blank' })
  } catch { return /* the page is already gone */ }
  await sleep(1200)
}

export async function shutdown(browser, page) {
  await releasePage(page)
  try { browser.cdp.close() } catch { /* already closed */ }
  try { browser.child.kill('SIGTERM') } catch { /* already gone */ }
  await sleep(300)
  if (process.env.DSH_UI_KEEP === '1') return
  try { fs.rmSync(browser.profileDir, { recursive: true, force: true }) } catch { /* best effort */ }
}
