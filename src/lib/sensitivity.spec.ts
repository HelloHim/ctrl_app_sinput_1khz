// SPDX-License-Identifier: GPL-2.0-only

import { CtrlGyro, CtrlGyroAxis, SectionIndex } from 'lib/ctrl'
import {
  coarseToCounts, countsFromConfigValues, countsToCoarse, countsToDpi, degreesFromPixels,
  formatPrecise, formatRatio, horizontalBoundsAbsolute, horizontalBoundsRelative,
  pixelsFromDegrees, preciseBounds, preciseFromRatio, ratioBounds, ratioFromPrecise, roundCounts,
  COUNTS_PER_360_AT_800_DPI, PRECISE_MAX, PRECISE_MIN, RATIO_MAX, RATIO_MIN, SENS_MAX, SENS_MIN,
} from 'lib/sensitivity'
import { FakeDevice } from 'testing/fake_device'

const HORIZONTALS = [SENS_MIN, 33, 100, 105, 250, 999, SENS_MAX]

describe('Mouse sensitivity', () => {
  it('shows the equivalent DPI', () => {
    expect(countsToDpi(COUNTS_PER_360_AT_800_DPI)).toBeCloseTo(800)
    expect(countsToDpi(COUNTS_PER_360_AT_800_DPI * 2)).toBeCloseTo(1600)
  })

  it('rounds counts to steps of 100, never to zero', () => {
    expect(roundCounts(14565)).toBe(14600)
    expect(roundCounts(14549)).toBe(14500)
    expect(roundCounts(0)).toBe(100)
  })

  it('converts to and from the coarse byte', () => {
    expect(coarseToCounts(10)).toBe(14600)
    expect(coarseToCounts(15)).toBe(21800)
    for (const coarse of [1, 10, 15, 20, 50]) {
      expect(countsToCoarse(coarseToCounts(coarse))).toBe(coarse)
    }
  })

  it('keeps the coarse value in one byte', () => {
    expect(countsToCoarse(10_000_000)).toBe(255)
    expect(countsToCoarse(-100)).toBe(0)
  })

  it('reads the fine value of each preset', () => {
    const fine = [100, 14600, 72800].flatMap((x) => [(x / 10) >> 8, (x / 10) & 0xFF])
    const values = [0, 10, 50, 0, 0, ...fine]
    expect([0, 1, 2].map((i) => countsFromConfigValues(values, i))).toEqual([100, 14600, 72800])
  })

  it('uses the coarse value when the firmware sends no fine one', () => {
    expect(countsFromConfigValues([10, 15, 20, 0, 0, 0, 0, 0, 0, 0, 0], 1)).toBe(21800)
    expect(countsFromConfigValues([10, 15, 20], 2)).toBe(29100)
  })
})

describe('Gyro sensitivity', () => {
  it('converts between ratio and vertical value', () => {
    expect(preciseFromRatio(200, 50)).toBe(1000)
    expect(ratioFromPrecise(200, 1000)).toBe(50)
  })

  it('keeps the vertical value in range', () => {
    expect(preciseFromRatio(SENS_MIN, RATIO_MIN)).toBe(PRECISE_MIN)
    expect(preciseFromRatio(SENS_MAX, RATIO_MAX)).toBe(PRECISE_MAX)
  })

  it('gives ratio bounds that keep the vertical value in range', () => {
    for (const horizontal of HORIZONTALS) {
      const { min, max } = ratioBounds(horizontal, 100)
      expect(min).toBeGreaterThanOrEqual(RATIO_MIN)
      expect(max).toBeLessThanOrEqual(RATIO_MAX)
      expect(horizontal * min / 10).toBeGreaterThanOrEqual(PRECISE_MIN)
      expect(horizontal * max / 10).toBeLessThanOrEqual(PRECISE_MAX)
    }
  })

  it('gives vertical bounds that keep the ratio in range', () => {
    for (const horizontal of HORIZONTALS) {
      const { min, max } = preciseBounds(horizontal, horizontal * 10)
      expect(ratioFromPrecise(horizontal, min)).toBeGreaterThanOrEqual(RATIO_MIN)
      expect(ratioFromPrecise(horizontal, max)).toBeLessThanOrEqual(RATIO_MAX)
    }
  })

  it('gives horizontal bounds that keep the vertical value or ratio in range', () => {
    for (const ratio of [RATIO_MIN, 50, 100, 333, RATIO_MAX]) {
      const { min, max } = horizontalBoundsRelative(ratio, 1000 * 100 / ratio)
      expect(min * ratio / 10).toBeGreaterThanOrEqual(PRECISE_MIN)
      expect(max * ratio / 10).toBeLessThanOrEqual(PRECISE_MAX)
    }
    for (const precise of [PRECISE_MIN, 1000, 2005, PRECISE_MAX]) {
      const { min, max } = horizontalBoundsAbsolute(precise, Math.min(precise / 10, SENS_MAX))
      expect(precise * 10 / min).toBeLessThanOrEqual(RATIO_MAX)
      expect(precise * 10 / max).toBeGreaterThanOrEqual(RATIO_MIN)
    }
  })

  it('widens the bounds for a value already outside them', () => {
    expect(ratioBounds(100, 2000).max).toBe(2000)
    expect(preciseBounds(100, 20).min).toBe(20)
    expect(horizontalBoundsAbsolute(1000, 5).min).toBe(5)
  })

  it('shows two decimals, or three when needed', () => {
    expect(formatPrecise(2000)).toBe('2.00')
    expect(formatPrecise(1050)).toBe('1.05')
    expect(formatPrecise(1055)).toBe('1.055')
    expect(formatRatio(50)).toBe('0.50')
  })
})

describe('Stick sensitivity', () => {
  it('converts between degrees and pixels per second', () => {
    expect(pixelsFromDegrees(1080, 14600)).toBe(43800)
    for (const degrees of [10, 1080, 6400]) {
      expect(degreesFromPixels(pixelsFromDegrees(degrees, 14600), 14600)).toBe(degrees)
    }
  })

  it('keeps the degrees in range', () => {
    expect(degreesFromPixels(0, 14600)).toBe(10)
    expect(degreesFromPixels(10_000_000, 14600)).toBe(6400)
  })
})

describe('Sensitivity saved on the controller', () => {
  const saveAndRead = async <T extends CtrlGyroAxis | CtrlGyro>(section: T) => {
    const device = new FakeDevice()
    await device.trySetSection(1, section)
    return device.read<T>(1, section.sectionIndex)
  }

  it('keeps the values of an axis', async () => {
    const axis = CtrlGyroAxis.default()
    axis.sectionIndex = SectionIndex.GYRO_Y
    axis.labels = ['', '']
    axis.sensitivity.precise = 15995
    axis.sensitivity.relative = true
    axis.sensitivity.ratio = RATIO_MAX
    const read = (await saveAndRead(axis)).sensitivity
    expect([read.sens, read.sensFine, read.precise]).toEqual([1599, 5, 15995])
    expect([read.relative, read.ratio]).toEqual([true, RATIO_MAX])
  })

  it('reads an axis that was never set as 1.00', () => {
    expect(new FakeDevice().read<CtrlGyroAxis>(1, SectionIndex.GYRO_X).sensitivity.precise).toBe(1000)
  })

  it('keeps the values of the button modifier', async () => {
    const gyro = new CtrlGyro(1, SectionIndex.GYRO_SETTINGS, 1, 0)
    gyro.modifierEnabled = true
    gyro.modifierButton = 7
    gyro.modifierX.sens = 300
    gyro.modifierY.precise = 1505
    gyro.modifierY.relative = true
    gyro.modifierY.ratio = 500
    const read = await saveAndRead(gyro)
    expect([read.modifierEnabled, read.modifierButton]).toEqual([true, 7])
    expect([read.modifierX.sens, read.modifierY.precise]).toEqual([300, 1505])
    expect([read.modifierY.relative, read.modifierY.ratio]).toEqual([true, 500])
  })
})
