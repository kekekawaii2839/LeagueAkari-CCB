import { metricById, metricHelp, metricName } from '../metrics'
import { analysisRoleName } from '../role-metric-copy'
import { uiLocale, uiText } from '../ui-text'
import {
  type Clause,
  type NodePlace,
  type RowSubject,
  type TreeGroup,
  type TreeLogic,
  type TreeNode,
  type TreeRow,
  clauseField,
  compileNode,
  liveClauses,
  otherLogic
} from './condition-tree'
import { type Metric, type Operator, rangeOperator } from './domain'
import { conditionalMetricId } from './metric-ids'

/**
 * A metric's name, i and format come from the metric catalog, the same as on every page.
 * `unit` is only what a typed bound is read in: percent for rates, seconds or minutes for times.
 */
export function metricCopy(metric: Metric) {
  const id = conditionalMetricId(metric)
  const format = id ? metricById(id)?.format : undefined
  return {
    label: id ? metricName(id) : metric,
    definition: id ? metricHelp(id) : '',
    format,
    unit:
      format === 'pct' || format === 'pp'
        ? '%'
        : format === 'time'
          ? uiText('analysisMetricUnit_seconds')
          : format === 'minutes'
            ? uiText('analysisMetricUnit_minutes')
            : ''
  }
}

/** Names carry no prefix: the subject next to the picker says whose value it is. */
export const metricOptionLabel = (metric: Metric) => metricCopy(metric).label

export const operatorLabels = {
  gte: 'conditionalOpGte',
  gt: 'conditionalOpGt',
  lte: 'conditionalOpLte',
  lt: 'conditionalOpLt',
  eq: 'conditionalOpEq',
  between: 'conditionalOpBetween',
  outside: 'conditionalOpOutside'
} as const satisfies Record<Operator, string>

export const formatValue = (value: number, digits: number) =>
  new Intl.NumberFormat(uiLocale(), {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits
  }).format(value)

const joinLogic = (logic: TreeLogic) =>
  uiText(logic === 'and' ? 'conditionalJoinAnd' : 'conditionalJoinOr')

export const joinWord = (logic: TreeLogic) =>
  uiText(logic === 'and' ? 'conditionalTreeJoinAnd' : 'conditionalTreeJoinOr')

/** The more-actions menu: the keyboard way to do everything dragging does. */
export function nodeMenuOptions(node: TreeNode, place: NodePlace | null) {
  const group = node.kind === 'group'
  const options = [
    {
      key: 'exclude',
      label: uiText(
        node.negate
          ? 'conditionalTreeInclude'
          : group
            ? 'conditionalTreeExcludeGroup'
            : 'conditionalTreeExclude'
      )
    }
  ]
  if (place && place.index > 0) options.push({ key: 'up', label: uiText('conditionalTreeMoveUp') })
  if (place && place.index < place.count - 1)
    options.push({ key: 'down', label: uiText('conditionalTreeMoveDown') })
  if (place && place.index > 0)
    options.push({
      key: 'pair',
      label: uiText('conditionalTreeGroupWithPrevious', {
        logic: joinWord(otherLogic(place.logic))
      })
    })
  if (place?.nested) options.push({ key: 'out', label: uiText('conditionalTreeMoveOut') })
  if (group && !node.negate)
    options.push({ key: 'dissolve', label: uiText('conditionalTreeDissolve') })
  if (!group && node.subject === 'member' && node.clauses[0] && clauseField(node.clauses[0]))
    options.push({ key: 'clause', label: uiText('conditionalTreeAddClauseMember') })
  options.push({
    key: 'duplicate',
    label: uiText(group ? 'conditionalTreeDuplicateGroup' : 'conditionalTreeDuplicate')
  })
  return options
}

export function subjectLabel(subject: RowSubject | null, member: string | null) {
  if (subject === 'member') return member ?? ''
  if (subject === 'game') return uiText('conditionalTreeThisGame')
  if (subject === 'any') return uiText('conditionalTreeAnyMember')
  if (subject === 'all') return uiText('conditionalTreeEveryMember')
  return uiText('conditionalTreeSubject')
}

/** The clause's own words; who it is about comes from its row. */
export function describeCondition(
  clause: Clause,
  championLabel: (canonical: string) => string = (canonical) => canonical
) {
  if (clause.field === 'present') return uiText('conditionalTreePresent')
  if (clause.field === 'champion') {
    const champions = clause.champions.map(championLabel).join(uiText('conditionalTreeListJoin'))
    const several = clause.champions.length > 1
    return uiText(
      clause.negate
        ? several
          ? 'conditionalTreeChampionNoneOf'
          : 'conditionalTreeChampionNot'
        : several
          ? 'conditionalTreeChampionIsOneOf'
          : 'conditionalTreeChampionIs',
      { champions }
    )
  }
  if (clause.field === 'position')
    return uiText(clause.negate ? 'conditionalTreePositionNot' : 'conditionalTreePositionIs', {
      role: clause.role ? analysisRoleName(clause.role) : ''
    })
  if (!clause.metric) return ''
  const { label, unit } = metricCopy(clause.metric)
  // A single match's 胜率 is its result: the sentence reads 「胜负为胜」.
  if (clause.metric === 'winRate')
    return uiText('conditionalTreeOutcomeIs', {
      label: uiText('conditionalOutcome'),
      value: uiText(clause.low === 1 ? 'versionTrendWin' : 'versionTrendLoss')
    })
  const bound = (value: number | null) =>
    unit === '%' && value !== null ? +(value * 100).toPrecision(14) : value
  const [low, high] =
    clause.low !== null && clause.high !== null && clause.low > clause.high
      ? [clause.high, clause.low]
      : [clause.low, clause.high]
  const value = rangeOperator(clause.operator)
    ? uiText('conditionalBounds', { low: bound(low), high: bound(high) })
    : bound(clause.low)
  return uiText('conditionalRuleDescription', {
    label,
    operator: uiText(operatorLabels[clause.operator]),
    value: unit ? uiText('conditionalWithUnit', { label: value, unit }) : value
  })
}

/**
 * Width that shows a small select's chosen label whole (14px text plus padding and arrow),
 * so member names are not cut off while short scopes stay compact.
 */
type LabeledOption = { value?: unknown; label?: unknown; children?: LabeledOption[] }

export function fitSelectWidth(options: LabeledOption[], value: string, min = 120, max = 280) {
  const label = options
    .flatMap((option) => option.children ?? [option])
    .find((option) => option.value === value)?.label
  let width = 48
  for (const char of typeof label === 'string' ? label : '')
    width += /[\u2e80-\uffef]/.test(char) ? 14 : 9
  return `${Math.min(max, Math.max(min, width))}px`
}

const rowHeads = {
  game: 'conditionalTreeHeadGame',
  any: 'conditionalTreeHeadAny',
  all: 'conditionalTreeHeadAll',
  member: 'conditionalTreeHeadMember'
} as const

function describeRow(row: TreeRow, target: Metric, championLabel: (canonical: string) => string) {
  const clauses = liveClauses(row, target).map(({ clause }) => clause)
  if (!row.subject) return ''
  const subject = subjectLabel(row.subject, row.member)
  if (clauses.length === 1) {
    const [clause] = clauses
    return clause.field === 'present'
      ? uiText('conditionalTreePresentText', { member: subject })
      : uiText('conditionalTreeRowText', {
          subject,
          condition: describeCondition(clause, championLabel)
        })
  }
  return uiText('conditionalGroupDescription', {
    conditions:
      uiText(rowHeads[row.subject], { member: subject }) +
      clauses.map((clause) => describeCondition(clause, championLabel)).join(joinLogic(row.join))
  })
}

function describeNode(
  node: TreeNode,
  target: Metric,
  championLabel: (canonical: string) => string
): string | null {
  if (!compileNode(node, target)) return null
  const text =
    node.kind === 'row'
      ? describeRow(node, target, championLabel)
      : uiText('conditionalGroupDescription', {
          conditions: node.children
            .flatMap((child) => describeNode(child, target, championLabel) ?? [])
            .join(joinLogic(node.logic))
        })
  return node.negate ? uiText('conditionalTreeNot', { conditions: text }) : text
}

/** One sentence with explicit brackets and exclusions; unfinished conditions are left out.
 * Empty when no condition applies. */
export function describeTree(
  root: TreeGroup,
  target: Metric,
  championLabel: (canonical: string) => string = (canonical) => canonical
) {
  const parts = root.children.flatMap((child) => describeNode(child, target, championLabel) ?? [])
  return parts.length
    ? uiText('conditionalTreeSummary', { conditions: parts.join(joinLogic(root.logic)) })
    : ''
}
