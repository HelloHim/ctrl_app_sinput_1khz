// SPDX-License-Identifier: GPL-2.0-only

import { ComponentFixture, TestBed } from '@angular/core/testing'
import {
  CtrlGyro, CtrlGyroAxis, CtrlSection, CtrlSectionMeta, CtrlThumbstick, GyroMode, SectionIndex,
  ThumbstickMode,
} from 'lib/ctrl'
import { delay } from 'lib/delay'
import { PinV1 } from 'lib/pin'
import { Profile } from 'lib/profile'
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

describe('Section pages', () => {
  let device: FakeDevice
  let fixture: ComponentFixture<SectionComponent>
  let page: HTMLElement
  let profile: Profile

  const saved = <T extends CtrlSection>(index: SectionIndex) => device.read<T>(1, index)
  const all = (selector: string) => Array.from(page.querySelectorAll<HTMLElement>(selector))
  const texts = (selector: string) => all(selector).map((x) => x.textContent!.trim())

  const settle = async () => {
    fixture.detectChanges()
    await delay(0)  // For what the page reads or saves.
    fixture.detectChanges()
  }

  const open = async (section: CtrlSection) => {
    fixture.componentRef.setInput('profileIndex', 1)
    fixture.componentRef.setInput('section', section)
    await settle()
  }

  // Clicks the plus button of a number.
  const add = async (number: HTMLElement) => {
    const plus = number.querySelectorAll('.button')[1]
    plus.dispatchEvent(new MouseEvent('mousedown'))
    plus.dispatchEvent(new MouseEvent('mouseup'))
    await settle()
  }

  // The number of a row, by its caption.
  const row = (caption: string, group = 0) => (
    all('.sensrow').filter((x) => x.querySelector('.caption')?.textContent == caption)[group]
  )

  const choose = async (select: HTMLSelectElement, label: string) => {
    select.selectedIndex = Array.from(select.options).findIndex((x) => x.text == label)
    select.dispatchEvent(new Event('change'))
    await settle()
  }

  beforeEach(async () => {
    device = new FakeDevice()
    await device.open(1)
    const webusb = {
      getProfiles: () => device.profiles,
      tryGetConfig: device.tryGetConfig.bind(device),
      trySetSection: device.trySetSection.bind(device),
      selectedDevice: {isAlpakkaV0: () => false},
    }
    TestBed.configureTestingModule({
      imports: [SectionComponent],
      providers: [{provide: WebusbService, useValue: webusb}],
    })
    fixture = TestBed.createComponent(SectionComponent)
    page = fixture.nativeElement
    profile = device.profiles.getProfile(1)
    await settle()
  })

  it('edits each button timing within its own limits', async () => {
    await open(profile.meta)
    expect(texts('.sensrow .value')).toEqual(['160', '160', '2000'])
    for (const number of all('.sensrow app-input-number')) await add(number)
    const meta = saved<CtrlSectionMeta>(SectionIndex.META)
    expect([meta.timeDouble, meta.timeHold, meta.timeHoldLong]).toEqual([165, 165, 2050])
    page.querySelector<HTMLElement>('.resetlink')!.click()
    await settle()
    expect(texts('.sensrow .value')).toEqual(['160', '160', '2000'])
  })

  it('saves each gyro sensitivity to its own axis', async () => {
    await open(profile.settingsGyro)
    await add(row('Horizontal'))
    await add(row('Absolute Vertical'))
    expect(saved<CtrlGyroAxis>(SectionIndex.GYRO_X).sensitivity.precise).toBe(1050)
    expect(saved<CtrlGyroAxis>(SectionIndex.GYRO_Y).sensitivity.precise).toBe(1050)
    expect(device.writes.map((x) => x.index)).toEqual([SectionIndex.GYRO_X, SectionIndex.GYRO_Y])
  })

  it('moves a relative vertical axis from the page of the horizontal one', async () => {
    profile.gyroY.sensitivity.relative = true
    profile.gyroY.sensitivity.ratio = 200
    await open(profile.gyroX)
    await add(all('.sensrow')[0])
    expect(saved<CtrlGyroAxis>(SectionIndex.GYRO_Y).sensitivity.precise).toBe(2100)
  })

  it('edits the roll axis by itself', async () => {
    profile.gyroY.sensitivity.relative = true
    await open(profile.gyroZ)
    expect(all('.sensrow').length).toBe(1)
    await add(all('.sensrow')[0])
    expect(saved<CtrlGyroAxis>(SectionIndex.GYRO_Z).sensitivity.precise).toBe(1050)
    expect(device.writes.map((x) => x.index)).toEqual([SectionIndex.GYRO_Z])
  })

  it('starts the button modifier from the normal sensitivities', async () => {
    profile.gyroX.sensitivity.sens = 200
    profile.gyroY.sensitivity.precise = 1505
    await open(profile.settingsGyro)
    fixture.componentInstance.toggleModifier(profile.settingsGyro)
    const read = saved<CtrlGyro>(SectionIndex.GYRO_SETTINGS)
    expect(read.modifierEnabled).toBeTrue()
    expect([read.modifierX.sens, read.modifierY.precise]).toEqual([200, 1505])
  })

  it('edits the button modifier without changing the normal sensitivities', async () => {
    profile.settingsGyro.modifierEnabled = true
    await open(profile.settingsGyro)
    await add(row('Horizontal', 1))
    await add(row('Absolute Vertical', 1))
    const read = saved<CtrlGyro>(SectionIndex.GYRO_SETTINGS)
    expect([read.modifierX.precise, read.modifierY.precise]).toEqual([1050, 1050])
    expect(profile.gyroX.sensitivity.precise).toBe(1000)
    expect(device.writes.every((x) => x.index == SectionIndex.GYRO_SETTINGS)).toBeTrue()
  })

  it('saves the engage and modifier buttons apart', async () => {
    profile.settingsGyro.mode = GyroMode.TOUCH_ON
    profile.settingsGyro.modifierEnabled = true
    await open(profile.settingsGyro)
    const [, engage, modifier] = Array.from(page.querySelectorAll('select'))
    expect(engage.options.length).toBe(22)
    expect(modifier.options.length).toBe(22)
    await choose(engage, 'L1')
    await choose(modifier, 'R4')
    const read = saved<CtrlGyro>(SectionIndex.GYRO_SETTINGS)
    expect([read.engage, read.modifierButton]).toEqual([PinV1.L1, PinV1.R4])
  })

  it('offers the old touch pin only where it is in use', async () => {
    profile.settingsGyro.mode = GyroMode.TOUCH_ON
    profile.settingsGyro.engage = PinV1.TOUCH_IN_RC
    profile.settingsGyro.modifierEnabled = true
    await open(profile.settingsGyro)
    const [, engage, modifier] = Array.from(page.querySelectorAll('select'))
    expect(engage.selectedOptions[0].text).toBe('Hexagon surface (rc)')
    expect(modifier.options.length).toBe(22)
  })

  it('keeps the unit of the stick sensitivity on both sticks', async () => {
    for (const stick of [profile.settingsLStick, profile.settingsRStick]) stick.mode = ThumbstickMode.DIR4
    spyOn(profile, 'thumbstickHasAxis').and.returnValue(true)
    await open(profile.settingsLStick)
    all('.tab')[1].click()  // Response.
    await settle()
    row('Pixels per second').click()
    await settle()
    const before = profile.settingsLStick.sens_mouse
    await add(row('Pixels per second'))
    expect(saved<CtrlThumbstick>(SectionIndex.LSTICK_SETTINGS).sens_mouse).toBe(before + 1)
    await open(profile.gyroX)
    await open(profile.settingsRStick)
    expect(row('Pixels per second').classList).toContain('active')
  })
})
