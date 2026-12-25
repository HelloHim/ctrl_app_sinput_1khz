// SPDX-License-Identifier: GPL-2.0-only

// Runs tasks one at a time, in the order they were added. A task that fails
// does not stop the ones after it.
export class Queue {
  private last: Promise<unknown> = Promise.resolve()

  add<T>(task: () => Promise<T>): Promise<T> {
    const run = this.last.then(task)
    this.last = run.catch(() => {})
    return run
  }
}
