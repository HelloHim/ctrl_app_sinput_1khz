// SPDX-License-Identifier: GPL-2.0-only

// Mouse counts that the gyro sends for a full 360 degree turn of the
// controller, at a sensitivity multiplier of 1.0 (800 DPI). It comes from the
// firmware gyro code: 360 x (2^-9 x 1.45) x 250 / 0.0175.
export const COUNTS_PER_360_AT_800_DPI = 14564.732142857143
export const DPI_AT_MULTIPLIER_ONE = 800

// The "DPI" shown for a number of counts per 360 degrees (with decimals, as
// it is just the equivalent).
export function countsToDpi(counts: number) {
  return counts * DPI_AT_MULTIPLIER_ONE / COUNTS_PER_360_AT_800_DPI
}

// The old way the firmware sends a preset: the multiplier times 10, one byte
// (so a step is 80 DPI). The official app only understands this.
export function countsToCoarse(counts: number) {
  const coarse = Math.round(counts / COUNTS_PER_360_AT_800_DPI * 10)
  return Math.min(255, Math.max(0, coarse))
}

// The page steps by 100, so a value that is not a multiple of 100 (such as
// the 800, 1200 and 1600 DPI defaults, 14,565, 21,847 and 29,129) could never
// be reached by the buttons. Values shown are rounded to the nearest 100.
export const COUNTS_STEP = 100

export function roundCounts(counts: number) {
  return Math.max(COUNTS_STEP, Math.round(counts / COUNTS_STEP) * COUNTS_STEP)
}

export function coarseToCounts(coarse: number) {
  return roundCounts(coarse / 10 * COUNTS_PER_360_AT_800_DPI)
}

// Gyro axis sensitivity (RWS) and the vertical axis tuned relative to the
// horizontal one. Three units, all whole numbers:
// - sens of an axis, in percent (200 is 2.00).
// - precise sens of the vertical axis, in thousandths (2000 is 2.000).
// - ratio of vertical to horizontal, in percent (50 is 0.50).
// precise = horizontal * ratio / 10. Both of the vertical ones must stay in
// range, so the range of each depends on the other values.
export const SENS_MIN = 10
export const SENS_MAX = 1600
export const PRECISE_MIN = 100
export const PRECISE_MAX = 16000
export const RATIO_MIN = 5
export const RATIO_MAX = 1600

// The sensitivity of a gyro axis, or of the button modifier.
export class Sensitivity {
  constructor(
    public sens = 100,
    public sensFine = 0,  // Tenths of a percent on top of sens (0 to 9).
    public relative = false,  // Vertical one tuned relative to the horizontal.
    public ratio = 0,  // That ratio, in percent.
  ) {}

  // In thousandths (percent times ten, plus the fine part).
  get precise() {
    return (this.sens || 100) * 10 + this.sensFine
  }

  set precise(value: number) {
    this.sens = Math.floor(value / 10)
    this.sensFine = value % 10
  }
}

export interface Bounds { min: number, max: number }

// Widens the bounds to include the current value, so a value that is already
// outside (old data) is not moved by the buttons.
function including(bounds: Bounds, value: number): Bounds {
  return { min: Math.min(bounds.min, value), max: Math.max(bounds.max, value) }
}

export function preciseFromRatio(horizontal: number, ratio: number) {
  const precise = Math.round(horizontal * ratio / 10)
  return Math.min(Math.max(precise, PRECISE_MIN), PRECISE_MAX)
}

export function ratioFromPrecise(horizontal: number, precise: number) {
  return Math.round(precise * 10 / horizontal)
}

export function preciseBounds(horizontal: number, current: number): Bounds {
  return including({
    min: Math.max(PRECISE_MIN, Math.ceil(horizontal * RATIO_MIN / 10)),
    max: Math.min(PRECISE_MAX, Math.floor(horizontal * RATIO_MAX / 10)),
  }, current)
}

export function ratioBounds(horizontal: number, current: number): Bounds {
  return including({
    min: Math.max(RATIO_MIN, Math.ceil(PRECISE_MIN * 10 / horizontal)),
    max: Math.min(RATIO_MAX, Math.floor(PRECISE_MAX * 10 / horizontal)),
  }, current)
}

// Range of the horizontal sensitivity so that the vertical one stays in
// range, for the vertical one kept as a ratio or as its own value.
export function horizontalBoundsRelative(ratio: number, current: number): Bounds {
  return including({
    min: Math.max(SENS_MIN, Math.ceil(PRECISE_MIN * 10 / ratio)),
    max: Math.min(SENS_MAX, Math.floor(PRECISE_MAX * 10 / ratio)),
  }, current)
}

export function horizontalBoundsAbsolute(precise: number, current: number): Bounds {
  return including({
    min: Math.max(SENS_MIN, Math.ceil(precise / 160)),
    max: Math.min(SENS_MAX, Math.floor(precise * 2)),
  }, current)
}

// Two decimals, or three when needed.
export function formatPrecise(precise: number) {
  let text = (precise / 1000).toFixed(3)
  if (text.endsWith('0')) text = text.slice(0, -1)
  return text
}

export function formatRatio(ratio: number) {
  return (ratio / 100).toFixed(2)
}

// Counts per 360 degrees of a mouse sensitivity preset, from the values of the
// firmware: the coarse byte of each preset first (value x 10), and from index 5
// the fine value of each preset (counts / 10, 16 bit). The firmware that does
// not know the fine value leaves it at zero.
export function countsFromConfigValues(values: number[], index: number) {
  const fine = ((values[5 + index * 2] || 0) << 8) | (values[6 + index * 2] || 0)
  if (fine > 0) return roundCounts(fine * 10)
  return coarseToCounts(values[index] || 0)
}

// Thumbstick mouse sensitivity in degrees per second, which the firmware turns
// into pixels per second with the dots per 360 of the active preset.
export const STICK_DEGREES_MIN = 10
export const STICK_DEGREES_MAX = 6400

export function pixelsFromDegrees(degrees: number, counts: number) {
  return Math.round(degrees * counts / 360)
}

export function degreesFromPixels(pixels: number, counts: number) {
  const degrees = Math.round(pixels * 360 / counts / 10) * 10
  return Math.min(Math.max(degrees, STICK_DEGREES_MIN), STICK_DEGREES_MAX)
}
