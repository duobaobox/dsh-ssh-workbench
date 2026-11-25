/**
 * Loader for the vendored ssh2 package.
 *
 * ssh2 ships as CommonJS and is vendored (pure JS) so installing the plugin
 * never runs node-gyp or downloads packages; see `vendor/NOTICE.md`. Loading it
 * at runtime is deliberately defensive, because three failure modes have
 * already broken remote access in the desktop host:
 *
 * 1. CommonJS interop. `import()` of a CJS file may expose the real exports as
 *    named exports, under `default`, or under the `'module.exports'` key,
 *    depending on the runtime version. Reading only `module.Client` reports
 *    "no Client export" for a package that is perfectly fine.
 * 2. Poisoned module cache. If the file is briefly missing or empty — for
 *    example while the plugin is being reinstalled — the runtime caches that
 *    empty result for the rest of the process. Both the ESM registry and the
 *    CommonJS `require.cache` can hold it, and the ESM cache cannot be cleared
 *    from user code. Every later load then sees `{}`.
 * 3. Memoized rejection. Caching the rejected promise turns a transient hiccup
 *    into "remote SSH is broken until you restart DSH".
 *
 * So the loader tries several strategies in order — `require()` with a cache
 * eviction, `import()`, then a `require()` again in case `import()` re-primed
 * the CJS cache, then a cache-busted `import()` — and never memoizes a failure,
 * so the next call retries.
 */
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

import { SshError } from './errors.js'

/** Accept every interop shape a CJS package can arrive in. */
export function pickSsh2Client(module) {
  for (const candidate of [module, module?.default, module?.['module.exports']]) {
    if (candidate && typeof candidate.Client === 'function') return candidate
  }
  return null
}

/**
 * @param {object} [options]
 * @param {string} [options.entry] absolute path of the vendored ssh2 entry file
 * @param {(id: string) => any} [options.requireImpl] test seam for `require`
 * @param {(url: string) => Promise<any>} [options.importImpl] test seam for `import()`
 */
export function createSsh2Loader({ entry, requireImpl, importImpl } = {}) {
  const requireFromHere = requireImpl ?? createRequire(import.meta.url)
  const doImport = importImpl ?? ((url) => import(url))
  const url = entry ? pathToFileURL(entry).href : undefined

  let pending

  /** Drop any cached CommonJS entry so the next `require` re-reads the file. */
  const evict = (key) => {
    const cache = requireFromHere.cache
    if (cache && key && cache[key]) delete cache[key]
  }

  const attempt = async () => {
    if (!entry || !url) throw new SshError('EXEC_FAILED', 'ssh2 vendor entry is not configured')
    let key
    try {
      key = typeof requireFromHere.resolve === 'function' ? requireFromHere.resolve(entry) : entry
    } catch {
      key = entry
    }
    let lastError

    const tries = [
      // 1. CommonJS require: no ESM interop guessing, and we can evict a
      //    poisoned `require.cache` entry before reading.
      () => {
        evict(key)
        return requireFromHere(entry)
      },
      // 2. Dynamic import, for runtimes that cannot require the file directly.
      () => doImport(url),
      // 3. `import()` of a CJS file primes `require.cache`; if that cached copy
      //    is the empty one, evict it and require again.
      () => {
        evict(key)
        return requireFromHere(entry)
      },
      // 4. Cache-busted import: recovers from a poisoned ESM registry entry.
      () => doImport(`${url}?v=${Date.now()}`),
    ]

    for (const run of tries) {
      try {
        const lib = pickSsh2Client(await run())
        if (lib) return lib
      } catch (error) {
        lastError = error
      }
    }
    const detail = lastError instanceof Error && lastError.message ? `: ${lastError.message}` : ''
    throw new SshError('EXEC_FAILED', `ssh2 module has no Client export${detail}`)
  }

  return function load() {
    if (!pending) {
      // Never keep a rejection: a transient failure must not disable remote
      // access for the lifetime of the host process.
      pending = attempt().catch((error) => {
        pending = undefined
        throw error
      })
    }
    return pending
  }
}
