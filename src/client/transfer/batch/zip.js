// ZIP32, stored (uncompressed), UTF-8 names. The planner bounds both the
// central directory and the combined payload below ZIP32 and browser limits.
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0)
  return n
})

function header(length, signature) {
  const view = new DataView(new ArrayBuffer(length))
  view.setUint32(0, signature, true)
  return view
}

export function batchZip() {
  const payload = []
  const index = []
  let offset = 0
  return {
    add(path, chunks, size) {
      const name = new TextEncoder().encode(path)
      let crc = -1
      for (const chunk of chunks) {
        for (const byte of chunk) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
      }
      const file = header(30, 0x04034b50)
      file.setUint16(4, 20, true)
      file.setUint16(6, 0x800, true)
      file.setUint16(12, 33, true) // DOS date 1980-01-01
      file.setUint32(14, ~crc, true)
      file.setUint32(18, size, true)
      file.setUint32(22, size, true)
      file.setUint16(26, name.length, true)
      const entry = header(46, 0x02014b50)
      entry.setUint16(4, 20, true)
      new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(file.buffer, 4))
      if (path.endsWith('/')) entry.setUint32(38, 16, true)
      entry.setUint32(42, offset, true)
      payload.push(file, name, new Blob(chunks))
      index.push(entry, name)
      offset += 30 + name.length + size
    },
    finish() {
      const end = header(22, 0x06054b50)
      end.setUint16(8, index.length / 2, true)
      end.setUint16(10, index.length / 2, true)
      end.setUint32(12, index.reduce((sum, part) => sum + part.byteLength, 0), true)
      end.setUint32(16, offset, true)
      return new Blob([...payload, ...index, end], { type: 'application/zip' })
    },
  }
}

export function saveBatchZip(blob, name) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  try { link.click() } finally { setTimeout(() => URL.revokeObjectURL(link.href), 60000) }
}
