// SPDX-License-Identifier: GPL-2.0-only
// Copyright (C) 2023, Input Labs Oy.

import { Component, Input, Output, EventEmitter } from '@angular/core'
import { CommonModule } from '@angular/common'

const HOLD_DELAY = 500
const REPEAT_INTERVAL = 50

enum Direction {
  UP,
  DOWN,
}

@Component({
  selector: 'app-input-number',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './input_number.html',
  styleUrls: ['./input_number.sass']
})
export class InputNumberComponent {
  @Input() value: number = 0
  @Output() update = new EventEmitter<number>()
  // Emits on every step, also while a button is held, before it is saved.
  @Output() live = new EventEmitter<number>()
  @Input() unit: string = ''
  @Input() min: number = 0
  @Input() max: number = 100
  @Input() step: number = 1
  @Input() decimals: number = 0
  @Input() factor: number = 1
  @Input() offset: number = 0
  // Holding a button goes faster the longer it is held, for wide ranges.
  @Input() accelerate: boolean = false
  // Show up to this many decimals, but at least minDecimals (zeros past that
  // are dropped).
  @Input() minDecimals: number = -1
  // If the value is not a multiple of this (in stored units), a step goes to
  // the next multiple in its direction instead, so the values always land on
  // the same grid (the step) and never on odd numbers.
  @Input() snapStep: number = 0
  @Input() disabled: boolean = false
  @Input() disabledMessage: string = ''
  clickTime: number = 0
  repeatStart: number = 0
  timeout: any
  interval: any
  Direction = Direction

  minmax(value: number) {
    const min = (this.min / this.factor) - this.offset
    const max = (this.max / this.factor) - this.offset
    return Math.min(Math.max(value, min), max)
  }

  getMin = () => (this.min / this.factor) - this.offset
  getMax = () => (this.max / this.factor) - this.offset
  canDecrease = () => this.value > this.getMin() + 1e-9
  canIncrease = () => this.value < this.getMax() - 1e-9

  display() {
    let text = ((this.value * this.factor) + this.offset).toFixed(this.decimals)
    if (this.minDecimals >= 0) {
      const dot = text.indexOf('.')
      while (text.endsWith('0') && text.length - dot - 1 > this.minDecimals) text = text.slice(0, -1)
    }
    return text
  }

  snapped(direction: number) {
    if (!this.snapStep) return null
    const value = Math.round(this.value)
    if (value % this.snapStep == 0) return null
    const units = value / this.snapStep
    return (direction > 0 ? Math.ceil(units) : Math.floor(units)) * this.snapStep
  }

  decrease(multiplier = 1) {
    if (!this.canDecrease()) return
    const snap = this.snapped(-1)
    const value = snap ?? (this.value - (this.step * multiplier / this.factor))
    this.value = this.minmax(value)
    this.live.emit(this.value)
  }

  increase(multiplier = 1) {
    if (!this.canIncrease()) return
    const snap = this.snapped(1)
    const value = snap ?? (this.value + (this.step * multiplier / this.factor))
    this.value = this.minmax(value)
    this.live.emit(this.value)
  }

  getMultiplier() {
    if (!this.accelerate) return 1
    const held = Date.now() - this.repeatStart
    if (held > 4000) return 50
    if (held > 2500) return 20
    if (held > 1000) return 5
    return 1
  }

  save() {
    this.update.emit(this.value)
  }

  press(dir: Direction) {
    this.clickTime = Date.now()
    this.timeout = setTimeout(() => {
      this.repeatStart = Date.now()
      this.interval = setInterval(() => {
        if (dir == Direction.DOWN) this.decrease(this.getMultiplier())
        if (dir == Direction.UP) this.increase(this.getMultiplier())
      }, REPEAT_INTERVAL)
    }, HOLD_DELAY)
  }

  release(dir: Direction) {
    const delta = Date.now() - this.clickTime
    if (delta < HOLD_DELAY) {
      if (dir == Direction.DOWN) this.decrease()
      if (dir == Direction.UP) this.increase()
    }
    clearTimeout(this.timeout)
    clearInterval(this.interval)
    this.save()
  }
}
