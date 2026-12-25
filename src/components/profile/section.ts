// SPDX-License-Identifier: GPL-2.0-only
// Copyright (C) 2023, Input Labs Oy.

import { Component, Input, ViewChild, ElementRef} from '@angular/core'
import { CommonModule } from '@angular/common'
import { FormsModule } from '@angular/forms'
import { ActionSelectorComponent } from './action_selector'
import { InputNumberComponent } from 'components/input_number/input_number'
import { MapperComponent } from 'components/profile/mapper'
import { WebusbService } from 'services/webusb'
import { Profile } from 'lib/profile'
import { CtrlSection, CtrlSectionMeta, CtrlButton, CtrlRotary, ConfigIndex } from 'lib/ctrl'
import { CtrlThumbstick, CtrlGyro, CtrlGyroAxis, CtrlHome, CtrlRotarySettings } from 'lib/ctrl'
import { SectionIndex, sectionIsAnalog } from 'lib/ctrl'
import {
  TIME_DOUBLE_DEFAULT, TIME_HOLD_DEFAULT, TIME_HOLD_LONG_DEFAULT,
} from 'lib/timing'
import {
  countsFromConfigValues, degreesFromPixels, pixelsFromDegrees, STICK_DEGREES_MIN, STICK_DEGREES_MAX,
  Bounds, SENS_MIN, SENS_MAX, RATIO_MIN, RATIO_MAX, preciseFromRatio, ratioFromPrecise,
  preciseBounds, ratioBounds, horizontalBoundsRelative, horizontalBoundsAbsolute,
  formatPrecise, formatRatio,
} from 'lib/sensitivity'
import { ThumbstickMode, GyroMode, GyroSpace } from 'lib/ctrl'
import { HID, isAxis, isMouseAxis, isScrollAxis, isGamepadAxis, isSinputAction, isLayerAction, layerOfAction } from 'lib/hid'
import { PinV0, PinV1 } from 'lib/pin'
import { delay } from 'lib/delay'
import { slotLayer, slotProfile } from 'lib/layers'
import { ActionGroup } from 'lib/actions'
import { plotCircle, plotRamp, plotRotation } from 'lib/plot'

@Component({
  selector: 'app-section',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    InputNumberComponent,
    ActionSelectorComponent,
    MapperComponent,
  ],
  templateUrl: './section.html',
  styleUrls: ['./section.sass']
})
export class SectionComponent {
  @Input() profileIndex: number = 0
  @Input() section: CtrlSection = new CtrlSectionMeta(0, SectionIndex.META, '', 0, 0, 0, 0)
  @Input() analog: boolean = false
  @ViewChild('mapper') mapper!: MapperComponent
  profileOverwriteIndex = 0
  profiles = this.webusb.getProfiles()!
  globalDeadzone = 0
  tab = 0
  dialogHelp!: HTMLDialogElement

  // Template aliases.
  HID = HID
  SectionIndex = SectionIndex
  GyroMode = GyroMode
  ThumbstickMode = ThumbstickMode

  // Plots.
  canvasCircle!: ElementRef<HTMLCanvasElement>
  canvasRamp!: ElementRef<HTMLCanvasElement>
  canvasRotation!: ElementRef<HTMLCanvasElement>
  green = 'hsl(160deg, 100%, 50%)'
  purple = 'hsl(266deg, 100%, 50%)'

  constructor(
    public webusb: WebusbService,
  ) {
    this.afterConstructor()
  }

  async afterConstructor() {
    this.globalDeadzone = await this.fetchGlobalDeadzone()
    await this.fetchMouseCounts()
  }

  ngOnChanges() {
    this.fileError = ''
    this.fetchMouseCounts()
  }

  // Dots per 360 of the active mouse sensitivity preset (global settings).
  mouseCounts = 0

  async fetchMouseCounts() {
    try {
      const config = await this.webusb.tryGetConfig(ConfigIndex.SENS_MOUSE)
      this.mouseCounts = countsFromConfigValues(config.values, config.presetIndex)
    } catch {
      this.mouseCounts = 0
    }
  }

  // The thumbstick mouse sensitivity is stored in hundreds of pixels per second
  // (as always). It is shown and edited as degrees per second too, worked out
  // with the dots per 360 of the active preset. One of the two is edited (the
  // degrees at first) and the other follows it. stickLive holds the pixels per
  // second while a button is held.
  stickEdit: 'degrees' | 'pixels' = 'degrees'
  stickLive: number | null = null

  // Degrees per second in tens, the unit of the number input.
  getStickDegreesRaw(thumbstick: CtrlThumbstick) {
    return degreesFromPixels(thumbstick.sens_mouse * 100, this.mouseCounts) / 10
  }

  // Pixels per second, being edited or not.
  getStickPixelsShown(thumbstick: CtrlThumbstick) {
    return this.stickLive ?? thumbstick.sens_mouse * 100
  }

  getStickDegreesShown(thumbstick: CtrlThumbstick) {
    return Math.round(this.getStickPixelsShown(thumbstick) * 360 / this.mouseCounts)
  }

  // Pixels per second (a multiple of 100) of a number of tens of degrees.
  stickPixelsFromRaw(raw: number) {
    return Math.max(1, Math.round(pixelsFromDegrees(raw * 10, this.mouseCounts) / 100)) * 100
  }

  // Limits of the pixels, in hundreds, so they match the limits of the degrees.
  getStickPixelsBounds(thumbstick: CtrlThumbstick) {
    const min = this.stickPixelsFromRaw(STICK_DEGREES_MIN / 10) / 100
    const max = Math.min(this.stickPixelsFromRaw(STICK_DEGREES_MAX / 10) / 100, 65535)
    return {
      min: Math.min(min, thumbstick.sens_mouse) * 100,
      max: Math.max(max, thumbstick.sens_mouse) * 100,
    }
  }

  setStickLiveDegrees(raw: number) {
    this.stickLive = this.stickPixelsFromRaw(raw)
  }

  setStickLivePixels(raw: number) {
    this.stickLive = Math.round(raw) * 100
  }

  setStickDegrees(thumbstick: CtrlThumbstick, raw: number) {
    thumbstick.sens_mouse = this.stickPixelsFromRaw(raw) / 100
    this.stickLive = null
    this.save()
  }

  setStickPixels(thumbstick: CtrlThumbstick, raw: number) {
    thumbstick.sens_mouse = Math.round(raw)
    this.stickLive = null
    this.save()
  }

  selectStickEdit(mode: 'degrees' | 'pixels') {
    this.stickEdit = mode
    this.stickLive = null
  }

  ngAfterViewChecked() {
    this.plot()
  }

  sectionIsMeta = () => this.section instanceof CtrlSectionMeta
  sectionIsButton = () => this.section instanceof CtrlButton && !(this.section instanceof CtrlHome)
  sectionIsHome = () => this.section instanceof CtrlHome
  sectionIsRotary = () => this.section instanceof CtrlRotary
  sectionIsRotarySettings = () => this.section instanceof CtrlRotarySettings
  sectionIsThumbstick = () => this.section instanceof CtrlThumbstick
  sectionIsGyro = () => this.section instanceof CtrlGyro
  sectionIsGyroAxis = () => this.section instanceof CtrlGyroAxis
  getSection = () => this.section as CtrlSection
  getSectionAsMeta = () => this.section as CtrlSectionMeta
  getSectionAsButton = () => this.section as CtrlButton
  getSectionAsRotary = () => this.section as CtrlRotary
  getSectionAsRotarySettings = () => this.section as CtrlRotarySettings
  getSectionAsThumbstick = () => this.section as CtrlThumbstick
  getSectionAsGyro = () => this.section as CtrlGyro
  getSectionAsGyroAxis = () => this.section as CtrlGyroAxis

  @ViewChild('_canvasCircle') set _canvasCircle(canvas: ElementRef<HTMLCanvasElement>) {
    if (!canvas) return
    this.canvasCircle = canvas
    this.plot()
  }

  @ViewChild('_canvasRamp') set _canvasRamp(canvas: ElementRef<HTMLCanvasElement>) {
    if (!canvas) return
    this.canvasRamp = canvas
    this.plot()
  }

  @ViewChild('_canvasRotation') set _canvasRotation(canvas: ElementRef<HTMLCanvasElement>) {
    if (!canvas) return
    this.canvasRotation = canvas
    this.plot()
  }

  getSectionTitle() {
    return sectionTitles[this.section.sectionIndex]
  }

  getActions() {
    const section = this.section as (CtrlButton | CtrlRotary | CtrlGyroAxis)
    return section.actions
  }

  getLabels() {
    const section = this.section as (CtrlButton | CtrlRotary)
    return section.labels
  }

  getPins() {
    if (this.webusb.selectedDevice!.isAlpakkaV0()) return PinV0
    else return PinV1
  }

  async fetchGlobalDeadzone() {
    const preset = await this.webusb.tryGetConfig(ConfigIndex.DEADZONE)
    return preset.values[preset.presetIndex]
  }

  isButtonBlockVisible(group: number) {
    const button = this.getSectionAsButton()
    if (group == 0) return true
    if (group == 1 && (button.hold || button.sticky)) return true
    if (group == 2 && (button.double)) return true
    return false
  }

  getButtonBlockSubtitle(group: number) {
    const button = this.getSectionAsButton()
    if (group == 0) {
      if (button.sticky) return 'On the first press, until home is released:'
      if (!button.hold && !button.double && !button.immediate) return 'On button press:'
      if (button.hold && !button.immediate) return 'On short press:'
      if (button.hold && button.immediate) return 'On press (always):'
      if (!button.hold && button.double && !button.immediate) return 'On single press:'
      if (!button.hold && button.double && button.immediate) return 'On first press (always):'
    }
    if (group == 1) {
      if (button.sticky) return 'On every press:'
      if (button.hold && !button.double && !button.immediate) return 'Otherwise on long press:'
      if (button.hold && button.double && !button.immediate) return 'On long press:'
      if (button.hold && button.immediate) return 'Additionally on long press:'
      if (!button.hold && button.double && !button.immediate) return 'On single press:'
      if (!button.hold && button.double && button.immediate) return 'On first press (always):'
    }
    if (group == 2) {
      return 'On double press:'
    }
    return ''
  }

  getGyroMode() {
    const profile = this.profiles.getProfile(this.profileIndex) as Profile
    return profile.settingsGyro.mode
  }

  async profileOverwrite() {
    this.webusb.sendProfileOverwrite(this.profileIndex, this.profileOverwriteIndex)
    // Force <select> to initial value. For some reason Angular 2-way binding
    // does not fully work on HTML elements with OS-controlled UI?.
    // So this cannot be done with just "profileOverwriteIndex = 0".
    const element = document.getElementById('loadProfileElement') as any
    element.value = 0
    // Update the profile in the UI. Delay so the controller has time to process
    // the request before re-fetching the profile.
    await delay(500)
    this.profiles.fetchProfile(this.profileIndex, true)
  }

  fileError = ''  // Shown under the load and save buttons.

  async profileLoad(files: File[]) {
    this.fileError = ''
    try {
      const data = new Uint8Array(await files[0].arrayBuffer())
      await this.profiles.loadFromBlob(this.profileIndex, data)
    } catch (error) {
      console.error('Load from file failed', error)
      this.fileError = 'Could not load the file. Check the controller and try again.'
    }
  }

  async profileSave() {
    this.fileError = ''
    try {
      await this.profiles.ensureProfileLoaded(this.profileIndex)
    } catch (error) {
      console.error('Save to file failed', error)
      this.fileError = 'Could not read the whole profile, so nothing was saved. Try again.'
      return
    }
    const profileName = this.profiles.getProfile(this.profileIndex).meta.name
    const filename = `${profileName}.ctrl`
    const data = this.profiles.saveToBlob(this.profileIndex)
    const blob = new Blob([data], {type: 'application/octet-stream'})
    const a = document.createElement('a')
    document.body.appendChild(a)
    a.href = URL.createObjectURL(blob)
    a.download = filename
    a.click()
    URL.revokeObjectURL(a.href)
    a.remove()
  }

  thumbstickHasMouseAxis(thumbstick: CtrlThumbstick) {
    const profile = this.profiles.getProfile(this.profileIndex)
    return profile.thumbstickHasAxis(thumbstick, isMouseAxis)
  }

  thumbstickHasScrollAxis(thumbstick: CtrlThumbstick) {
    const profile = this.profiles.getProfile(this.profileIndex)
    return profile.thumbstickHasAxis(thumbstick, isScrollAxis)
  }

  thumbstickHasGamepadAxis(thumbstick: CtrlThumbstick) {
    const profile = this.profiles.getProfile(this.profileIndex)
    return profile.thumbstickHasAxis(thumbstick, isGamepadAxis)
  }

  thumbstickHasOneAnalogAction(thumbstick: CtrlThumbstick) {
    const profile = this.profiles.getProfile(this.profileIndex)
    const actions = profile.thumbstickGetActions(thumbstick)
    const actionsPrimary = [...actions.up[0], ...actions.down[0], ...actions.left[0], ...actions.right[0]]
    if (actionsPrimary.length !== 1) return false
    if (!isAxis(actionsPrimary[0])) return false
    return true
  }

  thumbstickGetActionAngle(thumbstick: CtrlThumbstick) {
    const profile = this.profiles.getProfile(this.profileIndex)
    const actions = profile.thumbstickGetActions(thumbstick)
    if      (actions.up[0]   .length > 0) return 0
    else if (actions.right[0].length > 0) return 90
    else if (actions.down[0] .length > 0) return 180
    else if (actions.left[0] .length > 0) return 270
    else return 0
  }

  buttonsCanHaveModifiers(button: CtrlButton) {
    const sectionName = SectionIndex[button.sectionIndex]
    const is_cardinal = (
      sectionName.endsWith('LEFT') ||
      sectionName.endsWith('RIGHT') ||
      sectionName.endsWith('UP') ||
      sectionName.endsWith('DOWN')
    )
    if (is_cardinal) {
      const is_stick_left = sectionName.startsWith('LSTICK_')
      const is_stick_right = sectionName.startsWith('RSTICK_')
      const profile = this.profiles.getProfile(this.profileIndex)
      if (is_stick_left  && profile.settingsLStick.mode == ThumbstickMode.ROTATION) return false;
      if (is_stick_right && profile.settingsRStick.mode == ThumbstickMode.ROTATION) return false;
    }
    return true;
  }

  plot() {
    plotCircle(this)
    plotRamp(this)
    plotRotation(this)
  }

  // Layer switching actions the picker offers for the section. They are bound
  // in the main layer only, and holding makes no sense on a scroll step.
  getLayerActions(): 'all' | 'toggle' | 'none' {
    if (!this.profiles.layersSupported) return 'none'
    if (slotLayer(this.profileIndex) || !slotProfile(this.profileIndex)) return 'none'
    if (this.sectionIsButton()) return 'all'
    if (this.sectionIsRotary()) return 'toggle'
    return 'none'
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
    if (isSinputAction(action)) cls += ' sinput'
    if (isLayerAction(action)) cls += ' layer' + layerOfAction(action)
    return cls
  }

  // Changes the thumbstick mode. Picking Rotation starts the flick time at
  // 100 ms and the pixels / 360º at 30000, if they are still at their
  // defaults. The pixels / 360º and the mouse pixels / second are the same
  // stored value, so leaving Rotation puts the mouse default back.
  setThumbstickMode(mode: number | string) {
    const thumbstick = this.section as CtrlThumbstick
    const previous = Number(thumbstick.mode)
    const next = Number(mode)
    thumbstick.mode = next
    if (next == ThumbstickMode.ROTATION && previous != ThumbstickMode.ROTATION) {
      if (thumbstick.rot_flick_time == 0) {
        thumbstick.rot_flick_time = DEFAULT_ROTATION_FLICK_TIME
      }
      if (thumbstick.sens_mouse == DEFAULT_SENS_MOUSE) {
        thumbstick.sens_mouse = DEFAULT_ROTATION_SENS_MOUSE
      }
    } else if (previous == ThumbstickMode.ROTATION && next != ThumbstickMode.ROTATION) {
      if (thumbstick.sens_mouse == DEFAULT_ROTATION_SENS_MOUSE) {
        thumbstick.sens_mouse = DEFAULT_SENS_MOUSE
      }
    }
  }

  getQuickApplyPresets() {
    const isLeft = this.section.sectionIndex == SectionIndex.LSTICK_SETTINGS
    return isLeft ? QUICK_APPLY_LEFT : QUICK_APPLY_RIGHT
  }

  // Sets the mode and replaces what is bound to the four directions of this
  // stick. Sensitivity, deadzones and the rest of the settings are untouched.
  async quickApply(preset: QuickApply) {
    const profile = this.profiles.getProfile(this.profileIndex) as Profile
    const isLeft = this.section.sectionIndex == SectionIndex.LSTICK_SETTINGS
    const buttons = profile.thumbstickDirectionButtons(isLeft)
    this.setThumbstickMode(preset.mode)
    await this.save()
    for (let i = 0; i < buttons.length; i++) {
      const button = buttons[i]
      button.hold = false
      button.double = false
      button.immediate = false
      button.long = false
      button.sticky = false
      button.actions = [
        new ActionGroup([preset.actions[i], 0, 0, 0]),
        ActionGroup.empty(4),
        ActionGroup.empty(4),
      ]
      button.labels = ['', '', '']
      await this.webusb.trySetSection(this.profileIndex, button)
    }
  }

  // Switches between one deadzone and a deadzone per axis. The X axis uses
  // the normal deadzone value, so turning it off keeps the X value. Turning
  // it on starts Y at the same value as X.
  toggleDeadzoneAxial(thumbstick: CtrlThumbstick) {
    thumbstick.deadzone_axial = !thumbstick.deadzone_axial
    if (thumbstick.deadzone_axial) thumbstick.deadzone_y = thumbstick.deadzone
    this.save()
  }

  // Button timing of the profile (double press, long press and very long
  // press). Zero in the profile is the default, which is what is shown.
  getTimeDouble = (meta: CtrlSectionMeta) => meta.timeDouble || TIME_DOUBLE_DEFAULT
  getTimeHold = (meta: CtrlSectionMeta) => meta.timeHold || TIME_HOLD_DEFAULT
  getTimeHoldLong = (meta: CtrlSectionMeta) => meta.timeHoldLong || TIME_HOLD_LONG_DEFAULT

  setTimeDouble(meta: CtrlSectionMeta, value: number) {
    meta.timeDouble = Math.round(value)
    this.save()
  }

  setTimeHold(meta: CtrlSectionMeta, value: number) {
    meta.timeHold = Math.round(value)
    this.save()
  }

  setTimeHoldLong(meta: CtrlSectionMeta, value: number) {
    meta.timeHoldLong = Math.round(value)
    this.save()
  }

  resetTiming(meta: CtrlSectionMeta) {
    meta.timeDouble = 0
    meta.timeHold = 0
    meta.timeHoldLong = 0
    this.save()
  }

  // The sensitivity (RWS) of an axis is stored in percent, so round away
  // float noise. Changing the horizontal one also moves the vertical one when
  // that is tuned relative to it.
  async setGyroSens(axis: CtrlGyroAxis, value: number) {
    axis.sens = Math.round(value)
    axis.sensFine = 0
    await this.saveAxis(axis)
    if (axis.sectionIndex == SectionIndex.GYRO_X) {
      const vertical = this.getVerticalFor(axis)
      if (vertical.relative) {
        vertical.precise = preciseFromRatio(axis.sens, vertical.ratio)
        await this.saveAxis(vertical)
      }
    }
  }

  // The vertical (pitch) axis is tuned either as its own value (absolute) or
  // as a ratio of the horizontal (yaw) one. The value is always stored, and
  // so is which of the two is being edited, and the ratio. The one not being
  // edited follows live (sensLive is the vertical value in thousandths while
  // a button is held).
  sensLive: number | null = null
  sensLiveAxis?: CtrlGyroAxis

  isGyroVertical = (axis: CtrlGyroAxis) => axis.sectionIndex == SectionIndex.GYRO_Y

  isSensEditRatio = (axis: CtrlGyroAxis) => this.isGyroVertical(axis) && axis.relative

  getGyroHorizontal() {
    const profile = this.profiles.getProfile(this.profileIndex) as Profile
    return profile.gyroX
  }

  getGyroVertical() {
    const profile = this.profiles.getProfile(this.profileIndex) as Profile
    return profile.gyroY
  }

  // The button modifier has a pair of sensitivities of its own.
  isModifierAxis(axis: CtrlGyroAxis) {
    if (!(this.section instanceof CtrlGyro)) return false
    return axis === this.section.modifierX || axis === this.section.modifierY
  }

  getVerticalFor(axis: CtrlGyroAxis) {
    return this.isModifierAxis(axis) ? this.getSectionAsGyro().modifierY : this.getGyroVertical()
  }

  // The horizontal sensitivity that goes with a vertical one.
  getHorizontal(axis: CtrlGyroAxis) {
    if (this.isModifierAxis(axis)) return this.getSectionAsGyro().modifierX.sens || 100
    const profile = this.profiles.getProfile(this.profileIndex) as Profile
    return profile.gyroX.sens || 100
  }

  // Starts from the normal sensitivities, so turning it on changes nothing
  // until a value is edited.
  toggleModifier(gyro: CtrlGyro) {
    gyro.modifierEnabled = !gyro.modifierEnabled
    const untouched = gyro.modifierButton == 0 &&
      gyro.modifierX.sens == 100 && gyro.modifierY.precise == 1000
    if (gyro.modifierEnabled && untouched) {
      gyro.modifierX.sens = this.getGyroHorizontal().sens || 100
      gyro.modifierY.precise = this.getGyroVertical().precise
      gyro.modifierY.relative = this.getGyroVertical().relative
      gyro.modifierY.ratio = this.getGyroVertical().ratio
    }
    this.save()
  }

  // Bounds in display units (what the number shows).
  getSensBounds(axis: CtrlGyroAxis) {
    let bounds: Bounds = { min: SENS_MIN, max: SENS_MAX }
    if (axis.sectionIndex == SectionIndex.GYRO_X) {
      const vertical = this.getVerticalFor(axis)
      bounds = vertical.relative
        ? horizontalBoundsRelative(vertical.ratio, axis.sens)
        : horizontalBoundsAbsolute(vertical.precise, axis.sens)
    }
    return { min: bounds.min / 100, max: bounds.max / 100 }
  }

  getPreciseBounds(axis: CtrlGyroAxis) {
    const bounds = preciseBounds(this.getHorizontal(axis), axis.precise)
    return { min: bounds.min / 1000, max: bounds.max / 1000 }
  }

  getRatioBounds(axis: CtrlGyroAxis) {
    const bounds = ratioBounds(this.getHorizontal(axis), this.getRatio(axis))
    return { min: bounds.min / 100, max: bounds.max / 100 }
  }

  // The stored ratio, or the one worked out from the value when absolute.
  getRatio(axis: CtrlGyroAxis) {
    if (axis.relative && axis.ratio) return axis.ratio
    return ratioFromPrecise(this.getHorizontal(axis), axis.precise)
  }

  getLive = (axis: CtrlGyroAxis) => this.sensLiveAxis === axis ? this.sensLive : null

  getPreciseShown = (axis: CtrlGyroAxis) => formatPrecise(this.getLive(axis) ?? axis.precise)

  getRatioShown = (axis: CtrlGyroAxis) => {
    const live = this.getLive(axis)
    return formatRatio(
      live == null ? this.getRatio(axis) : ratioFromPrecise(this.getHorizontal(axis), live)
    )
  }

  setPreciseLive(axis: CtrlGyroAxis, value: number) {
    this.sensLiveAxis = axis
    this.sensLive = Math.round(value)
  }

  setRatioLive(axis: CtrlGyroAxis, value: number) {
    this.sensLiveAxis = axis
    this.sensLive = preciseFromRatio(this.getHorizontal(axis), Math.round(value))
  }

  setPrecise(axis: CtrlGyroAxis, value: number) {
    axis.precise = Math.round(value)
    this.sensLive = null
    this.saveAxis(axis)
  }

  setRatio(axis: CtrlGyroAxis, value: number) {
    axis.ratio = Math.round(value)
    axis.precise = preciseFromRatio(this.getHorizontal(axis), axis.ratio)
    this.sensLive = null
    this.saveAxis(axis)
  }

  selectSensEdit(axis: CtrlGyroAxis, relative: boolean) {
    this.sensLive = null
    if (axis.relative == relative) return
    // Work the ratio out from the value before switching: once relative is
    // set, getRatio returns the stored ratio, which is from an earlier time.
    if (relative) axis.ratio = Math.min(Math.max(this.getRatio(axis), RATIO_MIN), RATIO_MAX)
    axis.relative = relative
    this.saveAxis(axis)
  }

  // Clearing is the Off choice of the mouse gyro. The absolute axis mode has
  // no such choice, so it keeps the preset.
  getGyroQuickApplyPresets = () => (
    this.getSectionAsGyro().mode == GyroMode.AXIS_ABSOLUTE ? GYRO_QUICK_APPLY : GYRO_MOUSE_PRESETS
  )

  mouseGyroChoices: {value: MouseGyro, label: string, icon: string}[] = [
    { value: 'local', label: 'Local', icon: 'sports_esports' },
    { value: 'world', label: 'World', icon: 'public' },
    { value: 'player', label: 'Player', icon: 'person' },
    { value: 'off', label: 'Off', icon: 'block' },
  ]

  getMouseGyro(gyro: CtrlGyro): MouseGyro {
    if (gyro.space == GyroSpace.WORLD) return 'world'
    if (gyro.space == GyroSpace.PLAYER) return 'player'
    const profile = this.profiles.getProfile(this.profileIndex) as Profile
    const bound = [profile.gyroX, profile.gyroY, profile.gyroZ].some((axis) => (
      axis.actions.some((group) => group.asArray().some((action) => action != 0))
    ))
    return bound ? 'local' : 'off'
  }

  // World and player ignore the axis bindings, so they are kept for going back
  // to local. Off removes them. SInput gyro is not affected by any of these.
  async setMouseGyro(gyro: CtrlGyro, choice: MouseGyro) {
    gyro.space = choice == 'world' ? GyroSpace.WORLD :
      choice == 'player' ? GyroSpace.PLAYER : GyroSpace.LOCAL
    await this.save()
    if (choice == 'off') await this.quickApplyGyro(GYRO_CLEAR)
    else if (choice == 'local' && this.getMouseGyro(gyro) == 'off') {
      await this.quickApplyGyro(GYRO_MOUSE_PRESETS[0])
    }
  }

  // Binds or unbinds the gyro axes to the mouse. Yaw and roll both move the
  // mouse horizontally and pitch moves it vertically. The gyro mode is not
  // touched.
  async quickApplyGyro(preset: GyroQuickApply) {
    const profile = this.profiles.getProfile(this.profileIndex) as Profile
    const axes = [profile.gyroX, profile.gyroY, profile.gyroZ]
    for (let i = 0; i < axes.length; i++) {
      const axis = axes[i]
      if (preset.axes[i] == 'mouse') {
        const mouse = GYRO_AXIS_MOUSE[i]
        axis.actions = [
          new ActionGroup([mouse.negative, 0, 0, 0]),
          new ActionGroup([mouse.positive, 0, 0, 0]),
        ]
        axis.labels = ['', mouse.label]
      } else {
        axis.actions = [ActionGroup.empty(4), ActionGroup.empty(4)]
        axis.labels = ['', '']
      }
      await this.webusb.trySetSection(this.profileIndex, axis)
    }
  }

  // The sensitivity can be edited from the gyro settings too, so an axis is
  // saved by itself and not as the section of the page.
  saveAxis = async (axis: CtrlGyroAxis) => {
    if (this.isModifierAxis(axis)) return this.save()
    await this.webusb.trySetSection(this.profileIndex, axis)
  }

  save = async () => {
    await this.webusb.trySetSection(this.profileIndex, this.section)
  }

  showDialogHelp(key: string) {
    const elementId = 'dialog-help-' + key
    this.dialogHelp = document.getElementById(elementId) as HTMLDialogElement
    this.dialogHelp.showModal()
  }

  hideDialogHelp() {
    this.dialogHelp.close()
  }
}

// The app names the vertical gamepad axes the other way round from the
// firmware (its "LY" is the firmware's "LY_NEG" and vice versa), so Up uses
// the "LY" and "RY" names here.
// Quick apply presets: one action per direction, in the order left, right,
// up, down. Zero leaves the direction empty.
interface QuickApply {
  label: string
  icon: string
  mode: ThumbstickMode
  actions: HID[]
}
const QUICK_APPLY_LEFT: QuickApply[] = [
  {
    label: 'Stick',
    icon: 'joystick',
    mode: ThumbstickMode.DIR4,
    actions: [HID.GAMEPAD_AXIS_LX_NEG, HID.GAMEPAD_AXIS_LX, HID.GAMEPAD_AXIS_LY, HID.GAMEPAD_AXIS_LY_NEG],
  },
  {
    label: 'WASD',
    icon: 'keyboard',
    mode: ThumbstickMode.DIR4,
    actions: [HID.KEY_A, HID.KEY_D, HID.KEY_W, HID.KEY_S],
  },
  {
    label: 'Clear',
    icon: 'backspace',
    mode: ThumbstickMode.OFF,
    actions: [HID.KEY_NONE, HID.KEY_NONE, HID.KEY_NONE, HID.KEY_NONE],
  },
]
const QUICK_APPLY_RIGHT: QuickApply[] = [
  {
    label: 'Stick',
    icon: 'joystick',
    mode: ThumbstickMode.DIR4,
    actions: [HID.GAMEPAD_AXIS_RX_NEG, HID.GAMEPAD_AXIS_RX, HID.GAMEPAD_AXIS_RY, HID.GAMEPAD_AXIS_RY_NEG],
  },
  {
    label: 'Mouse',
    icon: 'mouse',
    mode: ThumbstickMode.DIR4,
    actions: [HID.MOUSE_X_NEG, HID.MOUSE_X, HID.MOUSE_Y_NEG, HID.MOUSE_Y],
  },
  {
    label: 'Flick',
    icon: '360',
    mode: ThumbstickMode.ROTATION,
    actions: [HID.KEY_NONE, HID.KEY_NONE, HID.MOUSE_X, HID.KEY_NONE],
  },
  {
    label: 'Clear',
    icon: 'backspace',
    mode: ThumbstickMode.OFF,
    actions: [HID.KEY_NONE, HID.KEY_NONE, HID.KEY_NONE, HID.KEY_NONE],
  },
]

type MouseGyro = 'local' | 'world' | 'player' | 'off'

// Gyro quick apply presets: what each axis (x yaw, y pitch, z roll) does.
// Pitch is always bound to the mouse, except by Clear.
type GyroAxisPreset = 'mouse' | 'none'
interface GyroQuickApply {
  label: string
  icon: string
  axes: GyroAxisPreset[]
}
const GYRO_QUICK_APPLY: GyroQuickApply[] = [
  { label: 'Yaw', icon: 'explore', axes: ['mouse', 'mouse', 'none'] },
  { label: 'Roll', icon: 'screen_rotation', axes: ['none', 'mouse', 'mouse'] },
  { label: 'Both', icon: 'sports_esports', axes: ['mouse', 'mouse', 'mouse'] },
  { label: 'Clear', icon: 'backspace', axes: ['none', 'none', 'none'] },
]
const GYRO_CLEAR = GYRO_QUICK_APPLY.find((preset) => preset.label == 'Clear')!
const GYRO_MOUSE_PRESETS = GYRO_QUICK_APPLY.filter((preset) => preset !== GYRO_CLEAR)
// Mouse actions (negative, positive) and label of each gyro axis.
const GYRO_AXIS_MOUSE = [
  { negative: HID.MOUSE_X_NEG, positive: HID.MOUSE_X, label: 'Mouse Yaw' },
  { negative: HID.MOUSE_Y_NEG, positive: HID.MOUSE_Y, label: 'Mouse Pitch' },
  { negative: HID.MOUSE_X_NEG, positive: HID.MOUSE_X, label: 'Mouse Roll' },
]

// Flick time is stored in steps of 5 ms: 20 steps = 100 ms.
const DEFAULT_ROTATION_FLICK_TIME = 20
// Pixels / 360º and mouse pixels / second are stored in steps of 100.
const DEFAULT_SENS_MOUSE = 20  // 2000, what an unset value reads as.
const DEFAULT_ROTATION_SENS_MOUSE = 300  // 30000.

interface SectionTitles {
  [index: number]: string
}
export const sectionTitles: SectionTitles = {
  [SectionIndex.A]:                'Button A',
  [SectionIndex.B]:                'Button B',
  [SectionIndex.X]:                'Button X',
  [SectionIndex.Y]:                'Button Y',
  [SectionIndex.DPAD_LEFT]:        'DPad Left',
  [SectionIndex.DPAD_RIGHT]:       'DPad Right',
  [SectionIndex.DPAD_UP]:          'DPad Up',
  [SectionIndex.DPAD_DOWN]:        'DPad Down',
  [SectionIndex.SELECT_1]:         'Select',
  [SectionIndex.SELECT_2]:         'Select (2)',
  [SectionIndex.START_1]:          'Start',
  [SectionIndex.START_2]:          'Start (2)',
  [SectionIndex.L1]:               'Trigger L1',
  [SectionIndex.L2]:               'Trigger L2',
  [SectionIndex.L4]:               'Trigger L4',
  [SectionIndex.R1]:               'Trigger R1',
  [SectionIndex.R2]:               'Trigger R2',
  [SectionIndex.R4]:               'Trigger R4',
  [SectionIndex.TOUCH]:            'Touch surface',
  [SectionIndex.LSTICK_SETTINGS]:  'LStick Settings',
  [SectionIndex.LSTICK_LEFT]:      'LStick Left',
  [SectionIndex.LSTICK_RIGHT]:     'LStick Right',
  [SectionIndex.LSTICK_UP]:        'LStick Up',
  [SectionIndex.LSTICK_DOWN]:      'LStick Down',
  [SectionIndex.LSTICK_UL]:        'LStick Up-Left',
  [SectionIndex.LSTICK_UR]:        'LStick Up-Right',
  [SectionIndex.LSTICK_DL]:        'LStick Down-Left',
  [SectionIndex.LSTICK_DR]:        'LStick Down-Right',
  [SectionIndex.LSTICK_PUSH]:      'LStick Push',
  [SectionIndex.LSTICK_INNER]:     'LStick Inner',
  [SectionIndex.LSTICK_OUTER]:     'LStick Outer',
  [SectionIndex.RSTICK_SETTINGS]:  'RStick Settings',
  [SectionIndex.RSTICK_LEFT]:      'RStick Left',
  [SectionIndex.RSTICK_RIGHT]:     'RStick Right',
  [SectionIndex.RSTICK_UP]:        'RStick Up',
  [SectionIndex.RSTICK_DOWN]:      'RStick Down',
  [SectionIndex.RSTICK_UL]:        'RStick Up-Left',
  [SectionIndex.RSTICK_UR]:        'RStick Up-Right',
  [SectionIndex.RSTICK_DL]:        'RStick Down-Left',
  [SectionIndex.RSTICK_DR]:        'RStick Down-Right',
  [SectionIndex.RSTICK_PUSH]:      'RStick Push',
  [SectionIndex.ROTARY_UP]:        'Rotary up',
  [SectionIndex.ROTARY_DOWN]:      'Rotary down',
  [SectionIndex.ROTARY_SETTINGS]:  'Scroll wheel settings',
  [SectionIndex.GYRO_SETTINGS]:    'Gyro settings',
  [SectionIndex.GYRO_X]:           'Gyro Axis X',
  [SectionIndex.GYRO_Y]:           'Gyro Axis Y',
  [SectionIndex.GYRO_Z]:           'Gyro Axis Z',
}
