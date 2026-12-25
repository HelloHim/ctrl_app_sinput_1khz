// SPDX-License-Identifier: GPL-2.0-only

import { Router } from '@angular/router'
import { NEVER } from 'rxjs'
import { ActionGroup } from 'lib/actions'
import { CtrlButton, CtrlSectionMeta, SectionIndex } from 'lib/ctrl'
import { Device } from 'lib/device'
import { HID } from 'lib/hid'
import { layerSlot, maskIndexes } from 'lib/layers'
import { Profiles } from 'lib/profiles'
import { WebusbService } from 'services/webusb'
import { FakeDevice } from 'testing/fake_device'
import { readZip } from 'testing/read_zip'
import { SidebarComponent } from './sidebar'

describe('Export all profiles', () => {
  let device: FakeDevice
  let sidebar: SidebarComponent
  let blobs: Blob[]
  let downloads: string[]

  const exported = async () => readZip(new Uint8Array(await blobs[0].arrayBuffer()))

  const addLayerButton = () => {
    const slot = layerSlot(1, 1)
    const actions = [HID.KEY_C, 0, 0].map((x) => new ActionGroup([x, 0, 0, 0]))
    const meta = new CtrlSectionMeta(slot, SectionIndex.META, '', 0, 0, 0, 0)
    meta.layerMask[0] = 1 << SectionIndex.A
    device.write(slot, meta)
    device.write(slot, new CtrlButton(slot, SectionIndex.A, 1, actions, ['', '', '']))
  }

  beforeEach(async () => {
    device = new FakeDevice()
    for (let i = 1; i <= 12; i++) {
      device.write(i, new CtrlSectionMeta(i, SectionIndex.META, `Game ${i}`, 0, 1, 1, 0))
    }
    await device.profiles.fetchProfileNames()
    const router = {events: NEVER} as unknown as Router
    const webusb = {getProfiles: () => device.profiles} as unknown as WebusbService
    sidebar = new SidebarComponent(router, webusb)
    const dialog = {showModal: () => {}, close: () => {}} as HTMLDialogElement
    spyOn(sidebar, 'getExportDialog').and.returnValue(dialog)
    blobs = []
    downloads = []
    spyOn(URL, 'createObjectURL').and.callFake((blob) => {
      blobs.push(blob as Blob)
      return 'blob:test'
    })
    spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function(this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
    sidebar.openExport()
  })

  afterEach(() => clearTimeout(sidebar.exportTimer))

  it('exports every profile by default, in one zip', async () => {
    await sidebar.exportAll()
    const files = await exported()
    expect(files.length).toBe(12)
    expect(files[0].name).toBe('01 - Game 1.ctrl')
    expect(files[11].name).toBe('12 - Game 12.ctrl')
    files.forEach((file, i) => expect(file.data).toEqual(device.profiles.saveToBlob(i + 1)))
    expect(downloads).toEqual([jasmine.stringMatching(/^alpakka-profiles-\d{4}-\d\d-\d\d\.zip$/)])
    expect(sidebar.exportMessage).toBe('Exported 12 profiles')
    expect(sidebar.exportBusy).toBeFalse()
  })

  it('exports only the ticked profiles', async () => {
    sidebar.exportSetAll(false)
    sidebar.exportSelected[3] = true
    await sidebar.exportAll()
    expect((await exported()).map((file) => file.name)).toEqual(['03 - Game 3.ctrl'])
    expect(sidebar.exportMessage).toBe('Exported 1 profile')
  })

  it('does nothing with no profile ticked', async () => {
    sidebar.exportSetAll(false)
    await sidebar.exportAll()
    expect(downloads).toEqual([])
  })

  it('makes names that are valid in Windows', () => {
    expect(sidebar.exportFilename(1, 'A/B: "C"?', new Set())).toBe('01 - AB C.ctrl')
    expect(sidebar.exportFilename(2, ' ', new Set())).toBe('02 - Profile 2.ctrl')
  })

  it('downloads nothing if a profile cannot be read', async () => {
    spyOn(console, 'error')
    device.sectionFails = true
    await sidebar.exportAll()
    expect(downloads).toEqual([])
    expect(sidebar.exportFailed).toBeTrue()
    expect(sidebar.exportBusy).toBeFalse()
  })

  it('includes the layers, so a file loads back complete', async () => {
    addLayerButton()
    await sidebar.exportAll()
    const [file] = await exported()
    const target = new FakeDevice()
    await target.profiles.loadFromBlob(1, file.data, false)
    const {meta} = target.profiles.layers[layerSlot(1, 1)]
    expect(maskIndexes(meta.layerMask)).toEqual([SectionIndex.A])
  })

  // Without the names, the name section of each file has no section number and
  // the file cannot be loaded back.
  it('makes files that load back even if the names were not read before', async () => {
    device.profiles = new Profiles(device as unknown as Device)
    device.sectionFails = true
    await expectAsync(device.profiles.fetchProfileNames()).toBeRejected()
    device.sectionFails = false
    await sidebar.exportAll()
    const [file] = await exported()
    await expectAsync(new FakeDevice().profiles.loadFromBlob(1, file.data, false)).toBeResolved()
  })

  // The profile would be saved without its layers, and nothing would say so.
  it('fails if it cannot tell whether there are layers', async () => {
    addLayerButton()
    spyOn(console, 'warn')
    spyOn(console, 'error')
    device.configFails = true
    await sidebar.exportAll()
    expect(sidebar.exportFailed).toBeTrue()
    expect(downloads).toEqual([])
  })
})

describe('Reorder profiles', () => {
  let device: FakeDevice
  let sidebar: SidebarComponent
  let progress: jasmine.SpyObj<HTMLDialogElement>
  let events: string[]
  let guard: {add: jasmine.Spy, remove: jasmine.Spy}

  beforeEach(async () => {
    device = new FakeDevice()
    for (let i = 1; i <= 12; i++) {
      device.write(i, new CtrlSectionMeta(i, SectionIndex.META, `Game ${i}`, 0, 1, 1, 0))
    }
    await device.profiles.fetchProfileNames()
    events = []
    const router = {
      events: NEVER,
      url: '/profiles/1',
      navigateByUrl: async (url: string) => { events.push(url) },
    } as unknown as Router
    const webusb = {getProfiles: () => device.profiles} as unknown as WebusbService
    sidebar = new SidebarComponent(router, webusb)
    progress = jasmine.createSpyObj('progress', ['showModal', 'close'])
    progress.close.and.callFake(() => { events.push('close') })
    spyOn(sidebar, 'getReorderProgressDialog').and.returnValue(progress)
    spyOn(sidebar, 'getReorderDialog').and.returnValue(jasmine.createSpyObj('dialog', ['showModal', 'close']))
    guard = {add: spyOn(window, 'addEventListener'), remove: spyOn(window, 'removeEventListener')}
    sidebar.reorderList = [2, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
  })

  afterEach(() => clearTimeout(sidebar.exportTimer))

  const expectUnblocked = () => {
    expect(sidebar.reorderBusy).toBeFalse()
    expect(guard.add).toHaveBeenCalledOnceWith('beforeunload', sidebar.reorderBeforeUnload)
    expect(guard.remove).toHaveBeenCalledOnceWith('beforeunload', sidebar.reorderBeforeUnload)
  }

  it('writes the new order, then closes and opens the page again', async () => {
    await sidebar.reorderApply()
    expect(device.read<CtrlSectionMeta>(1, SectionIndex.META).name).toBe('Game 2')
    expect(device.read<CtrlSectionMeta>(2, SectionIndex.META).name).toBe('Game 1')
    expect(events).toEqual(['close', '/settings/app', '/profiles/1'])
    expect(sidebar.exportMessage).toBe('Profiles reordered (2 slots written)')
    expectUnblocked()
  })

  it('keeps the error on screen if the profiles cannot be read', async () => {
    spyOn(console, 'error')
    device.sectionFails = true
    await sidebar.reorderApply()
    expect(sidebar.reorderError).toContain('Nothing was changed')
    expect(events).toEqual([])
    expectUnblocked()
  })

  it('keeps the error on screen if writing fails, and reads those again later', async () => {
    spyOn(console, 'error')
    spyOn(device, 'trySetSection').and.rejectWith(Error('Timeout'))
    await sidebar.reorderApply()
    expect(sidebar.reorderError).toContain('went wrong while writing')
    expect([device.profiles.loaded[1], device.profiles.loaded[2]]).toEqual([false, false])
    expect(events).toEqual([])
    expectUnblocked()
  })
})
