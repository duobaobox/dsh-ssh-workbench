/**
 * JSON data plane for the settings page and the right-sidebar panel.
 *
 * One handler serves both carriers:
 *  - Web: `ctx.webServer.register({kind:'prefix', path:'/dsh-ssh-workbench'})`.
 *  - Desktop: the Electron shell has no webServer, so the same operations are
 *    registered as exact Connection Fetch routes under `/api/dsh-ssh-workbench/*`
 *    (GET/POST only, matching the host's route registry).
 *
 * Every browser-facing request is fenced: the WebServer carrier registers with
 * `auth: 'required'` (DSH 0.3 runs its `webserver/authorize` waterfall there)
 * and, on hosts that still expose it, `ctx.connection.requestRejection` is
 * consulted directly.
 */
import { Readable } from 'node:stream'

import { errorBody, HttpStatusError, send } from './routes/shared.js'
import { createFileRoutes } from './routes/files.js'
import { createResourceRoutes } from './routes/resources.js'
import { createCategoryRoutes } from './routes/categories.js'
import { createPreferenceRoutes } from './routes/preferences.js'
import { createTaskRoutes } from './routes/tasks.js'
import { createTerminalRoutes } from './routes/terminals.js'

const PREFIX = '/dsh-ssh-workbench'
const MAX_BODY = 8 * 1024 * 1024

// Both carriers dispatch against this exact path/method list. Keep module keys private.
const endpoints = [
  ['/servers', 'resources', ['GET']],
  ['/state', 'resources', ['GET']],
  ['/categories', 'categories', ['GET']],
  ['/categories/create', 'categories', ['POST']],
  ['/categories/rename', 'categories', ['POST']],
  ['/categories/remove', 'categories', ['POST']],
  ['/categories/reorder', 'categories', ['POST']],
  ['/known-hosts', 'resources', ['GET']],
  ['/target', 'tasks', ['GET']],
  ['/tasks', 'tasks', ['GET']],
  ['/tasks/check', 'tasks', ['POST']],
  ['/activity', 'tasks', ['GET']],
  ['/activity/clear', 'tasks', ['POST']],
  ['/prefs', 'preferences', ['GET', 'POST']],
  ['/terminal/open', 'terminals', ['POST']],
  ['/terminal/input', 'terminals', ['POST']],
  ['/terminal/resize', 'terminals', ['POST']],
  ['/terminal/close', 'terminals', ['POST']],
  ['/terminal/read', 'terminals', ['GET']],
  ['/localfs/root', 'files', ['GET']],
  ['/sftp/home', 'files', ['GET', 'POST']],
  ['/server/create', 'resources', ['POST']],
  ['/server/update', 'resources', ['POST']],
  ['/server/remove', 'resources', ['POST']],
  ['/server/test', 'resources', ['POST']],
  ['/server/warm', 'resources', ['POST']],
  ['/server/trust', 'resources', ['POST']],
  ['/server/credential', 'resources', ['POST']],
  ['/server/credential/reveal', 'resources', ['POST']],
  ['/server/reorder', 'resources', ['POST']],
  ['/sftp/list', 'files', ['POST']],
  ['/sftp/read', 'files', ['POST']],
  ['/sftp/open-write', 'files', ['POST']],
  ['/sftp/stage', 'files', ['POST']],
  ['/sftp/write-chunk', 'transfers', ['POST']],
  ['/sftp/close-write', 'transfers', ['POST']],
  ['/sftp/open-read', 'files', ['POST']],
  ['/sftp/read-chunk', 'transfers', ['POST']],
  ['/sftp/close-read', 'transfers', ['POST']],
  ['/sftp/mkdir', 'files', ['POST']],
  ['/sftp/remove', 'files', ['POST']],
  ['/sftp/rename', 'files', ['POST']],
]
export const FETCH_ROUTES = endpoints.map(([rel, , methods]) => ({ path: PREFIX + rel, methods: [...methods] }))
const routes = new Map(endpoints.map(([rel, group, methods]) => [rel, { group, methods }]))

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let tooLarge = false
    req.on('data', (chunk) => {
      if (tooLarge) return
      size += chunk.length
      if (size > MAX_BODY) {
        // 413, matching the Desktop Connection Fetch carrier below. Keep
        // draining the request instead of destroying the socket: the client
        // then reads this JSON response instead of a bare ECONNRESET.
        tooLarge = true
        chunks.length = 0
        reject(new HttpStatusError(413, 'request body too large'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (tooLarge) return
      const text = Buffer.concat(chunks).toString('utf8')
      if (!text.trim()) return resolve({})
      try {
        resolve(JSON.parse(text))
      } catch (error) {
        reject(new Error(`invalid JSON body: ${error instanceof Error ? error.message : String(error)}`))
      }
    })
    req.on('error', (error) => {
      if (!tooLarge) reject(error)
    })
  })
}

function parsePath(url) {
  const parsed = new URL(url, 'http://localhost')
  return { pathname: parsed.pathname, searchParams: parsed.searchParams }
}

/**
 * @param {object} deps
 * @param {() => object[]} deps.loadServers
 * @param {(servers: object[]) => object[]} deps.saveServers
 * @param {object} deps.runtime
 * @param {object} deps.secrets
 * @param {object} deps.knownHosts
 * @param {{ load: () => object, save: (patch: object) => object }} [deps.prefs]
 * @param {object} [deps.terminals] interactive terminal hub
 * @param {object} [deps.localfs] local filesystem browser
 * @param {() => object} deps.publicConfig
 * @param {{ append: Function, list: Function }} [deps.activity] bounded local activity store
 */
export function createRoutes(deps) {
  const { activity } = deps
  function logActivity(entry) {
    try {
      activity?.append(entry)
    } catch {
      // activity recording is best effort
    }
  }

  // One instance per workbench, shared by Web and Desktop. Resource edits must
  // invalidate the same directory cache used by the file and transfer routes.
  const files = createFileRoutes(deps, logActivity)
  const categories = createCategoryRoutes(deps, logActivity)
  const handlers = {
    categories: categories.handle,
    files: files.handle,
    transfers: files.transfer,
    resources: createResourceRoutes(deps, {
      categoryStateFor: categories.categoryStateFor,
      invalidateDirectory: files.invalidateDirectory,
      localServer: files.localServer,
      logActivity,
    }),
    preferences: createPreferenceRoutes(deps),
    tasks: createTaskRoutes(deps),
    terminals: createTerminalRoutes(deps),
  }

  async function handle(req, res) {
    if (req.method === 'OPTIONS') return send(res, 204, {})
    const { pathname, searchParams } = parsePath(req.url)
    const rel = pathname.startsWith(PREFIX) ? pathname.slice(PREFIX.length) || '/' : pathname

    try {
      const route = routes.get(rel)
      if (!route?.methods.includes(req.method)) return send(res, 404, { ok: false, error: 'not found' })
      const body = req.method === 'POST' && rel !== '/activity/clear' ? await readBody(req) : undefined
      return await handlers[route.group]({ method: req.method, rel, searchParams, body, res })
    } catch (error) {
      const status = error instanceof HttpStatusError ? error.status : 400
      return send(res, status, errorBody(error))
    }
  }

  /** Host teardown hook: closes every cached session-scoped local adapter. */
  handle.dispose = files.dispose
  return handle
}

/** Wrap one descriptor as an exact Connection Fetch route (Desktop carrier). */
export function connectionRoute(descriptor, handler) {
  return {
    path: `/api${descriptor.path}`,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    async fetch(request) {
      const url = new URL(request.url)
      const chunks = []
      let size = 0
      const reader = request.body?.getReader?.()
      if (reader) {
        try {
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            size += value.byteLength
            if (size > MAX_BODY) {
              await reader.cancel()
              return Response.json({ ok: false, error: 'request body too large' }, { status: 413 })
            }
            chunks.push(Buffer.from(value))
          }
        } finally {
          reader.releaseLock()
        }
      }
      const req = Readable.from(chunks.length ? [Buffer.concat(chunks)] : [])
      req.method = request.method
      req.url = descriptor.path + url.search
      req.headers = Object.fromEntries(request.headers)

      const headers = new Headers()
      let bodyText = ''
      const res = {
        statusCode: 200,
        setHeader(key, value) {
          headers.set(key, value)
        },
        end(text) {
          bodyText = text ?? ''
        },
      }
      await handler(req, res)
      return new Response(bodyText, { status: res.statusCode, headers })
    },
  }
}

/** Register the data plane on whichever carriers the composition provides. */
export function registerRoutes(ctx, handler, { fetchRoutes = FETCH_ROUTES } = {}) {
  if (typeof ctx.inject !== 'function') return () => {}

  /**
   * The Connection service, captured through an injection because a Cordis
   * `ctx.get()` on a service the plugin never injected returns nothing.
   */
  let connectionService
  ctx.inject(['connection'], (inner) => {
    connectionService = inner.get('connection') ?? inner.connection
    inner.effect(() => () => { connectionService = undefined }, 'dsh-ssh-workbench: connection handle')
  })

  /**
   * Browser-trust fence for the WebServer carrier.
   *
   * DSH 0.3 moved browser trust and credential verification into the
   * `webserver/authorize` waterfall: a route registered with `auth: 'required'`
   * is admitted (or refused with 401/403/503) before this handler runs, so no
   * per-request verdict is needed and the service may expose no fence method at
   * all. Hosts that still expose `connection.requestRejection` are honored.
   */
  const fence = (req, res) => {
    const connection = connectionService ?? ctx.get?.('connection')
    if (!connection) {
      // Fail closed: without Connection nothing has verified the caller.
      send(res, 503, { ok: false, error: 'connection approval fence unavailable', code: 'FENCE_UNAVAILABLE' })
      return false
    }
    if (typeof connection.requestRejection !== 'function') return true
    const rejection = connection.requestRejection(req)
    if (rejection !== undefined) {
      res.statusCode = rejection
      res.end(rejection === 401 ? 'unauthorized' : 'forbidden')
      return false
    }
    return true
  }

  ctx.inject(['webServer'], (inner) => {
    const webServer = inner.get('webServer') ?? inner.webServer
    if (!webServer || typeof webServer.register !== 'function') return
    const fenced = (req, res) => (fence(req, res) ? handler(req, res) : undefined)
    inner.effect(
      // `auth: 'required'` makes DSH's own browser-trust and credential
      // waterfall gate this route on 0.3+; older hosts ignore the field and
      // rely on the fence above.
      () => webServer.register({ kind: 'prefix', path: PREFIX, auth: 'required', handler: fenced }),
      'dsh-ssh-workbench: web routes',
    )
  })

  ctx.inject(['connection'], (inner) => {
    const connection = inner.get('connection')
    if (typeof connection?.fetch?.register !== 'function') return
    const registered = []
    for (const descriptor of fetchRoutes) {
      try {
        registered.push(connection.fetch.register(connectionRoute(descriptor, handler)))
      } catch (error) {
        ctx.logger?.warn?.('dsh-ssh-workbench: fetch route not registered', {
          path: descriptor.path,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
    inner.effect(
      () => () => registered.map((dispose) => {
        try {
          return dispose()
        } catch {
          return undefined
        }
      }),
      'dsh-ssh-workbench: fetch routes',
    )
  })

  return () => {}
}
