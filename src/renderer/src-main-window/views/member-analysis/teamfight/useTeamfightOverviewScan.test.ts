import type { MemberAnalysisResult } from '@shared/shards/member-analysis'
import type { TeamfightOverviewMatch } from '@shared/shards/member-analysis/teamfight'
import { describe, expect, test, vi } from 'vitest'
import { effectScope, ref } from 'vue'

import { useTeamfightOverviewScan } from './useTeamfightOverviewScan'

type Reply = MemberAnalysisResult<TeamfightOverviewMatch>
const ready: Reply = {
  ok: true,
  value: {
    status: 'ready',
    blueParticipantIds: [1, 2, 3, 4, 5],
    redParticipantIds: [6, 7, 8, 9, 10],
    skippedKillEvents: 0,
    waves: []
  }
}
const missing: Reply = { ok: true, value: { status: 'unavailable', reason: 'timeline-missing' } }
const flush = async () => {
  for (let index = 0; index < 15; index++) await Promise.resolve()
}

describe('teamfight overview reads', () => {
  test('pauses hidden reads, reuses exact matches and retries errors without rereading missing timelines', async () => {
    const owner = effectScope()
    const ids = ref([1, 2, 3])
    const active = ref(false)
    const read = vi.fn((_id: number): Promise<Reply> => Promise.resolve(ready))
    read.mockResolvedValueOnce(missing).mockRejectedValueOnce(new Error('test-only'))
    const scan = owner.run(() =>
      useTeamfightOverviewScan(
        () => ids.value,
        () => 1,
        () => active.value,
        read
      )
    )!
    expect(read).not.toHaveBeenCalled()
    active.value = true
    await flush()
    expect([...scan.entries.value.values()].map((entry) => entry.status)).toEqual([
      'unavailable',
      'error',
      'ready'
    ])
    scan.retryErrors()
    await flush()
    expect(read.mock.calls.flat()).toEqual([1, 2, 3, 2])
    active.value = false
    ids.value = [3, 4]
    await flush()
    expect(read.mock.calls.flat()).toEqual([1, 2, 3, 2])
    active.value = true
    await flush()
    expect(read.mock.calls.flat()).toEqual([1, 2, 3, 2, 4])
    owner.stop()
  })

  test('never publishes an obsolete read across generations or overlaps IPC calls', async () => {
    const owner = effectScope()
    const ids = ref([1, 2])
    const publication = ref(1)
    let settle!: (value: Reply) => void
    const response = new Promise<Reply>((resolve) => (settle = resolve))
    const read = vi
      .fn((_id: number): Promise<Reply> => Promise.resolve(ready))
      .mockReturnValueOnce(response)
    const scan = owner.run(() =>
      useTeamfightOverviewScan(
        () => ids.value,
        () => publication.value,
        () => true,
        read
      )
    )!
    expect(read.mock.calls.flat()).toEqual([1])
    publication.value++
    ids.value = [1, 3]
    expect(read.mock.calls.flat()).toEqual([1])
    settle(missing)
    await flush()
    expect(read.mock.calls.flat()).toEqual([1, 1, 3])
    expect(scan.entries.value.get(1)?.status).toBe('ready')
    expect(scan.entries.value.has(2)).toBe(false)
    owner.stop()
  })
})
