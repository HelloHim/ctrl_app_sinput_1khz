// SPDX-License-Identifier: GPL-2.0-only

// Stand-in for the USB connection, to test the real Device class. Messages to
// the controller go to `onMessage`, and `answer` sends one to the app.

export class FakeUsb {
  productName = 'Alpakka'
  serialNumber = 'v1'
  onMessage = (message: number[]) => {}
  private queue: Uint8Array[] = []
  private waiting?: (result: {data: DataView}) => void

  async open() {}
  async selectConfiguration() {}
  async claimInterface() {}

  async transferOut(_address: number, data: Uint8Array) {
    // The controller answers a bit later.
    setTimeout(() => this.onMessage(Array.from(data)), 1)
  }

  transferIn() {
    return new Promise<{data: DataView}>((resolve) => {
      this.waiting = resolve
      this.flush()
    })
  }

  answer(message: number[]) {
    const data = new Uint8Array(64)
    data.set(message)
    this.queue.push(data)
    this.flush()
  }

  private flush() {
    if (!this.waiting || !this.queue.length) return
    const resolve = this.waiting
    this.waiting = undefined
    resolve({data: new DataView(this.queue.shift()!.buffer)})
  }
}
