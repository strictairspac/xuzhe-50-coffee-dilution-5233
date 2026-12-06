import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { averageOf, guardProjection, isCupKey } from '../domain/projection'
import { validateFields } from './validation'
import type { Item, Parameters, Projection, Role, Snapshot, State } from './types'

export function createWorkspace() {
  let current: State = readState() ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], projections: [], role: 'operator' }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run: Snapshot = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          result: evaluate(items, parameters),
        }
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
    project(request: { id: string; title: string; cups: string[] }) {
      if (current.role === 'reader') return '访客仅可查看投影。'
      const title = request.title.trim()
      if (!title) return '请填写投影课程名。'
      const cups = [...new Set(request.cups)]
      if (!cups.length) return '请至少选择一杯样杯。'
      if (!cups.every(isCupKey)) return '所选样杯不在本场列表中。'
      // 同一请求重试不重复投：已受理的请求号直接视为成功
      if (current.projections.some(item => item.id === request.id)) return ''
      // 连同本场看过的数字（含已撤下）判定，能放的放，放不下的拦截
      const blocked = guardProjection(current.projections, cups)
      if (blocked) return blocked
      const projection: Projection = {
        id: request.id,
        at: new Date().toISOString(),
        title,
        cups,
        average: averageOf(cups),
        withdrawn: false,
      }
      return commit({ ...current, projections: [projection, ...current.projections] })
    },
    setProjectionWithdrawn(id: string, withdrawn: boolean) {
      if (current.role === 'reader') return '访客仅可查看投影。'
      if (!current.projections.some(item => item.id === id)) return '这条投影记录不存在。'
      // 撤下只改展示状态，记录仍留在“看过”的集合里
      const projections = current.projections.map(item => item.id === id ? { ...item, withdrawn } : item)
      return commit({ ...current, projections })
    },
  }
}

export const workspace = createWorkspace()
