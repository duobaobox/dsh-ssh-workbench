import { FILES_IMAGE_TYPES, FILES_TABLE_MAX_COLUMNS, FILES_TABLE_MAX_ROWS, FILES_TABLE_TYPES, baseNameOf, filesExtension, filesFormatBytes, refreshingIcon } from './paths.js'
import { h, primitives, useCallback, useEffect, useState } from '../platform.js'
import { messageOf, post } from '../api.js'
import { decodeBase64Text } from '../transfer/chunks.js'
import { tr } from '../composer/mentions.js'
import { icon, panelUi } from '../ui/controls.js'
import { nativeFileIcon } from './icons.js'

const FILES_LANGUAGE_BY_EXT = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx',
  ts: 'typescript', tsx: 'tsx', py: 'python', rb: 'ruby', go: 'go', rs: 'rust',
  java: 'java', kt: 'kotlin', kts: 'kotlin', c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', hpp: 'cpp',
  cs: 'csharp', php: 'php', sh: 'bash', bash: 'bash', zsh: 'bash', fish: 'fish',
  ps1: 'powershell', sql: 'sql', json: 'json', jsonc: 'json', yml: 'yaml', yaml: 'yaml',
  toml: 'toml', ini: 'ini', cfg: 'ini', conf: 'ini', env: 'bash', properties: 'ini',
  css: 'css', scss: 'scss', less: 'less', html: 'html', htm: 'html', xml: 'xml', svg: 'xml',
  vue: 'vue', svelte: 'svelte', diff: 'diff', patch: 'diff', dockerfile: 'dockerfile',
  makefile: 'makefile', lua: 'lua', dart: 'dart', swift: 'swift', scala: 'scala', r: 'r',
  graphql: 'graphql', gql: 'graphql', proto: 'protobuf', tex: 'latex', csv: 'csv',
}

function filesLanguageOf(name) {
  const ext = filesExtension(name)
  if (FILES_LANGUAGE_BY_EXT[ext]) return FILES_LANGUAGE_BY_EXT[ext]
  const base = String(name || '').toLowerCase()
  if (base === 'dockerfile') return 'dockerfile'
  if (base === 'makefile') return 'makefile'
  return ''
}

const FILES_MARKDOWN_EXTENSIONS = ['md', 'markdown', 'mdx', 'mdown', 'mkd']

function splitFrontmatter(source) {
  const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(source)
  if (!match) return { body: source, source: undefined }
  return { body: source.slice(match[0].length), source: match[1] }
}

/**
 * Split delimited text into rows and cells. Handles quoted fields (with
 * doubled quotes and embedded newlines), CRLF, and a trailing newline. The
 * reader is bounded so a pathological file cannot stall the renderer.
 */
function parseDelimitedTable(source, separator) {
  const text = String(source || '').replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  let index = 0
  const pushCell = () => { row.push(cell); cell = '' }
  const pushRow = () => {
    pushCell()
    rows.push(row)
    row = []
    return rows.length <= FILES_TABLE_MAX_ROWS
  }
  while (index < text.length) {
    const char = text[index]
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') { cell += '"'; index += 2; continue }
        quoted = false
        index += 1
        continue
      }
      cell += char
      index += 1
      continue
    }
    if (char === '"' && cell === '') { quoted = true; index += 1; continue }
    if (char === separator) { pushCell(); index += 1; continue }
    if (char === '\r') { index += 1; continue }
    if (char === '\n') {
      if (!pushRow()) return { rows, truncated: true }
      index += 1
      continue
    }
    cell += char
    index += 1
  }
  if (cell !== '' || row.length > 0) pushRow()
  return { rows, truncated: rows.length > FILES_TABLE_MAX_ROWS }
}

/** Present a parsed table: header row plus a bounded body for rendering. */
function buildDelimitedTable(source, separator) {
  const parsed = parseDelimitedTable(source, separator)
  const rows = parsed.rows
  if (rows.length === 0) return null
  const columnCount = Math.min(FILES_TABLE_MAX_COLUMNS, rows.reduce((max, cells) => Math.max(max, cells.length), 0))
  const visible = rows.length > FILES_TABLE_MAX_ROWS ? rows.slice(0, FILES_TABLE_MAX_ROWS) : rows
  const rowsTruncated = parsed.truncated || rows.length > visible.length
  const columnsTruncated = rows.some((cells) => cells.length > columnCount)
  return {
    header: visible[0].slice(0, columnCount),
    body: visible.slice(1).map((cells) => cells.slice(0, columnCount)),
    columnCount,
    rowCount: rows.length,
    /** Data rows, i.e. everything after the header line. */
    dataRowCount: Math.max(0, rows.length - 1),
    rowsTruncated,
    columnsTruncated,
    truncated: rowsTruncated || columnsTruncated,
  }
}

/** Read the opener's navigation params from a tab's framework information. */
function tabParamsOf(info) {
  if (!info || !info.tab) return undefined
  const navigation = info.tab.navigation
  if (!navigation) return undefined
  try {
    const snapshot = typeof navigation.getSnapshot === 'function' ? navigation.getSnapshot() : navigation
    return snapshot && snapshot.params
  } catch {
    return undefined
  }
}

/** One file preview tab body: read-only reader for a remote file (SFTP). */
function RemoteFileViewer(props) {
  const t = props.t ?? ((key) => key)
  const params = props.params || {}
  const server = params.server || ''
  const path = params.path || ''
  const name = params.name || baseNameOf(path) || ''
  const [content, setContent] = useState('')
  const [binary, setBinary] = useState(false)
  const [imageUrl, setImageUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [meta, setMeta] = useState(null)
  const [wrap, setWrap] = useState(true)
  const [markdownSource, setMarkdownSource] = useState(false)
  const [tableSource, setTableSource] = useState(false)
  const [imageSource, setImageSource] = useState(false)
  /** Workbench preview passes onClose; the sidebar preview tab does not. */
  const onClose = typeof props.onClose === 'function' ? props.onClose : null

  const load = useCallback(async () => {
    if (!server || !path) { setError(t('files.viewerNoParams')); return }
    setLoading(true)
    setError('')
    setImageUrl('')
    try {
      const mime = FILES_IMAGE_TYPES[filesExtension(name)]
      if (mime) {
        const body = await post('/sftp/read', { ref: server, path, base64: true, maxBytes: 5 * 1024 * 1024 })
        const result = body.result || {}
        setMeta({ size: result.size, truncated: result.truncated === true })
        if (result.base64) {
          setImageUrl(`data:${mime};base64,${result.base64}`)
          setBinary(false)
          // SVG is text, so keep its source available for the source view;
          // raster payloads are never decoded into text.
          setContent(filesExtension(name) === 'svg' ? decodeBase64Text(result.base64) : '')
          setImageSource(false)
        } else { setBinary(true); setContent(''); setError(t('files.viewerBinary')) }
      } else {
        const body = await post('/sftp/read', { ref: server, path, maxBytes: 1024 * 1024 })
        const result = body.result || {}
        setMeta({ size: result.size, truncated: result.truncated === true })
        if (result.binary) { setBinary(true); setContent(''); setError(t('files.viewerBinary')) }
        else { setBinary(false); setContent(result.content || '') }
      }
    } catch (cause) {
      const message = messageOf(cause)
      // A directory (or a link to one) cannot be read as a file; say so in
      // plain language instead of surfacing the raw filesystem error.
      setError(/EISDIR|is a directory|illegal operation on a directory|not a regular file/i.test(message)
        ? t('files.viewerDirectory')
        : message)
    } finally {
      setLoading(false)
    }
  }, [server, path, name, t])

  useEffect(() => { void load() }, [load])

  const lines = content ? content.split('\n') : []
  const extension = filesExtension(name)
  const isMarkdown = FILES_MARKDOWN_EXTENSIONS.includes(extension)
  const tableSeparator = FILES_TABLE_TYPES[extension]
  const isTable = Boolean(tableSeparator) && !binary && Boolean(content)
  const table = isTable && !tableSource ? buildDelimitedTable(content, tableSeparator) : null
  const isTextImage = extension === 'svg'
  const showImage = Boolean(imageUrl) && !(isTextImage && imageSource)
  const byteTruncated = meta && meta.truncated === true
  const truncatedHint = byteTruncated
    ? tr('files.viewerTruncated', '文件较大，这里只显示开头一部分。')
    : ''
  /** A clipped bitmap/svg payload cannot be decoded, so say so instead of rendering a broken image. */
  const imageTruncated = showImage && byteTruncated
  const MarkdownText = primitives && primitives.MarkdownText
  const CodeBlock = primitives && primitives.CodeBlock
  const markdownLabels = {
    code: {
      copyLabel: t('files.copy'),
      copiedLabel: t('files.copied'),
      toolbarLabels: { codeLabel: t('files.code'), wrapLabel: t('files.wrap'), unwrapLabel: t('files.unwrap') },
    },
    footnotes: t('files.footnotes'),
  }
  const markdownParts = isMarkdown ? splitFrontmatter(content) : { body: content, source: undefined }
  const toolbar = (label, glyph, onClick) => h('button', {
    className: 'dsh-ssh-workbench-iconbtn',
    style: panelUi.iconButton,
    title: label,
    'aria-label': label,
    onClick,
  }, glyph)
  return h('div', {
    style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, fontSize: 'var(--dsh-content-font-size-secondary, 13px)', background: 'transparent' },
    'data-sdh-file-viewer': path,
  },
    h('div', {
      style: {
        display: 'flex', alignItems: 'center', gap: 8, height: 38, flex: 'none', boxSizing: 'border-box',
        padding: '0 6px 0 16px', borderBottom: '0.5px solid var(--dsw-alias-border-l3, #e8e8e8)',
      },
    },
      h('span', { style: { flexShrink: 0, display: 'inline-flex' } }, nativeFileIcon(name)),
      h('span', {
        title: path,
        style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13 },
      }, name),
      meta && meta.size != null ? h('span', { style: { ...panelUi.fieldLabel, flexShrink: 0 } }, filesFormatBytes(meta.size)) : null,
      byteTruncated
        ? h('span', {
            title: truncatedHint,
            style: { ...panelUi.fieldLabel, flexShrink: 0, color: 'var(--dsw-alias-state-warning-primary, inherit)' },
          }, t('files.truncated'))
        : null,
      isMarkdown && !binary && !imageUrl && MarkdownText
        ? h('button', {
            className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, flexShrink: 0 },
            onClick: () => setMarkdownSource((value) => !value),
          }, markdownSource ? t('files.previewMode') : t('files.sourceMode'))
        : null,
      isTable
        ? h('button', {
            className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, flexShrink: 0 },
            onClick: () => setTableSource((value) => !value),
          }, tableSource ? t('files.tableMode') : t('files.sourceMode'))
        : null,
      isTextImage && imageUrl
        ? h('button', {
            className: 'dsh-ssh-workbench-button dsh-ssh-workbench-button-ghost', style: { ...panelUi.ghostButton, flexShrink: 0 },
            onClick: () => setImageSource((value) => !value),
          }, imageSource ? t('files.imageMode') : t('files.sourceMode'))
        : null,
      !isMarkdown && !binary && !showImage && !table ? toolbar(wrap ? t('files.unwrap') : t('files.wrap'), icon(12, [h('line', { x1: 3, y1: 6, x2: 21, y2: 6 }), h('line', { x1: 3, y1: 12, x2: 21, y2: 12 }), h('line', { x1: 3, y1: 18, x2: 15, y2: 18 })]), () => setWrap((value) => !value)) : null,
      toolbar(t('files.refresh'), refreshingIcon(), load),
      onClose
        ? toolbar(t('common.close'), icon(12, [h('path', { d: 'M18 6L6 18' }), h('path', { d: 'M6 6l12 12' })]), onClose)
        : null,
    ),
    h('div', { style: { flex: 1, minHeight: 0, overflow: 'auto', background: 'transparent' } },
      loading ? h('div', { style: { padding: '24px 12px', color: 'var(--dsw-alias-label-tertiary, inherit)' } }, t('files.viewerLoading')) : null,
      error ? h('div', { role: 'alert', style: { padding: '18px 12px', color: 'var(--dsw-alias-state-error-primary)' } }, error) : null,
      imageTruncated
        ? h('div', { style: { padding: '18px 14px', color: 'var(--dsw-alias-label-secondary, inherit)' } }, tr('files.viewerImageTruncated', '图片超过预览上限，无法完整显示；请下载后查看。'))
        : showImage
          ? h('div', { style: { padding: 12, display: 'flex', justifyContent: 'center' } }, h('img', { src: imageUrl, alt: name, style: { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' } }))
          : null,
      !loading && !error && !imageTruncated && !showImage && !binary
        ? (table
            ? h('div', { style: { padding: 12, overflow: 'auto' }, 'data-sdh-table-preview': path },
                h('table', {
                  style: {
                    borderCollapse: 'collapse', fontSize: 'var(--dsh-code-font-size, 12px)',
                    fontFamily: 'var(--ds-font-family-code)', width: '100%',
                  },
                },
                  h('thead', null,
                    h('tr', null, table.header.map((cell, index) => h('th', {
                      key: index,
                      style: {
                        textAlign: 'left', fontWeight: 500, whiteSpace: 'nowrap', padding: '4px 10px',
                        borderBottom: '0.5px solid var(--dsw-alias-border-l2, #ddd)',
                        color: 'var(--dsw-alias-label-primary, inherit)',
                        position: 'sticky', top: 0, background: 'var(--dsw-specific-menu, transparent)',
                      },
                    }, cell))),
                  ),
                  h('tbody', null,
                    table.body.map((cells, rowIndex) => h('tr', { key: rowIndex },
                      cells.map((cell, cellIndex) => h('td', {
                        key: cellIndex,
                        style: {
                          padding: '3px 10px', whiteSpace: 'nowrap', maxWidth: 320, overflow: 'hidden',
                          textOverflow: 'ellipsis', borderBottom: '0.5px solid var(--dsw-alias-border-l3, #eee)',
                          color: 'var(--dsw-alias-label-secondary, inherit)',
                        },
                      }, cell))),
                    ),
                  ),
                ),
                table.truncated
                  ? h('div', { style: { paddingTop: 8, ...panelUi.fieldLabel } },
                      table.rowsTruncated && table.columnsTruncated
                        ? tr('files.tableTruncatedBoth', '表格较大，只显示前 {rows} 行、前 {columns} 列。')
                            .replace('{rows}', String(FILES_TABLE_MAX_ROWS))
                            .replace('{columns}', String(FILES_TABLE_MAX_COLUMNS))
                        : table.rowsTruncated
                          ? tr('files.tableTruncatedRows', '表格较大，只显示前 {rows} 行。')
                              .replace('{rows}', String(FILES_TABLE_MAX_ROWS))
                          : tr('files.tableTruncatedColumns', '表格较宽，只显示前 {columns} 列。')
                              .replace('{columns}', String(FILES_TABLE_MAX_COLUMNS)))
                  : null,
              )
            : isMarkdown && !markdownSource && MarkdownText != null
            ? h('div', {
                style: { padding: '12px 16px', fontSize: 'var(--dsh-content-font-size, 14px)', lineHeight: 1.6, color: 'var(--dsw-alias-label-primary, inherit)' },
                'data-sdh-markdown-preview': '',
              },
                markdownParts.source !== undefined
                  ? h('pre', {
                      style: {
                        margin: '0 0 12px', padding: 12, borderRadius: 'var(--dsw-radius-sm)', overflowX: 'auto',
                        background: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,.06))',
                        border: '0.5px solid var(--dsw-alias-border-l3, #e8e8e8)',
                        fontSize: 'var(--dsh-code-font-size, 11px)', lineHeight: 1.6, whiteSpace: 'pre-wrap',
                      },
                    }, markdownParts.source)
                  : null,
                h(MarkdownText, { text: markdownParts.body, streaming: false, labels: markdownLabels }),
              )
            : typeof CodeBlock === 'function'
              ? h(CodeBlock, {
                  code: content,
                  lang: filesLanguageOf(name),
                  streaming: false,
                  wrap,
                  lineNumbers: true,
                  copyLabel: t('files.copy'),
                  copiedLabel: t('files.copied'),
                  toolbarLabels: { codeLabel: t('files.code'), wrapLabel: t('files.wrap'), unwrapLabel: t('files.unwrap') },
                })
              : h('div', { style: { display: 'flex', fontFamily: 'var(--ds-font-family-code)', fontSize: 'var(--dsh-code-font-size, 11px)', lineHeight: '19px' } },
                  h('div', { style: { flexShrink: 0, padding: '6px 8px 6px 10px', textAlign: 'right', color: 'var(--dsw-alias-label-tertiary, inherit)', userSelect: 'none', borderRight: '0.5px solid var(--dsw-alias-border-l3, #e8e8e8)' } },
                    lines.map((_, index) => h('div', { key: index }, String(index + 1))),
                  ),
                  h('pre', { style: { margin: 0, padding: '6px 12px', flex: 1, minWidth: 0, whiteSpace: 'pre', color: 'var(--dsw-alias-label-primary, inherit)' } },
                    lines.map((line, index) => h('div', { key: index }, line)),
                  ),
                ))
        : null,
    ),
    h('div', {
      style: {
        flex: 'none', display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px',
        borderTop: '0.5px solid var(--dsw-alias-border-l3, #e8e8e8)', fontSize: 12, lineHeight: '18px',
        color: 'var(--dsw-alias-label-tertiary, inherit)',
      },
    },
      h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, path),
      // A clipped image has no meaningful line count, so the footer stays bare.
      imageTruncated
        ? null
        : h('span', { style: { flexShrink: 0 } }, table
          ? (byteTruncated
              ? tr('files.tableRowsPartial', '前 {n} 行 · {columns} 列')
                  .replace('{n}', String(table.dataRowCount))
                  .replace('{columns}', String(table.columnCount))
              : tr('files.tableRows', '{n} 行 · {columns} 列')
                  .replace('{n}', String(table.dataRowCount))
                  .replace('{columns}', String(table.columnCount)))
          : truncatedHint
            ? tr('files.linesPartial', '前 {n} 行').replace('{n}', String(lines.length))
            : tr('files.lines', '{n} 行').replace('{n}', String(lines.length))),
    ),
  )
}

function RemoteFileViewerTabBody(props) {
  const useTabInfo = props.useTabInfo
  if (typeof useTabInfo !== 'function') return h(RemoteFileViewer, { ...props, params: undefined })
  return h(RemoteFileViewerWithHooks, { ...props, useTabInfo })
}

function RemoteFileViewerWithHooks(props) {
  const info = props.useTabInfo()
  const params = tabParamsOf(info)
  return h(RemoteFileViewer, { ...props, params })
}

function RemoteFileTabTitle(props) {
  const useTabInfo = props.useTabInfo
  if (typeof useTabInfo !== 'function') return h('span', null, props.t ? props.t('files.viewerTitle') : '文件')
  return h(RemoteFileTabTitleLive, { ...props, useTabInfo })
}

function RemoteFileTabTitleLive(props) {
  const info = props.useTabInfo()
  const params = tabParamsOf(info) || {}
  const name = params.name || baseNameOf(params.path) || props.t('files.viewerTitle')
  return h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 } },
    nativeFileIcon(name),
    h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, name),
  )
}

export { RemoteFileTabTitle, RemoteFileViewer, RemoteFileViewerTabBody }
