import { randomUUID } from 'node:crypto'
import { promises as fileSystem } from 'node:fs'
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  unlink,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import { ChampionPoolPersistence } from './persistence'

async function temporary(work: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'pool-store-'))
  try {
    await work(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}
describe('userData pool persistence', () => {
  it('round-trips larger pools in the existing preferences format and preserves other roles', async () =>
    temporary(async (root) => {
      const store = new ChampionPoolPersistence(root)
      await store.savePool('TOP', [1, 2])
      const ids = Array.from({ length: 30 }, (_, index) => index + 1)
      await store.savePool('MID', ids)
      await store.flush()
      const restored = new ChampionPoolPersistence(root)
      expect(await restored.getPreferences()).toMatchObject({
        lastRole: 'MID',
        pools: { TOP: [1, 2], MID: ids }
      })
      await expect(restored.savePool('MID', [1, 1])).rejects.toThrow()
      expect((await restored.getPreferences()).pools.MID).toEqual(ids)
    }))

  it('keeps the previous pool and cleans its temp when atomic publication fails', async () =>
    temporary(async (root) => {
      const store = new ChampionPoolPersistence(root)
      await store.savePool('MID', [1])
      const previous = await readFile(join(root, 'preferences.json'), 'utf8')
      const failure = vi
        .spyOn(fileSystem, 'rename')
        .mockRejectedValueOnce(new Error('synthetic rename failure'))
      try {
        await expect(store.savePool('MID', [2])).rejects.toThrow('storage')
      } finally {
        failure.mockRestore()
      }
      expect(await readFile(join(root, 'preferences.json'), 'utf8')).toBe(previous)
      expect((await readdir(root)).some((name) => name.endsWith('.tmp'))).toBe(false)
      await store.savePool('MID', [3])
      expect((await store.getPreferences()).pools.MID).toEqual([3])
    }))
  it('rejects a feature root replaced by a junction after initialization', async (context) =>
    temporary(async (root) => {
      const store = new ChampionPoolPersistence(root),
        moved = `${root}-original`,
        external = `${root}-external`
      await store.savePool('MID', [1])
      await mkdir(external)
      const sentinel = JSON.stringify({
        schemaVersion: 1,
        lastRole: 'SUP',
        pools: { TOP: [], JUNGLE: [], MID: [], ADC: [], SUP: [3] }
      })
      await writeFile(join(external, 'preferences.json'), sentinel)
      await rename(root, moved)
      let linked = false
      try {
        try {
          await symlink(external, root, 'junction')
          linked = true
        } catch (e) {
          if (['EPERM', 'EACCES', 'ENOTSUP'].includes((e as NodeJS.ErrnoException).code || '')) {
            context.skip('junction unavailable in this environment')
            return
          }
          throw e
        }
        await expect(store.getPreferences()).rejects.toThrow('storage')
        await expect(store.savePool('MID', [2])).rejects.toThrow('storage')
        expect(await readFile(join(external, 'preferences.json'), 'utf8')).toBe(sentinel)
      } finally {
        if (linked) await unlink(root)
        await rename(moved, root)
        await rm(external, { recursive: true, force: true })
      }
    }))
  it('removes only exact regular-file crash orphans before new writes', async () =>
    temporary(async (root) => {
      const orphan = `.cache-emerald_plus-all-MID.json.gz.${randomUUID()}.tmp`,
        unrelated = '.legacy-notes.tmp'
      await writeFile(join(root, orphan), 'synthetic partial cache')
      await writeFile(join(root, unrelated), 'leave this alone')
      const store = new ChampionPoolPersistence(root)
      await store.savePool('MID', [1])
      expect(await readdir(root)).not.toContain(orphan)
      expect(await readFile(join(root, unrelated), 'utf8')).toBe('leave this alone')
    }))
  it('restores each role and serializes rapid writes without losing another role', async () =>
    temporary(async (root) => {
      const store = new ChampionPoolPersistence(root)
      await Promise.all([
        store.savePool('MID', [1]),
        store.savePool('SUP', [4, 3]),
        store.savePool('MID', [2, 1])
      ])
      const reopened = new ChampionPoolPersistence(root)
      expect(await reopened.getPreferences()).toMatchObject({
        lastRole: 'MID',
        pools: { MID: [2, 1], SUP: [4, 3], TOP: [] }
      })
      await reopened.savePool('MID', [])
      expect((await reopened.getPreferences()).pools.MID).toEqual([])
      expect((await readdir(root)).some((f) => f.endsWith('.tmp'))).toBe(false)
    }))
  it('preserves malformed and future preferences instead of silently resetting them', async () =>
    temporary(async (root) => {
      const store = new ChampionPoolPersistence(root)
      for (const text of ['{broken', JSON.stringify({ schemaVersion: 99 })]) {
        await writeFile(join(root, 'preferences.json'), text)
        await expect(store.getPreferences()).rejects.toThrow('storage')
        await expect(store.savePool('MID', [1])).rejects.toThrow()
        expect(await readFile(join(root, 'preferences.json'), 'utf8')).toBe(text)
      }
    }))
  it('leaves caches from the retired coverage view on disk untouched', async () =>
    temporary(async (root) => {
      const cache = 'cache-emerald_plus-all-MID.json.gz'
      await writeFile(join(root, cache), 'synthetic retired cache')
      const store = new ChampionPoolPersistence(root)
      await store.savePool('MID', [1])
      expect(await readFile(join(root, cache), 'utf8')).toBe('synthetic retired cache')
    }))
})
