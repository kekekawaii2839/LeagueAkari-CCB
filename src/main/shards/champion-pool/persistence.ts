import type { PoolPreferences } from '@shared/shards/champion-pool/preferences'
import { DRAFT_ROLES, type DraftRole } from '@shared/shards/member-analysis/champion-pool/scoring'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'

const ids = z.array(z.number().int().positive()).refine((v) => new Set(v).size === v.length)
const preferencesSchema = z
  .object({
    schemaVersion: z.literal(1),
    lastRole: z.enum(DRAFT_ROLES),
    pools: z.object({ TOP: ids, JUNGLE: ids, MID: ids, ADC: ids, SUP: ids }).strict()
  })
  .strict()
export function emptyPreferences(): PoolPreferences {
  return { lastRole: 'MID', pools: { TOP: [], JUNGLE: [], MID: [], ADC: [], SUP: [] } }
}
function storageError() {
  return new Error('storage')
}
export interface PoolPersistence {
  getPreferences(): Promise<PoolPreferences>
  savePool(role: DraftRole, championIds: number[]): Promise<PoolPreferences>
}
/** Saved per-role champion pools in a fixed userData file; malformed or future preferences are
 * never overwritten. The retired coverage view also kept Lolalytics caches in this folder
 * (`cache-emerald_plus-all-*.json.gz`). They are no longer read or written; the crash-orphan
 * sweep below still removes only their exact temp names.
 */
export class ChampionPoolPersistence implements PoolPersistence {
  private _tail: Promise<unknown> = Promise.resolve()
  private _ready: Promise<void> | null = null
  private _canonical: string | null = null
  constructor(private readonly _root: string) {}
  async flush() {
    await this._tail.catch(() => {})
  }
  private _queue<T>(work: () => Promise<T>): Promise<T> {
    const result = this._tail.catch(() => {}).then(work)
    this._tail = result
    return result
  }
  private async _rootReady() {
    if (!this._ready) this._ready = this._initializeRoot()
    await this._ready
    const stat = await fs.lstat(this._root)
    if (
      !stat.isDirectory() ||
      stat.isSymbolicLink() ||
      (await fs.realpath(this._root)) !== this._canonical
    )
      throw storageError()
  }
  private async _initializeRoot() {
    await fs.mkdir(this._root, { recursive: true })
    const stat = await fs.lstat(this._root)
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw storageError()
    this._canonical = await fs.realpath(this._root)
    // Main is a single-instance shard. Sweep only our exact crash-orphan names once,
    // before opening any new temp file; never recursively delete or follow a link.
    const temporary =
      /^\.(?:preferences\.json|cache-emerald_plus-all-(?:TOP|JUNGLE|MID|ADC|SUP)\.json\.gz(?:\.previous)?)\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.tmp$/i
    for (const entry of await fs.readdir(this._root, { withFileTypes: true })) {
      if (!temporary.test(entry.name) || !entry.isFile() || entry.isSymbolicLink()) continue
      await fs.unlink(join(this._root, entry.name))
    }
  }
  private async _read(file: string, limit: number): Promise<Buffer | null> {
    try {
      await this._rootReady()
      const path = join(this._root, file),
        stat = await fs.lstat(path)
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink > 1 || stat.size > limit)
        throw storageError()
      const value = await fs.readFile(path)
      await this._rootReady()
      if (value.length > limit) throw storageError()
      return value
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw storageError()
    }
  }
  private async _write(file: string, value: Buffer) {
    await this._rootReady()
    const target = join(this._root, file),
      temp = join(this._root, `.${file}.${randomUUID()}.tmp`)
    try {
      const s = await fs.lstat(target)
      if (s.isSymbolicLink() || !s.isFile() || s.nlink > 1) throw storageError()
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw storageError()
    }
    let handle: Awaited<ReturnType<typeof fs.open>> | undefined
    try {
      handle = await fs.open(temp, 'wx', 0o600)
      await handle.writeFile(value)
      await handle.sync()
      await handle.close()
      handle = undefined
      await this._rootReady()
      await fs.rename(temp, target)
    } catch {
      throw storageError()
    } finally {
      await handle?.close().catch(() => {})
      await fs.unlink(temp).catch(() => {})
    }
  }
  async getPreferences() {
    await this._rootReady()
    const bytes = await this._read('preferences.json', 64 * 1024)
    if (!bytes) return emptyPreferences()
    try {
      const { schemaVersion: _, ...value } = preferencesSchema.parse(
        JSON.parse(bytes.toString('utf8'))
      )
      return value
    } catch {
      throw storageError()
    }
  }
  savePool(role: DraftRole, championIds: number[]) {
    return this._queue(async () => {
      const previous = await this.getPreferences()
      const next = preferencesSchema.parse({
        schemaVersion: 1,
        ...previous,
        lastRole: role,
        pools: { ...previous.pools, [role]: championIds }
      })
      await this._write('preferences.json', Buffer.from(JSON.stringify(next)))
      const { schemaVersion: _, ...value } = next
      return value
    })
  }
}
