// SPDX-License-Identifier: GPL-2.0-only

// Stand-in for a controller, for the tests. Like the real one it keeps the
// bytes of each section and not the objects, by slot (profile and layer).

import { ConfigIndex, Ctrl, CtrlSection, MessageType, SectionIndex } from 'lib/ctrl'
import { Device } from 'lib/device'
import { slotLayer } from 'lib/layers'
import { Profiles } from 'lib/profiles'

export class FakeDevice {
  saved = new Map<string, number[]>()
  writes: {slot: number, index: number}[] = []
  configs: {[index: number]: {presetIndex: number, values: number[]}} = {
    [ConfigIndex.LAYERS]: {presetIndex: 2, values: [1]},
    [ConfigIndex.DEADZONE]: {presetIndex: 0, values: [10, 20, 30]},
    [ConfigIndex.SENS_MOUSE]: {presetIndex: 0, values: [10, 15, 20]},
  }
  configFails = false
  sectionFails = false
  profiles = new Profiles(this as unknown as Device)

  // The app reads all the names first, and then the profile that is opened.
  async open(profileIndex: number) {
    await this.profiles.fetchProfileNames()
    await this.profiles.fetchProfile(profileIndex, true)
  }

  async tryGetConfig(index: ConfigIndex) {
    if (this.configFails) throw Error('Timeout in getConfig')
    return this.configs[index]
  }

  async tryGetSection(slot: number, index: SectionIndex) {
    if (this.sectionFails) throw Error('Timeout in getSection')
    return this.read(slot, index)
  }

  async trySetSection(slot: number, section: CtrlSection) {
    this.write(slot, section)
    // Same as the real device class.
    if (slotLayer(slot) && section.sectionIndex != SectionIndex.META) {
      await this.profiles.markLayerSection(slot, section)
    }
  }

  read<T extends CtrlSection>(slot: number, index: SectionIndex): T {
    const data = this.saved.get(`${slot}/${index}`) ?? []
    const bytes = new Uint8Array(64)
    bytes.set([1, 1, MessageType.SECTION_SHARE, 0, slot, index, ...data])
    return Ctrl.decode(bytes) as CtrlSection as T
  }

  write(slot: number, section: CtrlSection) {
    this.writes.push({slot, index: section.sectionIndex})
    this.saved.set(`${slot}/${section.sectionIndex}`, section.payload().slice(2))
  }
}
