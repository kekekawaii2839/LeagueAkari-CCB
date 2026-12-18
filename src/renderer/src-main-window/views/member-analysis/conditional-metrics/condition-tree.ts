import type { MemberAnalysisGame } from '@shared/shards/member-analysis'

import {
  type FilterNode,
  type Group,
  type Metric,
  type Operator,
  conditionPopulation,
  rangeOperator,
  validFilter
} from './domain'
import { type Player, memberScope, observationOnly } from './metric-catalog'

/**
 * The condition editor's own model. Each row first says whom it is about, then holds one or
 * more conditions about that subject. Rows and groups at one level are joined by that level's
 * “and” or “or”; a group exists only where a different join is needed. Any row or group can be
 * excluded. It compiles to the domain filter, which owns evaluation.
 */
export type TreeLogic = 'and' | 'or'
/** The match itself, any one present member, every present member, or one named member. */
export type RowSubject = 'game' | 'any' | 'all' | 'member'

type ClauseBase = { id: string }
export type MetricClause = ClauseBase & {
  field: 'metric'
  metric: Metric | null
  operator: Operator
  low: number | null
  high: number | null
}
export type ChampionClause = ClauseBase & {
  field: 'champion'
  negate: boolean
  champions: string[]
}
export type PositionClause = ClauseBase & {
  field: 'position'
  negate: boolean
  role: Player['role'] | null
}
/** The named member played in the match. */
export type PresenceClause = ClauseBase & { field: 'present' }
export type Clause = MetricClause | ChampionClause | PositionClause | PresenceClause
export type ClauseField = Metric | 'champion' | 'position' | 'present'

export type TreeRow = {
  id: string
  kind: 'row'
  subject: RowSubject | null
  member: string | null
  negate: boolean
  /** How the row's own conditions join; they all apply to the same member. */
  join: TreeLogic
  clauses: Clause[]
}
export type TreeGroup = {
  id: string
  kind: 'group'
  negate: boolean
  logic: TreeLogic
  children: TreeNode[]
}
export type TreeNode = TreeRow | TreeGroup

const newId = () => crypto.randomUUID()
export const otherLogic = (logic: TreeLogic): TreeLogic => (logic === 'and' ? 'or' : 'and')

export function newClause(field: ClauseField | null = null): Clause {
  const id = newId()
  if (field === 'champion') return { id, field, negate: false, champions: [] }
  if (field === 'position') return { id, field, negate: false, role: null }
  if (field === 'present') return { id, field }
  return {
    id,
    field: 'metric',
    metric: field,
    operator: field === 'winRate' ? 'eq' : 'gte',
    low: field === 'winRate' ? 1 : null,
    high: null
  }
}

export function newRow(patch: Partial<Omit<TreeRow, 'id' | 'kind'>> = {}): TreeRow {
  return {
    id: newId(),
    kind: 'row',
    subject: null,
    member: null,
    negate: false,
    join: 'and',
    clauses: [newClause()],
    ...patch
  }
}

export function newGroup(patch: Partial<Omit<TreeGroup, 'id' | 'kind'>> = {}): TreeGroup {
  return { id: newId(), kind: 'group', negate: false, logic: 'and', children: [], ...patch }
}

export const clauseField = (clause: Clause): ClauseField | null =>
  clause.field === 'metric' ? clause.metric : clause.field

/** Whether a field can describe this subject: match data for the match, member data otherwise. */
export function fieldFits(subject: RowSubject, field: ClauseField) {
  if (field === 'present') return subject === 'member'
  const member = field === 'champion' || field === 'position' || memberScope(field)
  return subject === 'game' ? !member : member
}

/** A field changes what a clause means, so its values restart. */
export function changeClauseField(clause: Clause, field: ClauseField): Clause {
  if (clauseField(clause) === field) return clause
  const next = newClause(field)
  if (
    next.field === 'metric' &&
    clause.field === 'metric' &&
    field !== 'winRate' &&
    clause.metric !== 'winRate'
  )
    next.operator = clause.operator
  return { ...next, id: clause.id }
}

/**
 * Another member of the same kind keeps the row's conditions; between the match and members
 * the conditions no longer fit and start again.
 */
export function changeSubject(row: TreeRow, subject: RowSubject, member: string | null): TreeRow {
  const kept =
    row.subject !== null && (row.subject === 'game') === (subject === 'game')
      ? row.clauses.filter((clause) => {
          const field = clauseField(clause)
          return field === null || fieldFits(subject, field)
        })
      : []
  return {
    ...row,
    subject,
    member: subject === 'member' ? member : null,
    join: kept.length > 1 ? row.join : 'and',
    clauses: kept.length ? kept : [newClause()]
  }
}

/** Replace one node by zero, one or several nodes; unchanged branches keep their identity. */
function replaceNode(
  root: TreeGroup,
  id: string,
  replace: (node: TreeNode) => TreeNode[]
): TreeGroup {
  const visit = (group: TreeGroup): TreeGroup => {
    let changed = false
    const children = group.children.flatMap((child) => {
      if (child.id === id) {
        changed = true
        return replace(child)
      }
      if (child.kind === 'row') return [child]
      const next = visit(child)
      changed ||= next !== child
      return [next]
    })
    return changed ? { ...group, children } : group
  }
  return visit(root)
}

export function findNode(
  root: TreeGroup,
  id: string
): { node: TreeNode; parent: TreeGroup; index: number } | null {
  for (const [index, child] of root.children.entries()) {
    if (child.id === id) return { node: child, parent: root, index }
    if (child.kind === 'group') {
      const found = findNode(child, id)
      if (found) return found
    }
  }
  return null
}

const contains = (node: TreeNode, id: string): boolean =>
  node.id === id || (node.kind === 'group' && node.children.some((child) => contains(child, id)))

function withNewIds<T extends TreeNode>(node: T): T {
  return node.kind === 'group'
    ? { ...node, id: newId(), children: node.children.map(withNewIds) }
    : { ...node, id: newId(), clauses: node.clauses.map((clause) => ({ ...clause, id: newId() })) }
}

/**
 * A group with one item means that item, so it gives way to it (an excluded group passes the
 * exclusion on); an empty group disappears. The root always stays.
 */
export function tidy(root: TreeGroup): TreeGroup {
  const visit = (group: TreeGroup): TreeGroup => {
    let changed = false
    const children = group.children.flatMap((child): TreeNode[] => {
      if (child.kind === 'row') return [child]
      const next = visit(child)
      if (!next.children.length) {
        changed = true
        return []
      }
      if (next.children.length === 1) {
        changed = true
        const [only] = next.children
        return [next.negate ? { ...only, negate: !only.negate } : only]
      }
      changed ||= next !== child
      return [next]
    })
    return changed ? { ...group, children } : group
  }
  return visit(root)
}

export const updateNode = (root: TreeGroup, id: string, update: (node: TreeNode) => TreeNode) =>
  replaceNode(root, id, (node) => [update(node)])
export const removeNode = (root: TreeGroup, id: string) => tidy(replaceNode(root, id, () => []))
export const appendChild = (root: TreeGroup, groupId: string, child: TreeNode) =>
  groupId === root.id
    ? { ...root, children: [...root.children, child] }
    : updateNode(root, groupId, (node) =>
        node.kind === 'group' ? { ...node, children: [...node.children, child] } : node
      )
export const duplicateNode = (root: TreeGroup, id: string) =>
  replaceNode(root, id, (node) => [node, withNewIds(node)])
/** Its items join the surrounding level and take that level's join. */
export const dissolveGroup = (root: TreeGroup, id: string) =>
  tidy(replaceNode(root, id, (node) => (node.kind === 'group' ? node.children : [node])))

/**
 * Pairs a node with a copy of itself under the opposite join, so “A” becomes “A or A′” inside
 * an “and” level. Returns the copy's id so its subject can be changed next.
 */
export function branchNode(root: TreeGroup, id: string): { root: TreeGroup; copy: string | null } {
  const found = findNode(root, id)
  if (!found) return { root, copy: null }
  const copy = withNewIds(found.node)
  const logic = otherLogic(found.parent.logic)
  return {
    root: replaceNode(root, id, (node) => [newGroup({ logic, children: [node, copy] })]),
    copy: copy.id
  }
}

/**
 * before/after: next to a node at its level. combine: with a row, as a new group whose join is
 * the opposite of that level's (two items joined like their level need no group). start/end:
 * first or last inside a group. A node never moves into itself.
 */
export type DropZone = 'before' | 'after' | 'combine' | 'start' | 'end'

export function canMove(root: TreeGroup, id: string, target: string, zone: DropZone) {
  const moving = findNode(root, id)
  if (!moving || contains(moving.node, target)) return false
  if (target === root.id) return zone === 'end' || zone === 'start'
  const at = findNode(root, target)
  if (!at) return false
  if (zone === 'combine') return at.node.kind === 'row'
  if (zone === 'start' || zone === 'end') return at.node.kind === 'group'
  return true
}

export function moveNode(root: TreeGroup, id: string, target: string, zone: DropZone): TreeGroup {
  if (!canMove(root, id, target, zone)) return root
  const moving = findNode(root, id)!.node
  // Remove first without tidying, so the target keeps its place while the node is away.
  const without = replaceNode(root, id, () => [])
  let next: TreeGroup
  if (zone === 'start' || zone === 'end') {
    const into = (group: TreeGroup): TreeGroup => ({
      ...group,
      children: zone === 'start' ? [moving, ...group.children] : [...group.children, moving]
    })
    next =
      target === without.id
        ? into(without)
        : updateNode(without, target, (node) => (node.kind === 'group' ? into(node) : node))
  } else {
    const at = findNode(without, target)!
    const logic = otherLogic(at.parent.logic)
    // A dropped group that already joins this way adds its items rather than another bracket.
    const added =
      moving.kind === 'group' && !moving.negate && moving.logic === logic
        ? moving.children
        : [moving]
    next = replaceNode(without, target, (node) =>
      zone === 'combine'
        ? [newGroup({ logic, children: [node, ...added] })]
        : zone === 'before'
          ? [moving, node]
          : [node, moving]
    )
  }
  return tidy(next)
}

/** Keyboard and menu equivalents of dragging, within the node's own level. */
export function shiftNode(root: TreeGroup, id: string, step: -1 | 1): TreeGroup {
  const found = findNode(root, id)
  const neighbour = found?.parent.children[found.index + step]
  if (!found || !neighbour) return root
  return moveNode(root, id, neighbour.id, step < 0 ? 'before' : 'after')
}
export function groupWithPrevious(root: TreeGroup, id: string): TreeGroup {
  const found = findNode(root, id)
  const previous = found?.parent.children[found.index - 1]
  if (!found || !previous) return root
  if (previous.kind === 'row') return moveNode(root, id, previous.id, 'combine')
  // A group with the opposite join already reads as “previous … or this”.
  return previous.logic !== found.parent.logic
    ? moveNode(root, id, previous.id, 'end')
    : tidy(
        replaceNode(
          replaceNode(root, id, () => []),
          previous.id,
          (node) => [
            newGroup({ logic: otherLogic(found.parent.logic), children: [node, found.node] })
          ]
        )
      )
}
export function moveOut(root: TreeGroup, id: string): TreeGroup {
  const found = findNode(root, id)
  if (!found || found.parent.id === root.id) return root
  return moveNode(root, id, found.parent.id, 'after')
}

function bind(
  subject: Exclude<RowSubject, 'game'>,
  member: string | null,
  child: FilterNode,
  id: string
) {
  if (subject === 'member')
    return member ? ({ id, kind: 'player', member, children: [child] } satisfies Group) : null
  return { id, kind: subject === 'any' ? 'anyone' : 'everyone', children: [child] } satisfies Group
}
const negated = (negate: boolean, node: FilterNode, id: string): FilterNode =>
  negate ? { id, kind: 'not', children: [node] } : node

/** Null while the clause is unfinished or uses the observed metric; it then takes no part. */
export function compileClause(clause: Clause, target: Metric): FilterNode | null {
  if (clause.field === 'present') return { id: clause.id, kind: 'present' }
  if (clause.field === 'champion') {
    if (!clause.champions.length) return null
    const pick: FilterNode = {
      id: `${clause.id}:pick`,
      kind: 'champion',
      champions: clause.champions
    }
    return negated(clause.negate, pick, clause.id)
  }
  if (clause.field === 'position') {
    if (!clause.role) return null
    const role: FilterNode = { id: `${clause.id}:role`, kind: 'position', role: clause.role }
    return negated(clause.negate, role, clause.id)
  }
  if (!clause.metric || observationOnly(clause.metric)) return null
  const range = rangeOperator(clause.operator)
  // A reversed range is read as the same range rather than as an empty one.
  const swap = range && clause.low !== null && clause.high !== null && clause.low > clause.high
  const leaf: FilterNode = {
    id: clause.id,
    kind: 'rule',
    metric: clause.metric,
    operator: clause.operator,
    low: swap ? clause.high : clause.low,
    high: range ? (swap ? clause.low : clause.high) : null
  }
  return validFilter(leaf, target, false, true) ? leaf : null
}

/** The row's clauses that take part: finished, fitting its subject and not the observed metric. */
export function liveClauses(row: TreeRow, target: Metric) {
  const subject = row.subject
  if (!subject || (subject === 'member' && !row.member)) return []
  return row.clauses.flatMap((clause) => {
    const field = clauseField(clause)
    const compiled = field && fieldFits(subject, field) ? compileClause(clause, target) : null
    return compiled ? [{ clause, compiled }] : []
  })
}

export function compileRow(row: TreeRow, target: Metric): FilterNode | null {
  const parts = liveClauses(row, target).map(({ compiled }) => compiled)
  if (!parts.length || !row.subject) return null
  const body: FilterNode =
    parts.length === 1 ? parts[0] : { id: `${row.id}:join`, kind: row.join, children: parts }
  const bound =
    row.subject === 'game' ? body : bind(row.subject, row.member, body, `${row.id}:subject`)
  return bound && negated(row.negate, bound, `${row.id}:not`)
}

export function compileNode(node: TreeNode, target: Metric): FilterNode | null {
  if (node.kind === 'row') return compileRow(node, target)
  const children = node.children.flatMap((child) => compileNode(child, target) ?? [])
  if (!children.length) return null
  return negated(node.negate, { id: node.id, kind: node.logic, children }, `${node.id}:not`)
}

/** The root is never excluded; with nothing active, every game matches. */
export function compileTree(root: TreeGroup, target: Metric): Group {
  const children = root.children.flatMap((child) => compileNode(child, target) ?? [])
  return { id: root.id, kind: children.length ? root.logic : 'and', children }
}

export type NodeStatus = { state: 'active'; hits: number } | { state: 'target' | 'incomplete' }
export type ClauseStatus = 'live' | 'target' | 'incomplete'

/**
 * Per row and group: whether it takes part and, if so, how many games it keeps on its own,
 * after its own exclusion. Per clause: whether it takes part. Siblings do not apply.
 */
export function inspectTree(root: TreeGroup, target: Metric, games: MemberAnalysisGame[]) {
  const status = new Map<string, NodeStatus>()
  const clauses = new Map<string, ClauseStatus>()
  let inactive = 0
  const visit = (node: TreeNode) => {
    if (node.kind === 'group') node.children.forEach(visit)
    else {
      const live = new Set(liveClauses(node, target).map(({ clause }) => clause.id))
      for (const clause of node.clauses) {
        const state: ClauseStatus = live.has(clause.id)
          ? 'live'
          : clause.field === 'metric' && clause.metric === target
            ? 'target'
            : 'incomplete'
        clauses.set(clause.id, state)
        if (state !== 'live') inactive++
      }
    }
    const compiled = compileNode(node, target)
    if (compiled) {
      const filter: Group = { id: `${node.id}:hits`, kind: 'and', children: [compiled] }
      status.set(node.id, {
        state: 'active',
        hits: conditionPopulation(games, filter).matched.length
      })
    } else
      status.set(node.id, {
        state:
          node.kind === 'row' && node.clauses.some((clause) => clauses.get(clause.id) === 'target')
            ? 'target'
            : 'incomplete'
      })
  }
  root.children.forEach(visit)
  return { status, clauses, inactive }
}

/** Node actions shared by the drag handle, the more-actions menu and the row buttons. */
export type NodeAction =
  'exclude' | 'up' | 'down' | 'pair' | 'out' | 'dissolve' | 'duplicate' | 'branch' | 'remove'
export type NodePlace = {
  parent: string
  logic: TreeLogic
  index: number
  count: number
  nested: boolean
}

/** What every row and group of one editor shares; actions address nodes by id. */
export type TreeEditor = {
  target: Metric
  members: string[]
  /** How many games of the current sample each member played. */
  memberGames: Map<string, number>
  /** Champions the member (or anyone, for `null`) picked in the current sample. */
  championsFor: (member: string | null) => string[]
  status: Map<string, NodeStatus>
  clauses: Map<string, ClauseStatus>
  update: (id: string, update: (node: TreeNode) => TreeNode) => void
  append: (groupId: string, child: TreeNode) => void
  /** Switches a level between “and” and “or”, the root included. */
  toggleLogic: (groupId: string) => void
  act: (id: string, action: NodeAction) => void
  place: (id: string) => NodePlace | null
  /** A row whose subject choice should open once it is shown. */
  opening: string | null
  opened: (id: string) => void
  /** The node being dragged and where it would land. */
  dragging: string | null
  drop: { id: string; zone: DropZone } | null
}
