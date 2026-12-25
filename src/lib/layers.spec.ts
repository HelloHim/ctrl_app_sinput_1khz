// SPDX-License-Identifier: GPL-2.0-only

import { ActionGroup } from 'lib/actions'
import { ConfigIndex, CtrlButton, CtrlSectionMeta, SectionIndex } from 'lib/ctrl'
import { HID } from 'lib/hid'
import {
  cloneSection, isLockedInLayers, layerSlot, layerTriggers, maskHas, maskIndexes, maskSet,
  slotLayer, slotProfile,
} from 'lib/layers'
import { FakeDevice } from 'testing/fake_device'

const ALPHA = layerSlot(1, 1)
const BETA = layerSlot(1, 2)

const group = (action = 0) => new ActionGroup([action, 0, 0, 0])

const button = (slot: number, index: SectionIndex, mode: number, ...actions: number[]) => (
  new CtrlButton(slot, index, mode, [0, 1, 2].map((i) => group(actions[i])), ['', '', ''])
)

const NORMAL = 1, HOLD = 2, DOUBLE = 4

describe('Layer slots and masks', () => {
  it('packs the profile and the layer', () => {
    for (let profile = 1; profile <= 12; profile++) {
      for (const layer of [0, 1, 2]) {
        const slot = layerSlot(profile, layer)
        expect([slotProfile(slot), slotLayer(slot)]).toEqual([profile, layer])
      }
    }
  })

  it('sets and clears any section', () => {
    const mask = Array(8).fill(0)
    for (const index of [SectionIndex.A, 7, 8, 31, 32, 63]) maskSet(mask, index, true)
    expect(maskIndexes(mask)).toEqual([2, 7, 8, 31, 32, 63])
    maskSet(mask, 31, false)
    expect(maskHas(mask, 31)).toBeFalse()
    expect(maskIndexes(mask)).toEqual([2, 7, 8, 32, 63])
    expect(mask.every((byte) => byte >= 0 && byte <= 255)).toBeTrue()
  })

  it('never lists the meta section', () => {
    const mask = Array(8).fill(0)
    maskSet(mask, SectionIndex.META, true)
    expect(maskIndexes(mask)).toEqual([])
  })
})

describe('Profile layers', () => {
  let device: FakeDevice

  const main = () => device.profiles.getProfile(1)

  beforeEach(async () => {
    device = new FakeDevice()
    device.write(1, button(1, SectionIndex.A, NORMAL, HID.KEY_A))
    device.write(1, button(1, SectionIndex.B, NORMAL, HID.KEY_B))
    await device.open(1)
    device.writes = []
  })

  it('copies a section without sharing its actions', () => {
    const copy = cloneSection(main().buttonA, ALPHA) as CtrlButton
    copy.actions[0].clear()
    expect(copy.profileIndex).toBe(ALPHA)
    expect(main().buttonA.actions[0].asArray()).toEqual([HID.KEY_A])
  })

  it('shows the main layer until an input is changed', async () => {
    const view = device.profiles.getProfile(ALPHA)
    expect(view.buttonA.actions[0].asArray()).toEqual([HID.KEY_A])
    await device.trySetSection(ALPHA, button(ALPHA, SectionIndex.A, NORMAL, HID.KEY_C))
    const changed = device.profiles.buildLayerView(ALPHA)
    expect(changed.buttonA.actions[0].asArray()).toEqual([HID.KEY_C])
    expect(changed.buttonB.actions[0].asArray()).toEqual([HID.KEY_B])
    expect(main().buttonA.actions[0].asArray()).toEqual([HID.KEY_A])
    expect(device.profiles.layerHasSection(BETA, SectionIndex.A)).toBeFalse()
  })

  it('saves which inputs a layer changes, and reads them back', async () => {
    await device.trySetSection(ALPHA, button(ALPHA, SectionIndex.A, NORMAL, HID.KEY_C))
    const meta = device.read<CtrlSectionMeta>(ALPHA, SectionIndex.META)
    expect(maskIndexes(meta.layerMask)).toEqual([SectionIndex.A])
    await device.profiles.fetchProfile(1, true)
    expect(device.profiles.getProfile(ALPHA).buttonA.actions[0].asArray()).toEqual([HID.KEY_C])
  })

  it('goes back to the main layer version', async () => {
    await device.trySetSection(ALPHA, button(ALPHA, SectionIndex.A, NORMAL, HID.KEY_C))
    await device.profiles.resetLayerSections(ALPHA, [SectionIndex.A])
    expect(device.profiles.getProfile(ALPHA).buttonA.actions[0].asArray()).toEqual([HID.KEY_A])
    const meta = device.read<CtrlSectionMeta>(ALPHA, SectionIndex.META)
    expect(maskIndexes(meta.layerMask)).toEqual([])
  })

  it('locks the inputs that switch layers', async () => {
    await device.trySetSection(ALPHA, button(ALPHA, SectionIndex.A, NORMAL, HID.KEY_C))
    main().buttonA = button(1, SectionIndex.A, NORMAL, HID.LAYER_HOLD_ALPHA)
    expect(isLockedInLayers(main(), SectionIndex.A)).toBeTrue()
    expect(isLockedInLayers(main(), SectionIndex.B)).toBeFalse()
    const view = device.profiles.buildLayerView(ALPHA)
    expect(view.buttonA.actions[0].asArray()).toEqual([HID.LAYER_HOLD_ALPHA])
  })

  it('locks the settings of a stick that switches layers', () => {
    main().buttonLStickPush = button(1, SectionIndex.LSTICK_PUSH, NORMAL, HID.LAYER_TOGGLE_BETA)
    expect(isLockedInLayers(main(), SectionIndex.LSTICK_SETTINGS)).toBeTrue()
    expect(isLockedInLayers(main(), SectionIndex.RSTICK_SETTINGS)).toBeFalse()
  })

  it('lists what switches to each layer', () => {
    main().buttonA = button(1, SectionIndex.A, NORMAL, HID.LAYER_HOLD_ALPHA)
    main().buttonB = button(1, SectionIndex.B, HOLD | DOUBLE, 0, HID.LAYER_HOLD_BETA, HID.LAYER_TOGGLE_ALPHA)
    expect(layerTriggers(main(), 1)).toEqual([
      {sectionIndex: SectionIndex.A, verb: 'Hold', press: ''},
      {sectionIndex: SectionIndex.B, verb: 'Press', press: 'double press'},
    ])
    expect(layerTriggers(main(), 2)).toEqual([
      {sectionIndex: SectionIndex.B, verb: 'Hold', press: 'long press'},
    ])
  })

  it('ignores a layer action left in a slot that is turned off', () => {
    const section = button(1, SectionIndex.A, HOLD, HID.KEY_A, HID.LAYER_HOLD_ALPHA)
    main().buttonA = section
    section.hold = false  // What the Long press checkbox does.
    expect(isLockedInLayers(main(), SectionIndex.A)).toBeFalse()
    expect(layerTriggers(main(), 1)).toEqual([])
    section.hold = true
    expect(isLockedInLayers(main(), SectionIndex.A)).toBeTrue()
  })

  it('loads no file while it cannot tell whether there are layers', async () => {
    const file = device.profiles.saveToBlob(1)
    const target = new FakeDevice()
    target.configFails = true
    spyOn(console, 'warn')
    await expectAsync(target.profiles.loadFromBlob(1, file, false)).toBeRejected()
    expect(target.writes).toEqual([])
  })

  it('still opens a profile when the layers are unknown, and reads it again to save it', async () => {
    const target = new FakeDevice()
    target.configFails = true
    spyOn(console, 'warn')
    await target.open(1)
    await expectAsync(target.profiles.ensureProfileLoaded(1)).toBeRejected()
    target.configFails = false
    await target.profiles.ensureProfileLoaded(1)
    expect(target.profiles.layers[ALPHA]).toBeDefined()
  })

  it('never sends a layer to firmware without them', async () => {
    const old = new FakeDevice()
    old.configs[ConfigIndex.LAYERS] = {presetIndex: 0, values: [0]}
    const read = spyOn(old, 'tryGetSection').and.callThrough()
    await old.open(1)
    await old.profiles.loadFromBlob(1, device.profiles.saveToBlob(1), false)
    expect(old.profiles.layersSupported).toBeFalse()
    expect(read.calls.allArgs().every(([slot]) => slotLayer(slot) == 0)).toBeTrue()
    expect(old.writes.every(({slot}) => slotLayer(slot) == 0)).toBeTrue()
  })

  it('keeps the layers in profile files, and replaces the old ones', async () => {
    await device.trySetSection(ALPHA, button(ALPHA, SectionIndex.A, NORMAL, HID.KEY_C))
    await device.trySetSection(BETA, button(BETA, SectionIndex.TOUCH, NORMAL, HID.KEY_D))
    const file = device.profiles.saveToBlob(1)
    const target = new FakeDevice()
    await target.open(3)
    const other = layerSlot(3, 1)
    await target.trySetSection(other, button(other, SectionIndex.X, NORMAL, HID.KEY_E))
    await target.profiles.loadFromBlob(3, file, false)
    await target.profiles.fetchProfile(3, true)
    const alpha = target.profiles.layers[layerSlot(3, 1)]
    const beta = target.profiles.layers[layerSlot(3, 2)]
    expect(maskIndexes(alpha.meta.layerMask)).toEqual([SectionIndex.A])
    expect(maskIndexes(beta.meta.layerMask)).toEqual([SectionIndex.TOUCH])
    expect((alpha.sections.get(SectionIndex.A) as CtrlButton).actions[0].asArray()).toEqual([HID.KEY_C])
    expect((beta.sections.get(SectionIndex.TOUCH) as CtrlButton).actions[0].asArray()).toEqual([HID.KEY_D])
  })
})
