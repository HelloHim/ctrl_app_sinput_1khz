// SPDX-License-Identifier: GPL-2.0-only

// Zip reader for the tests, separate from the writer so that it checks it. It
// goes from the end record to the central directory to each file.

function crc32(data: Uint8Array) {
  let crc = ~0
  for (const byte of data) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0)
  }
  return ~crc >>> 0
}

export function readZip(zip: Uint8Array) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.length)
  const u16 = (at: number) => view.getUint16(at, true)
  const u32 = (at: number) => view.getUint32(at, true)
  const text = (at: number, size: number) => new TextDecoder().decode(zip.slice(at, at + size))
  const check = (ok: boolean, message: string) => { if (!ok) throw Error(`Bad zip: ${message}`) }
  const end = zip.length - 22
  check(u32(end) == 0x06054B50, 'end record')
  const count = u16(end + 10)
  const centralStart = u32(end + 16)
  check(centralStart + u32(end + 12) == end, 'central directory size')
  const files: {name: string, data: Uint8Array, time: number, date: number}[] = []
  let at = centralStart
  for (let i = 0; i < count; i++) {
    check(u32(at) == 0x02014B50, 'central entry')
    const size = u32(at + 24)
    const nameSize = u16(at + 28)
    const name = text(at + 46, nameSize)
    const local = u32(at + 42)
    check(u32(local) == 0x04034B50, 'local header')
    check(u32(local + 22) == size && u32(local + 18) == size, 'size')
    check(text(local + 30, u16(local + 26)) == name, 'name')
    check(Boolean(u16(at + 8) & 0x0800), 'UTF-8 flag')
    const start = local + 30 + nameSize + u16(local + 28)
    const data = zip.slice(start, start + size)
    check(crc32(data) == u32(at + 16) && crc32(data) == u32(local + 14), 'CRC')
    files.push({name, data, time: u16(at + 12), date: u16(at + 14)})
    at += 46 + nameSize + u16(at + 30) + u16(at + 32)
  }
  check(at == end, 'entry count')
  return files
}
