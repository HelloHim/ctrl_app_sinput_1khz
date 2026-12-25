// SPDX-License-Identifier: GPL-2.0-only

import { ActionGroup } from 'lib/actions'
import { CtrlButton, CtrlRotarySettings, SectionIndex } from 'lib/ctrl'
import { HID } from 'lib/hid'
import { FakeDevice } from 'testing/fake_device'

const RECORD = 60
const TABLES = [
  SectionIndex.GLYPHS_0, SectionIndex.GLYPHS_1, SectionIndex.GLYPHS_2, SectionIndex.GLYPHS_3,
  SectionIndex.DAISY_0, SectionIndex.DAISY_1, SectionIndex.DAISY_2, SectionIndex.DAISY_3,
  SectionIndex.MACRO_1, SectionIndex.MACRO_2, SectionIndex.MACRO_3, SectionIndex.MACRO_4,
]

const button = (slot: number, index: SectionIndex, action: number) => (
  new CtrlButton(slot, index, 1, [action, 0, 0].map((x) => new ActionGroup([x, 0, 0, 0])), ['', '', ''])
)

const records = (file: Uint8Array) => (
  Array.from({length: file.length / RECORD}, (_, i) => file.slice(i * RECORD, (i + 1) * RECORD))
)

const join = (parts: Uint8Array[]) => new Uint8Array(parts.flatMap((part) => Array.from(part)))

describe('Profile files, letters and macros', () => {
  let device: FakeDevice

  // Any bytes, as these sections are not made of buttons.
  const table = (index: number) => Array.from({length: 58}, (_, i) => (index * 7 + i * 3) % 200)
  const saved = (slot: number, index: number) => device.saved.get(`${slot}/${index}`)

  beforeEach(async () => {
    spyOn(console, 'log')
    device = new FakeDevice()
    for (const index of TABLES) device.saved.set(`1/${index}`, table(index))
    device.write(1, button(1, SectionIndex.RSTICK_INNER, HID.KEY_I))
    device.write(1, button(1, SectionIndex.RSTICK_OUTER, HID.KEY_O))
    await device.open(1)
  })

  it('are kept', async () => {
    await device.profiles.loadFromBlob(2, device.profiles.saveToBlob(1), false)
    for (const index of TABLES) expect(saved(2, index)).toEqual(table(index))
    const action = (index: number) => device.read<CtrlButton>(2, index).actions[0].asArray()
    expect(action(SectionIndex.RSTICK_INNER)).toEqual([HID.KEY_I])
    expect(action(SectionIndex.RSTICK_OUTER)).toEqual([HID.KEY_O])
  })

  it('follow the profiles when these are reordered', async () => {
    const glyphs = Array(58).fill(0), daisy = Array(58).fill(0), macro = Array(58).fill(0)
    const to1 = HID.PROC_PROFILE_0 + 1, to2 = HID.PROC_PROFILE_0 + 2
    glyphs[5] = to1
    glyphs[9] = to1  // The shape of the letter, which is not an action.
    daisy[31] = to1
    daisy[32] = to1  // Not used.
    macro[28] = to1
    device.saved.set(`1/${SectionIndex.GLYPHS_0}`, glyphs)
    device.saved.set(`1/${SectionIndex.DAISY_0}`, daisy)
    device.saved.set(`1/${SectionIndex.MACRO_1}`, macro)
    await device.profiles.fetchProfile(1, true)
    const remap = device.profiles.profileSwitchRemap([2, 1])
    await device.profiles.loadFromBlob(2, device.profiles.saveToBlob(1, remap), false)
    const at = (index: number, ...bytes: number[]) => bytes.map((i) => saved(2, index)![i])
    expect(at(SectionIndex.GLYPHS_0, 5, 9)).toEqual([to2, to1])
    expect(at(SectionIndex.DAISY_0, 31, 32)).toEqual([to2, to1])
    expect(at(SectionIndex.MACRO_1, 28)).toEqual([to2])
    expect(saved(1, SectionIndex.GLYPHS_0)).toEqual(glyphs)
  })

  // They would take them for buttons and write something else, so they are
  // told to be section 0, which the controller does not use.
  it('are ignored by older apps', () => {
    const indexes = records(device.profiles.saveToBlob(1)).map((record) => record[0])
    for (const index of TABLES) expect(indexes).not.toContain(index)
  })

  it('are left alone by files from before they were saved', async () => {
    const old = join(records(device.profiles.saveToBlob(1)).filter((record) => record[0] != 0))
    device.saved.set(`3/${SectionIndex.GLYPHS_0}`, table(5))
    await device.profiles.loadFromBlob(3, old, false)
    expect(saved(3, SectionIndex.GLYPHS_0)).toEqual(table(5))
    expect(device.writes.some(({index}) => index == SectionIndex.NONE)).toBeFalse()
  })
})

describe('Older profile files', () => {
  let device: FakeDevice

  beforeEach(async () => {
    spyOn(console, 'log')
    device = new FakeDevice()
    device.write(1, button(1, SectionIndex.A, HID.KEY_A))
    await device.open(1)
    device.write(2, button(2, SectionIndex.TOUCH, HID.KEY_F))
    device.write(2, button(2, SectionIndex.L4, HID.KEY_F))
    device.write(2, new CtrlRotarySettings(2, SectionIndex.ROTARY_SETTINGS, true))
    device.writes = []
  })

  it('do not leave settings of the previous profile', async () => {
    const missing = [SectionIndex.TOUCH, SectionIndex.L4, SectionIndex.ROTARY_SETTINGS]
    const old = join(
      records(device.profiles.saveToBlob(1)).filter((record) => !missing.includes(record[0]))
    )
    await device.profiles.loadFromBlob(2, old, false)
    expect(device.read<CtrlButton>(2, SectionIndex.A).actions[0].asArray()).toEqual([HID.KEY_A])
    expect(device.read<CtrlButton>(2, SectionIndex.TOUCH).actions[0].asArray()).toEqual([])
    expect(device.read<CtrlButton>(2, SectionIndex.L4).actions[0].asArray()).toEqual([])
    expect(device.read<CtrlRotarySettings>(2, SectionIndex.ROTARY_SETTINGS).cooldown).toBeFalse()
  })

  it('write each section of a complete file once', async () => {
    await device.profiles.loadFromBlob(2, device.profiles.saveToBlob(1), false)
    const main = device.writes.filter(({slot}) => slot == 2).map(({index}) => index)
    expect(new Set(main).size).toBe(main.length)
    expect(main.length).toBe(63)  // All that the controller has, but 0 (not used).
  })
})
