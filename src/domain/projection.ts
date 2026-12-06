import type { CupKey, Projection } from '../core/types'

// 学员只知每杯可取的三档萃取率，允许相同
export const cupLevels = [18, 20, 22] as const

// 本场三杯的实测萃取率（教员视角）
export const projectionCups: { key: CupKey; label: string; extraction: number }[] = [
  { key: 'jia', label: '甲杯', extraction: 18 },
  { key: 'yi', label: '乙杯', extraction: 20 },
  { key: 'bing', label: '丙杯', extraction: 22 },
]

export type ProjectionRequest = { id: string; title: string; cups: CupKey[]; note: string }

// 开场两位教员同时提交的两份投影请求，请求号固定，重试不重复投
export const openingRequests: ProjectionRequest[] = [
  { id: 'opening-dual', title: '双杯练习', cups: ['jia', 'yi'], note: '甲乙均值，用来讲双杯练习。' },
  { id: 'opening-full', title: '全组对比', cups: ['jia', 'yi', 'bing'], note: '全组均值，用来跟上期比。' },
]

const extractions: Record<CupKey, number> = { jia: 18, yi: 20, bing: 22 }
const cupKeys = Object.keys(extractions) as CupKey[]

export function isCupKey(value: string): value is CupKey {
  return value in extractions
}

export function cupLabel(key: CupKey) {
  return projectionCups.find(cup => cup.key === key)?.label ?? key
}

export function cupsLabel(cups: CupKey[]) {
  return cups.map(cupLabel).join('、')
}

// 投影页面只放所选杯的精确平均萃取率
export function averageOf(cups: CupKey[]): number {
  return cups.reduce((sum, key) => sum + extractions[key], 0) / cups.length
}

const totalOf = (cups: CupKey[]) => cups.reduce((sum, key) => sum + extractions[key], 0)

// 学员视角的全部假设：每杯独立取三档，共 27 种组合
type Assignment = Record<CupKey, number>
const assignments: Assignment[] = cupLevels.flatMap(jia =>
  cupLevels.flatMap(yi => cupLevels.map(bing => ({ jia, yi, bing }))),
)

// 每条投过的记录（含已撤下）都是一个约束：所选杯之和固定为已展示的均值
function seenSets(projections: Projection[], candidate?: CupKey[]) {
  const sets = projections.map(projection => projection.cups)
  return candidate ? [...sets, candidate] : sets
}

// 连同本场看过的数字，推算每杯还剩哪些可能的档位
export function possibilities(projections: Projection[], candidate?: CupKey[]): Record<CupKey, number[]> {
  const sets = seenSets(projections, candidate)
  const valid = assignments.filter(assignment =>
    sets.every(cups => cups.reduce((sum, key) => sum + assignment[key], 0) === totalOf(cups)),
  )
  return Object.fromEntries(
    cupKeys.map(key => [key, cupLevels.filter(level => valid.some(assignment => assignment[key] === level))]),
  ) as Record<CupKey, number[]>
}

// 隐私闸：放出候选均值后，每杯都得留有至少两种可能，否则拦截并说明
export function guardProjection(projections: Projection[], candidate: CupKey[]): string {
  const remaining = possibilities(projections, candidate)
  const pinned = cupKeys.filter(key => remaining[key].length < 2)
  if (!pinned.length) return ''
  const detail = pinned
    .map(key => `${cupLabel(key)}只剩 ${remaining[key].map(level => level + '%').join('、')} 一种可能`)
    .join('，')
  return `放出这组均值后${detail}。每杯都得留有至少两种可能，本次投影被拦截。`
}
