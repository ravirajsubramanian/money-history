// Generates the PWA icons (public/icons/*.png) with no external image tools:
// a tiny pure-Node PNG encoder plus signed-distance-field drawing, so the
// icon is reproducible from source. Run: node scripts/generate-icons.mjs
//
// Design: an indigo rounded square (accent palette) with a white upward
// trend line and arrowhead — "money growing". The maskable variant keeps
// the glyph inside the adaptive-icon safe zone (centre 80%) and drops the
// transparency.
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')

// ---- tiny PNG encoder -----------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

const encodePng = (size, rgba) => {
  // Raw scanlines, each prefixed with filter byte 0.
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // colour type: RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---- drawing --------------------------------------------------------------

const SUPER = 2 // supersampling factor for antialiasing
const mix = (a, b, t) => a + (b - a) * t

// Signed distance from point to segment (negative inside).
const sdSegment = (px, py, ax, ay, bx, by) => {
  const abx = bx - ax
  const aby = by - ay
  const t = Math.max(
    0,
    Math.min(1, ((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby)),
  )
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t))
}

// Rounded-square SDF centred in the unit square.
const sdRoundRect = (px, py, cx, cy, hw, hh, r) => {
  const dx = Math.abs(px - cx) - (hw - r)
  const dy = Math.abs(py - cy) - (hh - r)
  const ax = Math.max(dx, 0)
  const ay = Math.max(dy, 0)
  return Math.min(Math.max(dx, dy), 0) + Math.hypot(ax, ay) - r
}

const coverage = (sd) => Math.max(0, Math.min(1, 0.5 - sd)) // 1px AA edge

const render = (size, { maskable }) => {
  const rgba = Buffer.alloc(size * size * 4)
  // Indigo gradient, matching the app accent (--accent -> --accent-hover).
  const top = [0x4f, 0x5b, 0xe8]
  const bottom = [0x3f, 0x4b, 0xd6]
  // Glyph geometry in unit-square coordinates. The maskable variant shrinks
  // the glyph into the safe zone (centre 80%).
  const s = maskable ? 0.66 : 0.86
  const o = (1 - s) / 2
  const pt = (x, y) => [o + x * s, o + y * s]
  const [ax, ay] = pt(0.22, 0.72)
  const [bx, by] = pt(0.42, 0.5)
  const [cx2, cy2] = pt(0.56, 0.6)
  const [dx, dy] = pt(0.78, 0.32)
  const stroke = 0.075 * s
  // Arrowhead: two short strokes from the tip.
  const [ex, ey] = pt(0.63, 0.3)
  const [fx, fy] = pt(0.72, 0.235)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sumR = 0
      let sumG = 0
      let sumB = 0
      let sumA = 0
      for (let sy = 0; sy < SUPER; sy++) {
        for (let sx = 0; sx < SUPER; sx++) {
          const px = (x + (sx + 0.5) / SUPER) / size
          const py = (y + (sy + 0.5) / SUPER) / size
          // Background: rounded square (full-bleed and fully opaque when
          // maskable — iOS composites any alpha onto black).
          const bgSd = maskable
            ? Math.max(Math.abs(px - 0.5), Math.abs(py - 0.5)) - 0.5
            : sdRoundRect(px, py, 0.5, 0.5, 0.5, 0.5, 0.115)
          const t = Math.max(0, Math.min(1, py))
          let cr = mix(top[0], bottom[0], t)
          let cg = mix(top[1], bottom[1], t)
          let cb = mix(top[2], bottom[2], t)
          const ca = maskable ? 1 : coverage(bgSd * size)
          // Glyph: white trend line + arrowhead on top.
          let glyph = sdSegment(px, py, ax, ay, bx, by) - stroke / 2
          glyph = Math.min(glyph, sdSegment(px, py, bx, by, cx2, cy2) - stroke / 2)
          glyph = Math.min(glyph, sdSegment(px, py, cx2, cy2, dx, dy) - stroke / 2)
          glyph = Math.min(glyph, sdSegment(px, py, ex, ey, dx, dy) - stroke / 2)
          glyph = Math.min(glyph, sdSegment(px, py, fx, fy, dx, dy) - stroke / 2)
          const ga = coverage(glyph * size) * ca
          cr = mix(cr, 255, ga)
          cg = mix(cg, 255, ga)
          cb = mix(cb, 255, ga)
          // Accumulate premultiplied colour so the AA edge stays correct.
          sumR += cr * ca
          sumG += cg * ca
          sumB += cb * ca
          sumA += ca
        }
      }
      const i = (y * size + x) * 4
      rgba[i] = sumA > 0 ? Math.round(sumR / sumA) : 0
      rgba[i + 1] = sumA > 0 ? Math.round(sumG / sumA) : 0
      rgba[i + 2] = sumA > 0 ? Math.round(sumB / sumA) : 0
      rgba[i + 3] = Math.round((sumA / (SUPER * SUPER)) * 255)
    }
  }
  return rgba
}

mkdirSync(OUT_DIR, { recursive: true })
const targets = [
  ['icon-192.png', 192, { maskable: false }],
  ['icon-512.png', 512, { maskable: false }],
  ['icon-maskable-512.png', 512, { maskable: true }],
  // The iOS touch icon is full-bleed: iOS composites any alpha onto black,
  // so the transparent-corner variant would show dark corners.
  ['apple-touch-icon.png', 180, { maskable: true }],
]
for (const [name, size, opts] of targets) {
  writeFileSync(join(OUT_DIR, name), encodePng(size, render(size, opts)))
  console.log(`wrote public/icons/${name}`)
}