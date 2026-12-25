// SPDX-License-Identifier: GPL-2.0-only

import { delay } from 'lib/delay'
import { Queue } from 'lib/queue'

describe('Queue', () => {
  it('runs one task at a time, in order', async () => {
    const queue = new Queue()
    const steps: string[] = []
    const task = (name: string, ms: number) => async () => {
      steps.push(name + ' start')
      await delay(ms)
      steps.push(name + ' end')
      return name
    }
    expect(await Promise.all([queue.add(task('a', 20)), queue.add(task('b', 1))])).toEqual(['a', 'b'])
    expect(steps).toEqual(['a start', 'a end', 'b start', 'b end'])
  })

  it('carries on after a task that fails', async () => {
    const queue = new Queue()
    const failed = queue.add(async () => { throw Error('no') })
    const next = queue.add(async () => 1)
    await expectAsync(failed).toBeRejectedWithError('no')
    await expectAsync(next).toBeResolvedTo(1)
  })
})
