// SPDX-License-Identifier: GPL-2.0-only

import { CtrlGyro, CtrlGyroAxis, SectionIndex } from 'lib/ctrl'
import { WebusbService } from 'services/webusb'
import { FakeDevice } from 'testing/fake_device'
import { SectionComponent } from './section'

describe('Profile files', () => {
  let device: FakeDevice
  let component: SectionComponent
  let click: jasmine.Spy

  beforeEach(async () => {
    device = new FakeDevice()
    device.configFails = true
    spyOn(console, 'warn')
    spyOn(console, 'error')
    await device.open(1)
    const webusb = {
      getProfiles: () => device.profiles,
      tryGetConfig: async () => ({presetIndex: 0, values: [10, 15, 20]}),
    }
    component = new SectionComponent(webusb as unknown as WebusbService)
    component.profileIndex = 1
    click = spyOn(HTMLAnchorElement.prototype, 'click')
  })

  it('saves nothing and says so if the layers are unknown', async () => {
    await component.profileSave()
    expect(click).not.toHaveBeenCalled()
    expect(component.fileError).toContain('nothing was saved')
    device.configFails = false
    await component.profileSave()
    expect(click).toHaveBeenCalledTimes(1)
    expect(component.fileError).toBe('')
  })

  it('says so if a file cannot be loaded', async () => {
    await component.profileLoad([new File([device.profiles.saveToBlob(1)], 'a.ctrl')])
    expect(component.fileError).toContain('Could not load the file')
    expect(device.writes).toEqual([])
  })
})

describe('Sensitivity editing', () => {
  let device: FakeDevice
  let component: SectionComponent
  let x: CtrlGyroAxis
  let y: CtrlGyroAxis

  const saved = (index: SectionIndex) => device.read<CtrlGyroAxis>(1, index)

  beforeEach(async () => {
    device = new FakeDevice()
    await device.open(1)
    const webusb = {
      getProfiles: () => device.profiles,
      tryGetConfig: device.tryGetConfig.bind(device),
      trySetSection: device.trySetSection.bind(device),
    }
    component = new SectionComponent(webusb as unknown as WebusbService)
    component.profileIndex = 1
    x = device.profiles.getProfile(1).gyroX
    y = device.profiles.getProfile(1).gyroY
    component.section = x
  })

  it('leaves the vertical value alone when it is absolute', async () => {
    await component.setGyroSens(x, 200)
    expect(saved(SectionIndex.GYRO_X).sens).toBe(200)
    expect(y.precise).toBe(1000)
    expect(component.getRatioShown(y)).toBe('0.50')
  })

  it('moves the vertical value with the horizontal one when it is relative', async () => {
    component.selectSensEdit(y, true)
    component.setRatio(y, 50)
    await component.setGyroSens(x, 300)
    expect(saved(SectionIndex.GYRO_Y).precise).toBe(1500)
    expect(saved(SectionIndex.GYRO_Y).ratio).toBe(50)
  })

  it('works out a new ratio when changing to relative', () => {
    y.ratio = 999  // From an earlier time.
    component.setPrecise(y, 2500)
    component.selectSensEdit(y, true)
    expect(y.ratio).toBe(250)
    expect(y.precise).toBe(2500)
  })

  it('shows the live value while a button is held, without saving it', () => {
    component.setRatioLive(y, 150)
    expect(component.getPreciseShown(y)).toBe('1.50')
    expect(component.getRatioShown(y)).toBe('1.50')
    expect(y.precise).toBe(1000)
    expect(device.writes).toEqual([])
  })

  it('starts the button modifier from the normal sensitivities', async () => {
    await component.setGyroSens(x, 200)
    component.setPrecise(y, 1505)
    const gyro = device.profiles.getProfile(1).settingsGyro
    component.section = gyro
    component.toggleModifier(gyro)
    const read = device.read<CtrlGyro>(1, SectionIndex.GYRO_SETTINGS)
    expect(read.modifierEnabled).toBeTrue()
    expect([read.modifierX.sens, read.modifierY.precise]).toEqual([200, 1505])
  })

  it('edits the button modifier without changing the normal sensitivities', async () => {
    const gyro = device.profiles.getProfile(1).settingsGyro
    component.section = gyro
    await component.setGyroSens(gyro.modifierX, 400)
    expect(device.read<CtrlGyro>(1, SectionIndex.GYRO_SETTINGS).modifierX.sens).toBe(400)
    expect(x.sens).toBe(100)
  })
})
