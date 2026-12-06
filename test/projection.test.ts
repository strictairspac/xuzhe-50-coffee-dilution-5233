// 功能测试：讲评投影的隐私闸、幂等、撤下与中断恢复。
// 运行方式见 test/tsconfig.json 的说明，本文件不参与应用构建。
import { openingRequests, possibilities } from '../src/domain/projection'

// 在加载工作区之前准备浏览器存储替身，模拟同一站点的持久化
const storageData: Record<string, string> = {}
;(globalThis as Record<string, unknown>).localStorage = {
  getItem: (key: string) => storageData[key] ?? null,
  setItem: (key: string, value: string) => { storageData[key] = value },
  removeItem: (key: string) => { delete storageData[key] },
  clear: () => { for (const key in storageData) delete storageData[key] },
}

let failures = 0
function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    console.log('ok   ' + name)
  } else {
    failures++
    console.error('FAIL ' + name + (detail ? ' — ' + detail : ''))
  }
}

function resetStorage() {
  for (const key in storageData) delete storageData[key]
}

async function freshWorkspace() {
  const { createWorkspace } = await import('../src/core/state')
  return createWorkspace()
}

const [dual, full] = openingRequests

async function main() {
  // 1. 未投任何数字时，每杯三档皆有可能
  const open = possibilities([])
  check('初始每杯有三种可能', [open.jia, open.yi, open.bing].every(list => list.length === 3))

  // 2. 开场同时提交：先到的双杯放行，全组被拦截，不全拦
  resetStorage()
  let app = await freshWorkspace()
  const firstDual = app.project(dual)
  const firstFull = app.project(full)
  check('双杯练习（甲乙均值 19%）可投', firstDual === '', firstDual)
  check('全组对比被拦截并说明丙杯', firstFull.includes('丙杯') && firstFull.includes('22%'), firstFull)
  check('拦截后只投出一条记录', app.state().projections.length === 1)
  check('投影的是精确平均值', app.state().projections[0]?.average === 19)
  const afterDual = possibilities(app.state().projections)
  check('双杯投出后甲乙各剩两种、丙仍三种',
    afterDual.jia.length === 2 && afterDual.yi.length === 2 && afterDual.bing.length === 3)

  // 3. 同一请求重试不重复投
  check('双杯请求重试返回成功', app.project(dual) === '')
  check('重试后仍只有一条记录', app.state().projections.length === 1)

  // 4. 撤下也算看过：撤下双杯后全组仍被拦截
  check('撤下双杯', app.setProjectionWithdrawn(dual.id, true) === '')
  check('撤下状态已记录', app.state().projections[0]?.withdrawn === true)
  const afterWithdraw = app.project(full)
  check('撤下后全组仍被拦截', afterWithdraw.includes('丙杯'), afterWithdraw)
  check('重新投出双杯', app.setProjectionWithdrawn(dual.id, false) === '')

  // 5. 中断后恢复已投记录，判定依旧生效
  app = await freshWorkspace()
  check('恢复后投影记录仍在', app.state().projections.length === 1)
  const afterReload = app.project(full)
  check('恢复后全组仍被拦截', afterReload.includes('丙杯'), afterReload)

  // 6. 调换到达顺序：全组先放（20%），双杯被拦截
  resetStorage()
  app = await freshWorkspace()
  check('全组对比（三杯均值 20%）可投', app.project(full) === '')
  check('全组均值为精确值 20', app.state().projections[0]?.average === 20)
  const thenDual = app.project(dual)
  check('随后双杯被拦截', thenDual.includes('丙杯'), thenDual)

  // 7. 单杯投影会直接钉死该杯，必须拦截
  resetStorage()
  app = await freshWorkspace()
  const single = app.project({ id: 'solo', title: '单杯展示', cups: ['jia'] })
  check('单杯投影被拦截', single.includes('甲杯') && single.includes('18%'), single)

  // 8. 相容的双杯均值可以连续放出（不过度拦截）；再放第三组会钉死全部，必须拦截
  resetStorage()
  app = await freshWorkspace()
  check('甲乙均值可投', app.project({ id: 'p1', title: '甲乙', cups: ['jia', 'yi'] }) === '')
  check('甲丙均值可投', app.project({ id: 'p2', title: '甲丙', cups: ['jia', 'bing'] }) === '')
  const afterPairs = possibilities(app.state().projections)
  check('两组双杯均值后每杯恰剩两种可能',
    [afterPairs.jia, afterPairs.yi, afterPairs.bing].every(list => list.length === 2),
    JSON.stringify(afterPairs))
  const thirdPair = app.project({ id: 'p3', title: '乙丙', cups: ['yi', 'bing'] })
  check('第三组双杯均值被拦截', thirdPair.includes('乙杯') && thirdPair.includes('20%'), thirdPair)

  // 9. 自定义请求同一请求号重试不重复投
  const custom = { id: 'lesson-x', title: '酸甜对比', cups: ['jia', 'bing'] }
  check('自定义请求首次可投', app.project(custom) === '')
  check('自定义请求重试返回成功', app.project(custom) === '')
  check('自定义请求只投出一条', app.state().projections.filter(item => item.id === custom.id).length === 1)

  // 10. 校验与身份
  check('空课程名被拦', app.project({ id: 'v1', title: '  ', cups: ['jia'] }).includes('课程名'))
  check('未选杯被拦', app.project({ id: 'v2', title: '空选', cups: [] }).includes('样杯'))
  check('陌生杯号被拦', app.project({ id: 'v3', title: '错杯', cups: ['ding'] }).includes('不在本场'))
  app.role('reader')
  check('访客不能投影', app.project({ id: 'v4', title: '访客', cups: ['jia'] }).includes('访客'))
  check('访客不能撤下', app.setProjectionWithdrawn('p1', true).includes('访客'))

  console.log(failures ? `\n${failures} 项未通过` : '\n全部通过')
  if (failures) throw new Error(failures + ' 项未通过')
}

main()
