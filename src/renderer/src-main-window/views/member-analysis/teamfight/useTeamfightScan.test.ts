import type { MemberAnalysisResult } from '@shared/shards/member-analysis'
import type { TeamfightDiagnostics } from '@shared/shards/member-analysis/teamfight'
import { describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'

import { useTeamfightScan } from './useTeamfightScan'

type Result = MemberAnalysisResult<TeamfightDiagnostics>
const ready: Result = {
  ok: true,
  value: { status: 'ready', candidates: [], participants: [], skippedKillEvents: 0 }
}
const missing: Result = {
  ok: true,
  value: { status: 'unavailable', reason: 'timeline-missing' }
}

function harness() {
  const scope = effectScope()
  const matchIds = ref([1, 2, 3])
  const generation = ref(1)
  const enabled = ref(false)
  const read = vi.fn<(gameId: number) => Promise<Result>>()
  const state = scope.run(() =>
    useTeamfightScan(
      () => matchIds.value,
      () => generation.value,
      () => enabled.value,
      read
    )
  )!
  return { scope, state, matchIds, generation, enabled, read }
}

describe('teamfight scan', () => {
  it('does not read a hidden page, scans sequentially, and discards the interrupted read on hide', async () => {
    const { scope, state, read, enabled } = harness()
    const first = Promise.withResolvers<Result>()
    const second = Promise.withResolvers<Result>()
    read
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockResolvedValueOnce(missing)
      .mockResolvedValueOnce(ready)
    expect(read).not.toHaveBeenCalled()

    enabled.value = true
    expect(read.mock.calls).toEqual([[1]])
    expect(state.loadingId.value).toBe(1)
    first.resolve(ready)
    await first.promise
    expect(read.mock.calls).toEqual([[1], [2]])
    expect(state.entries.value.get(1)?.status).toBe('ready')

    enabled.value = false
    second.resolve(ready)
    await second.promise
    expect(state.loadingId.value).toBeNull()
    expect(state.entries.value.get(2)).toBeUndefined()
    expect(read.mock.calls).toEqual([[1], [2]])

    enabled.value = true
    await vi.waitFor(() => expect(state.entries.value.size).toBe(3))
    expect(read.mock.calls).toEqual([[1], [2], [2], [3]])
    expect(state.entries.value.get(2)).toEqual(missing.value)
    scope.stop()
  })

  it('never exposes prior publication or match-batch evidence during a replacement read', async () => {
    const { scope, state, matchIds, generation, read, enabled } = harness()
    const previous = Promise.withResolvers<Result>()
    read.mockReturnValueOnce(previous.promise).mockResolvedValue(ready)
    enabled.value = true
    matchIds.value = [4]
    expect(state.entries.value.size).toBe(0)
    expect(read.mock.calls).toEqual([[1]])
    previous.resolve(ready)
    await vi.waitFor(() => expect(state.entries.value.get(4)?.status).toBe('ready'))
    expect(read.mock.calls).toEqual([[1], [4]])
    expect(state.entries.value.has(1)).toBe(false)

    generation.value++
    expect(state.entries.value.size).toBe(0)
    await vi.waitFor(() => expect(state.entries.value.get(4)?.status).toBe('ready'))
    expect(read.mock.calls).toEqual([[1], [4], [4]])
    scope.stop()
  })

  it('keeps a read failure distinct from an unavailable timeline, and only retries failures', async () => {
    const { scope, state, read, enabled } = harness()
    read
      .mockRejectedValueOnce(new Error('IPC disconnected'))
      .mockResolvedValueOnce(missing)
      .mockResolvedValue(ready)
    enabled.value = true
    await vi.waitFor(() => expect(state.entries.value.size).toBe(3))
    expect(state.entries.value.get(1)?.status).toBe('error')
    expect(state.entries.value.get(2)?.status).toBe('unavailable')
    state.retryErrors()
    await vi.waitFor(() => expect(state.entries.value.get(1)?.status).toBe('ready'))
    expect(read.mock.calls).toEqual([[1], [2], [3], [1]])
    scope.stop()
  })
})
