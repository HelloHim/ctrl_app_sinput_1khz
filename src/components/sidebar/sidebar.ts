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
      const date = new Date()
      const pad = (n: number) => String(n).padStart(2, '0')
      const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
      const blob = new Blob([makeZip(files, date)], {type: 'application/zip'})
      const a = document.createElement('a')
      document.body.appendChild(a)
      a.href = URL.createObjectURL(blob)
      a.download = `alpakka-profiles-${stamp}.zip`
      a.click()
      URL.revokeObjectURL(a.href)
      a.remove()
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
}
