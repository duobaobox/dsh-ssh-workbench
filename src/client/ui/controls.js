import { h, primitives, useEffect, useState } from '../platform.js'
import panelCss from './panel.css'

let panelStyleInjected = false
/**
 * DSH's official Button primitive when available; the fallback mirrors its
 * md/sm spec (36/28 px height, 14/12 px font, primary fill token) so plugin
 * controls follow the platform design instead of a local look.
 */
function UiButton(props) {
  const Button = primitives && primitives.Button
  if (Button) return h(Button, props)
  const { variant, size, className, style, children, ...rest } = props
  const small = size === 'sm'
  const base = {
    boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    gap: 4, border: 0, borderRadius: small ? 'var(--dsw-radius-sm)' : 'var(--dsw-radius-md)',
    height: small ? 28 : 36, padding: small ? '0 10px' : '0 14px',
    fontFamily: 'inherit', fontSize: small ? 12 : 14, lineHeight: small ? '18px' : '22px',
    cursor: 'pointer', color: 'var(--dsw-alias-label-primary)', background: 'transparent',
    ...(variant === 'primary'
      ? { background: 'var(--dsw-alias-button-primary-fill)', color: 'var(--dsw-alias-label-primary-foreground)' }
      : {}),
    ...(variant === 'outline' ? { border: '.5px solid var(--dsw-alias-border-l3)' } : {}),
    ...style,
  }
  return h('button', { className, style: base, ...rest }, children)
}

function ensurePanelStyle() {
  if (panelStyleInjected || typeof document === 'undefined' || !document.head) return
  panelStyleInjected = true
  const style = document.createElement('style')
  style.setAttribute('data-dsh-ssh-workbench', 'panel')
  style.textContent = panelCss
  document.head.appendChild(style)
}

function icon(size, children) {
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
    style: { display: 'block', flexShrink: 0 },
  }, ...children)
}

const iconSearch = () => icon(14, [h('circle', { cx: 11, cy: 11, r: 7 }), h('line', { x1: 21, y1: 21, x2: 16.65, y2: 16.65 })])
const iconPlus = () => icon(14, [h('line', { x1: 12, y1: 5, x2: 12, y2: 19 }), h('line', { x1: 5, y1: 12, x2: 19, y2: 12 })])
const iconGear = () => icon(14, [
  h('circle', { cx: 12, cy: 12, r: 3 }),
  h('path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' }),
])
const iconPlug = () => icon(14, [h('path', { d: 'M13 2 3 14h7l-1 8 10-12h-7l1-8z' })])
const iconClose = () => icon(14, [h('line', { x1: 6, y1: 6, x2: 18, y2: 18 }), h('line', { x1: 18, y1: 6, x2: 6, y2: 18 })])
const iconChevronDown = () => icon(12, [h('polyline', { points: '6 9 12 15 18 9' })])
const iconEye = (off) => icon(13, off
  ? [h('path', { d: 'M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19' }), h('path', { d: 'M6.61 6.61A13.5 13.5 0 0 0 2 12s3 8 10 8a9.74 9.74 0 0 0 5.39-1.61' }), h('line', { x1: 2, y1: 2, x2: 22, y2: 22 })]
  : [h('path', { d: 'M2 12s3-8 10-8 10 8 10 8-3 8-10 8-10-8-10-8z' }), h('circle', { cx: 12, cy: 12, r: 3 })])
/** Compact host-key trust status: a shield tick or a shield alert. */
const iconTrust = (known) => icon(14, known
  ? [
      h('path', { d: 'M12 3 5 6v5c0 4.4 2.9 8.3 7 9.8 4.1-1.5 7-5.4 7-9.8V6l-7-3z' }),
      h('polyline', { points: '8.5 12.2 11 14.7 15.5 10' }),
    ]
  : [
      h('path', { d: 'M12 3 5 6v5c0 4.4 2.9 8.3 7 9.8 4.1-1.5 7-5.4 7-9.8V6l-7-3z' }),
      h('line', { x1: 12, y1: 8.5, x2: 12, y2: 13.5 }),
      h('line', { x1: 12, y1: 16.5, x2: 12.01, y2: 16.5 }),
    ])
const iconMoveUp = () => icon(14, [h('line', { x1: 12, y1: 19, x2: 12, y2: 5 }), h('polyline', { points: '5 12 12 5 19 12' })])
const iconMoveDown = () => icon(14, [h('line', { x1: 12, y1: 5, x2: 12, y2: 19 }), h('polyline', { points: '5 12 12 19 19 12' })])
const spinner = (size) => h('span', {
  className: 'dsh-ssh-workbench-spinner',
  'aria-hidden': 'true',
  style: { width: size, height: size },
})

/** Official Modal pattern (overlays.md §5.1): mask + 28px panel + Escape/focus restore. */
function Modal(props) {
  const open = props.open === true
  const name = props.name ?? 'dialog'
  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined
    const active = document.activeElement
    const scope = document.querySelector('[data-sdh-modal="' + name + '"]')
    const focusable = scope
      ? scope.querySelector('input:not([type="hidden"]), select, textarea, button:not(:disabled)')
      : null
    if (focusable && typeof focusable.focus === 'function') {
      try { focusable.focus() } catch { /* best effort */ }
    }
    const onKeyDown = (event) => {
      if (event.key === 'Tab' && scope) {
        const nodes = Array.prototype.slice.call(scope.querySelectorAll('button:not(:disabled), input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])'))
        if (nodes.length > 0) {
          const firstNode = nodes[0]
          const lastNode = nodes[nodes.length - 1]
          if (!event.shiftKey && document.activeElement === lastNode) {
            event.preventDefault()
            firstNode.focus()
          } else if (event.shiftKey && document.activeElement === firstNode) {
            event.preventDefault()
            lastNode.focus()
          }
        }
        return
      }
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (typeof props.onClose === 'function') props.onClose()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      if (active && typeof active.focus === 'function') {
        try { active.focus() } catch { /* best effort */ }
      }
    }
  }, [open, name])
  if (!open) return null
  const dismiss = () => {
    if (typeof props.onClose === 'function') props.onClose()
  }
  return h('div', { className: 'dsh-ssh-workbench-overlay', 'data-sdh-modal': name },
    h('div', { className: 'dsh-ssh-workbench-mask', onClick: dismiss }),
    h('div', {
      className: 'dsh-ssh-workbench-dialog',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': typeof props.title === 'string' ? props.title : undefined,
      style: props.width ? { width: 'min(' + props.width + 'px, 100%)' } : undefined,
    },
      h('div', { className: 'dsh-ssh-workbench-dialog-header' },
        h('h2', { className: 'dsh-ssh-workbench-dialog-title' }, props.title),
        h('button', {
          type: 'button',
          className: 'dsh-ssh-workbench-dialog-close',
          'aria-label': props.closeLabel ?? 'Close',
          onClick: dismiss,
        }, iconClose()),
      ),
      h('div', { className: 'dsh-ssh-workbench-dialog-body' }, props.children),
      props.footer ? h('div', { className: 'dsh-ssh-workbench-dialog-footer' }, props.footer) : null,
    ),
  )
}

/** DSH-styled select: no native <select>, opens the shared menu material. */
function Select(props) {
  const [open, setOpen] = useState(false)
  const [rect, setRect] = useState(null)
  const options = Array.isArray(props.options) ? props.options : []
  const selected = options.find((option) => option.value === props.value)
  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined
    const onPointerDown = (event) => {
      const target = event.target
      if (target && typeof target.closest === 'function' && target.closest('[data-sdh-select]')) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown, true)
    return () => document.removeEventListener('mousedown', onPointerDown, true)
  }, [open])
  const toggle = (event) => {
    if (props.disabled === true) return
    if (open) {
      setOpen(false)
      return
    }
    const bounds = event.currentTarget.getBoundingClientRect()
    setRect({ top: bounds.bottom + 4, left: bounds.left, width: bounds.width })
    setOpen(true)
  }
  return h('div', { 'data-sdh-select': '', style: { position: 'relative', width: '100%', minWidth: 0 } },
    h('button', {
      type: 'button',
      className: (props.className ? props.className + ' ' : '') + 'dsh-ssh-workbench-select-trigger',
      style: props.style,
      disabled: props.disabled === true,
      'aria-label': props.ariaLabel,
      'aria-haspopup': 'listbox',
      'aria-expanded': open ? 'true' : 'false',
      onClick: toggle,
      onKeyDown: (event) => { if (event.key === 'Escape') setOpen(false) },
    },
      h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, selected ? selected.label : (props.placeholder ?? '')),
      iconChevronDown(),
    ),
    open && rect
      ? h('div', {
          className: 'dsh-ssh-workbench-select-menu',
          role: 'listbox',
          style: { top: rect.top, left: rect.left, minWidth: Math.max(rect.width, 144) },
          onKeyDown: (event) => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false) } },
        },
          options.map((option) => h('button', {
            key: String(option.value),
            type: 'button',
            role: 'option',
            'aria-selected': option.value === props.value ? 'true' : 'false',
            className: 'dsh-ssh-workbench-select-item' + (option.value === props.value ? ' is-selected' : ''),
            onClick: () => {
              setOpen(false)
              if (typeof props.onChange === 'function') props.onChange(option.value)
            },
          }, option.label)),
        )
      : null,
  )
}

const panelUi = {
  // DSH sidebar tool button: 28x28, radius sm, 15px icon, ghost hover.
  iconButton: {
    width: 28,
    height: 28,
    border: 'none',
    padding: 0,
    borderRadius: 'var(--dsw-radius-sm, 8px)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    cursor: 'pointer',
  },
  // Button chrome and states live in the .dsh-ssh-workbench-button variants;
  // these objects only keep the per-call layout overrides.
  ghostButton: { flexShrink: 0 },
  fieldLabel: { fontSize: 12, color: 'var(--dsw-alias-label-secondary, inherit)', lineHeight: '18px' },
  card: {
    border: '0.5px solid var(--dsw-alias-border-l3, #e3e3e3)',
    borderRadius: 'var(--dsw-radius-lg)',
    padding: 12,
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    backgroundColor: 'color-mix(in srgb, var(--dsw-alias-label-primary, #000) 2%, transparent)',
  },
  chip: {
    boxSizing: 'border-box',
    display: 'inline-flex',
    alignItems: 'center',
    height: 18,
    padding: '0 7px',
    borderRadius: 'var(--dsw-radius-sm)',
    background: 'var(--dsw-alias-bg-module-platform)',
    color: 'var(--dsw-alias-label-secondary, inherit)',
    fontSize: 10,
    lineHeight: 1,
    maxWidth: 130,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  dangerButton: { flexShrink: 0 },
  primaryButton: { flexShrink: 0 },
}

export { Modal, Select, UiButton, ensurePanelStyle, icon, iconChevronDown, iconClose, iconEye, iconGear, iconMoveDown, iconMoveUp, iconPlug, iconPlus, iconSearch, iconTrust, panelUi, spinner }
