import type { MemberAnalysisJob, MemberAnalysisSettings } from '@shared/shards/member-analysis'
import { randomUUID } from 'node:crypto'

import type { MemberAnalysisCollector } from '../collector'
import type { MemberAnalysisRepository } from '../repository'
import type { MemberAnalysisWorkerSupervisor, WorkerMessage } from './worker-supervisor'

export class MemberAnalysisPipeline {
  private _job: MemberAnalysisJob | null = null
  private _abortController: AbortController | null = null
  private _accepting = true
  private _execution: Promise<void> | null = null

  constructor(
    private readonly _collector: MemberAnalysisCollector,
    private readonly _repository: MemberAnalysisRepository,
    private readonly _worker: MemberAnalysisWorkerSupervisor,
    private readonly _settings: MemberAnalysisSettings & {
      readonly configuredMembers?: MemberAnalysisSettings['members']
    },
    private readonly _onJobChanged: (job: MemberAnalysisJob) => void = () => {}
  ) {}

  get workerAvailable() {
    return this._worker.available
  }

  start(): MemberAnalysisJob {
    if (!this._accepting) throw new Error('pipeline is shutting down')
    if (this._job && !['completed', 'failed', 'cancelled'].includes(this._job.status)) {
      throw new Error('job already running')
    }
    const jobId = `ma-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`
    this._abortController = new AbortController()
    this._job = {
      jobId,
      status: 'starting',
      progress: 0,
      message: 'starting',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      checkpointAt: null,
      error: null
    }
    this._emit()
    const settings = {
      ...this._settings,
      members: (this._settings.configuredMembers ?? this._settings.members).map((member) => ({
        ...member,
        ...(member.alternateAccounts
          ? { alternateAccounts: member.alternateAccounts.map((account) => ({ ...account })) }
          : {})
      }))
    }
    this._execution = this._execute(this._job, this._abortController.signal, settings)
    return structuredClone(this._job)
  }

  get(jobId?: string) {
    if (!this._job || (jobId && this._job.jobId !== jobId)) return null
    return structuredClone(this._job)
  }

  cancel(jobId?: string) {
    if (!this._job || (jobId && this._job.jobId !== jobId)) return null
    if (['completed', 'failed', 'cancelled'].includes(this._job.status)) return this.get(jobId)
    // Publication is an atomic commit boundary, as the former synchronous path was.
    if (this._job.status === 'publishing') return this.get(jobId)
    this._abortController?.abort(new Error('cancelled'))
    this._worker.cancel('cancelled')
    this._update({ message: 'cancelling' })
    return this.get(jobId)
  }

  async dispose() {
    this._accepting = false
    this._abortController?.abort(new Error('shutdown'))
    await this._worker.dispose()
    await this._execution
  }

  private async _execute(
    job: MemberAnalysisJob,
    signal: AbortSignal,
    settings: MemberAnalysisSettings
  ) {
    let summaryStatisticsUnavailable = false
    let unresolvedMembers = 0
    let failureStage: 'collection' | 'worker' | 'identity' = 'collection'
    let publicationStarted = false
    try {
      this._update({ status: 'collecting', progress: 0.02, message: 'collecting' })
      let nextCollectionProgressAt = 0
      const collected = await this._collector.collectRaw({
        members: settings.members,
        historyDepth: settings.historyDepth,
        includePartialTeams: true,
        scanLimitPerMember: settings.scanLimitPerMember,
        historyTag: settings.historyTag,
        signal,
        onProgress: (processed, total) => {
          const now = performance.now()
          if (processed !== total && now < nextCollectionProgressAt) return
          nextCollectionProgressAt = now + 250
          this._update({
            progress: Math.max(
              this._job?.progress ?? 0,
              0.05 + (total ? processed / total : 1) * 0.35
            ),
            message: `collecting ${processed}/${total}`,
            checkpointAt: new Date().toISOString()
          })
        }
      })
      if (signal.aborted) throw signal.reason
      if (collected.memberErrors > 0) {
        unresolvedMembers = collected.memberErrors
        throw new Error('member resolution failed')
      }
      const paths = this._repository.writeJobManifest(job.jobId, collected.items, collected.audit)
      failureStage = 'worker'
      this._update({ status: 'analyzing', progress: 0.5, message: 'analyzing' })
      const worker = this._worker.run(
        [
          '--job-id',
          job.jobId,
          '--data-root',
          this._repository.dataRoot,
          '--manifest',
          paths.manifest,
          '--staging',
          paths.staging,
          '--current',
          paths.current,
          '--checkpoint',
          paths.checkpoint,
          ...(settings.opggEnabled ? ['--opgg-enabled'] : []),
          ...(settings.members.some((member) => member.alternateAccounts?.length)
            ? ['--account-bindings']
            : [])
        ],
        (value) => {
          if (value.type === 'error' && value.code === 'SUMMARY_STAT_UNAVAILABLE')
            summaryStatisticsUnavailable = true
          this._handleWorkerMessage(value)
        }
      )
      const rankController = new AbortController()
      const rankSignal = AbortSignal.any([signal, rankController.signal])
      let workerCompleted = false
      let ranksPending = true
      let rankFailure: { error: unknown } | undefined
      let rankProgress: { processed: number; total: number } | undefined
      const showRankProgress = () => {
        if (!workerCompleted || !ranksPending || !rankProgress || rankSignal.aborted) return
        const { processed, total } = rankProgress
        this._update({
          progress: Math.max(
            this._job?.progress ?? 0,
            0.9 + (total ? processed / total : 1) * 0.04
          ),
          message: `opponent-ranks ${processed}/${total}`,
          checkpointAt: new Date().toISOString()
        })
      }
      const analysis = worker.then((message) => {
        if (signal.aborted || message.status === 'cancelled') throw new Error('cancelled')
        if (message.type !== 'result' || message.status !== 'completed')
          throw new Error('worker did not complete successfully')
        workerCompleted = true
        showRankProgress()
      })
      const ranks = Promise.resolve()
        .then(() =>
          this._collector.loadRanks(collected.rankTargets, rankSignal, (processed, total) => {
            rankProgress = { processed, total }
            showRankProgress()
          })
        )
        .catch((error) => {
          rankFailure = { error }
          throw error
        })
        .finally(() => {
          ranksPending = false
        })
      let rankSnapshots
      try {
        ;[, rankSnapshots] = await Promise.all([analysis, ranks])
      } catch (error) {
        // Do not leave a sibling writing to this job's caches or staging after
        // allowing a new refresh. Preserve the error from the first failure.
        if (rankFailure && rankFailure.error === error && !rankSignal.aborted) {
          failureStage = 'collection'
          if (!workerCompleted) this._worker.cancel('rank-collection-failed')
        }
        rankController.abort(error)
        await Promise.allSettled([analysis, ranks])
        throw error
      }
      signal.throwIfAborted()
      failureStage = 'identity'
      await this._repository.publishStagingAsync(rankSnapshots, {
        signal,
        onCommit: () => {
          publicationStarted = true
          this._update({ status: 'publishing', progress: 0.95, message: 'publishing' })
        }
      })
      this._finish('completed', 'completed')
    } catch (error) {
      if (signal.aborted || (error instanceof Error && error.message === 'cancelled')) {
        this._finish('cancelled', 'cancelled')
        return
      }
      this._finish('failed', 'failed', {
        code: summaryStatisticsUnavailable ? 'SUMMARY_STAT_UNAVAILABLE' : 'PIPELINE_FAILED',
        ...(!summaryStatisticsUnavailable && !unresolvedMembers
          ? {
              diagnostic:
                failureStage === 'collection'
                  ? ('collection-failed' as const)
                  : failureStage === 'worker'
                    ? ('worker-failed' as const)
                    : publicationStarted
                      ? ('publication-failed' as const)
                      : error instanceof Error && error.message === 'Identity reader unavailable'
                        ? ('identity-worker-unavailable' as const)
                        : error instanceof Error &&
                            [
                              'Identity worker failed',
                              'Identity worker exited',
                              'Invalid identity worker reply'
                            ].includes(error.message)
                          ? ('identity-worker-failed' as const)
                          : ('identity-verification-failed' as const)
            }
          : {}),
        message: summaryStatisticsUnavailable
          ? 'Required match summary statistics unavailable'
          : unresolvedMembers > 0
            ? `failed to resolve ${unresolvedMembers} configured member(s)`
            : 'Member analysis refresh failed'
      })
    }
  }

  private _handleWorkerMessage(message: WorkerMessage) {
    if (message.type === 'progress') {
      const processed = Number(message.processed ?? 0)
      const total = Number(message.total ?? 0)
      this._update({
        status: 'analyzing',
        progress: total ? 0.5 + (processed / total) * 0.4 : 0.9,
        message: `analyzing ${processed}/${total}`,
        checkpointAt: new Date().toISOString()
      })
    }
  }

  private _finish(
    status: 'completed' | 'failed' | 'cancelled',
    message: string,
    error: MemberAnalysisJob['error'] = null
  ) {
    this._update({
      status,
      progress: status === 'completed' ? 1 : (this._job?.progress ?? 0),
      message,
      finishedAt: new Date().toISOString(),
      error
    })
    this._abortController = null
  }

  private _update(value: Partial<MemberAnalysisJob>) {
    if (!this._job) return
    Object.assign(this._job, value)
    this._emit()
  }

  private _emit() {
    if (this._job) this._onJobChanged(structuredClone(this._job))
  }
}
