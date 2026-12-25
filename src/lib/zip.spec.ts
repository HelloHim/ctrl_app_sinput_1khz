// SPDX-License-Identifier: GPL-2.0-only

import { makeZip } from 'lib/zip'
import { readZip } from 'testing/read_zip'

const bytes = (text: string) => new TextEncoder().encode(text)

describe('Zip writer', () => {
  it('keeps the names and contents of the files', () => {
    const files = [
      {name: '01 - FPS Fusion.ctrl', data: bytes('123456789')},
      {name: '02 - Ñandú α.ctrl', data: new Uint8Array(3000).map((_, i) => i)},
      {name: '03 - Empty.ctrl', data: new Uint8Array()},
    ]
    const read = readZip(makeZip(files))
    expect(read.map(({name, data}) => ({name, data}))).toEqual(files)
  })

  it('writes the standard CRC-32', () => {
    const zip = makeZip([{name: 'a', data: bytes('123456789')}])
    expect(new DataView(zip.buffer).getUint32(14, true)).toBe(0xCBF43926)
  })

  it('writes the date and time', () => {
    const date = new Date(2026, 11, 25, 23, 59, 58)
    const [file] = readZip(makeZip([{name: 'a', data: bytes('a')}], date))
    expect([(file.date >> 9) + 1980, (file.date >> 5) & 15, file.date & 31]).toEqual([2026, 12, 25])
    expect([file.time >> 11, (file.time >> 5) & 63, (file.time & 31) * 2]).toEqual([23, 59, 58])
  })

  it('writes a valid zip with no files', () => {
    expect(readZip(makeZip([]))).toEqual([])
  })
})
