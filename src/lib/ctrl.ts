// SPDX-License-Identifier: GPL-2.0-only
// Copyright (C) 2023, Input Labs Oy.

import { HID } from 'lib/hid'
import { uint64_to_uint8_array } from 'lib/bigint'
import { ActionGroup } from './actions'

export const PACKAGE_SIZE = 64

export enum CtrlProtocolFlags {
  NONE = 1,
  WIRELESS
}

enum DeviceId {
  ALPAKKA = 1,
}

export enum MessageType {
  LOG = 1,
  PROC,
  CONFIG_GET,
  CONFIG_SET,
  CONFIG_SHARE,
  SECTION_GET,
  SECTION_SET,
  SECTION_SHARE,
  STATUS_GET,
  STATUS_SET,
  STATUS_SHARE,
  PROFILE_OVERWRITE,
}

export enum ConfigIndex {
  PROTOCOL = 1,
  SENS_TOUCH,
  SENS_MOUSE,
  DEADZONE,
  LOG_MASK,
  LONG_CALIBRATION,
  SWAP_GYROS,
  TOUCH_INVERT_POLARITY,
  GYRO_USER_OFFSET,
  THUMBSTICK_SMOOTH_SAMPLES,
  ACTIVE_PROFILE,  // Read only.
  LAYERS,  // Read only, how many extra layers a profile has.
}

export enum SectionIndex {
  NONE,
  META = 1,
  A,
  B,
  X,
  Y,
  DPAD_LEFT,
  DPAD_RIGHT,
  DPAD_UP,
  DPAD_DOWN,
  SELECT_1,
  START_1,
  SELECT_2,
  START_2,
  L1,
  R1,
  L2,
  R2,
  L4,
  R4,
  ROTARY_UP = 29,
  ROTARY_DOWN,
  LSTICK_SETTINGS = 31,
  LSTICK_LEFT,
  LSTICK_RIGHT,
  LSTICK_UP,
  LSTICK_DOWN,
  LSTICK_UL = 55,
  LSTICK_UR,
  LSTICK_DL,
  LSTICK_DR,
  LSTICK_PUSH = 36,
  LSTICK_INNER,
  LSTICK_OUTER,
  RSTICK_SETTINGS = 59,
  RSTICK_LEFT = 20,
  RSTICK_RIGHT,
  RSTICK_UP,
  RSTICK_DOWN,
  RSTICK_UL,
  RSTICK_UR,
  RSTICK_DL,
  RSTICK_DR,
  RSTICK_PUSH,
  RSTICK_INNER = 60,
  RSTICK_OUTER,
  GLYPHS_0 = 39,
  GLYPHS_1,
  GLYPHS_2,
  GLYPHS_3,
  DAISY_0,
  DAISY_1,
  DAISY_2,
  DAISY_3,
  GYRO_SETTINGS,
  GYRO_X,
  GYRO_Y,
  GYRO_Z,
  MACRO_1,
  MACRO_2,
  MACRO_3,
  MACRO_4,
  TOUCH = 62,
  ROTARY_SETTINGS = 63,
  HOME = 100,
}

export enum LogMask {
  BASIC = 0,
  USB = 1,
  TOUCH = 2,
  WIRELESS = 4,
}

export enum ButtonMode {
  NORMAL = 1,
  HOLD = 2,
  DOUBLE = 4,
  IMMEDIATE = 8,
  LONG = 16,
  STICKY = 32,
}

export enum ThumbstickMode {
  OFF,
  DIR4,
  ALPHANUMERIC,
  DIR8,
  ROTATION,
}

export enum GyroMode {
  OFF,
  ALWAYS_ON,
  TOUCH_OFF,
  TOUCH_ON,
  AXIS_ABSOLUTE,
}

export function sectionIsMeta(section: SectionIndex) {
  return section == SectionIndex.META
}

export function sectionIsRotary(section: SectionIndex) {
  return section == SectionIndex.ROTARY_UP || section == SectionIndex.ROTARY_DOWN
}

export function sectionIsThumbtick(section: SectionIndex) {
  return (
    section==SectionIndex.LSTICK_SETTINGS ||
    section==SectionIndex.RSTICK_SETTINGS
  )
}

export function sectionIsThumbtickDirection(section: SectionIndex) {
  return (
    (section >= SectionIndex.LSTICK_LEFT && section <= SectionIndex.LSTICK_DOWN) ||
    (section >= SectionIndex.RSTICK_LEFT && section <= SectionIndex.RSTICK_DOWN)
  )
}

export function sectionIsThumbtickButton(section: SectionIndex) {
  return sectionIsThumbtickDirection(section) || section == SectionIndex.LSTICK_PUSH
}

export function sectionIsRotarySettings(section: SectionIndex) {
  return section == SectionIndex.ROTARY_SETTINGS
}

export function sectionIsGyro(section: SectionIndex) {
  return section == SectionIndex.GYRO_SETTINGS
}

export function sectionIsGyroAxis(section: SectionIndex) {
  return section >= SectionIndex.GYRO_X && section <= SectionIndex.GYRO_Z
}

// Letters typed with a stick (glyphs and daisywheel) and macros.
export function sectionIsTable(section: SectionIndex) {
  return (
    (section >= SectionIndex.GLYPHS_0 && section <= SectionIndex.DAISY_3) ||
    (section >= SectionIndex.MACRO_1 && section <= SectionIndex.MACRO_4)
  )
}

export function sectionIsHome(section: SectionIndex) {
  return section == SectionIndex.HOME
}

export function sectionIsAnalog(section: SectionIndex) {
  return sectionIsThumbtickDirection(section) || sectionIsGyroAxis(section)
}

// Text ends at the first zero. What follows can be leftover memory, and so can
// a whole field of an input that was never given a label.
function string_from_slice(buffer: Uint8Array, start: number, end: number) {
  const bytes = buffer.slice(start, end)
  const zero = bytes.indexOf(0)
  const text = new TextDecoder().decode(zero < 0 ? bytes : bytes.slice(0, zero))
  const whole = text.replace(/\uFFFD+$/, '')  // A character cut by the field size.
  return /[\u0000-\u001F\uFFFD]/.test(whole) ? '' : whole
}

// Actions end at the first zero too, as the controller reads them.
function actions_from_slice(data: number[], start: number) {
  const slice = data.slice(start, start + 4)
  const zero = slice.indexOf(0)
  return new ActionGroup(zero < 0 ? slice : slice.map((x, i) => i < zero ? x : 0))
}

function string_to_buffer(size: number, str: string) {
  const buffer = new Uint8Array(size)
  new TextEncoder().encodeInto(str, buffer)
  return buffer
}

export class Ctrl {
  constructor(
    public protocolFlags: number,
    public deviceId: number,
    public messageType: MessageType,
  ) {}

  payload() {
    return [] as number[]
  }

  encode() {
    const data = new Uint8Array(PACKAGE_SIZE)
    // console.log(data)
    data[0] = this.protocolFlags
    data[1] = this.deviceId
    data[2] = this.messageType
    data[3] = this.payload().length
    for (let [i, value] of this.payload().entries()) {
      data[4+i] = value
    }
    return data
  }

  static decode(buffer: Uint8Array) {
    // See: https://github.com/inputlabs/alpakka_firmware/blob/main/docs/ctrl_protocol.md
    const data = Array.from(buffer)
    const msgType = data[2]
    if (msgType == MessageType.LOG) return CtrlLog.decode(buffer)
    if (msgType == MessageType.STATUS_SHARE) return CtrlStatusShare.decode(buffer)
    if (msgType == MessageType.CONFIG_SHARE) return CtrlConfigShare.decode(buffer)
    if (msgType == MessageType.SECTION_SHARE) {
      const section = data[5]
      if (sectionIsMeta(section)) return CtrlSectionMeta.decode(buffer)
      else if (sectionIsRotary(section)) return CtrlRotary.decode(buffer)
      else if (sectionIsRotarySettings(section)) return CtrlRotarySettings.decode(buffer)
      else if (sectionIsThumbtick(section)) return CtrlThumbstick.decode(buffer)
      else if (sectionIsGyro(section)) return CtrlGyro.decode(buffer)
      else if (sectionIsGyroAxis(section)) return CtrlGyroAxis.decode(buffer)
      else if (sectionIsTable(section)) return CtrlTable.decode(buffer)
      else return CtrlButton.decode(buffer)
    }
    return false
  }
}

export class CtrlLog extends Ctrl {
  constructor(
    public override protocolFlags: number,
    public override deviceId: number,
    public logMessage: string
  ) {
    super(protocolFlags, deviceId, MessageType.LOG)
  }

  static override decode(buffer: Uint8Array) {
    const data = Array.from(buffer)
    return new CtrlLog(
      data[0],  // ProtocolVersion.
      data[1],  // DeviceId.
      string_from_slice(buffer, 4, 64)  // Log message.
    )
  }

  override payload() {
    return Array.from(new TextEncoder().encode(this.logMessage))
  }
}

export class CtrlProc extends Ctrl {
  constructor(
    public proc: HID
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.PROC)
  }

  override payload() {
    return [this.proc]
  }
}

export class CtrlProfileOverwrite extends Ctrl {
  constructor(
    public indexTo: number,
    public indexFrom: number,
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.PROFILE_OVERWRITE)
  }

  override payload() {
    return [this.indexTo, this.indexFrom]
  }
}

export class CtrlConfigGet extends Ctrl {
  constructor(
    public cfgIndex: ConfigIndex
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.CONFIG_GET)
  }

  override payload() {
    return [this.cfgIndex]
  }
}

export class CtrlConfigSet extends Ctrl {
  constructor(
    public cfgIndex: ConfigIndex,
    public preset: number,
    public values: number[],
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.CONFIG_SET)
  }

  override payload() {
    return [this.cfgIndex, this.preset, ...this.values]
  }
}

export class CtrlConfigShare extends Ctrl {
  constructor(
    public cfgIndex: ConfigIndex,
    public preset: number,
    public values: number[],
  ) {
    const payload = [cfgIndex, preset, values]
    super(1, DeviceId.ALPAKKA, MessageType.CONFIG_SHARE)
  }

  static override decode(buffer: Uint8Array) {
    const data = Array.from(buffer)
    const share = new CtrlConfigShare(
      data[4],  // ConfigIndex.
      data[5],  // Preset.
      data.slice(6, 19),  // Values (5 coarse, then the fine mouse sensitivity).
    )
    share.protocolFlags = data[0]  // Tells a wireless controller apart.
    return share
  }

  override payload() {
    return [this.cfgIndex, this.preset, ...this.values]
  }
}

export class CtrlProfileGet extends Ctrl {
  constructor(
    public profileIndex: number,
    public sectionIndex: SectionIndex,
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.SECTION_GET)
  }

  override payload() {
    return [this.profileIndex, this.sectionIndex]
  }
}

export class CtrlProfileSet extends Ctrl {
  constructor(
    public profileIndex: number,
    public sectionIndex: SectionIndex,
    protected _payload: number[]
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.SECTION_SET)
  }

  override payload() {
    return this._payload
  }
}

export class CtrlProfileShare extends Ctrl {
  constructor(
    public profileIndex: number,
    public sectionIndex: SectionIndex,
    public values: number[],
  ) {
    const payload = [profileIndex, sectionIndex, values]
    super(1, DeviceId.ALPAKKA, MessageType.SECTION_SHARE)
  }

  override payload() {
    return [this.profileIndex, this.sectionIndex, ...this.values]
  }
}

export abstract class CtrlSection extends Ctrl {
  profileIndex: number = 0
  sectionIndex: SectionIndex = 0
}

export class CtrlSectionMeta extends CtrlSection {
  constructor(
    public override profileIndex: number,
    public override sectionIndex: SectionIndex,
    public name: string,
    public controlByte: number,
    public versionMajor: number,
    public versionMinor: number,
    public versionPatch: number,
    public timeDouble = 0,  // Button timing in ms, zero is the default.
    public timeHold = 0,
    public timeHoldLong = 0,
    // Sections a layer overrides, one bit each. Zero in the main layer.
    public layerMask: number[] = Array(8).fill(0),
  ) {
    const payload = [profileIndex, sectionIndex, name]
    super(1, DeviceId.ALPAKKA, MessageType.SECTION_SHARE)
  }

  static override decode(buffer: Uint8Array) {
    const data = Array.from(buffer)
    return new CtrlSectionMeta(
      data[4],  // ProfileIndex.
      data[5],  // SectionIndex.
      string_from_slice(buffer, 6, 30),  // Name.
      data[30],  // Control byte.
      data[31],  // Version major.
      data[32],  // Version minor.
      data[33],  // Version patch.
      data[34] | (data[35] << 8),  // Double press time.
      data[36] | (data[37] << 8),  // Hold time.
      data[38] | (data[39] << 8),  // Long hold time.
      data.slice(40, 48),  // Layer mask.
    )
  }

  override payload() {
    return [
      this.profileIndex,
      this.sectionIndex,
      ...string_to_buffer(24, this.name),
      this.controlByte,
      this.versionMajor,
      this.versionMinor,
      this.versionPatch,
      this.timeDouble & 0xFF,
      this.timeDouble >> 8,
      this.timeHold & 0xFF,
      this.timeHold >> 8,
      this.timeHoldLong & 0xFF,
      this.timeHoldLong >> 8,
      ...this.layerMask,
    ]
  }

  replaceContentsWith(meta: CtrlSectionMeta) {
    this.profileIndex = meta.profileIndex
    this.sectionIndex = meta.sectionIndex
    this.name = meta.name
    this.controlByte = meta.controlByte
    this.versionMajor = meta.versionMajor
    this.versionMinor = meta.versionMinor
    this.versionPatch = meta.versionPatch
    this.timeDouble = meta.timeDouble
    this.timeHold = meta.timeHold
    this.timeHoldLong = meta.timeHoldLong
    this.layerMask = [...meta.layerMask]
  }
}

export class CtrlButton extends CtrlSection {
  hold = false
  double = false
  immediate = false
  long = false
  sticky = false

  constructor(
    public override profileIndex: number,
    public override sectionIndex: SectionIndex,
    private _mode: number,
    public actions: ActionGroup[] = Array(3).fill(ActionGroup.empty(4)),
    public labels: string[] = Array(3).fill(''),
    public turbo = false,  // Actions pressed and released repeatedly while held.
  ) {
    const payload: number[] = []
    super(1, DeviceId.ALPAKKA, MessageType.SECTION_SHARE)
    if (_mode & ButtonMode.HOLD) this.hold = true
    if (_mode & ButtonMode.DOUBLE) this.double = true
    if (_mode & ButtonMode.IMMEDIATE) this.immediate = true
    if (_mode & ButtonMode.LONG) this.long = true
    if (_mode & ButtonMode.STICKY) this.sticky = true
  }

  mode(): ButtonMode {
    let mode = 0
    if (this.hold) mode += ButtonMode.HOLD
    if (this.double) mode += ButtonMode.DOUBLE
    if (this.hold || this.double) {
      if (this.immediate) mode += ButtonMode.IMMEDIATE
      if (this.long) mode += ButtonMode.LONG
    }
    if (this.sticky) mode = ButtonMode.STICKY
    if (mode === 0) mode = ButtonMode.NORMAL
    return mode
  }

  // Whether the mode uses a group of actions. The ones it does not use can
  // still hold actions, for example after turning the long press off.
  usesGroup(index: number) {
    const mode = this.mode()
    if (index == 1) return Boolean(mode & (ButtonMode.HOLD | ButtonMode.STICKY))
    if (index == 2) return Boolean(mode & ButtonMode.DOUBLE)
    return true
  }

  static override decode(buffer: Uint8Array) {
    const data = Array.from(buffer)
    const mode = data[6]
    // Slots the mode does not use can hold leftover memory, so they are read as
    // empty. Otherwise it shows up as bindings and labels nobody set.
    const secondary = Boolean(mode & (ButtonMode.HOLD | ButtonMode.STICKY))
    const terciary = Boolean(mode & ButtonMode.DOUBLE)
    const actions = (used: boolean, start: number) => (
      used ? actions_from_slice(data, start) : ActionGroup.empty(4)
    )
    const label = (used: boolean, start: number) => (
      used ? string_from_slice(buffer, start, start + 14) : ''
    )
    return new CtrlButton(
      data[4],  // ProfileIndex.
      data[5],  // SectionIndex.
      mode,
      [actions(true, 7), actions(secondary, 11), actions(terciary, 15)],
      [label(true, 19), label(secondary, 33), label(terciary, 47)],
      data[61] == 1,  // Turbo.
    )
  }

  override payload() {
    return [
      this.profileIndex,
      this.sectionIndex,
      this.mode(),
      ...this.actions[0].asArrayPadded(),
      ...this.actions[1].asArrayPadded(),
      ...this.actions[2].asArrayPadded(),
      ...string_to_buffer(14, this.labels[0]),
      ...string_to_buffer(14, this.labels[1]),
      ...string_to_buffer(14, this.labels[2]),
      this.turbo ? 1 : 0,
    ]
  }
}

// Letters and macros. The app does not edit them, so the bytes are kept as they
// are, only to copy them.
export class CtrlTable extends CtrlSection {
  constructor(
    public override profileIndex: number,
    public override sectionIndex: SectionIndex,
    public data: number[],
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.SECTION_SHARE)
  }

  static override decode(buffer: Uint8Array) {
    const data = Array.from(buffer)
    return new CtrlTable(data[4], data[5], data.slice(6, 64))
  }

  private isAction(i: number) {
    // 11 glyphs, each with 4 actions and the shape.
    if (this.sectionIndex <= SectionIndex.GLYPHS_3) return i < 55 && i % 5 != 4
    // 2 directions, each with 4 buttons of 4 actions.
    if (this.sectionIndex <= SectionIndex.DAISY_3) return i < 32
    // 2 macros of 28 actions.
    return i < 56
  }

  mapActions(remap: (action: number) => number) {
    const data = this.data.map((value, i) => this.isAction(i) ? remap(value) : value)
    return new CtrlTable(this.profileIndex, this.sectionIndex, data)
  }

  override payload() {
    return [this.profileIndex, this.sectionIndex, ...this.data]
  }
}

export class CtrlRotary extends CtrlSection {
  constructor(
    public override profileIndex: number,
    public override sectionIndex: SectionIndex,
    public actions: ActionGroup[] = Array(5).fill(ActionGroup.empty(4)),
    public labels: string[] = Array(5).fill(''),
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.SECTION_SHARE)
  }

  static override decode(buffer: Uint8Array) {
    const data = Array.from(buffer)
    return new CtrlRotary(
      data[4],  // ProfileIndex.
      data[5],  // SectionIndex.
      [
        actions_from_slice(data, 6),  // Actions
        actions_from_slice(data, 10), // Actions
        actions_from_slice(data, 14), // Actions
        actions_from_slice(data, 18), // Actions
        actions_from_slice(data, 22), // Actions
      ],
      [
        string_from_slice(buffer, 26, 40), // Label
        string_from_slice(buffer, 40, 46), // Label
        string_from_slice(buffer, 46, 52), // Label
        string_from_slice(buffer, 52, 58), // Label
        string_from_slice(buffer, 58, 64), // Label
      ]
    )
  }

  override payload() {
    return [
      this.profileIndex,
      this.sectionIndex,
      ...this.actions[0].asArrayPadded(),
      ...this.actions[1].asArrayPadded(),
      ...this.actions[2].asArrayPadded(),
      ...this.actions[3].asArrayPadded(),
      ...this.actions[4].asArrayPadded(),
      ...string_to_buffer(14, this.labels[0]),
      ...string_to_buffer(6, this.labels[1]),
      ...string_to_buffer(6, this.labels[2]),
      ...string_to_buffer(6, this.labels[3]),
      ...string_to_buffer(6, this.labels[4]),
    ]
  }
}

export class CtrlThumbstick extends CtrlSection {
  constructor(
    public override profileIndex: number,
    public override sectionIndex: SectionIndex,
    public mode: ThumbstickMode,
    public distance_mode: boolean,
    public deadzone: number,
    public overlap : number,
    public deadzone_override: boolean,
    public antideadzone: number,
    public saturation: number,
    public outer_threshold: number,
    public push_auto_toggle: boolean,
    public sens_mouse: number,
    public sens_scroll: number,
    public sens_xy_ratio: number,
    public accel_curve: number,
    public rot_center_deadzone: number,
    public rot_entry_deadzone: number,
    public rot_anticlockwise: boolean,
    public rot_relative_mode: boolean,
    public rot_rws_enabled: boolean,
    public rot_rws: number,
    public rot_sens_axis: number,
    public rot_smoothing: number,
    public rot_flick_time: number,
    public rot_keep_value: boolean,
    public deadzone_axial: boolean,
    public deadzone_y: number,
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.SECTION_SHARE)
  }

  static override decode(buffer: Uint8Array) {
    // See firmware repo "ctrl.h" header, "CtrlThumbstick" struct.
    const data = Array.from(buffer)
    return new CtrlThumbstick(
      // Payload starts at index 4.
      data[4],  // ProfileIndex.
      data[5],  // SectionIndex.
      data[6],  // Mode.
      Boolean(data[7]),  // Distance mode / Axis self align.
      data[8],  // Deadzone.
      data[9] <= 128 ? data[9] : data[9]-256,  // Axis overlap (unsigned to signed).
      Boolean(data[10]),  // Deadzone override.
      data[11], // Antideadzone.
      data[12] || 100, // Saturation.
      data[13] || 80, // Outer threshold.
      Boolean(data[14]), // Push auto-toggle.
      (data[15] | (data[30] << 8)) || 20,  // Sens mouse (16 bit, high byte in the padding).
      data[16] || 20,  // Sens scroll.
      data[17] || 100,  // Sens Y ratio.
      data[18] <= 128 ? data[18] : data[18]-256,  // Accel (unsigned to signed).
      data[19] || 50,  // Rotation center deadzone.
      data[20],  // Rotation entry deadzone.
      Boolean(data[21]),  // Rotation anti-clockwise.
      Boolean(data[22]),  // Rotation absolute.
      Boolean(data[23]),  // Rotation RWS enabled.
      (data[24] | (data[29] << 8)) || 80,  // Rotation RWS (16 bit, high byte in the padding).
      data[25] || 20,  // Rotation sens axis.
      data[26] || 11,  // Rotation smoothing (10 + 1 offset)
      data[27],  // Rotation flick time.
      Boolean(data[28]),  // Rotation keep value.
      Boolean(data[31]),  // Per axis deadzone (high bytes of RWS and mouse sens in between).
      data[32],  // Deadzone of the Y axis (the X axis is the normal deadzone).
    )
  }

  override payload() {
    return [
      this.profileIndex,
      this.sectionIndex,
      Number(this.mode),
      Number(this.distance_mode),
      this.deadzone,
      this.overlap,
      Number(this.deadzone_override),
      this.antideadzone,
      this.saturation,
      this.outer_threshold,
      Number(this.push_auto_toggle),
      this.sens_mouse & 0xFF,
      this.sens_scroll,
      this.sens_xy_ratio,
      this.accel_curve,
      this.rot_center_deadzone,
      this.rot_entry_deadzone,
      Number(this.rot_anticlockwise),
      Number(this.rot_relative_mode),
      Number(this.rot_rws_enabled),
      this.rot_rws & 0xFF,
      this.rot_sens_axis,
      this.rot_smoothing,
      this.rot_flick_time,
      Number(this.rot_keep_value),
      this.rot_rws >> 8,  // High byte of the RWS.
      this.sens_mouse >> 8,  // High byte of the mouse sensitivity.
      Number(this.deadzone_axial),
      this.deadzone_y,
    ]
  }
}

export class CtrlRotarySettings extends CtrlSection {
  constructor(
    public override profileIndex: number,
    public override sectionIndex: SectionIndex,
    public cooldown: boolean,
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.SECTION_SHARE)
  }

  static override decode(buffer: Uint8Array) {
    const data = Array.from(buffer)
    return new CtrlRotarySettings(
      data[4],  // ProfileIndex.
      data[5],  // SectionIndex.
      !!data[6],  // Cooldown.
    )
  }

  override payload() {
    return [
      this.profileIndex,
      this.sectionIndex,
      Number(this.cooldown),
    ]
  }
}

export enum GyroSpace {
  LOCAL,
  WORLD,
  PLAYER,
}

export class CtrlGyro extends CtrlSection {
  // Button sensitivity modifier: other sensitivities while a button is held.
  // Kept in the shape of the two gyro axes, so they are edited the same way.
  modifierEnabled = false
  modifierButton = 0
  modifierX = CtrlGyroAxis.modifier(SectionIndex.GYRO_X)
  modifierY = CtrlGyroAxis.modifier(SectionIndex.GYRO_Y)

  // How the mouse gyro reads rotation. World and player space move the mouse
  // whatever the axes are bound to, so they have an inversion of their own,
  // shared by both.
  space = GyroSpace.LOCAL
  spaceInvertX = false
  spaceInvertY = false

  constructor(
    public override profileIndex: number,
    public override sectionIndex: SectionIndex,
    public mode: GyroMode,
    public engage: number,
    public sinputGyro: boolean = true,
    public sinputFollow: boolean = false,
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.SECTION_SHARE)
  }

  static override decode(buffer: Uint8Array) {
    const data = Array.from(buffer)
    const gyro = new CtrlGyro(
      data[4],  // ProfileIndex.
      data[5],  // SectionIndex.
      data[6],  // Gyro mode.
      data[7],  // Engage button.
      !data[8],  // SInput gyro (stored as disabled, so zero means on).
      Boolean(data[9]),  // SInput gyro follows the gyro mode.
    )
    gyro.modifierEnabled = data[10] == 1
    gyro.modifierButton = data[11]
    gyro.modifierX.sens = (data[12] | (data[13] << 8)) || 100
    gyro.modifierY.precise = (data[14] | (data[15] << 8)) || 1000
    gyro.modifierY.relative = data[16] == 1
    gyro.modifierY.ratio = data[17] | (data[18] << 8)
    gyro.space = data[19] || GyroSpace.LOCAL
    gyro.spaceInvertX = data[20] == 1
    gyro.spaceInvertY = data[21] == 1
    return gyro
  }

  override payload() {
    return [
      this.profileIndex,
      this.sectionIndex,
      Number(this.mode),
      Number(this.engage),
      Number(!this.sinputGyro),
      Number(this.sinputFollow),
      Number(this.modifierEnabled),
      Number(this.modifierButton),
      this.modifierX.sens & 0xFF,
      this.modifierX.sens >> 8,
      this.modifierY.precise & 0xFF,
      this.modifierY.precise >> 8,
      this.modifierY.relative ? 1 : 0,
      this.modifierY.ratio & 0xFF,
      this.modifierY.ratio >> 8,
      Number(this.space),
      Number(this.spaceInvertX),
      Number(this.spaceInvertY),
    ]
  }
}

export class CtrlGyroAxis extends CtrlSection {
  constructor(
    public override profileIndex: number,
    public override sectionIndex: SectionIndex,
    public actions: ActionGroup[] = Array(2).fill(ActionGroup.empty(4)),
    public minAngle = 0,
    public maxAngle = 0,
    public labels: string[],
    public sens = 0,
    public sensFine = 0,  // Tenths of a percent on top of sens (0 to 9).
    public relative = false,  // Vertical axis tuned relative to the horizontal.
    public ratio = 0,  // That ratio, in percent.
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.SECTION_SHARE)
  }

  static default() {
    return new CtrlGyroAxis(0, 0, Array(2).fill(ActionGroup.empty(4)), 0, 0, [])
  }

  // Holds one sensitivity of the button modifier. It is stored in the gyro
  // settings, never sent as a section of its own.
  static modifier(sectionIndex: SectionIndex) {
    const axis = CtrlGyroAxis.default()
    axis.sectionIndex = sectionIndex
    axis.sens = 100
    return axis
  }

  // The sensitivity in thousandths (percent times ten, plus the fine part).
  get precise() {
    return (this.sens || 100) * 10 + this.sensFine
  }

  set precise(value: number) {
    this.sens = Math.floor(value / 10)
    this.sensFine = value % 10
  }

  static override decode(buffer: Uint8Array) {
    const data = Array.from(buffer)
    return new CtrlGyroAxis(
      data[4],  // ProfileIndex.
      data[5],  // SectionIndex.
      [
        actions_from_slice(data, 6),   // Action negative.
        actions_from_slice(data, 10),  // Action positive.
      ],
      data[14] <= 128 ? data[14] : data[14]-256,  // Min angle (unsigned to signed).
      data[15] <= 128 ? data[15] : data[15]-256,  // Max angle (unsigned to signed).
      [
        string_from_slice(buffer, 16, 30),  // Label negative.
        string_from_slice(buffer, 30, 44),  // Label positive.
      ],
      (data[44] | (data[45] << 8)) || 100,  // Sens (16 bit, high byte in the padding).
      Math.min(data[46], 9),  // Sens fine.
      data[47] == 1,  // Relative.
      data[48] | (data[49] << 8),  // Ratio.
    )
  }

  override payload() {
    return [
      this.profileIndex,
      this.sectionIndex,
      ...this.actions[0].asArrayPadded(),
      ...this.actions[1].asArrayPadded(),
      this.minAngle,
      this.maxAngle,
      ...string_to_buffer(14, this.labels[0]),
      ...string_to_buffer(14, this.labels[1]),
      this.sens & 0xFF,
      this.sens >> 8,  // High byte of the sensitivity.
      this.sensFine,
      this.relative ? 1 : 0,
      this.ratio & 0xFF,
      this.ratio >> 8,
    ]
  }
}

export class CtrlStatusGet extends Ctrl {
  constructor(
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.STATUS_GET)
  }
}

export class CtrlStatusSet extends Ctrl {
  constructor(
    public time: number
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.STATUS_SET)
  }

  override payload() {
    return uint64_to_uint8_array(BigInt(this.time), true)
  }
}

export class CtrlStatusShare extends Ctrl {
  constructor(
    public version: number[],
  ) {
    super(1, DeviceId.ALPAKKA, MessageType.STATUS_SHARE)
  }

  static override decode(buffer: Uint8Array) {
    const data = Array.from(buffer)
    const version: number[] = []
    version[0] = data[4]  // Payload starts at index 4.
    version[1] = data[5]
    version[2] = data[6]
    return new CtrlStatusShare(version)
  }
}

export class CtrlHome extends CtrlButton {}
