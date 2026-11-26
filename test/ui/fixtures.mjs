// Fixtures for the UI smoke run.
//
// Everything is generated into a throwaway directory so the smoke run never
// depends on what happens to be in the user's home, and never leaves files
// behind. PNGs are written by hand (zlib + CRC) because the plugin ships with
// no image tooling and the smoke run must not need any either.

import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

const PHOTO = 'photo.png'
const OVERSIZED = 'huge.png'
const MARKDOWN = 'alpha.md'
const PLAIN = 'plain.txt'
const SUBDIR = 'sub'

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(zlib.crc32(body) >>> 0, 0)
  return Buffer.concat([length, body, crc])
}

/** Encode an 8-bit RGB PNG. `fill(x, y)` returns `[r, g, b]`. */
function encodePng(width, height, fill) {
  const raw = Buffer.alloc(height * (1 + width * 3))
  let offset = 0
  for (let y = 0; y < height; y += 1) {
    raw[offset] = 0 // filter: none
    offset += 1
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = fill(x, y)
      raw[offset] = r & 0xff
      raw[offset + 1] = g & 0xff
      raw[offset + 2] = b & 0xff
      offset += 3
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bit depth
  header[9] = 2 // colour type: truecolour
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

export const FIXTURE_FILES = {
  photo: PHOTO,
  oversized: OVERSIZED,
  markdown: MARKDOWN,
  plain: PLAIN,
  subdir: SUBDIR,
}

/**
 * Create the fixture tree and return its absolute path plus the sizes the
 * scenarios assert against.
 *
 * The tree has to live under the user's home: the workbench's local pane is
 * rooted at `~` (that is the whole point of the pane), so anything outside it
 * is rejected by the boundary check. The name is deliberately visible — dot
 * directories are filtered out by the default "hide hidden files" setting.
 */
export function createFixtures() {
  const root = fs.mkdtempSync(path.join(os.homedir(), 'dsh-ui-fixture-'))
  // Small, decodable image: the grid scenario checks the decoded natural size.
  fs.writeFileSync(path.join(root, PHOTO), encodePng(120, 90, (x, y) => [30 + x, 90, 160 + (y % 40)]))
  // Genuinely incompressible bytes above the plugin's 2 MiB thumbnail budget,
  // so the grid must fall back to a type icon without fetching it. Crypto
  // random is used on purpose: a plain LCG compresses to ~150 KB under zlib,
  // which would slip under the budget and defeat the assertion.
  const noise = crypto.randomBytes(900 * 900 * 3)
  let cursor = 0
  fs.writeFileSync(path.join(root, OVERSIZED), encodePng(900, 900, () => {
    const pixel = [noise[cursor], noise[cursor + 1], noise[cursor + 2]]
    cursor += 3
    return pixel
  }))
  fs.writeFileSync(path.join(root, MARKDOWN), '# Alpha\n\nFixture markdown for the UI smoke run.\n\n- one\n- two\n')
  fs.writeFileSync(path.join(root, PLAIN), 'plain text fixture\n')
  fs.mkdirSync(path.join(root, SUBDIR), { recursive: true })
  fs.writeFileSync(path.join(root, SUBDIR, 'nested.txt'), 'nested\n')

  return {
    root,
    photo: path.join(root, PHOTO),
    oversized: path.join(root, OVERSIZED),
    markdown: path.join(root, MARKDOWN),
    plain: path.join(root, PLAIN),
    subdir: path.join(root, SUBDIR),
    photoSize: fs.statSync(path.join(root, PHOTO)).size,
    oversizedSize: fs.statSync(path.join(root, OVERSIZED)).size,
  }
}

export function removeFixtures(fixture) {
  if (!fixture) return
  try { fs.rmSync(fixture.root, { recursive: true, force: true }) } catch { /* best effort */ }
}
