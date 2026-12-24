// SPDX-License-Identifier: GPL-2.0-only
// Copyright (C) 2023, Input Labs Oy.

import { Component, Input} from '@angular/core'
import { CommonModule } from '@angular/common'
import { CtrlSection, CtrlSectionMeta, CtrlButton, CtrlRotary } from 'lib/ctrl'
import { CtrlThumbstick, CtrlGyro, CtrlGyroAxis, CtrlHome } from 'lib/ctrl'
import { sectionIsAnalog } from 'lib/ctrl'
import { ActionGroup } from 'lib/actions'
import { HID, isAxis, SINPUT_NAMES } from 'lib/hid'

@Component({
  selector: 'app-mapper',
  standalone: true,
  imports: [
    CommonModule,
  ],
  templateUrl: './mapper.html',
  styleUrls: ['./mapper.sass']
})
export class MapperComponent {
  @Input() section!: CtrlSection
  @Input() analog: boolean = false
  @Input() layerActions: 'all' | 'toggle' | 'none' = 'none'
  @Input() save!: () => Promise<void>
  @Input() getActions!: () => ActionGroup[]
  dialogKeyPicker: any
  pickerGroup = 0
  pickerProfile = 1
  pickerRotary = 0
  pickerMacro = 1
  pickerTune = 0
  HID = HID
  sinputNames = SINPUT_NAMES
  // Paddle names follow the Steam Controller grips (L4, L5, R4, R5).
  sinputPaddles = [
    {action: HID.SINPUT_LEFT_PADDLE_1, label: 'L4', side: 'left'},
    {action: HID.SINPUT_LEFT_PADDLE_2, label: 'L5', side: 'left'},
    {action: HID.SINPUT_RIGHT_PADDLE_1, label: 'R4', side: 'right'},
    {action: HID.SINPUT_RIGHT_PADDLE_2, label: 'R5', side: 'right'},
  ]
  // The note is what Steam Input calls each button, then what it usually is
  // on a Steam Controller, from SDL's mapping for it (SDL pull request
  // 15601). Steam lists Misc 1 as QAM / Share, so Misc 2 is its M1.
  sinputMisc = [
    {action: HID.SINPUT_MISC_1, label: '1', note: 'QAM / Share'},
    {action: HID.SINPUT_MISC_2, label: '2', note: 'M1 / R-pad click'},
    {action: HID.SINPUT_MISC_3, label: '3', note: 'M2 / L-stick touch'},
    {action: HID.SINPUT_MISC_4, label: '4', note: 'M3 / R-stick touch'},
  ]

  layerKeys = [
    {action: HID.LAYER_HOLD_ALPHA, label: 'Hold α', layer: 1, hold: true},
    {action: HID.LAYER_HOLD_BETA, label: 'Hold β', layer: 2, hold: true},
    {action: HID.LAYER_TOGGLE_ALPHA, label: 'Toggle α', layer: 1, hold: false},
    {action: HID.LAYER_TOGGLE_BETA, label: 'Toggle β', layer: 2, hold: false},
  ]

  constructor() {}

  getLayerKeys() {
    return this.layerKeys.filter((key) => this.layerActions == 'all' || !key.hold)
  }

  sectionIsMeta = () => this.section instanceof CtrlSectionMeta
  sectionIsButton = () => this.section instanceof CtrlButton && !(this.section instanceof CtrlHome)
  sectionIsHome = () => this.section instanceof CtrlHome
  sectionIsRotary = () => this.section instanceof CtrlRotary
  sectionIsThumbstick = () => this.section instanceof CtrlThumbstick
  sectionIsGyro = () => this.section instanceof CtrlGyro
  sectionIsGyroAxis = () => this.section instanceof CtrlGyroAxis

  showDialog = (pickerGroup: number) => {
    this.pickerGroup = pickerGroup
    const section = this.section as (CtrlButton | CtrlRotary | CtrlGyroAxis)
    console.log('section', section)
    for(let action of section.actions[pickerGroup].actions) {
      if (action >= HID.PROC_PROFILE_0 && action <= HID.PROC_PROFILE_12) {
        this.pickerProfile = action - HID.PROC_PROFILE_0
      }
      if (action >= HID.PROC_ROTARY_MODE_0 && action <= HID.PROC_ROTARY_MODE_5) {
        this.pickerRotary = action - HID.PROC_ROTARY_MODE_0
      }
      if (action >= HID.PROC_MACRO_1 && action <= HID.PROC_MACRO_8) {
        this.pickerMacro = action - HID.PROC_MACRO_1 + 1
      }
      if (action >= HID.PROC_TUNE_OS && action <= HID.PROC_TUNE_DEADZONE) {
        this.pickerTune = action - HID.PROC_TUNE_OS
      }
    }
    this.dialogKeyPicker = document.getElementById('dialog-keypicker')
    this.dialogKeyPicker.showModal()
  }

  hideDialog(): boolean {
    this.dialogKeyPicker.close()
    return true
  }

  hideDialogOutbound(event: MouseEvent, dialog: HTMLDialogElement) {
    const rect = dialog.getBoundingClientRect()
    const isInsideDialog = (
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom
    )
    if (!isInsideDialog) dialog.close();
  }

  private _pickToggle(actions: ActionGroup, key: HID) {
    if(actions.has(key)) {
      this._pickRemove(actions, key)
    } else {
      this._pickAdd(actions, key)
    }
    return actions
  }

  private _pickAdd(actions: ActionGroup, key: HID) {
    actions.add(key)
    this.save()
  }

  private _pickRemove(actions: ActionGroup, key: HID) {
    actions.delete(key)
    this.save()
  }

  private _pickSelect(
    increment = 0,
    procBase: number,
    wrapMin: number,
    wrapMax: number,
    valueGet: number,
    valueSet: (x:number)=>void,
  ) {
    const targetActions = this.getActions()[this.pickerGroup]
    let wrap = valueGet + increment
    if (wrap < wrapMin) wrap = wrap + (wrapMax - wrapMin + 1)
    else if (wrap > wrapMax) wrap = wrap - (wrapMax - wrapMin + 1)
    if (increment == 0) this.pick(procBase + wrap)
    else {
      this._pickRemove(targetActions, procBase + valueGet)
      this._pickAdd(targetActions, procBase + wrap)
      valueSet(wrap)
    }
  }

  pick(key: HID) {
    const targetActions = this.getActions()[this.pickerGroup]
    this._pickToggle(targetActions, key)
  }

  pickProfile(increment = 0) {
    this._pickSelect(
      increment,
      HID.PROC_PROFILE_0,
      1,  // First profile.
      12,  // Last profile.
      this.pickerProfile,
      (x) => this.pickerProfile=x,
    )
  }

  pickRotary(increment = 0) {
    this._pickSelect(
      increment,
      HID.PROC_ROTARY_MODE_0,
      0,  // First rotary mode.
      4,  // Last rotary mode.
      this.pickerRotary,
      (x) => this.pickerRotary=x,
    )
  }

  pickMacro(increment = 0) {
    this._pickSelect(
      increment,
      HID.PROC_MACRO_1 - 1,
      1,  // First macro.
      8,  // Last macro.
      this.pickerMacro,
      (x) => this.pickerMacro=x,
    )
  }

  pickTune(increment = 0) {
    this._pickSelect(
      increment,
      HID.PROC_TUNE_OS,
      0,  // First tune index.
      3,  // Last tune index.
      this.pickerTune,
      (x) => this.pickerTune=x,
    )
  }

  // Colors in the picker UI.
  pickCls(action: HID) {
    const actions = this.getActions()[this.pickerGroup]
    let cls = 'pressBG'
    if (this.section instanceof CtrlButton) {
      if (this.pickerGroup==1 && this.section.hold) cls += ' holdBG'
      if (this.pickerGroup==2 && this.section.double) cls += ' doubleBG'
    }
    if (this.analog && sectionIsAnalog(this.section.sectionIndex) && isAxis(action)) {
      cls += ' analogBG'
    }
    if (actions.has(action)) return cls
    return ''
  }

  // Colors in the sidebar action selector.
  actionCls = (index: number, action: HID) => {
    let cls = 'press'
    if (this.section instanceof CtrlButton) {
      if (index==1 && this.section.hold) cls += ' hold'
      if (index==2 && this.section.double) cls += ' double'
    }
    if (this.analog && sectionIsAnalog(this.section.sectionIndex) && isAxis(action)) {
      cls += ' analog'
    }
    return cls
  }
}
