import { h } from '../platform.js'
import { styles } from '../ui/styles.js'
import { iconChevronDown, panelUi } from '../ui/controls.js'

function createActivityRows({ t, activityRows, activityQuery, activityKind, activityVisible, showToast, activityExpanded, setActivityExpanded }) {
  const clockPart = (value) => String(value).padStart(2, '0')
  const activityDate = (value) => {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }
  const activityTimeText = (value) => {
    const date = activityDate(value)
    return date ? `${clockPart(date.getHours())}:${clockPart(date.getMinutes())}:${clockPart(date.getSeconds())}` : ''
  }
  const activityDayKey = (value) => {
    const date = activityDate(value)
    return date ? `${date.getFullYear()}-${clockPart(date.getMonth() + 1)}-${clockPart(date.getDate())}` : 'unknown'
  }
  const activityDayLabel = (value) => {
    const date = activityDate(value)
    if (!date) return t('overview.activityUnknownDate')
    const dayStart = (item) => new Date(item.getFullYear(), item.getMonth(), item.getDate()).getTime()
    const dayDiff = Math.round((dayStart(new Date()) - dayStart(date)) / 86400000)
    if (dayDiff === 0) return t('overview.activityToday')
    if (dayDiff === 1) return t('overview.activityYesterday')
    return new Intl.DateTimeFormat(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
  }
  const activityKindGroup = (entry) => {
    // Task entries are a first-class filter in the unified activity view.
    if (entry?.taskId) return 'tasks'
    const kind = String(entry?.kind ?? '')
    if (kind === 'exec') return 'exec'
    if (kind.startsWith('file-')) return 'file'
    return 'resource'
  }
  const activityKindText = (kind) => {
    const key = 'overview.kind.' + kind
    const text = t(key)
    return text === key ? String(kind || 'operation') : text
  }
  const activityOutcomeText = (outcome) => {
    if (outcome === 'success') return t('overview.outcomeSuccess')
    if (outcome === 'ok') return t('overview.outcomeOk')
    if (outcome === 'saved') return t('overview.outcomeSaved')
    if (outcome === 'removed') return t('overview.outcomeRemoved')
    if (outcome === 'trusted') return t('overview.outcomeTrusted')
    return outcome
  }
  const activityOutcomeTone = (outcome) => {
    if (['success', 'ok', 'saved', 'removed', 'trusted'].includes(outcome)) return 'var(--dsw-alias-state-success-primary)'
    if (/fail|timeout|^exit\s+(?:[1-9]\d*)/i.test(outcome)) return 'var(--dsw-alias-state-error-primary)'
    return 'var(--dsw-alias-label-secondary, inherit)'
  }
  const activityDurationText = (value) => {
    if (!Number.isFinite(value) || value < 0) return ''
    if (value < 1000) return `${Math.round(value)} ms`
    if (value < 60000) return `${(value / 1000).toFixed(value < 10000 ? 1 : 0)} s`
    return `${Math.floor(value / 60000)}m ${Math.round((value % 60000) / 1000)}s`
  }
  const activityLocalDateTime = (value) => {
    const date = activityDate(value)
    return date
      ? `${date.getFullYear()}-${clockPart(date.getMonth() + 1)}-${clockPart(date.getDate())} ${clockPart(date.getHours())}:${clockPart(date.getMinutes())}:${clockPart(date.getSeconds())}`
      : ''
  }
  const activityTimezoneLabel = (value) => {
    const date = activityDate(value)
    if (!date) return ''
    const offset = -date.getTimezoneOffset()
    const sign = offset >= 0 ? '+' : '-'
    const absolute = Math.abs(offset)
    return `UTC${sign}${clockPart(Math.floor(absolute / 60))}:${clockPart(absolute % 60)}`
  }
  const activityFullText = (entry) => {
    const summary = typeof entry.summary === 'string' ? entry.summary : ''
    if (typeof entry.command === 'string' && entry.command) {
      return (summary.startsWith('[background] ') ? '[background] ' : '') + entry.command
    }
    return summary
  }
  // Collapsed rows stay one line and never embed the full multi-line
  // command; the complete text is rendered only inside the expanded detail.
  const activitySummaryText = (entry) => {
    const raw = typeof entry.summary === 'string' && entry.summary.trim()
      ? entry.summary.trim()
      : (typeof entry.command === 'string' ? entry.command.trim() : '')
    if (!raw) return ''
    const first = raw.split(/\r?\n/, 1)[0].trim()
    return first.length > 120 ? first.slice(0, 120) + '…' : first
  }
  const activityCsvCell = (value) => {
    const raw = String(value ?? '')
    const text = /^\s*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
  }
  // CSV includes every row of the current filter (not only the 40-row
  // page), a UTF-8 BOM for spreadsheet apps, and RFC 4180 quoting. Summary
  // export omits commands, paths, cwd and raw exception text on purpose;
  // detailed export is an explicit second action.
  const activityCsv = (rows, includeDetails = false) => {
    const headers = includeDetails
      ? [
          t('overview.activityCsvTime'), t('overview.activityCsvUtc'), t('overview.activityCsvKind'),
          t('overview.activityCsvKindCode'), t('overview.activityCsvTarget'), t('overview.activityCsvCwd'),
          t('overview.activityCsvSummary'), t('overview.activityCsvOutcome'), t('overview.activityCsvDuration'), t('overview.activityCsvSession'),
        ]
      : [
          t('overview.activityCsvTime'), t('overview.activityCsvUtc'), t('overview.activityCsvKind'),
          t('overview.activityCsvKindCode'), t('overview.activityCsvTarget'), t('overview.activityCsvOutcome'),
          t('overview.activityCsvDuration'), t('overview.activityCsvSession'),
        ]
    const lines = [headers.map(activityCsvCell).join(',')]
    for (const entry of rows) {
      const target = entry.server ?? (Array.isArray(entry.servers) ? entry.servers.join(', ') : '')
      const base = [
        activityLocalDateTime(entry.at),
        entry.at ?? '',
        activityKindText(entry.kind),
        entry.kind ?? '',
        target,
      ]
      const tail = [
        entry.outcome ?? '',
        Number.isFinite(entry.durationMs) ? Math.round(entry.durationMs) : '',
        entry.sessionId ?? '',
      ]
      if (includeDetails) {
        base.push(typeof entry.cwd === 'string' ? entry.cwd : '', activityFullText(entry))
      } else {
        // Keep only the coarse status token in the summary export so raw
        // exception strings or file paths never leak through this path.
        tail[0] = String(entry.outcome ?? '').match(/^(exit -?\d+|failed|success|timeout|cancelled|started|blocked|ok|saved|removed|trusted|unknown)\b/)?.[1] ?? 'unknown'
      }
      lines.push([...base, ...tail].map(activityCsvCell).join(','))
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n'
  }
  // Counts describe the whole log; the search field narrows within the
  // chosen type. Local time/date is derived here (the API stores UTC ISO).
  const activityGroupCounts = { all: activityRows.length, tasks: 0, file: 0, resource: 0 }
  for (const entry of activityRows) {
    if (entry.taskId) activityGroupCounts.tasks += 1
    const group = activityKindGroup(entry)
    if (group === 'file' || group === 'resource') activityGroupCounts[group] += 1
  }
  const activityKindTabs = [
    { id: 'all', label: t('overview.activityFilterAll'), count: activityGroupCounts.all },
    { id: 'tasks', label: t('overview.activityFilterTasks'), count: activityGroupCounts.tasks },
    { id: 'file', label: t('overview.activityFilterFile'), count: activityGroupCounts.file },
    { id: 'resource', label: t('overview.activityFilterResource'), count: activityGroupCounts.resource },
  ]
  const activityKeyword = activityQuery.trim().toLowerCase()
  const activityFilteredRows = activityRows.filter((entry) => {
    if (activityKind !== 'all' && activityKindGroup(entry) !== activityKind) return false
    if (!activityKeyword) return true
    return [
      entry.server,
      ...(Array.isArray(entry.servers) ? entry.servers : []),
      entry.summary,
      entry.command,
      entry.outcome,
      entry.kind,
      activityKindText(entry.kind),
      activityOutcomeText(String(entry.outcome ?? '')),
    ].some((field) => String(field ?? '').toLowerCase().includes(activityKeyword))
  })
  const activityShownRows = activityFilteredRows.slice(0, activityVisible)
  const activityRemaining = activityFilteredRows.length - activityShownRows.length
  const activityHasDetails = activityFilteredRows.some((entry) =>
    (typeof entry.command === 'string' && entry.command.length > 0) ||
    (typeof entry.summary === 'string' && entry.summary.length > 0) ||
    (typeof entry.cwd === 'string' && entry.cwd.length > 0))
  const activityDayGroups = []
  for (const entry of activityShownRows) {
    const key = activityDayKey(entry.at)
    let group = activityDayGroups.find((item) => item.key === key)
    if (!group) {
      group = { key, label: activityDayLabel(entry.at), entries: [] }
      activityDayGroups.push(group)
    }
    group.entries.push(entry)
  }
  const exportActivityCsv = (includeDetails = false) => {
    if (activityFilteredRows.length === 0) return
    if (includeDetails && !activityHasDetails) return
    const blob = new Blob([activityCsv(activityFilteredRows, includeDetails)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    const stamp = activityLocalDateTime(new Date().toISOString()).replace(/[-:]/g, '').replace(' ', '-')
    anchor.download = `dsh-ssh-workbench-activity-${includeDetails ? 'details-' : 'summary-'}${stamp}.csv`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    showToast(t(includeDetails ? 'overview.activityExportedDetails' : 'overview.activityExported', { n: activityFilteredRows.length }))
  }
  const copyActivityDetail = async (value) => {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(value)
      showToast(t('overview.activityCopied'))
    } catch {
      showToast(t('overview.activityCopyFailed'))
    }
  }
  const activityDetailItem = (label, value) => value
    ? h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8 } },
        h('span', { style: { ...styles.muted, flexShrink: 0, minWidth: 56 } }, label),
        h('span', { style: { minWidth: 0, wordBreak: 'break-word' } }, value),
      )
    : null
  const activityRow = (entry) => {
    const target = entry.server ?? (Array.isArray(entry.servers) ? entry.servers.join(', ') : '')
    const fullText = activityFullText(entry)
    const rowSummary = activitySummaryText(entry)
    const detail = [target, rowSummary].filter(Boolean).join(' · ')
    const rawOutcome = String(entry.outcome ?? '')
    const outcome = activityOutcomeText(rawOutcome)
    const duration = activityDurationText(entry.durationMs)
    const label = [activityTimeText(entry.at), activityKindText(entry.kind), detail, outcome, duration].filter(Boolean).join(' · ')
    const rowIndex = activityRows.indexOf(entry)
    const rowKey = String(rowIndex)
    const expanded = activityExpanded.includes(rowKey)
    const fullTime = activityLocalDateTime(entry.at)
    const session = typeof entry.sessionId === 'string' && entry.sessionId ? entry.sessionId : ''
    const cwd = typeof entry.cwd === 'string' && entry.cwd ? entry.cwd : ''
    return h('div', {
      key: (entry.at ?? '') + '-' + (entry.kind ?? '') + '-' + target + '-' + rowIndex,
      role: 'listitem',
      'data-sdh-activity-row': entry.kind ?? 'operation',
      'data-sdh-activity-expanded': expanded ? 'true' : undefined,
      style: { borderBottom: '0.5px solid var(--dsw-alias-border-l2)' },
    },
      h('button', {
        type: 'button',
        'data-sdh-activity-toggle': '',
        'aria-expanded': expanded ? 'true' : 'false',
        'aria-label': `${label} · ${expanded ? t('overview.activityCollapse') : t('overview.activityExpand')}`,
        title: detail || undefined,
        onClick: () => setActivityExpanded((current) => (
          current.includes(rowKey) ? current.filter((key) => key !== rowKey) : [...current, rowKey]
        )),
        style: {
          display: 'flex', alignItems: 'baseline', gap: 8, width: '100%', border: 0, background: 'transparent',
          color: 'inherit', font: 'inherit', textAlign: 'left', padding: '5px 0', fontSize: 13, lineHeight: '20px', cursor: 'pointer',
        },
      },
        h('span', { style: { ...styles.muted, width: 58, flexShrink: 0, fontVariantNumeric: 'tabular-nums' } }, activityTimeText(entry.at)),
        h('span', { style: { width: 84, flexShrink: 0 } }, activityKindText(entry.kind)),
        h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, detail || '—'),
        h('span', { style: { ...styles.muted, flexShrink: 0, color: activityOutcomeTone(rawOutcome) } }, outcome),
        duration ? h('span', { style: { ...styles.muted, flexShrink: 0, fontSize: 11, fontVariantNumeric: 'tabular-nums' } }, duration) : null,
        h('span', {
          style: { ...styles.muted, width: 12, flexShrink: 0, display: 'inline-flex', justifyContent: 'flex-end', transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 150ms ease' },
          'aria-hidden': 'true',
        }, iconChevronDown()),
      ),
      expanded
        ? h('div', {
            'data-sdh-activity-detail': '',
            style: {
              margin: '0 0 10px 66px', padding: '10px 12px', border: '0.5px solid var(--dsw-alias-border-l2)', borderRadius: 8,
              background: 'var(--dsw-alias-bg-layer-1, transparent)', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, lineHeight: '18px',
            },
          },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
              h('span', { style: { ...styles.muted, fontSize: 11 } },
                t(entry.kind === 'exec' && entry.command ? 'overview.activityDetailCommand' : 'overview.activityDetailContent')),
              fullText
                ? h('button', {
                    type: 'button',
                    className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost',
                    style: { ...panelUi.ghostButton, padding: '2px 6px', fontSize: 11, lineHeight: '18px' },
                    'data-sdh-activity-copy': '',
                    onClick: () => { void copyActivityDetail(fullText) },
                  }, t('overview.activityCopyCommand'))
                : null,
            ),
            fullText
              ? h('pre', {
                  'data-sdh-activity-summary': '',
                  style: {
                    margin: 0, padding: '8px 10px', borderRadius: 8, border: '0.5px solid var(--dsw-alias-border-l2)',
                    background: 'var(--dsw-alias-bg-base)', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12, lineHeight: '18px',
                    maxHeight: 220, overflow: 'auto',
                  },
                }, fullText)
              : h('div', { 'data-sdh-activity-summary': '', style: { ...styles.muted, fontStyle: 'italic' } }, t('overview.activityDetailUnavailable')),
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: 3, marginTop: 2 } },
              activityDetailItem(t('overview.activityDetailTime'), [fullTime, activityTimezoneLabel(entry.at)].filter(Boolean).join(' ')),
              activityDetailItem(t('overview.activityDetailTarget'), target),
              activityDetailItem(t('overview.activityDetailCwd'), cwd),
              activityDetailItem(t('overview.activityDetailKind'), [activityKindText(entry.kind), entry.kind ? `(${entry.kind})` : ''].filter(Boolean).join(' ')),
              activityDetailItem(t('overview.activityDetailOutcome'), [rawOutcome, outcome !== rawOutcome ? outcome : ''].filter(Boolean).join(' · ')),
              activityDetailItem(t('overview.activityDetailDuration'), Number.isFinite(entry.durationMs) ? `${duration} (${Math.round(entry.durationMs)} ms)` : ''),
              activityDetailItem(t('overview.activityDetailSession'), session),
            ),
          )
        : null,
    )
  }
  return { activityKindTabs, activityFilteredRows, activityRemaining, activityHasDetails, activityDayGroups, exportActivityCsv, activityRow }
}

export { createActivityRows }
