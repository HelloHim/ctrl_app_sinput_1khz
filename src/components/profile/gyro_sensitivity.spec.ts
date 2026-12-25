// SPDX-License-Identifier: GPL-2.0-only

import { SimpleChange } from '@angular/core'
import { Sensitivity } from 'lib/sensitivity'
import { GyroSensitivityComponent } from './gyro_sensitivity'

describe('Gyro sensitivity editing', () => {
  let component: GyroSensitivityComponent
  let x: Sensitivity
  let y: Sensitivity
  let saves: Sensitivity[]

  beforeEach(() => {
    component = new GyroSensitivityComponent()
    component.horizontal = x = new Sensitivity()
    component.vertical = y = new Sensitivity()
    saves = []
    component.save = async (changed) => { saves.push(changed) }
  })

  it('leaves the vertical value alone when it is absolute', async () => {
    await component.setHorizontal(200)
    expect(saves).toEqual([x])
    expect([x.sens, y.precise]).toEqual([200, 1000])
    expect(component.getRatioShown(y)).toBe('0.50')
  })

  it('moves the vertical value with the horizontal one when it is relative', async () => {
    component.selectRelative(y, true)
    component.setRatio(y, 50)
    saves = []
    await component.setHorizontal(300)
    expect(saves).toEqual([x, y])
    expect([y.precise, y.ratio]).toEqual([1500, 50])
  })

  it('works out a new ratio when changing to relative', () => {
    y.ratio = 999  // From an earlier time.
    component.setPrecise(y, 2500)
    component.selectRelative(y, true)
    expect([y.ratio, y.precise]).toEqual([250, 2500])
  })

  it('shows the live value while a button is held, without saving it', () => {
    component.setRatioLive(150)
    expect(component.getPreciseShown(y)).toBe('1.50')
    expect(component.getRatioShown(y)).toBe('1.50')
    expect(y.precise).toBe(1000)
    expect(saves).toEqual([])
  })

  it('forgets the live value when the axis changes', () => {
    component.setPreciseLive(1500)
    component.ngOnChanges({save: new SimpleChange(null, null, false)})
    expect(component.getPreciseShown(y)).toBe('1.50')
    component.ngOnChanges({vertical: new SimpleChange(y, y, false)})
    expect(component.getPreciseShown(y)).toBe('1.00')
  })
})
