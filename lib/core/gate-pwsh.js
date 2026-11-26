/**
 * PowerShell blacklist for the Windows remote shell.
 *
 * Same philosophy as the POSIX gate: this is a deterministic accident stop,
 * not a permission boundary. It only catches machine-destroying commands a
 * model might emit by mistake (disk/volume formatting, partition edits, boot
 * configuration edits, whole-drive recursive deletes). Everything else is left
 * to the DSH session approval preset.
 */

const RULES = [
  {
    ruleId: 'format-volume',
    reason: 'formatting a volume (Format-Volume)',
    pattern: /\bformat-volume\b/,
  },
  {
    ruleId: 'disk-management',
    reason: 'disk/partition management (Clear-Disk, Initialize-Disk, Remove-Partition)',
    pattern: /\b(?:clear-disk|initialize-disk|remove-partition|resize-partition)\b/,
  },
  {
    ruleId: 'diskpart',
    reason: 'interactive disk partitioning (diskpart)',
    pattern: /\bdiskpart(?:\.exe)?\b/,
  },
  {
    ruleId: 'format-command',
    reason: 'formatting a drive (format)',
    pattern: /\bformat(?:\.com)?\s+[a-z]:/,
  },
  {
    ruleId: 'boot-config',
    reason: 'boot configuration edit (bcdedit)',
    pattern: /\bbcdedit(?:\.exe)?\b/,
  },
  {
    ruleId: 'wipe-free-space',
    reason: 'wiping free space (cipher /w)',
    pattern: /\bcipher(?:\.exe)?\s+\/w\b/,
  },
  {
    ruleId: 'shadow-delete',
    reason: 'deleting volume shadow copies (vssadmin/wbadmin)',
    pattern: /\b(?:vssadmin|wbadmin)(?:\.exe)?\s+delete\b/,
  },
]

/**
 * Whole-pipeline root-delete detection. The three conditions are matched
 * independently over the full pipeline text: a drive-root recursive delete is
 * equally destructive when the root arrives via `Get-ChildItem C:\ ... |`
 * (the delete cmdlet sits in a later stage) or when the target is a bare
 * wildcard like `C:\*`, so the old same-segment rules were bypassable.
 */
const ROOT_DELETE_CMDLET = /\b(?:remove-item|ri|rm|rd|rmdir|del|erase)\b/
const ROOT_RECURSIVE_FLAG = /(?:-recurse\b|(?<![a-z0-9])-r\b|(?<![a-z0-9])\/s\b)/
const ROOT_TARGET =
  /(?:[a-z]:[\\/]{1,2}(?:windows|users|programdata|program files)\b|[a-z]:[\\/]{0,2}(?=['"\s*]|$)|\$(?:env:)?systemdrive\b|%systemdrive%)/

/** Split one PowerShell command into independently-executed statements. */
function powerShellStatements(command) {
  return String(command ?? '')
    .split(/[;\r\n]|\|\||&&|\|/)
    .map((part) => part.trim())
    .filter(Boolean)
}

/** Statements with pipelines kept whole, for pipeline-aware rules. */
function powerShellPipelines(command) {
  return String(command ?? '')
    .split(/[;\r\n]|\|\||&&/)
    .map((part) => part.trim())
    .filter(Boolean)
}

/** Lowercase + collapse whitespace, without touching quoted content semantics. */
function normalizeStatement(statement) {
  return statement.toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * @param {string} command
 * @returns {{decision: 'deny'|'allow', reason: string, ruleId: string}}
 */
export function classifyPowerShellCommand(command) {
  if (!String(command ?? '').trim()) return { decision: 'allow', reason: 'empty command', ruleId: 'empty' }
  for (const pipeline of powerShellPipelines(command)) {
    const text = normalizeStatement(pipeline)
    if (ROOT_DELETE_CMDLET.test(text) && ROOT_RECURSIVE_FLAG.test(text) && ROOT_TARGET.test(text)) {
      return { decision: 'deny', reason: 'recursive delete of a drive root or system directory', ruleId: 'rm-root' }
    }
    for (const segment of powerShellStatements(pipeline)) {
      const segmentText = normalizeStatement(segment)
      for (const rule of RULES) {
        if (rule.pattern.test(segmentText)) {
          return { decision: 'deny', reason: rule.reason, ruleId: rule.ruleId }
        }
      }
    }
  }
  return { decision: 'allow', reason: 'not on the PowerShell machine-destruction blacklist', ruleId: 'allow' }
}
