// SPDX-License-Identifier: GPL-2.0-only
// Copyright (C) 2023, Input Labs Oy.

import { Component, ViewChild } from '@angular/core'
import { CommonModule } from '@angular/common'
import { ActivatedRoute } from '@angular/router'
import { WebusbService } from 'services/webusb'
import { ButtonComponent } from 'components/profile/action_preview'
import { SectionComponent, sectionTitles } from 'components/profile/section'
import { LedComponent, getProfileLed } from 'components/led/led'
import { CtrlSection, CtrlSectionMeta, CtrlButton, CtrlRotary, CtrlGyroAxis } from 'lib/ctrl'
import { ThumbstickMode, GyroMode, GyroSpace } from 'lib/ctrl'
import { sectionIsGyroAxis, sectionIsHome } from 'lib/ctrl'
import { SectionIndex } from 'lib/ctrl'
import { Device } from 'lib/device'
import {
  LAYER_NAMES, LAYER_GLYPHS, layerSlot, layerTriggers, isLockedInLayers, maskIndexes,
} from 'lib/layers'

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [
    CommonModule,
    ButtonComponent,
    SectionComponent,
    LedComponent,
  ],
  templateUrl: './profile.html',
  styleUrls: ['./profile.sass']
})
export class ProfileComponent {
  device?: Device
  profileIndex: number = 0
  selected: CtrlSection = new CtrlSectionMeta(0, SectionIndex.META, '', 0, 0, 0, 0)
  // Template aliases.
  SectionIndex = SectionIndex
  getLedPattern = getProfileLed
  @ViewChild('section') section!: SectionComponent;
  // Clicks are ignored until the profile has been read.
  loading = true
  // Layer being shown and edited, 0 is the main one.
  layer = 0
  layerChoices = [0, 1, 2]
  LAYER_NAMES = LAYER_NAMES
  LAYER_GLYPHS = LAYER_GLYPHS
  sectionTitles = sectionTitles
  clearArmed = false  // The clear layer button asks twice.

  constructor(
    private activatedRoute: ActivatedRoute,
    public webusb: WebusbService,
  ) {
    activatedRoute.data.subscribe((data) => {
      this.profileIndex = data['index']
      this.layer = 0
    })
  }

  ngOnInit() {
    // Refresh data if device changes.
    if (!this.webusb.selectedDevice) return
    if (!this.webusb.isController()) return
    this.device = this.webusb.selectedDevice
    this.init()
  }

  async init() {
    // Fetch profile names, retry if it fails.
    await this.tryFetchNames()
    // Selected early to avoid flickering.
    this.setSelectedMeta()
    // Fetch profile sections, retry if it fails.
    await this.tryFetchProfile()
    // Selected again to connect Angular 2-way binding correctly.
    this.setSelectedMeta()
    this.loading = false
  }

  async tryFetchNames() {
    const profiles = this.webusb.selectedDevice!.profiles
    await profiles.fetchProfileNames()
  }

  async tryFetchProfile() {
    console.log('tryFetchProfile', this.profileIndex)
    const profiles = this.webusb.selectedDevice!.profiles
    // Asked again, as the controller behind a dongle may have been updated.
    profiles.layersChecked = false
    await profiles.fetchProfile(this.profileIndex, false)
  }

  getProfiles() {
    return this.webusb.selectedDevice!.profiles
  }

  // Profile index of the layer being shown, as used to read and write it.
  get slot() {
    return layerSlot(this.profileIndex, this.layer)
  }

  getProfile() {
    return this.getProfiles().getProfile(this.slot)
  }

  getMainProfile() {
    return this.getProfiles().getProfile(this.profileIndex)
  }

  // Layers need firmware that has them, and the home profile has none.
  showLayers() {
    return this.profileIndex != 0 && this.getProfiles().layersSupported
  }

  setLayer(layer: number) {
    if (this.loading) return
    const sectionIndex = this.selected.sectionIndex
    this.layer = layer
    this.clearArmed = false
    // Built again, as the main layer may have changed since.
    if (layer) this.getProfiles().buildLayerView(this.slot)
    this.selectSection(sectionIndex)
  }

  // Keeps the same input selected, for example across layers.
  selectSection(sectionIndex: SectionIndex) {
    const section = this.getProfile().getSections().find((x) => x.sectionIndex == sectionIndex)
    if (section) this.selected = section as CtrlSection
    else this.setSelectedMeta()
  }

  isLocked(sectionIndex: SectionIndex, layer = this.layer) {
    return Boolean(layer) && isLockedInLayers(this.getMainProfile(), sectionIndex)
  }

  isChanged(sectionIndex: SectionIndex) {
    return Boolean(this.layer) && !this.isLocked(sectionIndex) &&
      this.getProfiles().layerHasSection(this.slot, sectionIndex)
  }

  // Inputs a layer has of its own.
  getChanges(layer = this.layer): SectionIndex[] {
    const state = this.getProfiles().layers[layerSlot(this.profileIndex, layer)]
    if (!state) return []
    return maskIndexes(state.meta.layerMask).filter((x) => !this.isLocked(x, layer))
  }

  getLayerStatus(layer: number) {
    if (!layer) return 'The base'
    const count = this.getChanges(layer).length
    if (!count) return 'Same as main'
    return count == 1 ? '1 change' : `${count} changes`
  }

  getTriggers() {
    return layerTriggers(this.getMainProfile(), this.layer)
  }

  describeTrigger(trigger: ReturnType<typeof layerTriggers>[number]) {
    const name = sectionTitles[trigger.sectionIndex]
    const press = trigger.press ? trigger.press[0].toUpperCase() + trigger.press.slice(1) : ''
    if (trigger.verb == 'Hold') {
      return press ? `${press} and keep holding ${name}` : `Hold ${name}`
    }
    return `${press || 'Press'} ${name} to turn it on or off`
  }

  async useMain(sectionIndexes: SectionIndex[]) {
    const selected = this.selected.sectionIndex
    const reset = this.getProfiles().resetLayerSections(this.slot, sectionIndexes)
    this.selectSection(selected)
    await reset
  }

  clearLayer() {
    if (!this.clearArmed) {
      this.clearArmed = true
      return
    }
    this.clearArmed = false
    this.useMain(this.getChanges())
  }

  isSelectedMeta() {
    return this.selected.sectionIndex == SectionIndex.META
  }

  setSelected(section: CtrlSection) {
    this.selected = section
  }

  setSelectedMeta() {
    this.selected = this.getProfile().meta
  }

  setSelectedGyro() {
    this.selected = this.getProfile().settingsGyro
  }

  // In world and player space the gyro box shows the inversion of each
  // direction instead of bindings, as those are not used.
  showSpaceGyro() {
    const gyro = this.getProfile().settingsGyro
    return gyro.space != GyroSpace.LOCAL &&
      gyro.mode != GyroMode.OFF && gyro.mode != GyroMode.AXIS_ABSOLUTE
  }

  isPlayerSpace = () => this.getProfile().settingsGyro.space == GyroSpace.PLAYER

  spaceAxes = [
    { name: 'X', key: 'spaceInvertX', arrows: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4' },
    { name: 'Y', key: 'spaceInvertY', arrows: 'M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4' },
  ] as const

  async toggleSpaceInvert(key: 'spaceInvertX' | 'spaceInvertY') {
    if (this.loading) return
    const gyro = this.getProfile().settingsGyro
    gyro[key] = !gyro[key]
    await this.webusb.trySetSection(this.slot, gyro)
  }

  getSelected() {
    return this.selected as CtrlSection
  }

  getAdditionalClass(sectionIndex: SectionIndex): string {
    let cls = ''
    if (sectionIsHome(sectionIndex)) cls += ' centered'
    // if (sectionIsGyroAxis(sectionIndex)) cls += ' centered'
    // Gyro axis notes are longer than they were ("Mouse Pitch"). Keep both
    // directions on one line instead of wrapping.
    if (sectionIsGyroAxis(sectionIndex)) cls += ' nowrap'
    return cls
  }

  sectionCouldBeAnalog(section: CtrlSection) {
    const dirLStick= [
      SectionIndex.LSTICK_LEFT,
      SectionIndex.LSTICK_RIGHT,
      SectionIndex.LSTICK_UP,
      SectionIndex.LSTICK_DOWN
    ]
    const dirRStick= [
      SectionIndex.RSTICK_LEFT,
      SectionIndex.RSTICK_RIGHT,
      SectionIndex.RSTICK_UP,
      SectionIndex.RSTICK_DOWN
    ]
    const LThumbstickModeAnalog = (
      this.getProfile().settingsLStick.mode == ThumbstickMode.DIR4 ||
      this.getProfile().settingsLStick.mode == ThumbstickMode.ROTATION
    )
    const RThumbstickModeAnalog = (
      this.getProfile().settingsRStick.mode == ThumbstickMode.DIR4 ||
      this.getProfile().settingsRStick.mode == ThumbstickMode.ROTATION
    )
    if (LThumbstickModeAnalog) {
      if (dirLStick.includes(section.sectionIndex)) return true
    }
    if (RThumbstickModeAnalog) {
      if (dirRStick.includes(section.sectionIndex)) return true
    }
    if (sectionIsGyroAxis(section.sectionIndex)) return true
    return false
  }

  getMapping(section: CtrlButton | CtrlRotary | CtrlGyroAxis) {
    const pos = position.filter((x) => x.section==section.sectionIndex)[0]
    let style = {'grid-column': pos.column, 'grid-row': pos.row}
    let cls = 'cls' in pos ? <string>pos.cls : ''
    let analog = false
    if (this.sectionCouldBeAnalog(section)) analog = true
    if (section.sectionIndex == this.selected?.sectionIndex) cls += ' selected'
    cls += this.getLayerClass(section.sectionIndex)
    return {
      section,
      cls,
      style,
      analog,
      click: () => this.setSelected(section),
    }
  }

  getLayerClass(sectionIndex: SectionIndex) {
    if (!this.layer) return ''
    if (this.isLocked(sectionIndex)) return ' locked'
    return this.isChanged(sectionIndex) ? ' changed' : ' inherited'
  }

  getMappings() {
    const profile = this.getProfile()
    const isV0 = this.device!.isAlpakkaV0()
    const settingsLStick = profile.settingsLStick
    const settingsRStick = profile.settingsRStick
    const gyro = profile.settingsGyro
    const rotaryUp = this.getMapping(profile.rotaryUp)
    const rotaryDown = this.getMapping(profile.rotaryDown)
    const home = this.getMapping(profile.home)
    const modeHas4DirOrMore = (mode: ThumbstickMode) => {
      return (
        mode==ThumbstickMode.DIR4 ||
        mode==ThumbstickMode.DIR8 ||
        mode==ThumbstickMode.ROTATION
      )
    }
    const buttons = [
      this.getMapping(profile.buttonA),
      this.getMapping(profile.buttonB),
      this.getMapping(profile.buttonX),
      this.getMapping(profile.buttonY),
      this.getMapping(profile.buttonDpadLeft),
      this.getMapping(profile.buttonDpadRight),
      this.getMapping(profile.buttonDpadUp),
      this.getMapping(profile.buttonDpadDown),
      this.getMapping(profile.buttonSelect1),
      this.getMapping(profile.buttonSelect2),
      this.getMapping(profile.buttonStart1),
      this.getMapping(profile.buttonStart2),
      this.getMapping(profile.buttonL1),
      this.getMapping(profile.buttonL2),
      this.getMapping(profile.buttonL4),
      this.getMapping(profile.buttonR1),
      this.getMapping(profile.buttonR2),
      this.getMapping(profile.buttonR4),
      this.getMapping(profile.buttonTouch),
    ]
    if (modeHas4DirOrMore(settingsLStick.mode)) {
      buttons.push(...[
        this.getMapping(profile.buttonLStickLeft),
        this.getMapping(profile.buttonLStickRight),
        this.getMapping(profile.buttonLStickUp),
        this.getMapping(profile.buttonLStickDown),
        this.getMapping(profile.buttonLStickPush),
        this.getMapping(profile.buttonLStickInner),
        this.getMapping(profile.buttonLStickOuter),
      ])
    }
    if (settingsLStick.mode==ThumbstickMode.DIR8) {
      buttons.push(...[
        this.getMapping(profile.buttonLStickUL),
        this.getMapping(profile.buttonLStickUR),
        this.getMapping(profile.buttonLStickDL),
        this.getMapping(profile.buttonLStickDR),
      ])
    }
    if (isV0 || modeHas4DirOrMore(settingsRStick.mode)) {
      buttons.push(...[
        this.getMapping(profile.buttonRStickLeft),
        this.getMapping(profile.buttonRStickRight),
        this.getMapping(profile.buttonRStickUp),
        this.getMapping(profile.buttonRStickDown),
        this.getMapping(profile.buttonRStickPush),
        // this.getMapping(profile.buttonRStickInner),
        // this.getMapping(profile.buttonRStickOuter),
      ])
    }
    if (isV0 || settingsRStick.mode==ThumbstickMode.DIR8) {
      buttons.push(...[
        this.getMapping(profile.buttonRStickUL),
        this.getMapping(profile.buttonRStickUR),
        this.getMapping(profile.buttonRStickDL),
        this.getMapping(profile.buttonRStickDR),
      ])
    }
    let gyroAxis: any = []
    if (gyro.mode != GyroMode.OFF && !this.showSpaceGyro()) {
      gyroAxis = [
        this.getMapping(profile.gyroX),
        this.getMapping(profile.gyroY),
        this.getMapping(profile.gyroZ),
      ]
    }
    const shownHome = this.layer ? [] : [home]  // Home has no layers.
    return [...buttons, ...gyroAxis, rotaryUp, rotaryDown, ...shownHome]
  }

  // Required so change detection is working better is scenarios where the
  // focus is "stolen" by sidebar form inputs.
  trackById(index: number, item: any): any {
    return item.id
  }

  showDialogPicker() {
    this.section?.mapper.showDialog(0)
  }
}

const position = [
  {section: 0,                             column: 0,       row: 0 },
  {section: SectionIndex.L2,               column: 1,       row: 1,     cls:'overflow' },
  {section: SectionIndex.L1,               column: 1,       row: 2,     cls:'overflow' },
  {section: SectionIndex.DPAD_UP,          column: 1,       row: 4,     cls:'overflow' },
  {section: SectionIndex.DPAD_RIGHT,       column: 1,       row: '5/7', cls:'overflow' },
  {section: SectionIndex.DPAD_LEFT,        column: 1,       row: '7/9', cls:'overflow' },
  {section: SectionIndex.DPAD_DOWN,        column: 1,       row: 9,     cls:'overflow' },
  {section: SectionIndex.L4,               column: 1,       row: 11,    cls:'overflow' },
  {section: SectionIndex.SELECT_1,         column: '4/10',  row: 1 },
  {section: SectionIndex.SELECT_2,         column: '4/10',  row: 2 },
  {section: SectionIndex.START_1,          column: '10/15', row: 1,     cls:'overflow' },
  {section: SectionIndex.START_2,          column: '10/15', row: 2,     cls:'overflow' },
  {section: SectionIndex.R2,               column: '17/19', row: 1 },
  {section: SectionIndex.R1,               column: '17/19', row: 2 },
  {section: SectionIndex.Y,                column: '17/19', row: 4 },
  {section: SectionIndex.X,                column: '17/19', row: '5/7' },
  {section: SectionIndex.B,                column: '17/19', row: '7/9' },
  {section: SectionIndex.A,                column: '17/19', row: 9 },
  {section: SectionIndex.TOUCH,            column: '17/19', row: 10,    cls:'touch' },
  {section: SectionIndex.R4,               column: '17/19', row: 11 },

  {section: SectionIndex.LSTICK_UL,        column: 1,       row: 13 },
  {section: SectionIndex.LSTICK_LEFT,      column: 1,       row: 14 },
  {section: SectionIndex.LSTICK_DL,        column: 1,       row: 15 },
  {section: SectionIndex.LSTICK_UP,        column: 2,       row: 13 },
  {section: SectionIndex.LSTICK_PUSH,      column: 2,       row: 14 },
  {section: SectionIndex.LSTICK_DOWN,      column: 2,       row: 15 },
  {section: SectionIndex.LSTICK_UR,        column: '3/7',   row: 13 },
  {section: SectionIndex.LSTICK_RIGHT,     column: '3/7',   row: 14 },
  {section: SectionIndex.LSTICK_DR,        column: '3/7',   row: 15 },
  {section: SectionIndex.LSTICK_INNER,     column: 2,       row: '18/20' },
  {section: SectionIndex.LSTICK_OUTER,     column: 2,       row: '20/22' },

  {section: SectionIndex.RSTICK_LEFT,      column: '12/16', row: 14 },
  {section: SectionIndex.RSTICK_RIGHT,     column: '17/19', row: 14 },
  {section: SectionIndex.RSTICK_UP,        column: 16,      row: 13 },
  {section: SectionIndex.RSTICK_DOWN,      column: 16,      row: 15 },
  {section: SectionIndex.RSTICK_UL,        column: '12/16', row: 13 },
  {section: SectionIndex.RSTICK_UR,        column: '17/19', row: 13 },
  {section: SectionIndex.RSTICK_DL,        column: '12/16', row: 15 },
  {section: SectionIndex.RSTICK_DR,        column: '17/19', row: 15 },
  {section: SectionIndex.RSTICK_PUSH,      column: 16,      row: 14 },

  {section: SectionIndex.ROTARY_UP,        column: '16/18', row: '18/20', cls:'wide'},
  {section: SectionIndex.ROTARY_DOWN,      column: '16/18', row: '20/22', cls:'wide'},
  {section: SectionIndex.GYRO_X,           column: '6/14',  row: '17/19', cls:'thin'},
  {section: SectionIndex.GYRO_Y,           column: '6/14',  row: '19/21', cls:'thin'},
  {section: SectionIndex.GYRO_Z,           column: '6/14',  row: '21/23', cls:'thin'},
  {section: SectionIndex.HOME,             column: '6/13',  row: 11, cls: 'thin'},
]
