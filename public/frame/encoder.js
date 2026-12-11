// Frame export encoder (runs as a Web Worker).
// Receives the framed image as horizontal RGBA strips and streams them into a
// full-resolution JPEG (quality 100, 4:4:4, no chroma subsampling) or a lossless PNG.
// Strips keep every canvas under iOS Safari's ~16.7 MP limit, so 24/48 MP photos export at native size.
'use strict'

// ---------------- JPEG ----------------
const ZZ = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63]
const DC_L_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]
const DC_C_BITS = [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0]
const DC_VALS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
const AC_L_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d]
const AC_L_VALS = [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08,
  0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0, 0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
  0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59,
  0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
  0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6,
  0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
  0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa,
]
const AC_C_BITS = [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77]
const AC_C_VALS = [
  0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71, 0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91,
  0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0, 0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34, 0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26,
  0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58,
  0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
  0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4,
  0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
  0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa,
]
const AAN = [1.0, 1.387039845, 1.306562965, 1.175875602, 1.0, 0.785694958, 0.5411961, 0.275899379]

function huff(bits, vals) {
  const co = new Uint16Array(256), si = new Uint8Array(256)
  let code = 0, k = 0
  for (let len = 1; len <= 16; len++) {
    for (let i = 0; i < bits[len - 1]; i++) { co[vals[k]] = code++; si[vals[k]] = len; k++ }
    code <<= 1
  }
  return { co, si }
}
const H_DCL = huff(DC_L_BITS, DC_VALS), H_DCC = huff(DC_C_BITS, DC_VALS)
const H_ACL = huff(AC_L_BITS, AC_L_VALS), H_ACC = huff(AC_C_BITS, AC_C_VALS)
// Quality 100: every quantiser is 1, so the only loss is DCT rounding.
const FDTBL = new Float32Array(64)
for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) FDTBL[r * 8 + c] = 1 / (AAN[r] * AAN[c] * 8)

class ByteSink {
  constructor() { this.parts = []; this.buf = new Uint8Array(1 << 22); this.pos = 0; this.size = 0 }
  byte(b) {
    if (this.pos === this.buf.length) this.flush()
    this.buf[this.pos++] = b
  }
  bytes(a) { for (let i = 0; i < a.length; i++) this.byte(a[i]) }
  u16(v) { this.byte(v >> 8 & 255); this.byte(v & 255) }
  flush() {
    if (!this.pos) return
    this.parts.push(this.buf.slice(0, this.pos)); this.size += this.pos; this.pos = 0
  }
  bytesOut() {
    this.flush()
    if (this.parts.length === 1) return this.parts[0]
    const out = new Uint8Array(this.parts.reduce((n, p) => n + p.length, 0))
    let o = 0
    for (const p of this.parts) { out.set(p, o); o += p.length }
    return out
  }
}

function fdct(d) {
  for (let i = 0; i < 64; i += 8) {
    const t0 = d[i] + d[i + 7], t7 = d[i] - d[i + 7], t1 = d[i + 1] + d[i + 6], t6 = d[i + 1] - d[i + 6]
    const t2 = d[i + 2] + d[i + 5], t5 = d[i + 2] - d[i + 5], t3 = d[i + 3] + d[i + 4], t4 = d[i + 3] - d[i + 4]
    let t10 = t0 + t3, t13 = t0 - t3, t11 = t1 + t2, t12 = t1 - t2
    d[i] = t10 + t11; d[i + 4] = t10 - t11
    const z1 = (t12 + t13) * 0.707106781
    d[i + 2] = t13 + z1; d[i + 6] = t13 - z1
    t10 = t4 + t5; t11 = t5 + t6; t12 = t6 + t7
    const z5 = (t10 - t12) * 0.382683433, z2 = 0.5411961 * t10 + z5, z4 = 1.306562965 * t12 + z5, z3 = t11 * 0.707106781
    const z11 = t7 + z3, z13 = t7 - z3
    d[i + 5] = z13 + z2; d[i + 3] = z13 - z2; d[i + 1] = z11 + z4; d[i + 7] = z11 - z4
  }
  for (let i = 0; i < 8; i++) {
    const t0 = d[i] + d[i + 56], t7 = d[i] - d[i + 56], t1 = d[i + 8] + d[i + 48], t6 = d[i + 8] - d[i + 48]
    const t2 = d[i + 16] + d[i + 40], t5 = d[i + 16] - d[i + 40], t3 = d[i + 24] + d[i + 32], t4 = d[i + 24] - d[i + 32]
    let t10 = t0 + t3, t13 = t0 - t3, t11 = t1 + t2, t12 = t1 - t2
    d[i] = t10 + t11; d[i + 32] = t10 - t11
    const z1 = (t12 + t13) * 0.707106781
    d[i + 16] = t13 + z1; d[i + 48] = t13 - z1
    t10 = t4 + t5; t11 = t5 + t6; t12 = t6 + t7
    const z5 = (t10 - t12) * 0.382683433, z2 = 0.5411961 * t10 + z5, z4 = 1.306562965 * t12 + z5, z3 = t11 * 0.707106781
    const z11 = t7 + z3, z13 = t7 - z3
    d[i + 40] = z13 + z2; d[i + 24] = z13 - z2; d[i + 8] = z11 + z4; d[i + 56] = z11 - z4
  }
}

// File header up to the start of entropy-coded data. A restart marker after every MCU row
// (8 pixel rows) makes each band independent, so bands can be encoded on several workers at once.
function jpegHeader(width, height, exif, icc) {
  const o = new ByteSink()
  o.u16(0xffd8)
  if (exif && exif.length + 8 <= 65535) { o.u16(0xffe1); o.u16(exif.length + 8); o.bytes([0x45, 0x78, 0x69, 0x66, 0, 0]); o.bytes(exif) }
  if (icc && icc.length + 16 <= 65535) { o.u16(0xffe2); o.u16(icc.length + 16); o.bytes(ascii('ICC_PROFILE')); o.bytes([0, 1, 1]); o.bytes(icc) }
  o.u16(0xffdb); o.u16(67); o.byte(0); for (let i = 0; i < 64; i++) o.byte(1)
  o.u16(0xffc0); o.u16(17); o.byte(8); o.u16(height); o.u16(width); o.byte(3)
  for (const id of [1, 2, 3]) { o.byte(id); o.byte(0x11); o.byte(0) }
  o.u16(0xffc4)
  o.u16(2 + 4 * 17 + DC_VALS.length * 2 + AC_L_VALS.length + AC_C_VALS.length)
  for (const [cls, bits, vals] of [[0x00, DC_L_BITS, DC_VALS], [0x10, AC_L_BITS, AC_L_VALS], [0x01, DC_C_BITS, DC_VALS], [0x11, AC_C_BITS, AC_C_VALS]]) {
    o.byte(cls); o.bytes(bits); o.bytes(vals)
  }
  o.u16(0xffdd); o.u16(4); o.u16(Math.ceil(width / 8))
  o.u16(0xffda); o.u16(12); o.byte(3); o.byte(1); o.byte(0x00); o.byte(2); o.byte(0x11); o.byte(3); o.byte(0x11); o.byte(0); o.byte(63); o.byte(0)
  return o.bytesOut()
}

// Encodes a band of full-width rows. `rows` real rows are in `rgba`; the band covers
// ceil(rows / 8) MCU rows (the last one repeats the bottom row). `mcuRow0` is the band's first
// MCU row in the whole image; every MCU row but the image's last is followed by RSTn.
function jpegBand(rgba, w, rows, mcuRow0, lastMcuRow) {
  const sink = new ByteSink(), n = Math.ceil(rows / 8)
  for (let r = 0; r < n; r++) {
    encodeMcuRow(sink, rgba, w, rows, r * 8)
    const g = mcuRow0 + r
    if (g !== lastMcuRow) { sink.byte(0xff); sink.byte(0xd0 + (g & 7)) }
  }
  return sink.bytesOut()
}

const BY = new Float32Array(64), BU = new Float32Array(64), BV = new Float32Array(64), BQ = new Int32Array(64)

// One MCU row (8 pixel rows from `by`), byte-aligned and padded with 1-bits. Hot loop: all state in locals.
function encodeMcuRow(sink, rgba, w, rows, by) {
  const dc = [0, 0, 0]
  let acc = 0, nacc = 0
  let buf = sink.buf, pos = sink.pos
  const lastRow = rows - 1, lastCol = w - 1
  {
    for (let bx = 0; bx < w; bx += 8) {
      if (pos + 2048 > buf.length) { sink.pos = pos; sink.flush(); buf = sink.buf; pos = 0 }
      // JFIF full-range YCbCr, with edge replication
      const edge = bx + 8 > w || by + 8 > rows
      for (let r = 0; r < 8; r++) {
        const rowBase = (by + r > lastRow ? lastRow : by + r) * w
        for (let c = 0; c < 8; c++) {
          const xx = edge && bx + c > lastCol ? lastCol : bx + c
          const p = (rowBase + xx) << 2, i = (r << 3) | c
          const R = rgba[p], G = rgba[p + 1], B = rgba[p + 2]
          BY[i] = 0.299 * R + 0.587 * G + 0.114 * B - 128
          BU[i] = -0.168735892 * R - 0.331264108 * G + 0.5 * B
          BV[i] = 0.5 * R - 0.418687589 * G - 0.081312411 * B
        }
      }
      for (let ci = 0; ci < 3; ci++) {
        const d = ci === 0 ? BY : ci === 1 ? BU : BV
        const dcT = ci === 0 ? H_DCL : H_DCC, acT = ci === 0 ? H_ACL : H_ACC
        const dco = dcT.co, dsi = dcT.si, aco = acT.co, asi = acT.si
        fdct(d)
        for (let k = 0; k < 64; k++) {
          const n = ZZ[k], f = d[n] * FDTBL[n]
          const q = f < 0 ? -((0.5 - f) | 0) : (f + 0.5) | 0
          BQ[k] = q > 1023 ? 1023 : q < -1023 ? -1023 : q
        }
        // DC difference
        let v = BQ[0] - dc[ci]; dc[ci] = BQ[0]
        let a = v < 0 ? -v : v, nb = a ? 32 - Math.clz32(a) : 0
        acc = (acc << dsi[nb]) | dco[nb]; nacc += dsi[nb]
        while (nacc >= 8) { nacc -= 8; const b = (acc >>> nacc) & 255; buf[pos++] = b; if (b === 255) buf[pos++] = 0 }
        if (nb) {
          acc = (acc << nb) | ((v < 0 ? v - 1 : v) & ((1 << nb) - 1)); nacc += nb
          while (nacc >= 8) { nacc -= 8; const b = (acc >>> nacc) & 255; buf[pos++] = b; if (b === 255) buf[pos++] = 0 }
        }
        // AC run-lengths
        let run = 0
        for (let k = 1; k < 64; k++) {
          v = BQ[k]
          if (v === 0) { run++; continue }
          while (run > 15) {
            acc = (acc << asi[0xf0]) | aco[0xf0]; nacc += asi[0xf0]
            while (nacc >= 8) { nacc -= 8; const b = (acc >>> nacc) & 255; buf[pos++] = b; if (b === 255) buf[pos++] = 0 }
            run -= 16
          }
          a = v < 0 ? -v : v; nb = 32 - Math.clz32(a)
          const sym = (run << 4) | nb
          acc = (acc << asi[sym]) | aco[sym]; nacc += asi[sym]
          while (nacc >= 8) { nacc -= 8; const b = (acc >>> nacc) & 255; buf[pos++] = b; if (b === 255) buf[pos++] = 0 }
          acc = (acc << nb) | ((v < 0 ? v - 1 : v) & ((1 << nb) - 1)); nacc += nb
          while (nacc >= 8) { nacc -= 8; const b = (acc >>> nacc) & 255; buf[pos++] = b; if (b === 255) buf[pos++] = 0 }
          run = 0
        }
        if (run) {
          acc = (acc << asi[0]) | aco[0]; nacc += asi[0]
          while (nacc >= 8) { nacc -= 8; const b = (acc >>> nacc) & 255; buf[pos++] = b; if (b === 255) buf[pos++] = 0 }
        }
      }
    }
  }
  if (nacc) {
    const k = 8 - nacc, b = ((acc << k) | ((1 << k) - 1)) & 255
    buf[pos++] = b; if (b === 255) buf[pos++] = 0
  }
  sink.pos = pos
}

// ---------------- PNG ----------------
const CRC = new Int32Array(256)
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c }
function crc32(parts) {
  let c = -1
  for (const p of parts) for (let i = 0; i < p.length; i++) c = CRC[(c ^ p[i]) & 255] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}
const ascii = (s) => Uint8Array.from(s, (ch) => ch.charCodeAt(0))
function chunk(type, data) {
  const head = new Uint8Array(8), tail = new Uint8Array(4), t = ascii(type)
  new DataView(head.buffer).setUint32(0, data.length); head.set(t, 4)
  new DataView(tail.buffer).setUint32(0, crc32([t, data]))
  return [head, data, tail]
}
async function zlib(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(s).arrayBuffer())
}

class PngJob {
  constructor({ width, height, exif, icc }) {
    this.w = width; this.h = height; this.exif = exif; this.icc = icc
    this.prev = new Uint8Array(width * 3)
    const cs = new CompressionStream('deflate')
    this.writer = cs.writable.getWriter()
    this.compressed = new Response(cs.readable).arrayBuffer()
  }
  async add(rgba, rows) {
    const n = this.w * 3, stride = n + 1, out = new Uint8Array(stride * rows)
    let prev = this.prev
    for (let y = 0; y < rows; y++) {
      const o = y * stride + 1, cur = new Uint8Array(n)
      for (let i = 0, p = y * this.w * 4; i < n; i += 3, p += 4) { cur[i] = rgba[p]; cur[i + 1] = rgba[p + 1]; cur[i + 2] = rgba[p + 2] }
      out[o - 1] = 4 // Paeth
      for (let i = 0; i < 3; i++) out[o + i] = cur[i] - prev[i]
      for (let i = 3; i < n; i++) {
        const a = cur[i - 3], b = prev[i], c = prev[i - 3], p = a + b - c
        let pa = p - a, pb = p - b, pc = p - c
        if (pa < 0) pa = -pa
        if (pb < 0) pb = -pb
        if (pc < 0) pc = -pc
        out[o + i] = cur[i] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)
      }
      prev = cur
    }
    this.prev = prev
    await this.writer.write(out)
  }
  async finish() {
    await this.writer.close()
    const idat = new Uint8Array(await this.compressed)
    const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer)
    dv.setUint32(0, this.w); dv.setUint32(4, this.h); ihdr.set([8, 2, 0, 0, 0], 8)
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...chunk('IHDR', ihdr)]
    if (this.icc) {
      const z = await zlib(this.icc), name = ascii('Display P3\0\0')
      const d = new Uint8Array(name.length + z.length); d.set(name); d.set(z, name.length)
      parts.push(...chunk('iCCP', d))
    }
    if (this.exif) parts.push(...chunk('eXIf', this.exif))
    parts.push(...chunk('IDAT', idat), ...chunk('IEND', new Uint8Array(0)))
    return new Blob(parts, { type: 'image/png' })
  }
}

// ---------------- Film look ----------------
// A warm colour-negative look: graded through a 3D LUT, with halation around bright lights,
// a soft vignette and two-scale grain. Everything is keyed to absolute photo coordinates
// (grain lattice, vignette, a low-res highlight map), so strips exported separately join seamlessly.
// `o` = { x0, py0, pw, ph, cell, map }: photo's first column in the strip, photo row of strip row 0,
// photo size, grain size in px, and the halation map from filmMap().
const FILM = { grain: 16, vignette: 0.16, halation: 0.7, bloom: 0.1 }
const LUT_N = 33
let FILM_LUT = null
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x)
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)
function filmGrade(r, g, b) {
  // Warm white balance, as if shot on daylight stock
  r = toSrgb(clamp01(toLin(r) * 1.05)); g = toSrgb(clamp01(toLin(g) * 1.01)); b = toSrgb(clamp01(toLin(b) * 0.93))
  // Hue and saturation in HSV: greens drift olive, blues drift teal, reds stay rich
  const max = Math.max(r, g, b), min = Math.min(r, g, b), v = max, c = max - min
  let s = max ? c / max : 0, h = 0
  if (c) h = (max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60
  const bump = (center, width) => Math.max(0, 1 - Math.abs(((h - center + 540) % 360) - 180) / width)
  h += -14 * bump(125, 60) - 6 * bump(220, 45) + 5 * bump(10, 25)
  h = (h + 360) % 360
  s *= 0.94 - 0.04 * bump(220, 50) - 0.15 * bump(125, 55) + 0.06 * bump(25, 30)
  s *= 1 - 0.22 * Math.pow(v, 5)                       // highlights wash out, like film
  const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)) }
  r = f(5); g = f(3); b = f(1)
  // Tone: gentle S-curve, a soft shoulder, and lifted blacks tinted cool against creamy whites
  const curve = (x) => { x = Math.pow(x, 0.86); const p = 1.18, a = Math.pow(x, p); return a / (a + Math.pow(1 - x, p)) }
  return [0.032 + 0.938 * curve(r), 0.036 + 0.924 * curve(g), 0.045 + 0.895 * curve(b)]
}
function filmLut() {
  if (FILM_LUT) return FILM_LUT
  const n = LUT_N, lut = new Float32Array(n * n * n * 3)
  for (let bi = 0, p = 0; bi < n; bi++) for (let gi = 0; gi < n; gi++) for (let ri = 0; ri < n; ri++) {
    const o = filmGrade(ri / (n - 1), gi / (n - 1), bi / (n - 1))
    lut[p++] = o[0] * 255; lut[p++] = o[1] * 255; lut[p++] = o[2] * 255
  }
  return (FILM_LUT = lut)
}

// Halation map: where the photo's lights are, max-pooled to ~400 px and blurred twice
// (a tight red halo plus a wide faint bloom). Built from the preview pixels, reused for the export.
function filmMap(px, w, h) {
  const k = Math.max(1, Math.max(w, h) / 400), mw = Math.max(2, Math.round(w / k)), mh = Math.max(2, Math.round(h / k))
  // Lights: bright, or a saturated glow like a lit window (peak channel counts as much as luminance).
  // The threshold adapts to the photo, so a dim night shot's windows still count as its lights.
  const lum = new Uint8Array(w * h), hist = new Uint32Array(256)
  for (let i = 0, p = 0; i < lum.length; i++, p += 4) {
    const R = px[p], G = px[p + 1], B = px[p + 2], mx = R > G ? (R > B ? R : B) : G > B ? G : B
    const l = ((R * 54 + G * 183 + B * 19) >> 8) + mx >> 1
    lum[i] = l; hist[l]++
  }
  const pct = (f) => { let n = lum.length * f, v = 255; while (v > 0 && (n -= hist[v]) > 0) v--; return v / 255 }
  const lo = Math.min(0.82, Math.max(0.6, pct(0.004))), hi = Math.max(lo + 0.08, pct(0.0002))
  const src = new Float32Array(mw * mh)
  for (let y = 0; y < h; y++) {
    const my = Math.min(mh - 1, (y * mh / h) | 0)
    for (let x = 0, i = y * w; x < w; x++, i++) {
      const t = (lum[i] / 255 - lo) / (hi - lo), v = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
      const j = my * mw + Math.min(mw - 1, (x * mw / w) | 0)
      if (v > src[j]) src[j] = v
    }
  }
  const blur = (a, r) => {
    const out = a.slice(), tmp = new Float32Array(a.length), n = 2 * r + 1
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
        let s = 0
        for (let d = -r; d <= r; d++) s += out[y * mw + Math.min(mw - 1, Math.max(0, x + d))]
        tmp[y * mw + x] = s / n
      }
      for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
        let s = 0
        for (let d = -r; d <= r; d++) s += tmp[Math.min(mh - 1, Math.max(0, y + d)) * mw + x]
        out[y * mw + x] = s / n
      }
    }
    return out
  }
  const halo = blur(src, 1), wide = blur(src, 10), map = new Float32Array(mw * mh * 2)
  for (let i = 0; i < mw * mh; i++) { map[i * 2] = Math.min(1, halo[i] * 3.6); map[i * 2 + 1] = Math.min(1, wide[i] * 2) }
  return { w: mw, h: mh, data: map }
}

function hash2(x, y) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y + 0x9e3779b9, 0x165667b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35); return h ^ (h >>> 16)
}
const unit = (h) => (h & 0xffff) / 32767.5 - 1
// One octave of smooth value noise, walked row by row.
class Lattice {
  constructor(width, cell, seed) { this.inv = 1 / cell; this.cols = Math.ceil(width * this.inv) + 2; this.seed = seed; this.a = new Float32Array(this.cols); this.b = new Float32Array(this.cols); this.iy = NaN }
  fill(row, iy) { for (let i = 0; i < this.cols; i++) row[i] = unit(hash2(i + this.seed, iy)) }
  row(py) {
    const gy = py * this.inv, iy = Math.floor(gy)
    if (iy !== this.iy) {
      if (iy === this.iy + 1) { const t = this.a; this.a = this.b; this.b = t; this.fill(this.b, iy + 1) } else { this.fill(this.a, iy); this.fill(this.b, iy + 1) }
      this.iy = iy
    }
    const f = gy - iy; this.fy = f * f * (3 - 2 * f)
  }
}

function film(px, width, rows, o) {
  const lut = filmLut(), N1 = LUT_N - 1, S1 = 3, S2 = LUT_N * 3, S3 = LUT_N * LUT_N * 3, q = N1 / 255
  const g1 = new Lattice(o.pw, o.cell, 0), g2 = new Lattice(o.pw, o.cell * 2.6, 7919)
  const map = o.map, mw = map ? map.w : 0, mh = map ? map.h : 0, md = map ? map.data : null
  const mx = mw / o.pw, myk = mh / o.ph
  const cx = o.pw / 2, cy = o.ph / 2, rr = 1 / (cx * cx + cy * cy)
  const HAL = FILM.halation * 255, BLOOM = FILM.bloom * 255, VIG = FILM.vignette, GR = FILM.grain
  for (let r = 0; r < rows; r++) {
    const py = o.py0 + r
    if (py < 0 || py >= o.ph) continue
    g1.row(py); g2.row(py)
    const a1 = g1.a, b1 = g1.b, fy1 = g1.fy, i1 = g1.inv, a2 = g2.a, b2 = g2.b, fy2 = g2.fy, i2 = g2.inv
    const dy2 = (py - cy) * (py - cy)
    let m0 = 0, m1 = 0, fmy = 0
    if (md) { const t = Math.min(mh - 1.001, Math.max(0, (py + 0.5) * myk - 0.5)); const yi = t | 0; fmy = t - yi; m0 = yi * mw * 2; m1 = m0 + mw * 2 }
    for (let x = 0, p = (r * width + o.x0) * 4; x < o.pw; x++, p += 4) {
      // colour grade: trilinear lookup in the 3D LUT
      const fr = px[p] * q, fg = px[p + 1] * q, fb = px[p + 2] * q
      const ri = fr >= N1 ? N1 - 1 : fr | 0, gi = fg >= N1 ? N1 - 1 : fg | 0, bi = fb >= N1 ? N1 - 1 : fb | 0
      const dr = fr - ri, dg = fg - gi, db = fb - bi, base = ri * S1 + gi * S2 + bi * S3
      let R = 0, G = 0, B = 0
      for (let k = 0; k < 8; k++) {
        const wr = k & 1 ? dr : 1 - dr, wg = k & 2 ? dg : 1 - dg, wb = k & 4 ? db : 1 - db, w = wr * wg * wb
        const i = base + (k & 1 ? S1 : 0) + (k & 2 ? S2 : 0) + (k & 4 ? S3 : 0)
        R += lut[i] * w; G += lut[i + 1] * w; B += lut[i + 2] * w
      }
      // halation (red-orange halo) and bloom, screened over the image
      if (md) {
        const t = Math.min(mw - 1.001, Math.max(0, (x + 0.5) * mx - 0.5)), xi = t | 0, fx = t - xi, j = xi * 2
        const top = md[m0 + j] + (md[m0 + j + 2] - md[m0 + j]) * fx, bot = md[m1 + j] + (md[m1 + j + 2] - md[m1 + j]) * fx
        const topW = md[m0 + j + 1] + (md[m0 + j + 3] - md[m0 + j + 1]) * fx, botW = md[m1 + j + 1] + (md[m1 + j + 3] - md[m1 + j + 1]) * fx
        const hv = (top + (bot - top) * fmy) * HAL, bv = (topW + (botW - topW) * fmy) * BLOOM
        if (hv + bv > 0.5) {
          // fades out where the pixel is itself bright, so it rings lights instead of tinting skies
          const l0 = (R * 54 + G * 183 + B * 19) / 65280, k = (1 - l0) * (1 - l0) / 255
          R += (255 - R) * (hv + bv) * k; G += (255 - G) * (hv * 0.28 + bv * 0.8) * k; B += (255 - B) * (hv * 0.06 + bv * 0.55) * k
        }
      }
      // vignette: soft natural falloff
      const d = ((x - cx) * (x - cx) + dy2) * rr, v = 1 - VIG * d * (0.6 + 0.4 * d)
      // grain: two lattice scales plus fine texture, strongest in shadows and midtones
      const gx1 = x * i1, ix1 = gx1 | 0, f1 = gx1 - ix1, s1 = f1 * f1 * (3 - 2 * f1)
      const u1 = a1[ix1] + (a1[ix1 + 1] - a1[ix1]) * s1, w1 = b1[ix1] + (b1[ix1 + 1] - b1[ix1]) * s1
      const gx2 = x * i2, ix2 = gx2 | 0, f2 = gx2 - ix2, s2 = f2 * f2 * (3 - 2 * f2)
      const u2 = a2[ix2] + (a2[ix2 + 1] - a2[ix2]) * s2, w2 = b2[ix2] + (b2[ix2 + 1] - b2[ix2]) * s2
      const hsh = hash2(x, py), n = (u1 + (w1 - u1) * fy1) * 0.8 + (u2 + (w2 - u2) * fy2) * 0.45 + unit(hsh) * 0.2
      const l = (R * 54 + G * 183 + B * 19) / 65280, amp = GR * (0.22 + 3 * l * (1 - l))
      const g = n * amp, c = unit(hsh >>> 16) * amp * 0.25
      px[p] = R * v + g + c; px[p + 1] = G * v + g; px[p + 2] = B * v + g - c
    }
  }
}

// The halation map is sent once per worker per photo, then reused by key.
let mapCache = null
function withMap(o) {
  if (o.map) mapCache = { key: o.mapKey, map: o.map }
  else if (mapCache && mapCache.key === o.mapKey) o.map = mapCache.map
  return o
}

// ---------------- Messaging ----------------
// JPEG: stateless 'band' requests (any number of workers). PNG: one ordered job per worker.
let png = null, pngId = 0, queue = Promise.resolve()
const handle = async (m) => {
  try {
    if (m.type === 'band') {
      if (m.film) film(m.data, m.width, m.rows, withMap(m.film))
      const bytes = jpegBand(m.data, m.width, m.rows, m.mcuRow0, m.lastMcuRow)
      self.postMessage({ type: 'band', id: m.id, seq: m.seq, bytes }, [bytes.buffer])
    } else if (m.type === 'png-begin') { pngId = m.id; png = new PngJob(m) }
    else if (m.type === 'cancel') { if (m.id === pngId) png = null }
    else if (!png || m.id !== pngId) { if (m.type === 'png-strip') self.postMessage({ type: 'ack', id: m.id }) }
    else if (m.type === 'png-strip') { if (m.film) film(m.data, png.w, m.rows, withMap(m.film)); await png.add(m.data, m.rows); self.postMessage({ type: 'ack', id: m.id }) }
    else if (m.type === 'png-end') { const blob = await png.finish(); png = null; self.postMessage({ type: 'done', id: m.id, blob }) }
  } catch (err) {
    png = null; self.postMessage({ type: 'error', id: m.id, message: String((err && err.message) || err) })
  }
}
if (typeof WorkerGlobalScope !== 'undefined') self.onmessage = (e) => { const m = e.data; queue = queue.then(() => handle(m)) }
else if (typeof window !== 'undefined') window.FrameEncoder = { jpegHeader, film, filmMap }
if (typeof module !== 'undefined') module.exports = { jpegHeader, jpegBand, PngJob, film, filmMap, filmGrade }
