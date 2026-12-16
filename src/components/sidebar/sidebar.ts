// SPDX-License-Identifier: GPL-2.0-only
// Copyright (C) 2023, Input Labs Oy.

import { Component } from '@angular/core'
import { CommonModule } from '@angular/common'
import { RouterLink, RouterLinkActive, Router, NavigationEnd} from '@angular/router'
import { LedComponent, LED, getProfileLed } from 'components/led/led'
import { WebusbService } from 'services/webusb'
import { VERSION, COMMIT } from 'lib/version'
import { makeZip } from 'lib/zip'

@Component({
  selector: 'app-sidebar',
  templateUrl: './sidebar.html',
  styleUrls: ['./sidebar.sass'],
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    RouterLinkActive,
    LedComponent,
  ]
})
export class SidebarComponent {
  route: string = ''
  ledColorOff = '#555'
  // Template aliases.
  LED = LED
  VERSION = VERSION.split('/').pop()  // If version is a branch name from git, keep only the tail.
  COMMIT = COMMIT.slice(0, 12)  // Keep only the first 12 hash characters.
  getProfileLed = getProfileLed
  // Export all profiles.
  exportIndexes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
  exportSelected: boolean[] = []
  exportBusy = false
  exportDone = 0
  exportTotal = 0
  exportMessage = ''  // Result shown in the corner after the export.
  exportFailed = false
  exportTimer: any
  // Reorder profiles.
  reorderList: number[] = []  // Profile that goes in each slot, slot 1 first.
  reorderDragFrom = -1
  reorderDragOver = -1
  reorderBusy = false
  reorderStep = 0
  reorderStepName = ''
  reorderSteps = ['Reading', 'Writing', 'Checking']
  reorderDone = 0
  reorderTotal = 0
  reorderDetail = ''
  reorderError = ''
  reorderWriting = false
  reorderBeforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault() }

  constructor(
    private router: Router,
    public webusb: WebusbService,
  ) {
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.route = event.urlAfterRedirects
      }
    })
  }

  isSettings() {
    return this.route == '/' || this.route.startsWith('/settings')
  }

  isProfiles() {
    return this.route.startsWith('/profiles')
  }

  isHelp() {
    return this.route.startsWith('/help')
  }

  getProfileName(index: number) {
    if (!this.webusb.isController()) return ''
    let profiles = this.webusb.getProfiles()
    if (!profiles) return ''
    return profiles.getProfile(index).meta.name
  }

  getExportDialog() {
    return document.getElementById('dialog-export-all') as HTMLDialogElement
  }

  openExport() {
    // Everything ticked by default.
    this.exportSelected = []
    for (const index of this.exportIndexes) this.exportSelected[index] = true
    this.getExportDialog().showModal()
  }

  closeExport() {
    this.getExportDialog().close()
  }

  exportCount() {
    return this.exportIndexes.filter(i => this.exportSelected[i]).length
  }

  exportSetAll(value: boolean) {
    for (const index of this.exportIndexes) this.exportSelected[index] = value
  }

  exportFilename(index: number, name: string, used: Set<string>) {
    const number = String(index).padStart(2, '0')
    const clean = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim() || `Profile ${index}`
    let filename = `${number} - ${clean}.ctrl`
    while (used.has(filename.toLowerCase())) filename = `${number} - ${clean} (${used.size}).ctrl`
    used.add(filename.toLowerCase())
    return filename
  }

  async exportAll() {
    const profiles = this.webusb.getProfiles()
    if (!profiles || this.exportBusy) return
    const indexes = this.exportIndexes.filter(i => this.exportSelected[i])
    if (indexes.length == 0) return
    // The dialog closes and the export goes on in the background, with the
    // progress in the corner, so the app can be used meanwhile.
    this.getExportDialog().close()
    clearTimeout(this.exportTimer)
    this.exportBusy = true
    this.exportMessage = ''
    this.exportFailed = false
    this.exportDone = 0
    this.exportTotal = indexes.length
    try {
      const files = []
      const used = new Set<string>()
      for (const index of indexes) {
        // Only profiles that were never opened need reading from the
        // controller, the rest are already in memory.
        await profiles.ensureProfileLoaded(index)
        const name = profiles.getProfile(index).meta.name
        files.push({
          name: this.exportFilename(index, name, used),
          data: profiles.saveToBlob(index),
        })
        this.exportDone++
      }
      this.downloadZip(files, 'alpakka-profiles')
      this.exportMessage = `Exported ${files.length} profile${files.length == 1 ? '' : 's'}`
    }
    catch (error) {
      console.error('Export all profiles failed', error)
      this.exportMessage = 'Export failed, could not read all profiles'
      this.exportFailed = true
    }
    this.exportBusy = false
    this.exportTimer = setTimeout(() => { this.exportMessage = '' }, this.exportFailed ? 8000 : 4000)
  }

  // Reorder profiles.

  getReorderDialog() {
    return document.getElementById('dialog-reorder') as HTMLDialogElement
  }

  getReorderProgressDialog() {
    return document.getElementById('dialog-reorder-progress') as HTMLDialogElement
  }

  openReorder() {
    this.reorderList = [...this.exportIndexes]
    this.reorderDragFrom = -1
    this.reorderDragOver = -1
    this.getReorderDialog().showModal()
  }

  closeReorder() {
    this.getReorderDialog().close()
  }

  reorderChanged() {
    return this.reorderList.some((profile, i) => profile != this.exportIndexes[i])
  }

  reorderMovedCount() {
    return this.reorderList.filter((profile, i) => profile != i + 1).length
  }

  reorderReset() {
    this.reorderList = [...this.exportIndexes]
  }

  reorderTrack(index: number, profile: number) {
    return profile
  }

  reorderMove(from: number, to: number) {
    if (to < 0 || to >= this.reorderList.length || from == to) return
    const [item] = this.reorderList.splice(from, 1)
    this.reorderList.splice(to, 0, item)
  }

  reorderDragStart(index: number, event: DragEvent) {
    this.reorderDragFrom = index
    event.dataTransfer!.effectAllowed = 'move'
    event.dataTransfer!.setData('text/plain', String(index))
  }

  reorderDragEnter(index: number, event: DragEvent) {
    if (this.reorderDragFrom < 0) return
    event.preventDefault()  // Allows the drop.
    this.reorderDragOver = index
  }

  reorderDrop(index: number, event: DragEvent) {
    event.preventDefault()
    this.reorderMove(this.reorderDragFrom, index)
    this.reorderDragEnd()
  }

  reorderDragEnd() {
    this.reorderDragFrom = -1
    this.reorderDragOver = -1
  }

  reorderSetStep(step: number, name: string, total: number) {
    this.reorderStep = step
    this.reorderStepName = name
    this.reorderDone = 0
    this.reorderTotal = total
    this.reorderDetail = ''
  }

  // Writes the new order to the controller. The screen is blocked meanwhile,
  // because the profiles are being rewritten and anything else done to them
  // at the same time could be lost or end up in the wrong profile.
  async reorderApply() {
    const profiles = this.webusb.getProfiles()
    if (!profiles || this.reorderBusy || !this.reorderChanged()) return
    const order = [...this.reorderList]  // order[k - 1] goes to slot k.
    this.getReorderDialog().close()
    this.reorderBusy = true
    this.reorderError = ''
    this.reorderWriting = false
    this.reorderSetStep(1, 'Reading profiles', this.exportIndexes.length)
    this.getReorderProgressDialog().showModal()
    window.addEventListener('beforeunload', this.reorderBeforeUnload)
    let written: number[] = []
    try {
      // 1. All profiles are needed, to also fix the actions that switch
      // profile in the ones that do not move.
      for (const index of this.exportIndexes) {
        this.reorderDetail = `Profile ${index} of ${this.exportIndexes.length}`
        await profiles.ensureProfileLoaded(index)
        this.reorderDone++
      }
      const remap = profiles.profileSwitchRemap(order)
      const current: Uint8Array[] = []
      const final: Uint8Array[] = []
      order.forEach((oldIndex, i) => {
        const slot = i + 1
        current[slot] = profiles.saveToBlob(slot)
        final[slot] = profiles.saveToBlob(oldIndex, remap)
      })
      // Only the slots whose content changes are written.
      const slots = this.exportIndexes.filter((slot) => {
        const a = current[slot], b = final[slot]
        return a.length != b.length || a.some((value, i) => value != b[i])
      })
      if (slots.length == 0) throw Error('Nothing to write')
      // 2. Write.
      this.reorderSetStep(2, 'Writing to the controller', slots.length)
      this.reorderWriting = true
      written = slots
      for (const slot of slots) {
        this.reorderDetail = `Slot ${slot} (${this.reorderDone + 1} of ${slots.length})`
        await profiles.loadFromBlob(slot, final[slot], false)
        this.reorderDone++
      }
      // 3. Read back what is now on the controller.
      this.reorderSetStep(3, 'Checking the result', slots.length)
      for (const slot of slots) {
        this.reorderDetail = `Slot ${slot} (${this.reorderDone + 1} of ${slots.length})`
        await profiles.fetchProfile(slot, true)
        this.reorderDone++
      }
      this.reorderBusy = false
      window.removeEventListener('beforeunload', this.reorderBeforeUnload)
      this.getReorderProgressDialog().close()
      await this.reloadProfilePage()
      this.showResult(`Profiles reordered (${slots.length} slot${slots.length == 1 ? '' : 's'} written)`, false)
    }
    catch (error) {
      console.error('Reorder profiles failed', error)
      for (const slot of written) profiles.loaded[slot] = false
      this.reorderError = this.reorderWriting
        ? 'Something went wrong while writing, so some profiles may be mixed up. If you saved a backup with Export all profiles, load them back with Load from file.'
        : 'Could not read the profiles from the controller. Nothing was changed.'
      this.reorderBusy = false
      window.removeEventListener('beforeunload', this.reorderBeforeUnload)
    }
  }

  closeReorderProgress() {
    if (this.reorderBusy) return
    this.getReorderProgressDialog().close()
    this.reloadProfilePage()
  }

  // The open profile page may hold sections that are no longer in the
  // profile, so it is opened again from scratch.
  async reloadProfilePage() {
    const url = this.router.url
    await this.router.navigateByUrl('/settings/app')
    await this.router.navigateByUrl(url)
  }

  showResult(message: string, failed: boolean) {
    clearTimeout(this.exportTimer)
    this.exportMessage = message
    this.exportFailed = failed
    this.exportTimer = setTimeout(() => { this.exportMessage = '' }, 4000)
  }

  downloadZip(files: {name: string, data: Uint8Array}[], baseName: string) {
    const date = new Date()
    const pad = (n: number) => String(n).padStart(2, '0')
    const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    const blob = new Blob([makeZip(files, date)], {type: 'application/zip'})
    const a = document.createElement('a')
    document.body.appendChild(a)
    a.href = URL.createObjectURL(blob)
    a.download = `${baseName}-${stamp}.zip`
    a.click()
    URL.revokeObjectURL(a.href)
    a.remove()
  }
}
