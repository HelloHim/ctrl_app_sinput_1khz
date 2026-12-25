// SPDX-License-Identifier: GPL-2.0-only

// Button timing of a profile, in milliseconds. Zero in the profile means the
// default (the same numbers as CFG_DOUBLE_PRESS_TIME, CFG_HOLD_TIME and
// CFG_HOLD_LONG_TIME in the firmware).
export type TimingField = 'timeDouble' | 'timeHold' | 'timeHoldLong'

export interface Timing {
  field: TimingField  // In the profile name section.
  label: string
  default: number
  min: number
  max: number
  step: number
}

export const TIMINGS: Timing[] = [
  { field: 'timeDouble', label: 'Double press', default: 160, min: 50, max: 1000, step: 5 },
  { field: 'timeHold', label: 'Long press', default: 160, min: 50, max: 2000, step: 5 },
  { field: 'timeHoldLong', label: 'Very long press', default: 2000, min: 500, max: 10000, step: 50 },
]
