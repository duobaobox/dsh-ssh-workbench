// ── transfer plumbing (chunk window, records, conflicts) ──────────────
const FILES_TRANSFER_STORAGE_KEY = 'dsh-ssh-workbench.files.transfers.v1'
const FILES_TRANSFER_LIMIT = 100
const FILES_CHUNK_BYTES = 2 * 1024 * 1024
const FILES_TRANSFER_WINDOW = 4
const FILES_DOWNLOAD_LIMIT = 256 * 1024 * 1024

function filesTransferPercent(done, total) {
  if (!Number.isFinite(total) || total <= 0) return 100
  return Math.min(100, Math.round((done / total) * 100))
}

function filesSpeed(bytesPerSecond) {
  const value = Number(bytesPerSecond)
  if (!Number.isFinite(value) || value <= 0) return '—'
  if (value < 1024) return `${Math.round(value)} B/s`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB/s`
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MiB/s`
  return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GiB/s`
}

function filesBytesToBase64(bytes) {
  let binary = ''
  const step = 0x8000
  for (let index = 0; index < bytes.length; index += step) {
    binary += String.fromCharCode.apply(null, bytes.subarray(index, Math.min(index + step, bytes.length)))
  }
  return btoa(binary)
}

function filesBase64ToBytes(base64) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

/** Decode a UTF-8 payload from base64; used to show SVG source as text. */
function decodeBase64Text(base64) {
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(filesBase64ToBytes(base64))
  } catch {
    return ''
  }
}

export { FILES_CHUNK_BYTES, FILES_DOWNLOAD_LIMIT, FILES_TRANSFER_LIMIT, FILES_TRANSFER_STORAGE_KEY, FILES_TRANSFER_WINDOW, decodeBase64Text, filesBase64ToBytes, filesBytesToBase64, filesSpeed, filesTransferPercent }
