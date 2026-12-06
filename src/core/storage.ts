import { meta } from './workspace'
import type { State } from './types'

const key = meta.slug + ':workspace:v1'

export function readState(): State | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
    if (!['operator', 'reviewer', 'reader'].includes(data.role)) return
    // 中断后恢复已投记录；旧存档没有投影字段时按空记录迁移
    const projections = Array.isArray(data.projections) ? data.projections.filter(isProjection) : []
    return { ...data, projections }
  } catch {
    return undefined
  }
}

function isProjection(entry: unknown): entry is State['projections'][number] {
  if (!entry || typeof entry !== 'object') return false
  const projection = entry as Record<string, unknown>
  return typeof projection.id === 'string' && typeof projection.title === 'string'
    && typeof projection.at === 'string' && typeof projection.average === 'number'
    && Array.isArray(projection.cups) && typeof projection.withdrawn === 'boolean'
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
