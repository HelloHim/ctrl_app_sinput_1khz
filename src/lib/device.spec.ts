// SPDX-License-Identifier: GPL-2.0-only

import { ActionGroup } from 'lib/actions'
import { ConfigIndex, CtrlButton, CtrlSectionMeta, MessageType, SectionIndex } from 'lib/ctrl'
import { delay } from 'lib/delay'
import { Device } from 'lib/device'
import { HID } from 'lib/hid'
import { layerSlot } from 'lib/layers'
import { FakeUsb } from 'testing/fake_usb'

const {CONFIG_GET, CONFIG_SET, CONFIG_SHARE, SECTION_GET, SECTION_SET, SECTION_SHARE} = MessageType

const button = (action: number) => (
  new CtrlButton(1, SectionIndex.A, 1, [action, 0, 0].map((x) => new ActionGroup([x, 0, 0, 0])))
)

describe('Answers from the controller', () => {
  let usb: FakeUsb
  let device: Device

  const share = (section: CtrlButton) => usb.answer([1, 1, SECTION_SHARE, 60, ...section.payload()])
  const config = (index: number, ...values: number[]) => usb.answer([1, 1, CONFIG_SHARE, 7, index, ...values])

  beforeEach(async () => {
    spyOn(console, 'log')
    usb = new FakeUsb()
    device = new Device(usb as unknown as USBDevice)
    await delay(10)
  })

  it('confirms a write with what was written', async () => {
    usb.onMessage = (message) => {
      if (message[2] == SECTION_SET) usb.answer([1, 1, SECTION_SHARE, 60, ...message.slice(4)])
    }
    await expectAsync(device.setSection(1, button(HID.KEY_A))).toBeResolved()
  })

  // Reads are asked again when slow, so there can be a second answer later.
  it('does not take a late answer to a read as a saved change', async () => {
    usb.onMessage = (message) => {
      if (message[2] == SECTION_GET) share(button(HID.KEY_A))
      if (message[2] == SECTION_SET) share(button(HID.KEY_A))  // The change is lost.
    }
    await device.getSection(1, SectionIndex.A)
    await expectAsync(device.setSection(1, button(HID.KEY_B))).toBeRejected()
  })

  it('waits for the confirmation after a late answer', async () => {
    usb.onMessage = (message) => {
      if (message[2] != SECTION_SET) return
      share(button(HID.KEY_A))
      setTimeout(() => share(button(HID.KEY_B)), 50)
    }
    const saved = await device.setSection(1, button(HID.KEY_B)) as CtrlButton
    expect(saved.actions[0].asArray()).toEqual([HID.KEY_B])
  })

  // The controller adds marks of its own to it.
  it('confirms the mask of a layer', async () => {
    const slot = layerSlot(1, 1)
    const meta = new CtrlSectionMeta(slot, SectionIndex.META, '', 0, 0, 0, 0)
    meta.layerMask[0] = 4
    let lost = false
    usb.onMessage = (message) => {
      const data = message.slice(4)
      if (lost) data[36] = 0
      data[26] = 0x55
      data[44] = 'L'.charCodeAt(0)
      data[45] = 'Y'.charCodeAt(0)
      if (message[2] == SECTION_SET) usb.answer([1, 1, SECTION_SHARE, 60, ...data])
    }
    await expectAsync(device.setSection(slot, meta)).toBeResolved()
    lost = true
    await expectAsync(device.setSection(slot, meta)).toBeRejected()
  })

  it('does not take a late answer to another setting', async () => {
    usb.onMessage = (message) => {
      if (message[2] != CONFIG_GET) return
      config(ConfigIndex.DEADZONE, 0, 10, 20, 30)
      setTimeout(() => config(ConfigIndex.LAYERS, 2, 1), 50)
    }
    expect(await device.profiles.checkLayers()).toBeTrue()
    expect(device.profiles.layersSupported).toBeTrue()
  })

  it('does not take another setting as a saved setting', async () => {
    usb.onMessage = (message) => {
      if (message[2] == CONFIG_SET) config(ConfigIndex.LAYERS, 2, 1)
    }
    await expectAsync(device.setConfig(ConfigIndex.DEADZONE, 1, [10, 20, 30])).toBeRejected()
  })

  it('still notices changes made on the controller after a request failed', async () => {
    await expectAsync(device.getConfig(ConfigIndex.DEADZONE)).toBeRejected()
    const changed = spyOn(device, 'handleCtrlConfigShare')
    config(ConfigIndex.SENS_MOUSE, 1)
    await delay(20)
    expect(changed).toHaveBeenCalledTimes(1)
  })
})
