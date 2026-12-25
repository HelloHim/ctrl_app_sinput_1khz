// SPDX-License-Identifier: GPL-2.0-only
// Copyright (C) 2023, Input Labs Oy.

/// <reference types="w3c-web-usb" />

import {
  MessageType, SectionIndex, CtrlGyro, CtrlGyroAxis, CtrlRotarySettings, CtrlTable, ConfigIndex,
  sectionIsMeta, sectionIsRotary, sectionIsRotarySettings, sectionIsThumbtick, sectionIsGyro,
  sectionIsGyroAxis, sectionIsTable,
} from 'lib/ctrl'
import {
  LayerState, LAYERS, LAYER_COUNT, layerSlot, slotLayer, slotProfile,
  composeLayer, maskHas, maskSet, maskIndexes,
} from 'lib/layers'
import { Device } from 'lib/device'
import { ActionGroup } from 'lib/actions'
import { HID } from 'lib/hid'
import { Profile } from 'lib/profile'
import {
  Ctrl,
  CtrlSectionMeta,
  CtrlButton,
  CtrlRotary,
  CtrlThumbstick,
  CtrlSection,
  ThumbstickMode,
} from 'lib/ctrl'

const NUMBER_OF_PROFILES = 13  // Home + 12 builtin.
// Bytes of each section in a profile file.
const RECORD_SIZE = 60

const SECTIONS = Array.from({length: 63}, (_, i) => i + 1)

// Sections the app does not show, which have to be copied with the profile.
const HIDDEN_SECTIONS = SECTIONS.filter((x) => (
  sectionIsTable(x) || x == SectionIndex.RSTICK_INNER || x == SectionIndex.RSTICK_OUTER
))

const BUTTON_SECTIONS = SECTIONS.filter((x) => !(
  sectionIsMeta(x) || sectionIsRotary(x) || sectionIsRotarySettings(x) || sectionIsThumbtick(x) ||
  sectionIsGyro(x) || sectionIsGyroAxis(x) || HIDDEN_SECTIONS.includes(x)
))

export class Profiles {
  device: Device
  profiles: Profile[] = []
  syncedNames = false
  // Sections the app does not show, by profile.
  hidden: CtrlSection[][] = []
  loaded: boolean[] = []
  fetching: (Promise<void> | undefined)[] = []
  // Extra layers, by slot (see lib/layers).
  layersSupported = false
  layersChecked = false
  layers: {[slot: number]: LayerState} = {}
  views: {[slot: number]: Profile} = {}

  constructor(device: Device) {
    this.device = device
    this.initProfiles()
  }

  async initProfiles() {
    for(let i of Array(NUMBER_OF_PROFILES).keys()) this.initProfile(i)
  }

  initProfile(index: number) {
    this.profiles[index] = new Profile()
    this.syncedNames = false
  }

  async fetchProfileNames() {
    if (this.syncedNames) return
    for(let index of Array(NUMBER_OF_PROFILES).keys()) {
      await this.fetchProfileName(index)
    }
    this.syncedNames = true
  }

  async fetchProfileName(index: number) {
    const section = await this.device.tryGetSection(index, SectionIndex.META)
    this.profiles[index].meta = section as CtrlSectionMeta
  }

  // If the same profile is already being read (for example by export all while
  // it is opened), reuse that read instead of starting a second one.
  fetchProfile(profileIndex: number, strict: boolean): Promise<void> {
    const existing = this.fetching[profileIndex]
    if (!strict && existing) return existing
    const task = this.fetchProfileTimed(profileIndex, strict)
    if (strict) return task
    const tracked = task.finally(() => {
      if (this.fetching[profileIndex] === tracked) delete this.fetching[profileIndex]
    })
    this.fetching[profileIndex] = tracked
    return tracked
  }

  async fetchProfileTimed(profileIndex: number, strict: boolean) {
    const start = performance.now()
    await this.fetchProfileSections(profileIndex, strict)
    // Not complete if its layers are unknown, so it is read again before it is
    // saved to a file.
    this.loaded[profileIndex] = await this.fetchLayers(profileIndex)
    // Each section is one request to the controller, so this time is mostly
    // the controller's response latency.
    const ms = Math.round(performance.now() - start)
    console.info(`Profile ${profileIndex} loaded in ${ms} ms`)
  }

  async fetchProfileSections(profileIndex: number, strict: boolean) {
    const profile = this.profiles[profileIndex]
    // Replace internal meta properties instead of the whole object, so Angular
    // reference to the object is not lost. (Profile name is special because is
    // linked in many dynamic UI elements).
    const meta = await this.device.tryGetSection(profileIndex, SectionIndex.META) as CtrlSectionMeta
    profile.meta.replaceContentsWith(meta)
    // Buttons.
    const getButton = async (sectionIndex: SectionIndex) => {
      return await this.device.tryGetSection(profileIndex, sectionIndex) as CtrlButton
    }
    profile.buttonA = await getButton(SectionIndex.A)
    profile.buttonB = await getButton(SectionIndex.B)
    profile.buttonX = await getButton(SectionIndex.X)
    profile.buttonY = await getButton(SectionIndex.Y)
    profile.buttonDpadLeft = await getButton(SectionIndex.DPAD_LEFT)
    profile.buttonDpadRight = await getButton(SectionIndex.DPAD_RIGHT)
    profile.buttonDpadUp = await getButton(SectionIndex.DPAD_UP)
    profile.buttonDpadDown = await getButton(SectionIndex.DPAD_DOWN)
    profile.buttonSelect1 = await getButton(SectionIndex.SELECT_1)
    profile.buttonSelect2 = await getButton(SectionIndex.SELECT_2)
    profile.buttonStart1 = await getButton(SectionIndex.START_1)
    profile.buttonStart2 = await getButton(SectionIndex.START_2)
    profile.buttonL1 = await getButton(SectionIndex.L1)
    profile.buttonL2 = await getButton(SectionIndex.L2)
    profile.buttonL4 = await getButton(SectionIndex.L4)
    profile.buttonR1 = await getButton(SectionIndex.R1)
    profile.buttonR2 = await getButton(SectionIndex.R2)
    profile.buttonR4 = await getButton(SectionIndex.R4)
    profile.buttonTouch = await getButton(SectionIndex.TOUCH)
    // Left stick.
    profile.buttonLStickLeft = await getButton(SectionIndex.LSTICK_LEFT)
    profile.buttonLStickRight = await getButton(SectionIndex.LSTICK_RIGHT)
    profile.buttonLStickUp = await getButton(SectionIndex.LSTICK_UP)
    profile.buttonLStickDown = await getButton(SectionIndex.LSTICK_DOWN)
    profile.buttonLStickUL = await getButton(SectionIndex.LSTICK_UL)
    profile.buttonLStickUR = await getButton(SectionIndex.LSTICK_UR)
    profile.buttonLStickDL = await getButton(SectionIndex.LSTICK_DL)
    profile.buttonLStickDR = await getButton(SectionIndex.LSTICK_DR)
    profile.buttonLStickPush = await getButton(SectionIndex.LSTICK_PUSH)
    profile.buttonLStickInner = await getButton(SectionIndex.LSTICK_INNER)
    profile.buttonLStickOuter = await getButton(SectionIndex.LSTICK_OUTER)
    // Right stick (thumbstick or dhat).
    profile.buttonRStickLeft = await getButton(SectionIndex.RSTICK_LEFT)
    profile.buttonRStickRight = await getButton(SectionIndex.RSTICK_RIGHT)
    profile.buttonRStickUp = await getButton(SectionIndex.RSTICK_UP)
    profile.buttonRStickDown = await getButton(SectionIndex.RSTICK_DOWN)
    profile.buttonRStickUL = await getButton(SectionIndex.RSTICK_UL)
    profile.buttonRStickUR = await getButton(SectionIndex.RSTICK_UR)
    profile.buttonRStickDL = await getButton(SectionIndex.RSTICK_DL)
    profile.buttonRStickDR = await getButton(SectionIndex.RSTICK_DR)
    profile.buttonRStickPush = await getButton(SectionIndex.RSTICK_PUSH)
    // Rotary.
    const rotaryUp = await this.device.tryGetSection(profileIndex, SectionIndex.ROTARY_UP) as CtrlRotary
    const rotaryDown = await this.device.tryGetSection(profileIndex, SectionIndex.ROTARY_DOWN) as CtrlRotary
    profile.rotaryUp = rotaryUp
    profile.rotaryDown = rotaryDown
    profile.settingsRotary = await this.device.tryGetSection(profileIndex, SectionIndex.ROTARY_SETTINGS) as CtrlRotarySettings
    // Thumbstick mode.
    const lStick = await this.device.tryGetSection(profileIndex, SectionIndex.LSTICK_SETTINGS) as CtrlThumbstick
    const rStick = await this.device.tryGetSection(profileIndex, SectionIndex.RSTICK_SETTINGS) as CtrlThumbstick
    profile.settingsLStick = lStick
    profile.settingsRStick = rStick
    // Gyro mode.
    const gyro = await this.device.tryGetSection(profileIndex, SectionIndex.GYRO_SETTINGS) as CtrlGyro
    profile.settingsGyro = gyro
    // Gyro Axes.
    profile.gyroX = await this.device.tryGetSection(profileIndex, SectionIndex.GYRO_X) as CtrlGyroAxis
    profile.gyroY = await this.device.tryGetSection(profileIndex, SectionIndex.GYRO_Y) as CtrlGyroAxis
    profile.gyroZ = await this.device.tryGetSection(profileIndex, SectionIndex.GYRO_Z) as CtrlGyroAxis
    // Letters, macros, and the rest that is not shown.
    const hidden: CtrlSection[] = []
    for (const index of HIDDEN_SECTIONS) {
      hidden.push(await this.device.tryGetSection(profileIndex, index))
    }
    this.hidden[profileIndex] = hidden
  }

  // Where the profile switching actions point after profiles are reordered.
  // Slot k of the controller holds what is in `order[k - 1]` after the change,
  // so an action that went to profile `order[k - 1]` has to go to slot k.
  profileSwitchRemap(order: number[]) {
    const slotOf: number[] = []
    order.forEach((oldIndex, i) => { slotOf[oldIndex] = i + 1 })
    return (action: number) => {
      const k = action - HID.PROC_PROFILE_0
      if (k >= 1 && k <= order.length) return HID.PROC_PROFILE_0 + slotOf[k]
      return action
    }
  }

  // Profiles are only read from the controller when opened, so a profile that
  // was never opened has to be read before it can be exported.
  async ensureProfileLoaded(profileIndex: number) {
    if (this.loaded[profileIndex]) return
    await this.fetchProfile(profileIndex, false)
    if (!this.loaded[profileIndex]) throw Error(`Could not read the layers of profile ${profileIndex}`)
  }

  // With a layer slot, the profile as it is while that layer is on.
  getProfile(profileIndex: number) {
    if (!slotLayer(profileIndex)) return this.profiles[profileIndex]
    return this.views[profileIndex] ?? this.buildLayerView(profileIndex)
  }

  // Older firmware answers with zeros. It must never be sent a layer index, as
  // it would take it for a profile that does not exist and write out of bounds.
  // Returns whether it is known, in layersSupported, if there are layers.
  async checkLayers() {
    if (this.layersChecked) return true
    try {
      const share = await this.device.tryGetConfig(ConfigIndex.LAYERS)
      this.layersSupported = share.presetIndex >= LAYER_COUNT && share.values[0] === 1
      this.layersChecked = true
      return true
    } catch (error) {
      console.warn(error)
      return this.layersSupported  // As answered before, if it was.
    }
  }

  // Returns false if it could not tell whether there are layers.
  async fetchLayers(profileIndex: number) {
    // The home profile has no layers.
    if (profileIndex == 0) return true
    if (!await this.checkLayers()) return false
    if (!this.layersSupported) return true
    for (const layer of LAYERS) {
      const slot = layerSlot(profileIndex, layer)
      const meta = await this.device.tryGetSection(slot, SectionIndex.META) as CtrlSectionMeta
      const sections = new Map<number, CtrlSection>()
      for (const index of maskIndexes(meta.layerMask)) {
        sections.set(index, await this.device.tryGetSection(slot, index))
      }
      this.layers[slot] = {meta, sections}
      delete this.views[slot]
    }
    return true
  }

  buildLayerView(slot: number) {
    const main = this.profiles[slotProfile(slot)]
    this.views[slot] = composeLayer(main, this.layers[slot], slot)
    return this.views[slot]
  }

  layerHasSection(slot: number, sectionIndex: SectionIndex) {
    const state = this.layers[slot]
    return Boolean(state && maskHas(state.meta.layerMask, sectionIndex))
  }

  async markLayerSection(slot: number, section: CtrlSection) {
    const state = this.layers[slot]
    if (!state) return
    state.sections.set(section.sectionIndex, section)
    if (maskHas(state.meta.layerMask, section.sectionIndex)) return
    maskSet(state.meta.layerMask, section.sectionIndex, true)
    await this.saveLayerMeta(slot)
  }

  // Makes inputs of a layer the same as in the main layer again.
  async resetLayerSections(slot: number, sectionIndexes: SectionIndex[]) {
    const state = this.layers[slot]
    if (!state) return
    for (const index of sectionIndexes) {
      state.sections.delete(index)
      maskSet(state.meta.layerMask, index, false)
    }
    this.buildLayerView(slot)
    await this.saveLayerMeta(slot)
  }

  async saveLayerMeta(slot: number) {
    const meta = this.layers[slot].meta
    meta.profileIndex = slot
    meta.sectionIndex = SectionIndex.META
    await this.device.trySetSection(slot, meta)
  }

  // The optional remap changes the actions of the saved copy (not the profile
  // in memory), used to keep the profile switching actions right after the
  // profiles are reordered.
  saveToBlob(profileIndex: number, remap?: (action: number) => number) {
    const profile = this.profiles[profileIndex]
    const data:number[] = []
    for(const section of profile.getSections()) {
      data.push(...this.encodeRecord(section, remap))
    }
    // The rest: section 0, the section data, and then which layer and section it
    // is in the last byte. Older apps do not know these, and write them to
    // section 0, which the controller does not use.
    for (const section of this.hidden[profileIndex] ?? []) {
      data.push(...this.encodeTagged(section, 0, remap))
    }
    for (const layer of LAYERS) {
      const state = this.layers[layerSlot(profileIndex, layer)]
      if (!state) continue
      for (const index of maskIndexes(state.meta.layerMask)) {
        const section = state.sections.get(index)
        if (!section) continue
        data.push(...this.encodeTagged(section, layer, remap))
      }
    }
    return new Uint8Array(data)
  }

  encodeTagged(section: CtrlSection, layer: number, remap?: (action: number) => number) {
    const record = this.encodeRecord(section, remap)
    record[0] = SectionIndex.NONE
    record[RECORD_SIZE - 1] = (layer << 6) | section.sectionIndex
    return record
  }

  // Section index and data, without the profile index.
  encodeRecord(section: CtrlSection, remap?: (action: number) => number) {
    if (remap && section instanceof CtrlTable) section = section.mapActions(remap)
    const record = new Uint8Array(RECORD_SIZE)
    const withActions = section as any
    const original: ActionGroup[] | undefined = withActions.actions
    if (remap && original) {
      withActions.actions = original.map((group) => {
        const mapped = group.asArray().map(remap)
        return new ActionGroup([...mapped, ...Array(group.size - mapped.length).fill(0)])
      })
    }
    const payload = section.payload().slice(1)  // Remove profile index.
    if (remap && original) withActions.actions = original
    for (let [i, value] of payload.entries()) {
      record[i] = value
    }
    return record
  }

  decodeRecord(slot: number, record: number[] | Uint8Array) {
    const data = [0, 0, MessageType.SECTION_SHARE, 0, slot, ...record]
    return Ctrl.decode(new Uint8Array(data)) as CtrlSection
  }

  async loadFromBlob(profileIndex: number, data: Uint8Array, refetch = true) {
    let sections: CtrlSection[] = []
    const layerSections: CtrlSection[] = []
    for(let i=0; i<data.length; i+=RECORD_SIZE) {
      const record = data.slice(i, i+RECORD_SIZE)
      const tag = record[RECORD_SIZE - 1]
      if (record[0] == SectionIndex.NONE && tag) {
        const slot = layerSlot(profileIndex, tag >> 6)
        const section = this.decodeRecord(slot, [tag & 63, ...record.slice(1, RECORD_SIZE - 1)])
        if (tag >> 6) layerSections.push(section)
        else sections.push(section)
      } else {
        sections.push(this.decodeRecord(profileIndex, record))
      }
    }
    sections = this.upgradeFrom097(sections)
    sections.push(...this.missingSections(profileIndex, sections))
    // Checked before writing anything, so a profile is not left half loaded.
    if (profileIndex != 0 && !await this.checkLayers()) {
      throw Error('Could not tell whether the controller has layers')
    }
    for(let section of sections) {
      console.log('Section from blob', section)
      await this.device.trySetSection(profileIndex, section)
    }
    // The file replaces the whole profile, layers included.
    if (profileIndex != 0 && this.layersSupported) {
      await this.fetchLayers(profileIndex)
      for (const layer of LAYERS) {
        const slot = layerSlot(profileIndex, layer)
        const used = maskIndexes(this.layers[slot].meta.layerMask)
        if (used.length) await this.resetLayerSections(slot, used)
      }
      for (const section of layerSections) {
        await this.device.trySetSection(section.profileIndex, section)
      }
    }
    if (refetch) this.fetchProfile(profileIndex, true)
  }

  // Inputs added after the file was saved. They are written as not set,
  // otherwise the ones of the previous profile would stay. The hidden sections
  // do stay, as a file without them was saved by an app that lost them.
  missingSections(profileIndex: number, sections: CtrlSection[]): CtrlSection[] {
    const isMissing = (index: number) => !sections.some((x) => x.sectionIndex == index)
    const missing: CtrlSection[] = BUTTON_SECTIONS
      .filter(isMissing)
      .map((index) => new CtrlButton(profileIndex, index, 0))
    if (isMissing(SectionIndex.ROTARY_SETTINGS)) {
      missing.push(new CtrlRotarySettings(profileIndex, SectionIndex.ROTARY_SETTINGS, false))
    }
    return missing
  }

  upgradeFrom097(sections: CtrlSection[]): CtrlSection[] {
    // Bump profile version.
    const meta = sections.find(s => s instanceof CtrlSectionMeta) as CtrlSectionMeta
    meta.versionMajor = 1
    meta.versionMinor = 1
    meta.versionPatch = 0
    // Inject default right stick settings if not defined.
    // (Default made to resemble digital 8-dir as in old controllers).
    const hasRightThumbstick = (
      sections
      .filter((section => section instanceof CtrlThumbstick))
      .length == 2
    )
    if (!hasRightThumbstick) {
      const rStickSection = new CtrlThumbstick(
        sections[0].profileIndex,
        SectionIndex.RSTICK_SETTINGS,
        ThumbstickMode.DIR8,
        false,  // Distance mode / Ignore misalignment.
        60,  // Deadzone.
        50,  // Axis overlap (unsigned to signed).
        true,  // Deadzone override.
        0, // Antideadzone.
        70, // Saturation.
        80,  // Outer threshold.
        false,  // Push auto-toggle.
        437,  // Sens mouse (1080 degrees per second at the dots per 360 of the default preset).
        10,  // Sens scroll.
        100,  // Sens Y ratio.
        0,  // Accel.
        0,  // Rotation center deadzone.
        0,  // Rotation entry deadzone.
        false,  // Rotation anti-clockwise.
        false,  // Rotation absolute mode
        false,  // Rotation RWS enabled.
        0,  // Rotation RWS.
        0,  // Rotation sens axis.
        0,  // Rotation smoothing.
        0,  // Rotation flick time.
        false,  // Rotation keep value.
        false,  // Per axis deadzone.
        0,  // Deadzone of the Y axis.
      )
      sections.push(rStickSection)
    }
    return sections
  }
}
