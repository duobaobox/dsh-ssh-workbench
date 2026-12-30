/**
 * `remote_exec`: run one or more commands on explicitly named managed servers.
 *
 * Every task carries its own server, so the model can fan out in one assistant
 * step and DSH's bounded parallel tool executor can overlap the SSH channels.
 * Nothing in this tool depends on session state or a remembered target.
 *
 * Tasks are validated before any command starts: a typo in the second server
 * must not run the first command and then report a half-completed batch. Each
 * task keeps its own dialect (POSIX shell or PowerShell), timeout, working
 * directory, output cap and error, and results are rendered in task order even
 * when the network completes them out of order.
 */
import { randomUUID } from 'node:crypto'
import { defineTool } from '@deepseek-ai/dsh-tools'

import { describeResultOutcome } from './activity.js'
import { parseBackgroundStart, renderBackgroundDetails } from './background.js'
import { clipText, confirmedLaunch, prepareBatchSummary, renderBatch, summarizeTask } from './batch-summary.js'
import { effectiveDialect } from './dialect.js'
import { isTransportFailure } from './posix-shell.js'
import { resolveDialect, sessionKeyOf } from './remote-shell-tool.js'
import { requireServerRef } from './server-ref.js'
import { posixAdapter, win32Adapter } from './shell-adapters.js'

export const REMOTE_EXEC_TOOL_NAME = 'remote_exec'

const DEFAULT_CONCURRENCY = 4
const MAX_CONCURRENCY = 8
const DEFAULT_MAX_TASKS = 8
const DEFAULT_MAX_BATCH_OUTPUT_BYTES = 262144
const MIN_PER_TASK_CAP = 4096

const textOut = {
  schema: { type: 'object', additionalProperties: false, properties: { text: { type: 'string', required: true } } },
  render: (_args, value) => [{ type: 'text', text: value.text }],
}

function describeError(error) {
  return error instanceof Error ? error.message : String(error)
}

function integerConfig(value, fallback) {
  return Number.isInteger(value) && value > 0 ? value : fallback
}

function clampConcurrency(value, taskCount, configured) {
  const configuredCap = Math.max(1, Math.min(integerConfig(configured, DEFAULT_CONCURRENCY), MAX_CONCURRENCY))
  const requested = Number.isInteger(value) && value > 0 ? value : configuredCap
  return Math.max(1, Math.min(requested, configuredCap, MAX_CONCURRENCY, Math.max(1, taskCount)))
}

function timeoutNotice(adapter, capability) {
  if (typeof adapter?.timeoutNotice === 'function') return adapter.timeoutNotice(capability)
  return capability?.mode === 'none'
    ? '[remote] client-side timeout only: the remote process may still be running.'
    : '[remote] timeout: the remote command group was terminated.'
}

function cancelNotice(adapter) {
  if (typeof adapter?.cancelNotice === 'function') return adapter.cancelNotice()
  return '[remote] cancelled: the SSH channel was closed; the remote process may still be running.'
}

function adapterFor(dialect) {
  return dialect === 'windows' ? win32Adapter : posixAdapter
}

/** Validate every target before probing remote capabilities. */
function resolveTargets(tasks, servers) {
  const errors = []
  const targets = tasks.map((task, index) => {
    const label = `task ${index + 1}`
    try {
      if (!task || typeof task !== 'object') throw new Error(`${label} must be an object`)
      const serverRef = typeof task.server === 'string' ? task.server.trim() : ''
      if (!serverRef) throw new Error(`${label} is missing server`)
      if (typeof task.command !== 'string' || !task.command.trim()) throw new Error(`${label}: command must not be empty`)
      return requireServerRef(servers, serverRef, { label: `${label} server` })
    } catch (error) {
      errors.push(describeError(error))
    }
  })
  if (errors.length > 0) throw new Error(`remote_exec validation failed:\n- ${errors.join('\n- ')}`)
  return targets
}

async function resolveTasks({ tasks, targets, runtime, config, probe }) {
  const pending = tasks.map(async (task, index) => {
    const label = `task ${index + 1}`
    const server = targets[index]
    const command = task.command

    const dialect = probe === false ? effectiveDialect(server) : await resolveDialect(server, runtime)
    const adapter = adapterFor(dialect)
    if (typeof adapter.supportsDialect === 'function' && !adapter.supportsDialect(dialect)) {
      throw new Error(`${label}: ${adapter.unsupportedMessage(server, dialect)}`)
    }

    const built = adapter.buildCommand(command, task.workdir, server, dialect)
    if (built?.error !== undefined) throw new Error(`${label}: ${built.error}`)

    let background = null
    if (task.run_in_background === true) {
      if (typeof adapter.buildBackgroundCommand !== 'function') {
        throw new Error(`${label}: background execution is not supported for ${dialect} targets`)
      }
      const bg = adapter.buildBackgroundCommand(command, task.workdir, server, dialect)
      if (bg?.error !== undefined) throw new Error(`${label}: ${bg.error}`)
      background = { command: bg.command, cwd: bg.cwd ?? built.cwd }
    }

    return {
      index,
      task,
      server,
      dialect,
      adapter,
      command,
      cwd: built.cwd,
      remoteCommand: built.command,
      background,
      timeoutMs: adapter.resolveTimeoutMs(task, config),
      capability: undefined,
    }
  })

  const settled = await Promise.allSettled(pending)
  const errors = []
  const resolved = []
  for (let index = 0; index < settled.length; index += 1) {
    const outcome = settled[index]
    if (outcome.status === 'fulfilled') resolved[index] = outcome.value
    else errors.push(describeError(outcome.reason))
  }
  if (errors.length > 0) throw new Error(`remote_exec validation failed:\n- ${errors.join('\n- ')}`)
  return resolved
}

async function resolveCapabilities(tasks, runtime, probe = true) {
  if (probe === false) {
    for (const task of tasks) task.capability = { mode: 'none', shell: '/bin/sh' }
    return
  }
  const cache = new Map()
  await Promise.all(
    tasks.map(async (task) => {
      if (task.background || task.adapter?.remoteTimeout !== true) {
        task.capability = { mode: 'none', shell: '/bin/sh' }
        return
      }
      const key = task.server.name
      if (!cache.has(key)) {
        cache.set(
          key,
          (async () => {
            try {
              if (typeof runtime?.timeoutGuard !== 'function') return { mode: 'none', shell: '/bin/sh' }
              const probed = await runtime.timeoutGuard(task.server)
              return typeof probed === 'string' ? { mode: probed } : (probed ?? { mode: 'none', shell: '/bin/sh' })
            } catch {
              return { mode: 'none', shell: '/bin/sh' }
            }
          })(),
        )
      }
      task.capability = await cache.get(key)
    }),
  )
}

/**
 * Activity is best effort and must never change a batch result. Recording the
 * session id and duration is what lets the dock summarize this conversation
 * without touching DSH's private metrics.
 */
function recordTaskActivity(task, { sessionId, durationMs, outcome, result, background, error }) {
  try {
    const { status, pid, exitCode } = summarizeTask({ task, result, background, error })
    task.recordActivity?.({
      ...task.identity,
      kind: 'exec',
      server: task.server.name,
      serverId: task.server.id,
      taskIndex: task.index,
      status,
      pid,
      exitCode,
      ...(background?.statusPath ? { statusPath: background.statusPath } : {}),
      command: task.command,
      dialect: task.dialect,
      timeoutMs: task.timeoutMs,
      background: !!task.background,
      ...(task.cwd ? { cwd: task.cwd } : {}),
      summary: task.command.slice(0, 200),
      outcome,
      sessionId,
      durationMs,
    })
  } catch {
    // Best effort.
  }
}

async function runOne(task, { runtime, config, perTaskOutputCap, perTaskStderrCap, signal, sessionId, connectTimeoutMs }) {
  const startedAt = Date.now()
  const remoteCommand = task.background
    ? task.background.command
    : task.adapter.wrapTimeout(task.remoteCommand, task.timeoutMs, task.capability, {
        killAfterMs: config?.timeoutKillAfterMs,
      })
  let result
  try {
    result = await runtime.exec(task.server, remoteCommand, {
      timeoutMs: task.timeoutMs,
      signal,
      readOnly: false,
      cap: perTaskOutputCap,
      stderrCap: perTaskStderrCap,
      connectTimeoutMs,
    })
  } catch (error) {
    const durationMs = Date.now() - startedAt
    recordTaskActivity(task, { sessionId, durationMs, outcome: 'failed', error: describeError(error) })
    return { index: task.index, task, error: describeError(error), durationMs }
  }

  const durationMs = Date.now() - startedAt

  if (task.background) {
    const started = parseBackgroundStart(result?.stdout)
    const detail =
      (typeof result?.stderr === 'string' && result.stderr.trim()) ||
      (typeof result?.stdout === 'string' && result.stdout.trim()) ||
      'the launcher did not report a pid'
    if (!confirmedLaunch(result, started)) {
      const error = `background start failed: ${detail}`
      recordTaskActivity(task, { sessionId, durationMs, outcome: 'failed', error, result })
      return { index: task.index, task, error, result, durationMs }
    }
    recordTaskActivity(task, { sessionId, durationMs, outcome: 'success', background: started, result })
    return { index: task.index, task, result, background: started, durationMs }
  }

  recordTaskActivity(task, { sessionId, durationMs, outcome: describeResultOutcome(result), result })

  if (isTransportFailure(result)) {
    const detail = typeof result?.stderr === 'string' && result.stderr.trim() ? result.stderr.trim() : 'remote execution failed'
    const code = typeof result?.errorCode === 'string' && result.errorCode ? `${result.errorCode}: ` : ''
    return {
      index: task.index,
      task,
      error: `${code}${detail}`,
      result,
      durationMs,
    }
  }
  return { index: task.index, task, result, durationMs }
}

/** Run `worker` over `tasks` with at most `concurrency` active promises. */
async function runPool(tasks, concurrency, run) {
  const results = new Array(tasks.length)
  let next = 0
  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
    while (true) {
      const index = next
      next += 1
      if (index >= tasks.length) return
      results[index] = await run(tasks[index])
    }
  })
  await Promise.all(workers)
  return results
}

function renderTask(outcome, { perTaskOutputCap, perTaskStderrCap }) {
  const { task } = outcome
  const target = `${task.server.username}@${task.server.host}:${task.server.port}`
  const lines = [`Task ${task.index + 1} (${target}) · ${task.dialect}`]
  const context = [
    `command: ${task.command}`,
    `cwd: ${task.cwd}`,
    `${outcome.background !== undefined ? 'start duration' : 'duration'}: ${outcome.durationMs}ms`,
  ]
  if (outcome.error !== undefined) return [...lines, `error: ${outcome.error}`, ...context]

  const result = outcome.result ?? {}
  if (outcome.background !== undefined) {
    lines.push('background: started')
    lines.push(...renderBackgroundDetails({ ...outcome.background, dialect: task.dialect }))
    const stderr = clipText(result.stderr, perTaskStderrCap)
    if (stderr.text.length > 0) {
      lines.push('launcher stderr:')
      lines.push(stderr.text.replace(/\n$/, ''))
    }
    return [...lines, ...context]
  }
  if (result.outcome === 'timeout') lines.push(timeoutNotice(task.adapter, task.capability))
  if (result.outcome === 'cancelled') lines.push(cancelNotice(task.adapter))
  const stdout = clipText(result.stdout, perTaskOutputCap)
  const stderr = clipText(result.stderr, perTaskStderrCap)
  if (stderr.text.length > 0) {
    lines.push('stderr:')
    lines.push(stderr.text.replace(/\n$/, ''))
  }
  if (stderr.clipped || result.truncated?.stderr === true) lines.push('[stderr truncated by the plugin output cap]')
  lines.push(...context)
  lines.push('stdout:')
  lines.push(stdout.text.length > 0 ? stdout.text.replace(/\n$/, '') : '(empty)')
  if (stdout.clipped || result.truncated?.stdout === true) lines.push('[stdout truncated by the plugin output cap]')
  return lines
}

/**
 * @param {object} deps
 * @param {object} deps.runtime SSH runtime facade
 * @param {object} deps.config resolved plugin config
 * @param {() => object[]} deps.loadInventory
 * @param {(entry: object) => void} [deps.recordActivity]
 */
export function createRemoteExecTool({ runtime, config, loadInventory, recordActivity, taskHistory } = {}) {
  return defineTool({
    name: REMOTE_EXEC_TOOL_NAME,
    description:
      'Run one or more commands on explicitly named managed remote resources in one call. ' +
      'Each task carries its own server, so tasks on different resources run concurrently and no task depends on ' +
      'any session-level target state. Use it for multi-resource questions such as comparing versions ' +
      'or collecting status from several @mentioned resources in one step. POSIX targets use their login shell; ' +
      'Windows targets use PowerShell. Use run_in_background on a task for a detached process: the task returns ' +
      'the remote pid and log file immediately, and timeoutMs only covers the start. ' +
      'The native shell tool always runs on the local DSH host, so never use it for these commands. ' +
      'Set probe:false to skip dialect/capability probing; combine it with connectTimeoutMs for quick status checks.',
    parameters: {
      tasks: {
        type: 'array',
        required: true,
        description: 'Commands to run, one per managed resource. Each task must name its server explicitly.',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            server: {
              type: 'string',
              required: true,
              description: 'Managed resource name or id.',
            },
            command: {
              type: 'string',
              required: true,
              description: 'Command to run on that resource.',
            },
            workdir: {
              type: 'string',
              description: 'Remote working directory: absolute path, ~/path, or a path relative to the login home.',
            },
            timeoutMs: {
              type: 'integer',
              description: 'Foreground timeout for this task in milliseconds (default from config, capped by maxCommandTimeoutMs). For run_in_background it bounds the launcher only.',
            },
            run_in_background: {
              type: 'boolean',
              description:
                'Start this task as a detached remote process and return its pid and log file. The process keeps running after this tool call; timeoutMs does not apply to it.',
            },
          },
        },
      },
      concurrency: {
        type: 'integer',
        description: `Maximum tasks to run at once (1–${MAX_CONCURRENCY}; default ${DEFAULT_CONCURRENCY}, capped by the configured batch concurrency).`,
      },
      probe: {
        type: 'boolean',
        description:
          'Probe each target dialect and timeout capability before running (default true). Set false for quick status checks: it skips the two extra SSH round-trips and uses the recorded facts/platform instead.',
      },
      connectTimeoutMs: {
        type: 'integer',
        description:
          'Per-connection timeout in milliseconds (default from config). Use a short value with probe:false so unreachable resources fail fast instead of hanging on the SSH handshake.',
      },
    },
    output: textOut,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const tasks = Array.isArray(args?.tasks) ? args.tasks : []
      if (tasks.length === 0) throw new Error('remote_exec requires at least one task')
      const maxTasks = integerConfig(config?.maxBatchTasks, DEFAULT_MAX_TASKS)
      if (tasks.length > maxTasks) throw new Error(`too many tasks: at most ${maxTasks} tasks are allowed per remote_exec call`)

      let servers
      try {
        servers = loadInventory()
      } catch (error) {
        throw new Error(`cannot read the managed server inventory: ${describeError(error)}`)
      }

      const probe = args?.probe !== false
      const configuredConnectTimeout = integerConfig(config?.connectTimeoutMs, 15000)
      const connectTimeoutMs = Number.isInteger(args?.connectTimeoutMs) && args.connectTimeoutMs > 0
        ? Math.max(1000, Math.min(args.connectTimeoutMs, configuredConnectTimeout))
        : undefined
      const targets = resolveTargets(tasks, servers)
      const concurrency = clampConcurrency(args?.concurrency, tasks.length, config?.batchConcurrency)
      const maxBatch = integerConfig(config?.maxBatchOutputBytes, DEFAULT_MAX_BATCH_OUTPUT_BYTES)
      const header = prepareBatchSummary(targets, concurrency, maxBatch)
      const resolved = await resolveTasks({ tasks, targets, runtime, config, probe })
      await resolveCapabilities(resolved, runtime, probe)
      const batchId = randomUUID()
      for (const task of resolved) {
        task.recordActivity = recordActivity
        task.identity = taskHistory?.begin({ server: task.server, taskIndex: task.index, batchId,
          sessionId: sessionKeyOf(exec), background: !!task.background, queued: true,
          cwd: task.cwd, command: task.command, dialect: task.dialect, timeoutMs: task.timeoutMs })
      }

      const maxPerTask = integerConfig(config?.maxOutputBytes, 102400)
      const perTaskOutputCap = Math.max(
        MIN_PER_TASK_CAP,
        Math.min(maxPerTask, Math.floor(maxBatch / Math.max(1, resolved.length))),
      )
      const perTaskStderrCap = Math.min(integerConfig(config?.maxStderrBytes, 16384), perTaskOutputCap)

      const sessionId = sessionKeyOf(exec)
      const outcomes = await runPool(resolved, concurrency, (task) => {
        if (exec?.signal?.aborted) {
          const result = { outcome: 'cancelled' }
          recordTaskActivity(task, { sessionId, durationMs: 0, outcome: result.outcome, result })
          return { index: task.index, task, result, durationMs: 0, error: 'cancelled before dispatch' }
        }
        if (task.identity) taskHistory.dispatch(task.identity)
        return runOne(task, {
          runtime,
          config,
          perTaskOutputCap,
          perTaskStderrCap,
          signal: exec?.signal,
          sessionId,
          connectTimeoutMs,
        })
      })

      const text = renderBatch(header, outcomes, maxBatch, (outcome) =>
        renderTask(outcome, { perTaskOutputCap, perTaskStderrCap }).join('\n'),
      )
      return { text }
    },
  })
}
