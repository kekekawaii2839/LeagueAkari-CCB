import {
  MemberAnalysisMemberSchema,
  type MemberAnalysisSettings
} from '@shared/shards/member-analysis'

import { parseRiotId } from './riot-id'

type Member = MemberAnalysisSettings['members'][number]

export const MEMBER_IMPORT_MAX_BYTES = 256 * 1024
export const MEMBER_EXPORT_FILE_NAME = 'akari-members.json'
export type MemberImportIssue =
  'empty' | 'json' | 'shape' | 'limit' | 'member' | 'duplicate' | 'file'
export class MemberImportError extends Error {
  constructor(
    public readonly issue: MemberImportIssue,
    public readonly row = 0
  ) {
    super(issue)
  }
}

// A Riot ID object accepts either a riotId such as Name#Tag or separate gameName/tagLine,
// where gameName may itself be a pasted Name#Tag.
function riotIdentity(row: Record<string, unknown>) {
  const riotId =
    typeof row.riotId === 'string'
      ? parseRiotId(row.riotId)
      : typeof row.gameName === 'string'
        ? parseRiotId(row.gameName)
        : null
  return { gameName: riotId?.gameName ?? row.gameName, tagLine: riotId?.tagLine ?? row.tagLine }
}

function alternateCandidate(entry: unknown) {
  if (typeof entry === 'string') return parseRiotId(entry) ?? { gameName: entry, tagLine: '' }
  return entry && typeof entry === 'object' ? riotIdentity(entry as Record<string, unknown>) : entry
}

// Only member identities (with their alternate accounts) are imported; settings, credentials
// and unknown properties are ignored.
export function parseMemberImport(
  text: string,
  defaultServerId: string
): MemberAnalysisSettings['members'] {
  const source = text.replace(/^\uFEFF/, '').trim()
  if (!source) throw new MemberImportError('empty')
  if (new TextEncoder().encode(source).length > MEMBER_IMPORT_MAX_BYTES)
    throw new MemberImportError('limit')
  let input: unknown
  if (/^[\[{]/.test(source)) {
    try {
      input = JSON.parse(source)
    } catch {
      throw new MemberImportError('json')
    }
    if (input && !Array.isArray(input) && typeof input === 'object' && 'members' in input)
      input = input.members
  } else
    input = source
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
  if (!Array.isArray(input)) throw new MemberImportError('shape')
  if (!input.length) throw new MemberImportError('empty')
  if (input.length > 20) throw new MemberImportError('limit')
  const seen = new Set<string>()
  return input.map((entry: unknown, index) => {
    let candidate: unknown
    if (typeof entry === 'string') {
      const riotId = parseRiotId(entry)
      if (!riotId) throw new MemberImportError('member', index + 1)
      candidate = { serverId: defaultServerId.trim(), ...riotId }
    } else if (entry && typeof entry === 'object') {
      const row = entry as Record<string, unknown>
      const alternates = row.alternateAccounts
      if (alternates !== undefined && !Array.isArray(alternates))
        throw new MemberImportError('member', index + 1)
      candidate = {
        serverId: row.serverId ?? defaultServerId.trim(),
        ...riotIdentity(row),
        ...(alternates?.length ? { alternateAccounts: alternates.map(alternateCandidate) } : {})
      }
    }
    const parsed = MemberAnalysisMemberSchema.safeParse(candidate)
    if (!parsed.success) throw new MemberImportError('member', index + 1)
    // Alternates share the member's server, so a Riot ID may appear only once per server.
    for (const account of [parsed.data, ...(parsed.data.alternateAccounts ?? [])]) {
      const identity = JSON.stringify([
        parsed.data.serverId.toLowerCase(),
        account.gameName.toLowerCase(),
        account.tagLine.toLowerCase()
      ])
      if (seen.has(identity)) throw new MemberImportError('duplicate', index + 1)
      seen.add(identity)
    }
    return parsed.data
  })
}

// The exported file is accepted unchanged by parseMemberImport.
export function serializeMemberExport(members: readonly Member[]) {
  const list = members.map(({ serverId, gameName, tagLine, alternateAccounts }) => ({
    serverId,
    gameName,
    tagLine,
    ...(alternateAccounts?.length
      ? {
          alternateAccounts: alternateAccounts.map(({ gameName, tagLine }) => ({
            gameName,
            tagLine
          }))
        }
      : {})
  }))
  return JSON.stringify({ members: list }, null, 2) + '\n'
}

export function downloadMemberExport(members: readonly Member[]) {
  const file = new Blob([serializeMemberExport(members)], { type: 'application/json' })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = MEMBER_EXPORT_FILE_NAME
  try {
    // Electron handles the download and presents the existing save dialog.
    link.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }
}
