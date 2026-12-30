import XTERM_CSS from '../vendor/xterm.css'

let xtermStyleInstalled = false
function installXtermStyle() {
  if (xtermStyleInstalled || typeof document === 'undefined') return
  xtermStyleInstalled = true
  const style = document.createElement('style')
  style.setAttribute('data-sdh-xterm', '')
  style.textContent = XTERM_CSS + '\n.dsh-ssh-workbench-wb-term .xterm{height:100%;padding:0 2px}\n.dsh-ssh-workbench-wb-term .xterm-viewport{background:transparent !important}\n'
  document.head.appendChild(style)
}

export { installXtermStyle }
