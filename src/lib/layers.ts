// SPDX-License-Identifier: GPL-2.0-only
// Copyright (C) 2023, Input Labs Oy.

// Profile layers: the main layer and two extra ones (alpha and beta). An extra
// layer overrides some inputs and leaves the rest as in the main layer.

import { Ctrl, CtrlSection, CtrlSectionMeta, CtrlButton, CtrlRotary, MessageType, SectionIndex } from 'lib/ctrl'
import { Profile } from 'lib/profile'
import { HID, isLayerAction } from 'lib/hid'

export const LAYER_COUNT = 2
export const LAYERS = [1, 2]
export const LAYER_NAMES = ['Main layer', 'α layer', 'β layer']
export const LAYER_GLYPHS = ['', 'α', 'β']

// A layer is read and written with the section messages, as a profile index
// with the layer in the high nibble (0 is the main layer).
export const layerSlot = (profileIndex: number, layer: number) => profileIndex | (layer << 4)
export const slotProfile = (slot: number) => slot & 0x0F
export const slotLayer = (slot: number) => slot >> 4

// What a layer has of its own, as saved on the controller.
export interface LayerState {
  meta: CtrlSectionMeta  // Holds the mask of overridden sections.
  sections: Map<number, CtrlSection>
}

export function maskHas(mask: number[], index: number) {
  return Boolean(mask[index >> 3] & (1 << (index % 8)))
}

export function maskSet(mask: number[], index: number, value: boolean) {
  if (value) mask[index >> 3] |= 1 << (index % 8)
  else mask[index >> 3] &= ~(1 << (index % 8))
}

export function maskIndexes(mask: number[]) {
  const indexes = []
  // The meta is never overridden.
  for (let i = SectionIndex.META + 1; i < 64; i++) if (maskHas(mask, i)) indexes.push(i)
  return indexes
}

// A copy of a section that belongs to another slot.
export function cloneSection(section: CtrlSection, slot: number): CtrlSection {
  const data = [0, 0, MessageType.SECTION_SHARE, 0, slot, ...section.payload().slice(1)]
  return Ctrl.decode(new Uint8Array(data)) as CtrlSection
}

function groupIsUsed(section: CtrlButton | CtrlRotary, index: number) {
  return section instanceof CtrlRotary || section.usesGroup(index)
}

export function sectionSwitchesLayer(section: CtrlSection) {
  if (!(section instanceof CtrlButton) && !(section instanceof CtrlRotary)) return false
  return section.actions.some((group, i) => (
    groupIsUsed(section, i) && group.asArray().some(isLayerAction)
  ))
}

// The buttons of a stick, which lock its settings if one switches layers.
function stickSwitchesLayer(profile: Profile, left: boolean) {
  const prefix = left ? 'buttonLStick' : 'buttonRStick'
  return Object.entries(profile).some(([key, section]) => (
    key.startsWith(prefix) && sectionSwitchesLayer(section)
  ))
}

// Inputs that switch layers are the same in every layer, so the way back from
// a layer is always there. The controller ignores layer versions of them.
export function isLockedInLayers(main: Profile, sectionIndex: SectionIndex) {
  if (sectionIndex == SectionIndex.LSTICK_SETTINGS) return stickSwitchesLayer(main, true)
  if (sectionIndex == SectionIndex.RSTICK_SETTINGS) return stickSwitchesLayer(main, false)
  return main.getSections().some((section) => (
    section.sectionIndex == sectionIndex && sectionSwitchesLayer(section)
  ))
}

// The main layer with the layer on top. Inputs without their own version are
// copies, which become the layer version if they are edited and saved.
export function composeLayer(main: Profile, state: LayerState | undefined, slot: number) {
  const view = new Profile()
  const target = view as any
  view.meta = main.meta
  for (const [key, section] of Object.entries(main)) {
    if (key == 'meta' || key == 'home') continue
    const index = (section as CtrlSection).sectionIndex
    const own = isLockedInLayers(main, index) ? undefined : state?.sections.get(index)
    target[key] = own ?? cloneSection(section as CtrlSection, slot)
  }
  return view
}

// Names of the inputs that switch to a layer, as set in the main layer.
export function layerTriggers(main: Profile, layer: number) {
  const hold = layer == 1 ? HID.LAYER_HOLD_ALPHA : HID.LAYER_HOLD_BETA
  const toggle = layer == 1 ? HID.LAYER_TOGGLE_ALPHA : HID.LAYER_TOGGLE_BETA
  const triggers: {sectionIndex: SectionIndex, verb: 'Hold' | 'Press', press: string}[] = []
  for (const section of main.getSections()) {
    if (!(section instanceof CtrlButton) && !(section instanceof CtrlRotary)) continue
    section.actions.forEach((group, i) => {
      if (!groupIsUsed(section, i)) return
      const isHold = group.has(hold)
      if (!isHold && !group.has(toggle)) return
      let press = ''
      if (section instanceof CtrlButton) {
        if (i == 1 && section.hold) press = 'long press'
        if (i == 2 && section.double) press = 'double press'
      }
      triggers.push({sectionIndex: section.sectionIndex, verb: isHold ? 'Hold' : 'Press', press})
    })
  }
  return triggers
}
