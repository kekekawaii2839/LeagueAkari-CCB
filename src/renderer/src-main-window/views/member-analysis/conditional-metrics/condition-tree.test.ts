// sort-imports-ignore
import '../test-i18n'
import type { MemberAnalysisGame, MemberAnalysisPlayerGame } from '@shared/shards/member-analysis'
import { describe, expect, it } from 'vitest'
import {
  type ChampionClause,
  type Clause,
  type MetricClause,
  type RowSubject,
  type TreeGroup,
  type TreeNode,
  type TreeRow,
  branchNode,
  changeClauseField,
  changeSubject,
  compileTree,
  dissolveGroup,
  findNode,
  groupWithPrevious,
  inspectTree,
  moveNode,
  moveOut,
  newClause,
  newGroup,
  newRow,
  removeNode,
  shiftNode,
  tidy
} from './condition-tree'
import { conditionPopulation, validFilter } from './domain'
import { describeTree } from './presentation'

const player = (more: Partial<MemberAnalysisPlayerGame> = {}) =>
  ({
    player: 'Member A',
    role: 'MIDDLE',
    champion: 'Ahri',
    minutes: 25,
    kills: 1,
    deaths: 1,
    assists: 1,
    damage: 10000,
    teamKills: 10,
    ...more
  }) as MemberAnalysisPlayerGame
let nextGame = 0
const game = (
  players: Partial<MemberAnalysisPlayerGame>[],
  more: Partial<MemberAnalysisGame> = {}
) =>
  ({
    gameId: ++nextGame,
    duration: 1800,
    patch: '16.1',
    side: 'Blue',
    win: true,
    players: players.map(player),
    eventDecision: null,
    ...more
  }) as MemberAnalysisGame
const champion = (names: string[], negate = false): ChampionClause => ({
  ...(newClause('champion') as ChampionClause),
  champions: names,
  negate
})
const metric = (
  key: NonNullable<MetricClause['metric']>,
  operator: MetricClause['operator'],
  low: number | null,
  high: number | null = null
): MetricClause => ({ ...(newClause(key) as MetricClause), operator, low, high })
const row = (subject: RowSubject, member: string | null, ...clauses: Clause[]) =>
  newRow({ subject, member, clauses })
const anyone = (...clauses: Clause[]) => row('any', null, ...clauses)
const everyone = (...clauses: Clause[]) => row('all', null, ...clauses)
const ofGame = (...clauses: Clause[]) => row('game', null, ...clauses)
const named = (member: string, ...clauses: Clause[]) => row('member', member, ...clauses)
const excluded = <T extends TreeNode>(node: T): T => ({ ...node, negate: true })
const tree = (...children: TreeNode[]) => newGroup({ children })
const ids = (games: MemberAnalysisGame[], root: TreeGroup) => {
  const { matched, unknown } = conditionPopulation(games, compileTree(root, 'winRate'))
  return { matched: matched.map((sample) => sample.gameId), unknown }
}
const allIds = (node: TreeNode): string[] =>
  node.kind === 'row'
    ? [node.id, ...node.clauses.map((clause) => clause.id)]
    : [node.id, ...node.children.flatMap(allIds)]
/** The tree's shape by kind and join, for comparing edits without ids. */
const shape = (node: TreeNode): unknown =>
  node.kind === 'row'
    ? `${node.negate ? '!' : ''}${node.subject}:${node.member ?? ''}`
    : { [`${node.negate ? '!' : ''}${node.logic}`]: node.children.map(shape) }

const B = { player: 'Member B', role: 'TOP' as const }
const noAhri = game([{ champion: 'Lux' }, { ...B, champion: 'Garen' }])
const aOnAhri = game([{}, { ...B, champion: 'Garen' }])
const bOnAhri = game([{ champion: 'Lux' }, { ...B, champion: 'Ahri' }])
const unidentified = game([{ champion: '-1' }, { ...B, champion: 'Garen' }])
const bAbsent = game([{ champion: 'Lux' }])
const sample = [noAhri, aOnAhri, bOnAhri, unidentified, bAbsent]

describe('condition tree semantics', () => {
  it('reads an excluded any-member row as “no member”, unlike “any member is not”', () => {
    const noMember = tree(excluded(anyone(champion(['Ahri']))))
    expect(ids(sample, noMember)).toEqual({
      matched: [noAhri.gameId, bAbsent.gameId],
      // The unidentified pick could still be Ahri: unknown, not a match.
      unknown: 1
    })
    const anyIsNot = tree(anyone(champion(['Ahri'], true)))
    expect(ids(sample, anyIsNot).matched).toEqual(sample.map((g) => g.gameId))
    expect(ids(sample, tree(everyone(champion(['Ahri'], true))))).toEqual(ids(sample, noMember))
  })

  it('treats an absent named member as not meeting the row, so excluding it keeps the game', () => {
    const bAhri = named('Member B', champion(['Ahri']))
    expect(ids(sample, tree(bAhri)).matched).toEqual([bOnAhri.gameId])
    expect(ids(sample, tree(excluded(bAhri)))).toEqual({
      matched: [noAhri.gameId, aOnAhri.gameId, unidentified.gameId, bAbsent.gameId],
      unknown: 0
    })
    const present = named('Member B', newClause('present'))
    expect(ids(sample, tree(present)).matched).toEqual(
      [noAhri, aOnAhri, bOnAhri, unidentified].map((g) => g.gameId)
    )
    expect(ids(sample, tree(excluded(present)))).toEqual({ matched: [bAbsent.gameId], unknown: 0 })
  })

  it('holds a row’s conditions on one member, unlike separate rows', () => {
    const games = [
      game([{ kills: 5 }]), // Ahri and kills on the same member
      game([{ kills: 0 }, { ...B, champion: 'Lux', kills: 5 }]) // Ahri, kills on another
    ]
    const sameMember = tree(anyone(champion(['Ahri']), metric('member:killsPG', 'gte', 4)))
    expect(ids(games, sameMember).matched).toEqual([games[0].gameId])
    const separately = tree(anyone(champion(['Ahri'])), anyone(metric('member:killsPG', 'gte', 4)))
    expect(ids(games, separately).matched).toEqual(games.map((g) => g.gameId))
    const either = tree({ ...sameMember.children[0], join: 'or' } as TreeRow)
    expect(ids(games, either).matched).toEqual(games.map((g) => g.gameId))
  })

  it('combines match rows with member rows and lets definite branches settle missing data', () => {
    const shortGame = game([{}], { duration: 1000, tower20Diff: 3 })
    const towerUp = game([{ champion: 'Lux' }], { tower20Diff: 1 })
    const towerDown = game([{}], { tower20Diff: -1 })
    const root = newGroup({
      logic: 'or',
      children: [ofGame(metric('tower20Diff', 'gt', 0)), anyone(champion(['Ahri']))]
    })
    // The short game has no 20-minute tower value, but Ahri settles the OR.
    expect(ids([shortGame, towerUp, towerDown], root).matched).toEqual([
      shortGame.gameId,
      towerUp.gameId,
      towerDown.gameId
    ])
    expect(ids([shortGame], tree(ofGame(metric('tower20Diff', 'gt', 0))))).toEqual({
      matched: [],
      unknown: 1
    })
  })

  it('reads a reversed range as the same range and leaves unfinished or misplaced rows out', () => {
    const games = [0, 1, 2, 3].map((tower20Diff) => game([{}], { tower20Diff }))
    expect(ids(games, tree(ofGame(metric('tower20Diff', 'between', 2, 1)))).matched).toEqual(
      ids(games, tree(ofGame(metric('tower20Diff', 'between', 1, 2)))).matched
    )
    expect(ids(games, tree(ofGame(metric('tower20Diff', 'outside', 2, 1)))).matched).toEqual([
      games[0].gameId,
      games[3].gameId
    ])
    const unfinished = tree(
      newRow(),
      ofGame(metric('tower20Diff', 'gte', null)),
      ofGame(metric('tower20Diff', 'between', 1, null)),
      anyone(champion([])),
      // Member data about the match, or match data about a member, does not fit.
      ofGame(metric('member:dpm', 'gte', 1)),
      anyone(metric('tower20Diff', 'gte', 1)),
      row('member', null, metric('member:dpm', 'gte', 1)),
      newGroup()
    )
    expect(compileTree(unfinished, 'winRate').children).toEqual([])
    expect(ids(games, unfinished).matched).toHaveLength(games.length)
    // Rows on the observed metric wait instead of being deleted.
    const observed = tree(
      ofGame(metric('winRate', 'eq', 1)),
      ofGame(metric('tower20Diff', 'gte', 2))
    )
    expect(compileTree(observed, 'winRate').children).toHaveLength(1)
    expect(compileTree(observed, 'tower20Diff').children).toHaveLength(1)
    expect(validFilter(compileTree(observed, 'gold15'), 'gold15')).toBe(true)
  })
})

describe('condition tree editing', () => {
  const a = ofGame(metric('tower20Diff', 'gt', 0))
  const b = anyone(champion(['Ahri']))
  const c = named('Member B', champion(['Lux']))

  it('pairs a row with a copy under the opposite join, keeping results until the copy changes', () => {
    const root = tree(a, b)
    const { root: branched, copy } = branchNode(root, b.id)
    expect(shape(branched)).toEqual({
      and: ['game:', { or: ['any:', 'any:'] }]
    })
    expect(ids(sample, branched)).toEqual(ids(sample, root))
    const everyId = allIds(branched)
    expect(new Set(everyId).size).toBe(everyId.length)
    const copied = findNode(branched, copy!)!.node as TreeRow
    expect(copied.clauses[0]).toMatchObject({ field: 'champion', champions: ['Ahri'] })
    // Inside an “or” level the copy is joined by “and”.
    const nested = findNode(branched, copy!)!.parent
    expect(shape(branchNode(branched, copy!).root)).toEqual({
      and: ['game:', { or: ['any:', { and: ['any:', 'any:'] }] }]
    })
    expect(nested.logic).toBe('or')
  })

  it('drops onto a row as a new group with the opposite join and tidies what is left', () => {
    const root = tree(a, newGroup({ logic: 'or', children: [b, c] }))
    const combined = moveNode(root, c.id, a.id, 'combine')
    // B's group kept one item, so it gave way to it.
    expect(shape(combined)).toEqual({ and: [{ or: ['game:', 'member:Member B'] }, 'any:'] })
    expect(shape(moveNode(root, a.id, b.id, 'before'))).toEqual({
      and: [{ or: ['game:', 'any:', 'member:Member B'] }]
    })
    expect(shape(moveNode(root, a.id, root.children[1].id, 'end'))).toEqual({
      and: [{ or: ['any:', 'member:Member B', 'game:'] }]
    })
    // A group never moves into itself.
    expect(moveNode(root, root.children[1].id, b.id, 'combine')).toBe(root)
  })

  it('passes an excluded group’s exclusion to its last item and removes empty groups', () => {
    const root = tree(excluded(newGroup({ children: [excluded(b), c] })), newGroup())
    const tidied = removeNode(root, c.id)
    // Excluding an excluded row includes it again.
    expect(shape(tidied)).toEqual({ and: ['any:'] })
    expect(tidy(tree(newGroup({ children: [newGroup()] })))).toMatchObject({ children: [] })
  })

  it('moves, groups, ungroups and leaves groups like dragging does', () => {
    const root = tree(a, b, c)
    expect(shape(shiftNode(root, c.id, -1))).toEqual({ and: ['game:', 'member:Member B', 'any:'] })
    expect(shiftNode(root, a.id, -1)).toBe(root)
    const paired = groupWithPrevious(root, c.id)
    expect(shape(paired)).toEqual({ and: ['game:', { or: ['any:', 'member:Member B'] }] })
    expect(shape(groupWithPrevious(paired, paired.children[1].id))).toEqual({
      and: [{ or: ['game:', 'any:', 'member:Member B'] }]
    })
    expect(shape(moveOut(paired, c.id))).toEqual({ and: ['game:', 'any:', 'member:Member B'] })
    expect(shape(dissolveGroup(paired, paired.children[1].id))).toEqual(shape(root))
  })

  it('keeps conditions between members, and restarts them between the match and members', () => {
    const memberRow = named('Member B', newClause('present'), champion(['Ahri']))
    expect(changeSubject(memberRow, 'member', 'Member A')).toMatchObject({
      member: 'Member A',
      clauses: memberRow.clauses
    })
    // Presence only describes a named member.
    expect(changeSubject(memberRow, 'any', null).clauses).toEqual([memberRow.clauses[1]])
    const toGame = changeSubject(memberRow, 'game', null)
    expect(toGame).toMatchObject({ subject: 'game', member: null })
    expect(toGame.clauses).toEqual([expect.objectContaining({ field: 'metric', metric: null })])
  })

  it('restarts values when a clause changes field', () => {
    const strict = metric('member:dpm', 'gt', 300)
    expect(changeClauseField(strict, 'member:killsPG')).toMatchObject({
      id: strict.id,
      operator: 'gt',
      low: null
    })
    expect(changeClauseField(strict, 'winRate')).toMatchObject({ operator: 'eq', low: 1 })
    expect(changeClauseField(strict, 'champion')).toMatchObject({ id: strict.id, champions: [] })
  })
})

describe('condition tree status and summary', () => {
  it('counts each row and group alone after its own exclusion and marks waiting clauses', () => {
    const noMember = excluded(anyone(champion(['Ahri'])))
    const waiting = metric('tower20Diff', 'gte', null)
    const observed = metric('winRate', 'eq', 1)
    const pair = newGroup({ logic: 'or', children: [ofGame(waiting), ofGame(observed)] })
    const { status, clauses, inactive } = inspectTree(tree(noMember, pair), 'winRate', sample)
    expect(status.get(noMember.id)).toEqual({ state: 'active', hits: 2 })
    expect(status.get(pair.children[1].id)).toEqual({ state: 'target' })
    expect(status.get(pair.id)).toEqual({ state: 'incomplete' })
    expect(clauses.get(waiting.id)).toBe('incomplete')
    expect(inactive).toBe(2)
  })

  it('summarizes subjects, same-member conditions, brackets and exclusions', () => {
    const root = tree(
      ofGame(metric('gameDuration', 'gt', 35)),
      newGroup({
        logic: 'or',
        children: [
          named('Member A', metric('member:kda', 'gte', 4)),
          named('Member B', metric('member:kda', 'gte', 4))
        ]
      }),
      excluded(anyone(champion(['Lux', 'Garen']))),
      named('Member B', newClause('present'))
    )
    expect(describeTree(root, 'winRate')).toBe(
      '条件：本局的对局时长 > 35 分钟' +
        ' 且 （Member A的KDA ≥ 4 或 Member B的KDA ≥ 4）' +
        ' 且 排除「任意一名成员的英雄是Lux、Garen之一」' +
        ' 且 Member B 在场'
    )
    const sameMember = tree(anyone(champion(['Ahri']), metric('member:kda', 'gte', 4)))
    expect(describeTree(sameMember, 'winRate')).toBe('条件：（同一名成员：英雄是Ahri 且 KDA ≥ 4）')
    expect(describeTree(tree(newRow()), 'winRate')).toBe('')
  })
})
