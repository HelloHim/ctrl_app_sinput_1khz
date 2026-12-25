// SPDX-License-Identifier: GPL-2.0-only

import { Component, Input, Output, EventEmitter } from '@angular/core'
import { CommonModule } from '@angular/common'
import { InputNumberComponent } from 'components/input_number/input_number'
import { CtrlThumbstick } from 'lib/ctrl'
import {
  degreesFromPixels, pixelsFromDegrees, STICK_DEGREES_MIN, STICK_DEGREES_MAX,
} from 'lib/sensitivity'

export type StickEdit = 'degrees' | 'pixels'

// The thumbstick mouse sensitivity is stored in hundreds of pixels per second
// (as always). It is shown and edited as degrees per second too, worked out
// with the dots per 360 of the active preset. One of the two is edited and the
// other follows it.
@Component({
  selector: 'app-stick-sensitivity',
  standalone: true,
  imports: [
    CommonModule,
    InputNumberComponent,
  ],
  templateUrl: './stick_sensitivity.html',
  styleUrls: ['./stick_sensitivity.sass']
})
export class StickSensitivityComponent {
  @Input() thumbstick!: CtrlThumbstick
  @Input() mouseCounts = 0  // Dots per 360.
  @Input() edit: StickEdit = 'degrees'
  @Output() editChange = new EventEmitter<StickEdit>()
  @Input() save: () => Promise<void> = async () => {}

  // Pixels per second while a button is held.
  live: number | null = null

  // Template aliases.
  STICK_DEGREES_MIN = STICK_DEGREES_MIN
  STICK_DEGREES_MAX = STICK_DEGREES_MAX

  // Degrees per second in tens, the unit of the number input.
  getDegreesRaw() {
    return degreesFromPixels(this.thumbstick.sens_mouse * 100, this.mouseCounts) / 10
  }

  // Pixels per second, being edited or not.
  getPixelsShown() {
    return this.live ?? this.thumbstick.sens_mouse * 100
  }

  getDegreesShown() {
    return Math.round(this.getPixelsShown() * 360 / this.mouseCounts)
  }

  // Pixels per second (a multiple of 100) of a number of tens of degrees.
  pixelsFromRaw(raw: number) {
    return Math.max(1, Math.round(pixelsFromDegrees(raw * 10, this.mouseCounts) / 100)) * 100
  }

  // Limits of the pixels, in hundreds, so they match the limits of the degrees.
  getPixelsBounds() {
    const current = this.thumbstick.sens_mouse
    const min = this.pixelsFromRaw(STICK_DEGREES_MIN / 10) / 100
    const max = Math.min(this.pixelsFromRaw(STICK_DEGREES_MAX / 10) / 100, 65535)
    return { min: Math.min(min, current) * 100, max: Math.max(max, current) * 100 }
  }

  setDegreesLive(raw: number) {
    this.live = this.pixelsFromRaw(raw)
  }

  setPixelsLive(raw: number) {
    this.live = Math.round(raw) * 100
  }

  setDegrees(raw: number) {
    this.setPixels(this.pixelsFromRaw(raw) / 100)
  }

  setPixels(raw: number) {
    this.thumbstick.sens_mouse = Math.round(raw)
    this.live = null
    this.save()
  }

  selectEdit(edit: StickEdit) {
    this.live = null
    this.edit = edit
    this.editChange.emit(edit)
  }
}
