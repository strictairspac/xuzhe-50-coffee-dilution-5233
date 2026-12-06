<script setup lang="ts">
import { computed, ref } from 'vue'
import { meta, rowTime } from '../core/workspace'
import type { CupKey } from '../core/types'
import { cupsLabel, openingRequests, possibilities, projectionCups } from '../domain/projection'
import { useWorkspace, workspace } from '../store'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const attempts = ref<Record<string, string>>({})
const boardError = ref('')
const customId = ref(crypto.randomUUID())
const customTitle = ref('')
const customCups = ref<CupKey[]>([])
const customError = ref('')

const projections = computed(() => app.state.projections)
const onAir = computed(() => projections.value.filter(item => !item.withdrawn))
const offAir = computed(() => projections.value.filter(item => item.withdrawn))
const remaining = computed(() => possibilities(projections.value))
const staff = computed(() => app.state.role !== 'reader')

const pct = (value?: number) => (value ?? 0).toFixed(2) + '%'
const statusOf = (id: string) => projections.value.find(item => item.id === id)

// 两份请求同时到达，按顺序逐份判定：能放的先放，放不下的拦截，不会全拦
function submitOpening() {
  const results: Record<string, string> = {}
  for (const request of openingRequests) results[request.id] = workspace.project(request)
  attempts.value = results
}

function toggleCup(key: CupKey) {
  customCups.value = customCups.value.includes(key)
    ? customCups.value.filter(cup => cup !== key)
    : [...customCups.value, key]
}

function submitCustom() {
  customError.value = workspace.project({ id: customId.value, title: customTitle.value, cups: customCups.value })
  if (!customError.value) {
    // 受理后更换请求号；同一请求号重试不会重复投影
    customTitle.value = ''
    customCups.value = []
    customId.value = crypto.randomUUID()
  }
}

function setWithdrawn(id: string, withdrawn: boolean) {
  boardError.value = workspace.setProjectionWithdrawn(id, withdrawn)
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[4]" hint="投影只放所选杯的精确平均萃取率；连同本场看过的数字，每杯都得留有至少两种可能。" />
    <div class="work-grid">
      <div class="result-stack">
        <section class="panel">
          <h2>开场投影请求</h2>
          <p>两位教员同时提交，按到达顺序逐份判定：能放的先放，放不下的拦截，不会全拦。</p>
          <ul class="request-list">
            <li v-for="request in openingRequests" :key="request.id" class="request-row">
              <div>
                <h3>{{ request.title }}</h3>
                <p>{{ request.note }} 选杯：{{ cupsLabel(request.cups) }}。</p>
                <p v-if="attempts[request.id]" class="feedback" role="alert">{{ attempts[request.id] }}</p>
              </div>
              <StatusPill v-if="statusOf(request.id)?.withdrawn === false" tone="good">已投出 · {{ pct(statusOf(request.id)?.average) }}</StatusPill>
              <StatusPill v-else-if="statusOf(request.id)?.withdrawn" tone="neutral">已撤下</StatusPill>
              <StatusPill v-else tone="neutral">待提交</StatusPill>
            </li>
          </ul>
          <div class="actions action-row">
            <AppButton primary :disabled="!staff" @click="submitOpening">同时提交两份投影</AppButton>
            <small>同一请求重试不会重复投影。</small>
          </div>
        </section>
        <form class="panel" novalidate @submit.prevent="submitCustom">
          <h2>自定义投影</h2>
          <div class="form-grid">
            <label class="field"><span>课程名</span><input v-model="customTitle" type="text" placeholder="例如：酸甜对比" :disabled="!staff" /></label>
            <fieldset class="checklist"><legend>选择样杯</legend>
              <label v-for="cup in projectionCups" :key="cup.key">
                <input type="checkbox" :checked="customCups.includes(cup.key)" :disabled="!staff" @change="toggleCup(cup.key)" />{{ cup.label }}
              </label>
            </fieldset>
          </div>
          <div class="actions action-row"><AppButton primary type="submit" :disabled="!staff">提交投影</AppButton></div>
          <p v-if="customError" class="feedback" role="alert">{{ customError }}</p>
        </form>
        <section class="panel">
          <h2>杯样与学员假设</h2>
          <div class="table-scroll"><table>
            <thead><tr><th>样杯</th><th>实测萃取率（教员可见）</th><th>学员可知范围</th></tr></thead>
            <tbody><tr v-for="cup in projectionCups" :key="cup.key">
              <td>{{ cup.label }}</td><td>{{ pct(cup.extraction) }}</td><td>18% / 20% / 22% 三档之一，允许相同</td>
            </tr></tbody>
          </table></div>
        </section>
      </div>
      <div class="result-stack">
        <section class="panel">
          <h2>投影中的数字</h2>
          <ul v-if="onAir.length" class="projection-list">
            <li v-for="item in onAir" :key="item.id" class="projection-item">
              <div class="projection-head"><h3>{{ item.title }}</h3><StatusPill tone="good">投影中</StatusPill></div>
              <strong class="projection-average">{{ pct(item.average) }}</strong>
              <small>{{ cupsLabel(item.cups) }}平均 · {{ rowTime(item.at) }}</small>
              <div class="actions"><AppButton :disabled="!staff" @click="setWithdrawn(item.id, true)">撤下</AppButton></div>
            </li>
          </ul>
          <p v-else class="empty">暂无投影中的数字，请在左侧提交。</p>
          <p v-if="boardError" class="feedback" role="alert">{{ boardError }}</p>
        </section>
        <section v-if="offAir.length" class="panel">
          <h2>已撤下</h2>
          <p>撤下的数字学员已经看过，仍计入隐私判定。</p>
          <ul class="projection-list">
            <li v-for="item in offAir" :key="item.id" class="projection-item">
              <div class="projection-head"><h3>{{ item.title }}</h3><StatusPill tone="neutral">已撤下</StatusPill></div>
              <strong class="projection-average">{{ pct(item.average) }}</strong>
              <small>{{ cupsLabel(item.cups) }}平均 · {{ rowTime(item.at) }}</small>
              <div class="actions"><AppButton :disabled="!staff" @click="setWithdrawn(item.id, false)">重新投出</AppButton></div>
            </li>
          </ul>
        </section>
        <section class="panel">
          <h2>学员剩余可能</h2>
          <p>按本场看过的全部数字推算，每杯至少保留两种可能。</p>
          <ul class="possibility-list">
            <li v-for="cup in projectionCups" :key="cup.key">
              <span>{{ cup.label }}</span>
              <span class="cup-chips"><i v-for="level in remaining[cup.key]" :key="level" class="cup-chip">{{ level }}%</i></span>
              <StatusPill :tone="remaining[cup.key].length >= 2 ? 'good' : 'warn'">{{ remaining[cup.key].length }} 种可能</StatusPill>
            </li>
          </ul>
        </section>
      </div>
    </div>
    <p v-if="!staff" class="feedback">访客仅可查看投影，请切换身份后提交。</p>
  </main>
</template>
