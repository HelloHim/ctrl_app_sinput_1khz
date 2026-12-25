// SPDX-License-Identifier: GPL-2.0-only
// Copyright (C) 2023, Input Labs Oy.

import { AsyncSubject } from 'rxjs'
import { HID } from 'lib/hid'
import { timeoutPromise } from 'lib/delay'
import { Profiles } from 'lib/profiles'
import { slotLayer } from 'lib/layers'
import { delay } from 'lib/delay'
import { Tunes, PresetWithValues } from 'lib/tunes'
import {
  Ctrl,
  CtrlProtocolFlags,
  CtrlLog,
  CtrlProc,
  ConfigIndex,
  SectionIndex,
  PACKAGE_SIZE,
  CtrlConfigGet,
  CtrlConfigSet,
  CtrlConfigShare,
  CtrlProfileGet,
  CtrlSection,
  CtrlProfileSet,
  CtrlStatusGet,
  CtrlStatusSet,
  CtrlStatusShare,
  CtrlProfileOverwrite,
} from 'lib/ctrl'

const ADDR_IN = 3
const ADDR_OUT = 4
const TIMEOUT = 500
// Ask again if a section has not been answered after this long.
const SECTION_RESEND = 150

// Position of the layer mask in the payload of a meta section.
const LAYER_MASK_START = 36

const FETCH_GENERIC_MAX_ATTEMPTS = 5
const FETCH_STATUS_MAX_ATTEMPTS = 10
const FETCH_STATUS_DELAY_ATTEMPT = 250

const FETCH_ACTIVE_PROFILE_ATTEMPTS = 3
// Home and the 12 profiles the app can open.
const LAST_PROFILE_INDEX = 12

export class Device {
  usbDevice: USBDevice
  proxiedDevice?: Device
  proxyEnabled: boolean = false
  firmwareVersion = [0, 0, 0]
  logs: string[] = []
  logsProxy: string[] = []
  // Profile the controller is on, or -1 if it has not said (older firmware).
  activeProfile = -1
  activeProfileProxy = -1
  isConnected = false
  isConnectedRaw = false
  isListening = false
  isBusy = false
  failed = false
  failedError?: Error
  pendingStatus?: AsyncSubject<CtrlStatusShare>
  pendingConfig?: AsyncSubject<CtrlConfigShare>
  pendingProfile?: AsyncSubject<CtrlSection>
  // How the answer to the pending request starts, after the message header. For
  // a read it is the profile and section, and for a write also the data.
  // Undefined is any value.
  pendingProfileExpect: (number | undefined)[] = []
  // Which setting the pending config request is about.
  pendingConfigIndex?: ConfigIndex
  profiles: Profiles
  tunes: Tunes

  constructor(usbDevice: USBDevice) {
    this.usbDevice = usbDevice
    this.openDevice()
    // (<any>window).device = this.device
    this.profiles = new Profiles(this)
    this.tunes = new Tunes(this)
  }

  disconnectCallback() {
    this.logs = []
    this.isConnected = false
    this.isConnectedRaw = false
    this.isListening = false
    this.firmwareVersion = [0, 0, 0]
    this.activeProfile = -1
    this.activeProfileProxy = -1
  }

  async openDevice() {
    try {
      this.failed = false;
      await this.usbDevice.open()
      console.log('Device opened')
      await this.usbDevice.selectConfiguration(1)
      console.log('Configuration selected')
      await this.usbDevice.claimInterface(1)
      console.log('Interface claimed')
      await this.sendEmpty()
      this.isConnected = true;
      this.isConnectedRaw = true;
    } catch (error) {
      this.failed = true
      this.failedError = error as Error
      throw error
    }
    this.listen()
  }

  async listen() {
    this.isListening = true
    try {
      // Listen to incoming USB data.
      const response = await this.usbDevice.transferIn(ADDR_IN, PACKAGE_SIZE)
      let data = response.data as any
      const array = new Uint8Array(data.buffer)
      const ctrl = Ctrl.decode(array)
      // console.log('Received', ctrl)
      if (ctrl instanceof CtrlLog) this.handleCtrlLog(ctrl)
      if (ctrl instanceof CtrlStatusShare) {
        if (this.pendingStatus) {
          this.pendingStatus.next(ctrl)
          this.pendingStatus.complete()
          this.pendingStatus = undefined
        } else {
          this.handleCtrlStatusShare(ctrl)
        }
      }
      if (ctrl instanceof CtrlConfigShare && ctrl.cfgIndex === ConfigIndex.ACTIVE_PROFILE) {
        // Sent unprompted on every profile change, so it must never be taken
        // as the answer to another config request.
        this.handleCtrlActiveProfile(ctrl)
      } else if (ctrl instanceof CtrlConfigShare) {
        if (this.pendingConfig) {
          // A late answer about another setting must not be taken for this one.
          if (ctrl.cfgIndex === this.pendingConfigIndex) {
            this.pendingConfig.next(ctrl)
            this.pendingConfig.complete()
            this.pendingConfig = undefined
          }
        } else {
          this.handleCtrlConfigShare(ctrl)
        }
      }
      if (ctrl instanceof CtrlSection) {
        // A late answer to an earlier request must not be taken for this one.
        const expected = this.pendingProfileExpect.every((x, i) => (
          x === undefined || array[4 + i] === x
        ))
        if (this.pendingProfile && expected) {
          this.pendingProfile.next(ctrl as CtrlSection)
          this.pendingProfile.complete()
          this.pendingProfile = undefined
        }
      }
    } catch (error:any) {
      console.warn(error)
      if (!this.isConnected) return
      await delay(100)
    }
    await this.listen()
  }

  async waitUntilReady() {
    let attempts = 0
    while (!this.isListening || this.isBusy) {
      await delay(100)
      attempts += 1
      if (attempts > 10) {
        if (this.isBusy) {
          throw Error('Device timeout (busy)')
        }
        break
      }
    }
  }

  getName() {
    return this.usbDevice.productName
  }

  getFirmwareAsString() {
    return `${this.firmwareVersion[0]}.${this.firmwareVersion[1]}.${this.firmwareVersion[2]}`
  }

  getConnectorName() {
    if (this.proxyEnabled) return this.usbDevice.productName  // Proxy is bypassed.
    else return this.getName()
  }

  isController() {
    if (this.usbDevice.productName == 'Alpakka') return true
    return false
  }

  isDongle() {
    return !this.isController()
  }

  isAlpakkaV0() {
    return this.getName() == 'Alpakka' && this.usbDevice.serialNumber == 'v0'
  }

  isAlpakkaV1() {
    return this.getName() == 'Alpakka' && this.usbDevice.serialNumber == 'v1'
  }

  isProxy() {
    return false
  }

  isWired() {
    return !this.isProxy()
  }

  canReadSerialNumber() {
    if (!this.usbDevice.serialNumber) return false
    if (this.usbDevice.serialNumber.length >= 8) return false  // Brave Shield obfuscation case.
    return true
  }

  clearLogs() {
    if (this.proxyEnabled) this.logsProxy = []
    else this.logs = []
  }

  handleCtrlLog(ctrl: CtrlLog) {
    let targetLogs = this.logs
    if (ctrl.protocolFlags == CtrlProtocolFlags.WIRELESS) targetLogs = this.logsProxy
    if (!targetLogs[0] || targetLogs[0]?.endsWith('\n')) {
      targetLogs.unshift(ctrl.logMessage)
    } else {
      targetLogs[0] += ctrl.logMessage
    }
    // console.log(ctrl.logMessage)
  }

  handleCtrlStatusShare(ctrl: CtrlStatusShare) {
    this.firmwareVersion = ctrl.version
    const wired = this.isProxy() ? 'wireless' : 'wired'
    console.log(`Firmware of device "${this.getName()}" (${wired}): ${this.getFirmwareAsString()}`)
    // this.sendStatusSet()
  }

  handleCtrlConfigShare(ctrl: CtrlConfigShare) {
    // If there is no pending receiver for the config change we assume it is a
    // change made on the controller via shortcuts.
    // TODO: Investigate why the ctrl object does not return real data that
    // could be used directly (instead of nuking all data). Firmware bug?
    this.tunes.invalidatePresets()
  }

  handleCtrlActiveProfile(ctrl: CtrlConfigShare) {
    // Firmware without this feature answers with zeros.
    if (ctrl.values[0] !== 1 || ctrl.preset > LAST_PROFILE_INDEX) return
    const wireless = ctrl.protocolFlags == CtrlProtocolFlags.WIRELESS
    if (wireless) this.activeProfileProxy = ctrl.preset
    else this.activeProfile = ctrl.preset
    // The name may not have been read yet, for example outside Profiles.
    if (!this.profiles.getProfile(ctrl.preset).meta.name) {
      this.profiles.fetchProfileName(ctrl.preset).catch(error => console.warn(error))
    }
  }

  async fetchActiveProfile() {
    const current = () => this.proxyEnabled ? this.activeProfileProxy : this.activeProfile
    for (let i = 0; i < FETCH_ACTIVE_PROFILE_ATTEMPTS && current() < 0; i++) {
      await this.send(new CtrlConfigGet(ConfigIndex.ACTIVE_PROFILE))
      await delay(TIMEOUT)
    }
  }

  async sendEmpty() {
    const data = new Uint8Array(64)
    await this.usbDevice.transferOut(ADDR_OUT, data)
  }

  async sendStatusGet() {
    const data = new CtrlStatusGet()
    await this.send(data)
  }

  async sendStatusSet() {
    const data = new CtrlStatusSet(Date.now())
    await this.send(data)
  }

  async sendProc(proc: HID) {
    const data = new CtrlProc(proc)
    await this.send(data)
  }

  async sendProfileOverwrite(indexTo: number, indexFrom: number) {
    const data = new CtrlProfileOverwrite(indexTo, indexFrom)
    await this.send(data)
  }

  async send(ctrl: CtrlProc | CtrlStatusGet | CtrlStatusSet | CtrlConfigGet | CtrlProfileGet) {
    if (this.proxyEnabled) {
      ctrl.protocolFlags = CtrlProtocolFlags.WIRELESS
    }
    // console.log(ctrl)
    await this.usbDevice.transferOut(ADDR_OUT, ctrl.encode())
  }

  async getStatus(): Promise<CtrlStatusShare> {
    this.pendingStatus = new AsyncSubject()
    const ctrlOut = new CtrlStatusGet()
    await this.send(ctrlOut)
    const responsePromise: Promise<CtrlStatusShare> = new Promise((resolve, reject) => {
      this.pendingStatus?.subscribe({
        next: (ctrlIn) => {
          resolve(ctrlIn)
        }
      })
    })
    const timeoutMessage = `Timeout in getStatus`
    const timeout = timeoutPromise(TIMEOUT, timeoutMessage) as Promise<CtrlStatusShare>
    return Promise.race([responsePromise, timeout])
  }

  // Config requests share one pending answer slot too.
  private configQueue: Promise<unknown> = Promise.resolve()

  private inConfigQueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.configQueue.then(task, task)
    this.configQueue = run.catch(() => {})
    return run
  }

  getConfig(index: ConfigIndex): Promise<PresetWithValues> {
    return this.inConfigQueue(() => this.getConfigNow(index))
  }

  setConfig(index: ConfigIndex, preset: number, values: number[]): Promise<number> {
    return this.inConfigQueue(() => this.setConfigNow(index, preset, values))
  }

  async getConfigNow(index: ConfigIndex): Promise<PresetWithValues> {
    const message = `Timeout in getConfig ${ConfigIndex[index]}`
    const answer = await this.requestConfig(index, new CtrlConfigGet(index), message)
    return {presetIndex: answer.preset, values: answer.values}
  }

  // Sends a config request and waits for the answer about the same setting.
  private async requestConfig(index: ConfigIndex, ctrlOut: Ctrl, timeoutMessage: string) {
    const pending = new AsyncSubject<CtrlConfigShare>()
    this.pendingConfig = pending
    this.pendingConfigIndex = index
    const response = new Promise<CtrlConfigShare>((resolve) => pending.subscribe(resolve))
    try {
      await this.send(ctrlOut)
      const timeout = timeoutPromise(TIMEOUT, timeoutMessage) as Promise<CtrlConfigShare>
      return await Promise.race([response, timeout])
    } finally {
      // Otherwise changes made on the controller would be taken as answers.
      if (this.pendingConfig === pending) this.pendingConfig = undefined
    }
  }

  async setConfigNow(index: ConfigIndex, preset: number, values: number[]): Promise<number> {
    const message = `Timeout in setConfig ${ConfigIndex[index]}`
    const answer = await this.requestConfig(index, new CtrlConfigSet(index, preset, values), message)
    return answer.preset
  }

  // Profile requests share one pending answer slot, so two of them at the same
  // time would overwrite each other. This makes them wait for their turn, so
  // the app can be used while a long read (like export all) is running.
  private sectionQueue: Promise<unknown> = Promise.resolve()

  private inSectionQueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.sectionQueue.then(task, task)
    this.sectionQueue = run.catch(() => {})
    return run
  }

  getSection(profileIndex: number, sectionIndex: SectionIndex): Promise<CtrlSection> {
    return this.inSectionQueue(() => this.getSectionNow(profileIndex, sectionIndex))
  }

  setSection(profileIndex: number, section: CtrlSection) {
    return this.inSectionQueue(() => this.setSectionNow(profileIndex, section))
  }

  async getSectionNow(
    profileIndex: number,
    sectionIndex: SectionIndex,
  ): Promise<CtrlSection> {
    await this.waitUntilReady()
    this.isBusy = true
    this.pendingProfile = new AsyncSubject()
    const expect = [profileIndex, sectionIndex]
    this.pendingProfileExpect = expect
    const ctrlOut = new CtrlProfileGet(profileIndex, sectionIndex)
    await this.send(ctrlOut).catch((error) => {
      this.isBusy = false
      throw error
    })
    // Reads are safe to repeat, so ask again soon if the answer is missing,
    // rather than waiting for the whole timeout.
    const resend = setInterval(() => {
      this.send(ctrlOut).catch(() => {})
    }, SECTION_RESEND)
    const responsePromise: Promise<CtrlSection> = new Promise((resolve, reject) => {
      this.pendingProfile?.subscribe({
        next: (ctrlIn) => {
          resolve(ctrlIn)
        }
      })
    })
    const timeoutMessage = `Timeout in getSection ${SectionIndex[sectionIndex]}`
    const timeout = timeoutPromise(TIMEOUT, timeoutMessage) as Promise<CtrlSection>
    return Promise.race([responsePromise, timeout]).finally(() => {
      clearInterval(resend)
      this.isBusy = false
    })
  }

  async setSectionNow(
    profileIndex: number,
    section: CtrlSection,
  ) {
    this.pendingProfile = new AsyncSubject()
    const ctrlOut = new CtrlProfileSet(profileIndex, section.sectionIndex, section.payload())
    // The controller confirms with what it has now, so it is only saved if that
    // is the same. As bytes, since some values are arrays or out of range.
    const written = Array.from(ctrlOut.encode()).slice(4, 4 + ctrlOut.payload().length)
    // The controller marks a layer as used in its meta, so only the mask counts.
    const isLayerMeta = slotLayer(profileIndex) && section.sectionIndex == SectionIndex.META
    this.pendingProfileExpect = written.map((x, i) => (
      isLayerMeta && i >= 2 && i < LAYER_MASK_START ? undefined : x
    ))
    await this.send(ctrlOut)
    const responsePromise = new Promise((resolve, reject) => {
      this.pendingProfile?.subscribe({
        next: (ctrlIn) => {
          resolve(ctrlIn)
        }
      })
    })
    const timeoutMessage = `Timeout in setSection`
    const timeout = timeoutPromise(TIMEOUT, timeoutMessage)
    return Promise.race([responsePromise, timeout])
  }

  async tryGetStatus() {
    console.log('tryGetStatus', this.getName())
    await delay(100)  // Increase the chances device is already connected.
    let attempts = 0
    while(true) {
      try {
        if (!this.isConnected) throw Error('tryGetStatus: Device not connected')
        if (this.getFirmwareAsString() !== '0.0.0') break
        const status = await this.getStatus()
        this.handleCtrlStatusShare(status)
        break
      } catch(error) {
        attempts += 1
        if (attempts <= FETCH_STATUS_MAX_ATTEMPTS) console.warn(error)
        else {
          console.error(error)
          break
        }
        await delay(FETCH_STATUS_DELAY_ATTEMPT)
      }
    }
  }

  async tryFetch(func: any) {
    let attempts = 0
    while(true) {
      try {
        return await func()
      } catch(error) {
        attempts += 1
        if (attempts <= FETCH_GENERIC_MAX_ATTEMPTS) console.warn(error)
        else throw error
      }
    }
  }

  async tryGetConfig(index: ConfigIndex) {
    console.log('tryGetConfig', ConfigIndex[index])
    return this.tryFetch(() => this.getConfig(index))
  }

  async trySetConfig(index: ConfigIndex, preset: number, values: number[]) {
    console.log('tryGetConfig', ConfigIndex[index], preset, values)
    return this.tryFetch(() => this.setConfig(index, preset, values))
  }

  async tryGetSection(profileIndex: number, sectionIndex: SectionIndex) {
    return this.tryFetch(() => this.getSection(profileIndex, sectionIndex))
  }

  async trySetSection(profileIndex: number, section: CtrlSection) {
    const result = await this.tryFetch(() => this.setSection(profileIndex, section))
    // An input saved in a layer is one the layer now overrides.
    if (slotLayer(profileIndex) && section.sectionIndex != SectionIndex.META) {
      await this.profiles.markLayerSection(profileIndex, section)
    }
    return result
  }

}

// Fake wireless device connected to dongle.
// The WebUSB underlying operations are controlled by the dongle device,
// but some properties are overridden via proxy.
export const deviceWirelessProxyHandler = {
  get(target:Device, property:keyof Device) {
    const key = String(property)
    if (key == 'getName') return ()=>'Alpakka'
    if (key == 'logs') return target.logsProxy
    if (key == 'activeProfile') return target.activeProfileProxy
    if (key == 'isController') return ()=>true
    if (key == 'isDongle') return ()=>false
    if (key == 'isAlpakkaV0') return ()=>false
    if (key == 'isAlpakkaV1') return ()=>true
    if (key == 'isProxy') return ()=>true
    return target[property]
  }
}
