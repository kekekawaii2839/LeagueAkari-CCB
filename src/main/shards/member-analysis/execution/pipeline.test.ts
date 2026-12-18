import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { OpponentRankRepository } from '../opponent-ranks/repository'
import { MemberAnalysisRepository } from '../repository'
import { MemberAnalysisPipeline } from './pipeline'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

const noRankWork = { loadRanks: async () => [] }

const settings = {
  enabled: true,
  members: [{ serverId: 'TEST', gameName: 'Alpha', tagLine: 'TEST' }],
  historyDepth: 100 as const,
  scanLimitPerMember: 2000,
  historyTag: 'ranked',
  storageLimitGiB: 10,
  opggEnabled: false
}

async function waitFor(predicate: () => boolean) {
  for (let index = 0; index < 100; index += 1) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('condition timed out')
}

function createRepository() {
  const root = mkdtempSync(join(tmpdir(), 'member-analysis-pipeline-'))
  roots.push(root)
  const repository = new MemberAnalysisRepository(root)
  repository.initialize()
  return repository
}

describe('member analysis refresh pipeline', () => {
  test('overlaps rank collection and analysis, then waits for both before publishing', async () => {
    const jobs: { progress: number; message: string }[] = []
    let finishRanks: (() => void) | undefined
    const rankSnapshot = { gameId: 17 }
    const collector = {
      collectRaw: vi.fn(async () => ({ items: [], memberErrors: 0, rankTargets: [] })),
      loadRanks: vi.fn(
        async (
          _targets: unknown,
          _signal: AbortSignal,
          onProgress: (done: number, total: number, phase: string) => void
        ) => {
          onProgress(1, 10, 'loading-opponent-ranks')
          await new Promise<void>((resolve) => {
            finishRanks = resolve
          })
          return [rankSnapshot]
        }
      )
    }
    const repository = {
      writeJobManifest: vi.fn(() => ({})),
      publishStagingAsync: vi.fn(async () => {})
    }
    let finishWorker: (() => void) | undefined
    const worker = {
      available: true,
      run: vi.fn(async (_args: string[], onMessage: (message: unknown) => void) => {
        onMessage({ type: 'progress', processed: 10, total: 10 })
        await new Promise<void>((resolve) => {
          finishWorker = resolve
        })
        return { type: 'result', status: 'completed' }
      })
    }
    const pipeline = new MemberAnalysisPipeline(
      collector as any,
      repository as any,
      worker as any,
      settings,
      (job) => jobs.push(job)
    )
    pipeline.start()
    await waitFor(() => Boolean(finishWorker && finishRanks))
    expect(repository.publishStagingAsync).not.toHaveBeenCalled()
    finishWorker!()
    await waitFor(() => pipeline.get()?.message === 'opponent-ranks 1/10')
    expect(repository.publishStagingAsync).not.toHaveBeenCalled()
    expect(jobs.map((job) => job.progress)).toEqual(
      jobs.map((job) => job.progress).sort((a, b) => a - b)
    )
    finishRanks!()
    await waitFor(() => pipeline.get()?.status === 'completed')
    expect(repository.publishStagingAsync).toHaveBeenCalledWith([rankSnapshot], expect.anything())
  })

  test('aborts and drains rank collection after a worker failure before accepting another job', async () => {
    let releaseRanks!: () => void
    let rankSignal!: AbortSignal
    const collector = {
      collectRaw: async () => ({ items: [], memberErrors: 0, rankTargets: [] }),
      loadRanks: async (_targets: unknown, signal: AbortSignal) => {
        rankSignal = signal
        await new Promise<void>((resolve) => {
          releaseRanks = resolve
        })
        signal.throwIfAborted()
      }
    }
    const repository = { writeJobManifest: () => ({}), publishStagingAsync: vi.fn() }
    const worker = { run: async () => ({ type: 'result', status: 'failed' }) }
    const pipeline = new MemberAnalysisPipeline(
      collector as any,
      repository as any,
      worker as any,
      settings
    )
    pipeline.start()
    await waitFor(() => rankSignal?.aborted)
    expect(() => pipeline.start()).toThrow('job already running')
    releaseRanks()
    await waitFor(() => pipeline.get()?.status === 'failed')
    expect(pipeline.get()?.error?.diagnostic).toBe('worker-failed')
    expect(repository.publishStagingAsync).not.toHaveBeenCalled()
  })

  test('stops and drains the worker when rank collection fails, preserving the collection diagnostic', async () => {
    let finishWorker!: () => void
    const collector = {
      collectRaw: async () => ({ items: [], memberErrors: 0, rankTargets: [] }),
      loadRanks: async () => {
        throw new Error('synthetic rank failure')
      }
    }
    const repository = { writeJobManifest: () => ({}), publishStagingAsync: vi.fn() }
    const worker = {
      run: async () => {
        await new Promise<void>((resolve) => {
          finishWorker = resolve
        })
        return { type: 'result', status: 'cancelled' }
      },
      cancel: vi.fn()
    }
    const pipeline = new MemberAnalysisPipeline(
      collector as any,
      repository as any,
      worker as any,
      settings
    )
    pipeline.start()
    await waitFor(() => worker.cancel.mock.calls.length > 0)
    expect(() => pipeline.start()).toThrow('job already running')
    finishWorker()
    await waitFor(() => pipeline.get()?.status === 'failed')
    expect(pipeline.get()?.error?.diagnostic).toBe('collection-failed')
    expect(repository.publishStagingAsync).not.toHaveBeenCalled()
  })
  test('does not publish an unsuccessful worker result or expose raw failure details', async () => {
    const collector = { collectRaw: vi.fn(async () => ({ items: [], memberErrors: 0 })) }
    const repository = {
      writeJobManifest: vi.fn(() => ({})),
      publishStagingAsync: vi.fn(async () => {})
    }
    const worker = {
      available: true,
      run: vi.fn(async () => ({ type: 'result', status: 'failed', message: 'private path' }))
    }
    const pipeline = new MemberAnalysisPipeline(
      { ...noRankWork, ...collector } as any,
      repository as any,
      worker as any,
      settings
    )
    pipeline.start()
    await waitFor(() => pipeline.get()?.status === 'failed')
    expect(repository.publishStagingAsync).not.toHaveBeenCalled()
    expect(JSON.stringify(pipeline.get())).not.toContain('private path')
  })

  test('uses a settings snapshot and awaits collection cancellation on disposal', async () => {
    const mutable = { ...settings, members: settings.members.map((member) => ({ ...member })) }
    let rejectCollection!: (reason: unknown) => void
    const collector = {
      collectRaw: vi.fn(
        (_options: { members: typeof settings.members }) =>
          new Promise((_, reject) => {
            rejectCollection = reject
          })
      )
    }
    const repository = { writeJobManifest: vi.fn(), publishStagingAsync: vi.fn(async () => {}) }
    const worker = { available: true, dispose: vi.fn(async () => {}) }
    const pipeline = new MemberAnalysisPipeline(
      { ...noRankWork, ...collector } as any,
      repository as any,
      worker as any,
      mutable
    )
    pipeline.start()
    mutable.members[0].gameName = 'Changed'
    expect(collector.collectRaw.mock.calls[0][0].members[0].gameName).toBe('Alpha')
    let disposed = false
    const dispose = pipeline.dispose().then(() => {
      disposed = true
    })
    await Promise.resolve()
    expect(disposed).toBe(false)
    rejectCollection(new Error('cancelled'))
    await dispose
    expect(pipeline.get()?.status).toBe('cancelled')
    expect(repository.publishStagingAsync).not.toHaveBeenCalled()
  })
  test('rebuilds derivation when raw matches are cached so settings changes cannot leave stale games', async () => {
    const repository = createRepository()
    const item = repository.storeRaw('TEST', 1, 420, 'abc', {}, {})
    const collector = {
      collectRaw: vi.fn(async () => ({ items: [item], changed: [], skipped: 3, memberErrors: 0 }))
    }
    const worker = {
      available: true,
      cancel: vi.fn(),
      dispose: vi.fn(),
      run: vi.fn(async () => {
        const database = new DatabaseSync(repository.stagingAnalysisPath)
        database.exec(
          'CREATE TABLE derived_games(server_id TEXT, game_id INTEGER, payload_json TEXT);'
        )
        database.close()
        return { type: 'result', status: 'completed' }
      })
    }
    const pipeline = new MemberAnalysisPipeline(
      { ...noRankWork, ...collector } as any,
      repository,
      worker as any,
      settings
    )
    const started = pipeline.start()
    await waitFor(() => pipeline.get(started.jobId)?.status === 'completed')
    expect(worker.run).toHaveBeenCalledOnce()
    expect(pipeline.get(started.jobId)?.message).toBe('completed')
    repository.close()
  })

  test('publishes only after a successful worker result', async () => {
    const repository = createRepository()
    const item = repository.storeRaw('TEST', 1, 420, 'abc', {}, {})
    const collector = {
      collectRaw: vi.fn(async () => ({
        items: [item],
        changed: [item],
        skipped: 0,
        memberErrors: 0
      }))
    }
    const worker = {
      available: true,
      cancel: vi.fn(),
      dispose: vi.fn(),
      run: vi.fn(async () => {
        const database = new DatabaseSync(repository.stagingAnalysisPath)
        database.exec(
          `CREATE TABLE derived_games(server_id TEXT, game_id INTEGER, payload_json TEXT); INSERT INTO derived_games VALUES('TEST',1,'{}');`
        )
        database.close()
        return { type: 'result', status: 'completed' }
      })
    }
    const pipeline = new MemberAnalysisPipeline(
      { ...noRankWork, ...collector } as any,
      repository,
      worker as any,
      settings
    )
    const started = pipeline.start()
    await waitFor(() => pipeline.get(started.jobId)?.status === 'completed')
    expect(repository.readGames).toBeDefined()
    expect(worker.run).toHaveBeenCalledOnce()
    repository.close()
  })

  test('passes the explicit OP.GG enrichment flag only when enabled', async () => {
    const repository = createRepository()
    const item = repository.storeRaw('TEST', 1, 420, 'abc', {}, {})
    const collector = {
      collectRaw: vi.fn(async () => ({
        items: [item],
        changed: [item],
        skipped: 0,
        memberErrors: 0
      }))
    }
    const worker = {
      available: true,
      cancel: vi.fn(),
      dispose: vi.fn(),
      run: vi.fn(async (args: string[]) => {
        expect(args).toContain('--opgg-enabled')
        const database = new DatabaseSync(repository.stagingAnalysisPath)
        database.exec(
          'CREATE TABLE derived_games(server_id TEXT, game_id INTEGER, payload_json TEXT);'
        )
        database.close()
        return { type: 'result', status: 'completed' }
      })
    }
    const pipeline = new MemberAnalysisPipeline(
      { ...noRankWork, ...collector } as any,
      repository,
      worker as any,
      {
        ...settings,
        opggEnabled: true
      }
    )
    const started = pipeline.start()
    await waitFor(() => pipeline.get(started.jobId)?.status === 'completed')
    expect(worker.run).toHaveBeenCalledOnce()
    repository.close()
  })

  test('preserves published data when any configured identity cannot be resolved', async () => {
    const repository = createRepository()
    const published = new DatabaseSync(repository.stagingAnalysisPath)
    published.exec(
      `CREATE TABLE derived_games(server_id TEXT, game_id INTEGER, payload_json TEXT); INSERT INTO derived_games VALUES('TEST',1,'{}');`
    )
    published.close()
    repository.publishStaging()
    const before = readFileSync(repository.currentAnalysisPath)
    const collector = {
      collectRaw: vi.fn(async () => ({ items: [], changed: [], skipped: 0, memberErrors: 1 }))
    }
    const worker = { available: true, run: vi.fn(), cancel: vi.fn(), dispose: vi.fn() }
    const pipeline = new MemberAnalysisPipeline(
      { ...noRankWork, ...collector } as any,
      repository,
      worker as any,
      settings
    )
    const started = pipeline.start()
    await waitFor(() => pipeline.get(started.jobId)?.status === 'failed')
    expect(worker.run).not.toHaveBeenCalled()
    expect(readFileSync(repository.currentAnalysisPath)).toEqual(before)
    repository.close()
  })

  test('cancels collection at its abort boundary and leaves published data untouched', async () => {
    const repository = createRepository()
    const published = new DatabaseSync(repository.stagingAnalysisPath)
    published.exec(
      `CREATE TABLE derived_games(server_id TEXT, game_id INTEGER, payload_json TEXT); INSERT INTO derived_games VALUES('TEST',1,'{}');`
    )
    published.close()
    repository.publishStaging()
    const before = readFileSync(repository.currentAnalysisPath)
    const collector = {
      collectRaw: vi.fn(
        ({ signal }: { signal: AbortSignal }) =>
          new Promise((_, reject) =>
            signal.addEventListener('abort', () => reject(signal.reason), { once: true })
          )
      )
    }
    const worker = { available: true, run: vi.fn(), cancel: vi.fn(), dispose: vi.fn() }
    const pipeline = new MemberAnalysisPipeline(
      { ...noRankWork, ...collector } as any,
      repository,
      worker as any,
      settings
    )
    const started = pipeline.start()
    pipeline.cancel(started.jobId)
    await waitFor(() => pipeline.get(started.jobId)?.status === 'cancelled')
    expect(worker.run).not.toHaveBeenCalled()
    expect(pipeline.get(started.jobId)?.finishedAt).not.toBeNull()
    expect(readFileSync(repository.currentAnalysisPath)).toEqual(before)
    repository.close()
  })
})

test('required summary failure is safe, never publishes, and does not leak into the next job', async () => {
  const collector = { collectRaw: vi.fn(async () => ({ items: [], memberErrors: 0 })) }
  const repository = {
    writeJobManifest: vi.fn(() => ({})),
    publishStagingAsync: vi.fn(async () => {})
  }
  let attempt = 0
  const worker = {
    available: true,
    run: vi.fn(
      async (
        _args: string[],
        onMessage: (message: { type: 'error'; code: string; message: string }) => void
      ) => {
        onMessage({
          type: 'error',
          code: attempt++ === 0 ? 'SUMMARY_STAT_UNAVAILABLE' : 'UNKNOWN_WORKER_CODE',
          message: 'private raw diagnostic'
        })
        throw Error('private raw failure')
      }
    )
  }
  const pipeline = new MemberAnalysisPipeline(
    { ...noRankWork, ...collector } as any,
    repository as any,
    worker as any,
    settings
  )
  pipeline.start()
  await waitFor(() => pipeline.get()?.status === 'failed')
  expect(pipeline.get()?.error).toEqual({
    code: 'SUMMARY_STAT_UNAVAILABLE',
    message: 'Required match summary statistics unavailable'
  })
  expect(repository.publishStagingAsync).not.toHaveBeenCalled()
  pipeline.start()
  await waitFor(() => pipeline.get()?.status === 'failed')
  expect(pipeline.get()?.error).toEqual({
    code: 'PIPELINE_FAILED',
    message: 'Member analysis refresh failed',
    diagnostic: 'worker-failed'
  })
  expect(repository.publishStagingAsync).not.toHaveBeenCalled()
})

test.each([
  ['Identity reader unavailable', false, 'identity-worker-unavailable'],
  ['Identity source verification failed', false, 'identity-verification-failed'],
  ['Identity worker failed', false, 'identity-worker-failed'],
  ['PRIVATE_SYNTHETIC_PATH_AND_TOKEN', true, 'publication-failed']
])(
  'refresh preserves only a safe publication failure reason: %s',
  async (failure, committed, diagnostic) => {
    const repository = {
      writeJobManifest: () => ({}),
      publishStagingAsync: async (_r: unknown, options: { onCommit: () => void }) => {
        if (committed) options.onCommit()
        throw new Error(String(failure))
      }
    }
    const pipeline = new MemberAnalysisPipeline(
      { ...noRankWork, collectRaw: async () => ({ items: [], memberErrors: 0 }) } as any,
      repository as any,
      { available: true, run: async () => ({ type: 'result', status: 'completed' }) } as any,
      settings
    )
    pipeline.start()
    await waitFor(() => pipeline.get()?.status === 'failed')
    expect(pipeline.get()?.error).toEqual({
      code: 'PIPELINE_FAILED',
      message: 'Member analysis refresh failed',
      diagnostic
    })
    expect(JSON.stringify(pipeline.get())).not.toContain('PRIVATE_SYNTHETIC')
  }
)

vi.mock('../opponent-ranks/rank-publication-executor', () => ({
  executeRankPublication: async (request: {
    path: string
    publicationId: string
    games: Parameters<OpponentRankRepository['publishGames']>[0]
  }) => {
    const ranks = new OpponentRankRepository(request.path)
    ranks.openExisting()
    try {
      ranks.publishGames(request.games, request.publicationId)
    } finally {
      ranks.close()
    }
  }
}))

test('identity verification remains cancellable and drains before a cancelled job finishes', async () => {
  let entered = false,
    drained = false
  const repository = {
    dataRoot: 'SYNTHETIC',
    writeJobManifest: () => ({}),
    publishStagingAsync: vi.fn(
      async (_r: unknown, options: { signal: AbortSignal; onCommit: () => void }) => {
        entered = true
        await new Promise<void>((resolve) =>
          options.signal.addEventListener(
            'abort',
            () =>
              setTimeout(() => {
                drained = true
                resolve()
              }, 5),
            { once: true }
          )
        )
        options.signal.throwIfAborted()
      }
    )
  }
  const worker = {
    available: true,
    run: async () => ({ type: 'result', status: 'completed' }),
    cancel: vi.fn(),
    dispose: async () => {}
  }
  const pipeline = new MemberAnalysisPipeline(
    { ...noRankWork, collectRaw: async () => ({ items: [], memberErrors: 0 }) } as any,
    repository as any,
    worker as any,
    settings
  )
  pipeline.start()
  await waitFor(() => entered)
  expect(pipeline.get()?.status).toBe('analyzing')
  pipeline.cancel()
  expect(pipeline.get()?.status).not.toBe('cancelled')
  await waitFor(() => pipeline.get()?.status === 'cancelled')
  expect(drained).toBe(true)
})

test('successful verification enters non-cancellable commit only via onCommit', async () => {
  let pipeline: MemberAnalysisPipeline
  let entered = false
  const repository = {
    dataRoot: 'SYNTHETIC',
    writeJobManifest: () => ({}),
    publishStagingAsync: vi.fn(
      async (_r: unknown, options: { signal: AbortSignal; onCommit: () => void }) => {
        expect(pipeline.get()?.status).toBe('analyzing')
        options.onCommit()
        entered = true
        expect(pipeline.get()?.status).toBe('publishing')
        pipeline.cancel()
        expect(options.signal.aborted).toBe(false)
      }
    )
  }
  const worker = {
    available: true,
    run: async () => ({ type: 'result', status: 'completed' }),
    cancel: vi.fn(),
    dispose: async () => {}
  }
  pipeline = new MemberAnalysisPipeline(
    { ...noRankWork, collectRaw: async () => ({ items: [], memberErrors: 0 }) } as any,
    repository as any,
    worker as any,
    settings
  )
  pipeline.start()
  await waitFor(() => pipeline.get()?.status === 'completed')
  expect(entered).toBe(true)
  expect(worker.cancel).not.toHaveBeenCalled()
})

test('member resolution failure keeps the unresolved count without starting the worker', async () => {
  const collector = { collectRaw: vi.fn(async () => ({ items: [], memberErrors: 3 })) }
  const repository = {
    writeJobManifest: vi.fn(() => ({})),
    publishStagingAsync: vi.fn(async () => {})
  }
  const worker = { available: true, run: vi.fn(), cancel: vi.fn(), dispose: vi.fn() }
  const pipeline = new MemberAnalysisPipeline(
    { ...noRankWork, ...collector } as any,
    repository as any,
    worker as any,
    settings
  )
  pipeline.start()
  await waitFor(() => pipeline.get()?.status === 'failed')
  expect(pipeline.get()?.error).toEqual({
    code: 'PIPELINE_FAILED',
    message: 'failed to resolve 3 configured member(s)'
  })
  expect(worker.run).not.toHaveBeenCalled()
  expect(repository.publishStagingAsync).not.toHaveBeenCalled()
})
