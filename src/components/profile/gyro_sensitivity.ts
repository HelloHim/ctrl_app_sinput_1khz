// SPDX-License-Identifier: GPL-2.0-only

import { Component, Input, SimpleChanges } from '@angular/core'
import { CommonModule } from '@angular/common'
import { InputNumberComponent } from 'components/input_number/input_number'
import {
  Bounds, Sensitivity, SENS_MIN, SENS_MAX, RATIO_MIN, RATIO_MAX, preciseFromRatio, ratioFromPrecise,
  preciseBounds, ratioBounds, horizontalBoundsRelative, horizontalBoundsAbsolute,
  formatPrecise, formatRatio,
} from 'lib/sensitivity'

// Edits a horizontal sensitivity (RWS) and the vertical one that goes with it.
// They limit each other, so both are needed even if only one is shown.
@Component({
  selector: 'app-gyro-sensitivity',
  standalone: true,
  imports: [
    CommonModule,
    InputNumberComponent,
  ],
  templateUrl: './gyro_sensitivity.html',
  styleUrls: ['./gyro_sensitivity.sass']
})
export class GyroSensitivityComponent {
  @Input() horizontal = new Sensitivity()
  @Input() vertical?: Sensitivity  // The roll axis has none.
  @Input() show: 'both' | 'horizontal' | 'vertical' = 'both'
  @Input() save: (changed: Sensitivity) => Promise<void> = async () => {}

  // The vertical sensitivity is tuned either as its own value (absolute) or as
  // a ratio of the horizontal one. The value is always stored, and so is which
  // of the two is being edited, and the ratio. The one not being edited follows
  // live (this is the vertical value in thousandths while a button is held).
  live: number | null = null

  ngOnChanges(changes: SimpleChanges) {
    if (changes['vertical']) this.live = null
  }

  getHorizontal = () => this.horizontal.sens || 100

  // It is stored in percent, so round away float noise. This also moves the
  // vertical one when that is tuned relative to it.
  async setHorizontal(value: number) {
    const { horizontal, vertical } = this
    horizontal.sens = Math.round(value)
    horizontal.sensFine = 0
    await this.save(horizontal)
    if (vertical?.relative) {
      vertical.precise = preciseFromRatio(horizontal.sens, vertical.ratio)
      await this.save(vertical)
    }
  }

  // Bounds in display units (what the number shows).
  getHorizontalBounds() {
    const { horizontal, vertical } = this
    let bounds: Bounds = { min: SENS_MIN, max: SENS_MAX }
    if (vertical) {
      bounds = vertical.relative
        ? horizontalBoundsRelative(vertical.ratio, horizontal.sens)
        : horizontalBoundsAbsolute(vertical.precise, horizontal.sens)
    }
    return { min: bounds.min / 100, max: bounds.max / 100 }
  }

  getPreciseBounds(vertical: Sensitivity) {
    const bounds = preciseBounds(this.getHorizontal(), vertical.precise)
    return { min: bounds.min / 1000, max: bounds.max / 1000 }
  }

  getRatioBounds(vertical: Sensitivity) {
    const bounds = ratioBounds(this.getHorizontal(), this.getRatio(vertical))
    return { min: bounds.min / 100, max: bounds.max / 100 }
  }

  // The stored ratio, or the one worked out from the value when absolute.
  getRatio(vertical: Sensitivity) {
    if (vertical.relative && vertical.ratio) return vertical.ratio
    return ratioFromPrecise(this.getHorizontal(), vertical.precise)
  }

  getPreciseShown = (vertical: Sensitivity) => formatPrecise(this.live ?? vertical.precise)

  getRatioShown = (vertical: Sensitivity) => formatRatio(
    this.live == null ? this.getRatio(vertical) : ratioFromPrecise(this.getHorizontal(), this.live)
  )

  setPreciseLive(value: number) {
    this.live = Math.round(value)
  }

  setRatioLive(value: number) {
    this.live = preciseFromRatio(this.getHorizontal(), Math.round(value))
  }

  setPrecise(vertical: Sensitivity, value: number) {
    vertical.precise = Math.round(value)
    this.live = null
    this.save(vertical)
  }

  setRatio(vertical: Sensitivity, value: number) {
    vertical.ratio = Math.round(value)
    vertical.precise = preciseFromRatio(this.getHorizontal(), vertical.ratio)
    this.live = null
    this.save(vertical)
  }

  selectRelative(vertical: Sensitivity, relative: boolean) {
    this.live = null
    if (vertical.relative == relative) return
    // Work the ratio out from the value before switching: once relative is
    // set, getRatio returns the stored ratio, which is from an earlier time.
    if (relative) vertical.ratio = Math.min(Math.max(this.getRatio(vertical), RATIO_MIN), RATIO_MAX)
    vertical.relative = relative
    this.save(vertical)
  }
}
