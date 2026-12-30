import { effectiveDialect } from '../core/dialect.js'
import { LOCAL_FILE_REF } from '../core/local-file-api.js'
import { findTarget, resolveRef, send } from './shared.js'

export function createResourceRoutes(deps, { categoryStateFor, invalidateDirectory, localServer, logActivity }) {
  const { loadServers, saveServers, knownHosts, secrets, runtime, terminals, publicConfig, refreshFacts } = deps
  const TEST_TTL_MS = 30000
  const testCache = new Map()
  const invalidateServer = (serverId) => {
    testCache.delete(serverId)
    invalidateDirectory(serverId)
    try {
      runtime.invalidate?.(serverId)
    } catch {
      // pool invalidation is best effort
    }
    // A server edit/removal must not leave uploads/downloads writing through a
    // connection to the old host/credentials.
    try {
      void Promise.resolve(runtime.closeTransferSessionsForServer?.(serverId)).catch(() => {})
    } catch {
      // session cleanup is best effort
    }
  }

  function stateRows(servers) {
    return servers.map((server) => {
      const hasSecret =
        server.authRef.type === 'password' ? secrets.has(`server:${server.id}:password`) : true
      return {
        id: server.id,
        name: server.name,
        host: server.host,
        port: server.port,
        username: server.username,
        platform: server.platform,
        dialect: effectiveDialect(server),
        tags: server.tags,
        group: server.group,
        description: server.description,
        defaultShell: server.defaultShell,
        enabled: server.enabled,
        keyPath: server.authRef.type === 'sshKey' ? server.authRef.path : undefined,
        authType: server.authRef.type,
        credentialConfigured: hasSecret,
        hostKeyKnown: knownHosts.has(server),
        hostname: server.facts?.hostname,
        facts: server.facts
          ? {
              hostname: server.facts.hostname,
              kernel: server.facts.kernel,
              uptime: server.facts.uptime,
              rootDisk: server.facts.rootDisk,
              collectedAt: server.facts.collectedAt,
            }
          : undefined,
      }
    })
  }

  return async function resources({ rel, res, body }) {
    if (rel === '/servers') {
      return send(res, 200, { ok: true, servers: loadServers() })
    }
    if (rel === '/state') {
      const servers = loadServers()
      const categoryState = categoryStateFor(servers)
      return send(res, 200, {
        ok: true,
        servers: stateRows(servers),
        categories: categoryState.categories,
        tabs: categoryState.tabs,
        config: publicConfig(),
      })
    }
    if (rel === '/known-hosts') {
      return send(res, 200, { ok: true, entries: knownHosts.list() })
    }
    if (rel === '/server/reorder') {
      const servers = loadServers()
      const order = Array.isArray(body.order) ? body.order : []
      const picked = []
      const seen = new Set()
      for (const key of order) {
        const server = servers.find((entry) => entry.id === key || entry.name === key)
        if (!server || seen.has(server.id)) {
          return send(res, 400, { ok: false, error: 'order must name every server exactly once' })
        }
        seen.add(server.id)
        picked.push(server)
      }
      if (picked.length !== servers.length) {
        return send(res, 400, { ok: false, error: 'order must name every server exactly once' })
      }
      const saved = saveServers(picked)
      return send(res, 200, { ok: true, servers: saved })
    }

    if (rel === '/server/create') {
      const record = body.record ?? body
      const name = String(record?.name ?? '').trim()
      // Names are the user-facing ref (@name) and the model-facing `server`
      // argument, so a duplicate would silently bind to the first match.
      if (name && loadServers().some((server) => server.name === name)) {
        return send(res, 409, { ok: false, error: `a resource named "${name}" already exists`, code: 'NAME_EXISTS' })
      }
      const saved = saveServers([...loadServers(), record])
      logActivity({ kind: 'server-create', server: String(record.name ?? ''), outcome: 'saved' })
      return send(res, 200, { ok: true, server: saved.find((server) => server.name === record.name) ?? saved.at(-1) })
    }

    const ref = resolveRef(body.ref ?? body.server ?? body.name)
    const servers = loadServers()
    const target = ref === LOCAL_FILE_REF && localServer ? localServer : ref && findTarget(servers, ref)
    if (!target) return send(res, 404, { ok: false, error: `unknown server "${ref ?? ''}"` })

    if (rel === '/server/update') {
      const patch = body.patch ?? {}
      const nextName = typeof patch.name === 'string' ? patch.name.trim() : undefined
      if (nextName && servers.some((server) => server.id !== target.id && server.name === nextName)) {
        return send(res, 409, { ok: false, error: `a resource named "${nextName}" already exists`, code: 'NAME_EXISTS' })
      }
      const next = servers.map((server) => (server.id === target.id ? { ...server, ...patch, id: target.id } : server))
      const saved = saveServers(next)
      terminals?.closeForServer?.(target.id)
      invalidateServer(target.id)
      logActivity({ kind: 'server-update', server: target.name, outcome: 'saved' })
      return send(res, 200, { ok: true, server: saved.find((server) => server.id === target.id) })
    }
    if (rel === '/server/remove') {
      saveServers(servers.filter((server) => server.id !== target.id))
      terminals?.closeForServer?.(target.id)
      invalidateServer(target.id)
      logActivity({ kind: 'server-remove', server: target.name, outcome: 'removed' })
      return send(res, 200, { ok: true, removed: target.name })
    }

    if (rel === '/server/test') {
      const cached = testCache.get(target.id)
      if (cached && Date.now() - cached.at < TEST_TTL_MS && body.refresh !== true) {
        return send(res, 200, { ok: true, result: { ...cached.result, cached: true } })
      }
      const result = await runtime.test(target)
      if (result.ok) testCache.set(target.id, { at: Date.now(), result })
      // A successful test is a good moment to refresh host facts for the UI.
      let facts
      if (result.ok && typeof refreshFacts === 'function') {
        try {
          facts = await refreshFacts(target)
        } catch {
          // facts are optional metadata
        }
      }
      logActivity({ kind: 'test', server: target.name, outcome: result.ok ? 'ok' : (result.errorCode ?? 'failed') })
      return send(res, 200, { ok: true, result: facts ? { ...result, facts } : result })
    }
    if (rel === '/server/warm') {
      if (target.id === LOCAL_FILE_REF) return send(res, 200, { ok: true, warmed: false })
      const config = typeof publicConfig === 'function' ? publicConfig() : undefined
      if (config && config.prewarm === false) {
        return send(res, 200, { ok: true, warmed: false, skipped: 'prewarm disabled' })
      }
      try {
        runtime.warm?.(target)
      } catch {
        // warm-up is best effort
      }
      return send(res, 200, { ok: true, warmed: target.name })
    }

    if (rel === '/server/trust') {
      if (typeof body.fingerprint !== 'string' || !body.fingerprint) {
        return send(res, 400, { ok: false, error: 'fingerprint is required' })
      }
      knownHosts.trust(target, body.fingerprint)
      logActivity({ kind: 'trust', server: target.name, outcome: 'trusted' })
      return send(res, 200, { ok: true })
    }
    if (rel === '/server/credential') {
      if (typeof body.password === 'string' && body.password) {
        secrets.set(`server:${target.id}:password`, body.password)
        // The explicit "set password" action also selects password auth:
        // otherwise the stored secret would be ignored by a key-auth record.
        if (target.authRef.type !== 'password') {
          saveServers(servers.map((server) => (server.id === target.id ? { ...server, authRef: { type: 'password' } } : server)))
          logActivity({ kind: 'server-update', server: target.name, summary: 'auth -> password', outcome: 'saved' })
        }
        invalidateServer(target.id)
      }
      if (typeof body.passphrase === 'string' && body.passphrase) secrets.set(`server:${target.id}:passphrase`, body.passphrase)
      return send(res, 200, { ok: true })
    }
    if (rel === '/server/credential/reveal') {
      // Explicit, per-server plaintext read used by the edit form's "password
      // notebook" view. Passwords are never included in /servers or /state.
      if (target.authRef.type !== 'password') return send(res, 200, { ok: true, password: null })
      const password = secrets.get(`server:${target.id}:password`)
      return send(res, 200, { ok: true, password: typeof password === 'string' ? password : null })
    }
  }
}
