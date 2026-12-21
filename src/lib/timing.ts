// SPDX-License-Identifier: GPL-2.0-only

// Button timing of a profile, in milliseconds. Zero in the profile means the
// default (the same numbers as CFG_DOUBLE_PRESS_TIME, CFG_HOLD_TIME and
// CFG_HOLD_LONG_TIME in the firmware).
export const TIME_DOUBLE_DEFAULT = 160
export const TIME_HOLD_DEFAULT = 160
export const TIME_HOLD_LONG_DEFAULT = 2000

export const TIME_DOUBLE_MIN = 50
export const TIME_DOUBLE_MAX = 1000
export const TIME_HOLD_MIN = 50
export const TIME_HOLD_MAX = 2000
export const TIME_HOLD_LONG_MIN = 500
export const TIME_HOLD_LONG_MAX = 10000
