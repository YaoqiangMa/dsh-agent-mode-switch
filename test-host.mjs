// Standalone logic test for host.js (no DSH runtime required).
// Run:  ELECTRON_RUN_AS_NODE=1  "<DeepSeek Harness.exe>"  test-host.mjs
import assert from 'node:assert/strict'
import { apply, matchesPreset, displayName } from './host.js'

const presets = [
  { id: 'standard', name: 'standard', isDefault: true },
  { id: 'chat', name: 'chat' },
  { id: 'ptc', name: 'ptc' },
  { id: 'minimal', name: 'minimal' },
  { id: 'cordis', name: 'cordis' },
  { id: 'gone', name: 'gone', broken: true },
]

let registered = null
const listeners = new Map()
const state = { current: 'standard', status: 'idle', openTurnStartSeq: null, recomposed: [], maintenanceBusy: false }

const ctx = {
  effect(fn) {
    return fn()
  },
  on(event, handler) {
    listeners.set(event, handler)
    return () => {
      if (listeners.get(event) === handler) listeners.delete(event)
    }
  },
  commands: {
    register(def) {
      registered = def
      return () => {}
    },
  },
  agentPresets: {
    async list() {
      return presets
    },
    composedPreset() {
      return state.current
    },
    async recompose(_ctx, id) {
      state.recomposed.push(id)
      return { id }
    },
  },
  agents: {
    turnBoundaryOf() {
      return { openTurnStartSeq: state.openTurnStartSeq }
    },
  },
}

apply(ctx)
assert.ok(registered, 'command registered')
assert.equal(registered.name, 'mode')
assert.equal(typeof registered.handler, 'function')

let appended = null
const agent = {
  get status() {
    return state.status
  },
  async runMaintenance(job) {
    if (state.maintenanceBusy) throw new Error('agent "test" already has active work')
    return await job(new AbortController().signal)
  },
  session: {
    id: 'test-session',
    append(type, data) {
      appended = { type, data }
    },
  },
  ctx: {},
}

const run = (rawInput) => registered.handler({ agent, rawInput })

// list (empty rawInput)
let r = await run('')
assert.equal(r.kind, 'success')
assert.match(r.text, /当前模式：标准模式/)
assert.match(r.text, /聊天模式（chat）/)
assert.doesNotMatch(r.text, /gone/) // broken presets are hidden

// unknown
r = await run('nope')
assert.equal(r.kind, 'error')
assert.match(r.text, /未找到模式/)

// same mode
r = await run('standard')
assert.equal(r.kind, 'success')
assert.match(r.text, /无需切换/)
assert.equal(state.recomposed.length, 0)

// alias by Chinese label (with and without 模式 suffix) and English
r = await run('聊天')
assert.equal(r.kind, 'success')
assert.deepEqual(state.recomposed, ['chat'])
assert.deepEqual(appended, { type: 'agent-preset/selected', data: { agentPreset: 'chat' } })
assert.match(r.text, /已切换至聊天模式/)

// running: must refuse and not recompose
state.recomposed.length = 0
appended = null
state.status = 'running'
r = await run('ptc')
assert.equal(r.kind, 'error')
assert.match(r.text, /正在生成回复/)
assert.equal(state.recomposed.length, 0)
assert.equal(appended, null)

// open turn boundary while idle: still refuse
state.status = 'idle'
state.openTurnStartSeq = 7
r = await run('ptc')
assert.equal(r.kind, 'error')
assert.match(r.text, /未结束的回合/)
assert.equal(state.recomposed.length, 0)
assert.equal(appended, null)

// boundary closed again → works, alias "PTC 模式"
state.openTurnStartSeq = null
r = await run('PTC 模式')
assert.equal(r.kind, 'success')
assert.deepEqual(state.recomposed, ['ptc'])
assert.equal(appended.data.agentPreset, 'ptc')

// another maintenance task already owns the idle phase: refuse, don't recompose
state.recomposed.length = 0
appended = null
state.maintenanceBusy = true
r = await run('chat')
assert.equal(r.kind, 'error')
assert.match(r.text, /正忙/)
assert.equal(state.recomposed.length, 0)
assert.equal(appended, null)
state.maintenanceBusy = false

// the switch (recompose + session record) runs inside agent.runMaintenance
let maintenanceDepth = 0
const plainRunMaintenance = agent.runMaintenance
agent.runMaintenance = async (job) => {
  maintenanceDepth += 1
  try {
    return await plainRunMaintenance(job)
  } finally {
    maintenanceDepth -= 1
  }
}
r = await run('chat')
assert.equal(r.kind, 'success')
assert.equal(maintenanceDepth, 0)
assert.equal(appended.data.agentPreset, 'chat')
agent.runMaintenance = plainRunMaintenance

// -- request-series restart: the agent/pre-step waterfall --------------------
const preStep = listeners.get('agent/pre-step')
assert.equal(typeof preStep, 'function', 'agent/pre-step listener registered')
assert.equal(typeof listeners.get('agent/disposed'), 'function', 'agent/disposed listener registered')
const step = async (overrides = {}, decision = { kind: 'enter', messages: [{ role: 'user' }] }) =>
  preStep({ agent, signal: new AbortController().signal, ...overrides }, async () => decision)

// consume whatever the preceding successful switches armed
let decision = await step()
assert.equal(decision.startsRequestSeries, true)
decision = await step()
assert.equal(decision.startsRequestSeries, undefined)

// a successful switch arms exactly one restart, and the decision keeps its messages
r = await run('chat')
assert.equal(r.kind, 'success')
const before = { kind: 'enter', messages: [{ role: 'user' }] }
decision = await step({}, before)
assert.equal(decision.kind, 'enter')
assert.equal(decision.startsRequestSeries, true)
assert.equal(decision.messages, before.messages)
decision = await step()
assert.equal(decision.startsRequestSeries, undefined)

// a non-enter decision does not consume the restart
r = await run('ptc')
assert.equal(r.kind, 'success')
const reject = { kind: 'reject' }
decision = await step({}, reject)
assert.equal(decision, reject)
decision = await step()
assert.equal(decision.startsRequestSeries, true)

// an aborted signal or an empty claimed batch does not consume it either
r = await run('chat')
assert.equal(r.kind, 'success')
const aborted = new AbortController()
aborted.abort()
decision = await step({ signal: aborted.signal })
assert.equal(decision.startsRequestSeries, undefined)
decision = await step({}, { kind: 'enter', messages: [] })
assert.equal(decision.startsRequestSeries, undefined)
decision = await step()
assert.equal(decision.startsRequestSeries, true)

// a refused switch arms nothing
state.status = 'running'
r = await run('ptc')
assert.equal(r.kind, 'error')
state.status = 'idle'
decision = await step()
assert.equal(decision.startsRequestSeries, undefined)

// selecting the current mode is a repair action: arms a restart, no recompose
state.current = 'ptc'
state.recomposed.length = 0
r = await run('ptc')
assert.equal(r.kind, 'success')
assert.match(r.text, /重新同步工具声明/)
assert.equal(state.recomposed.length, 0)
decision = await step()
assert.equal(decision.startsRequestSeries, true)

// disposing the agent drops the pending restart
r = await run('chat')
assert.equal(r.kind, 'success')
listeners.get('agent/disposed')({ agent })
decision = await step()
assert.equal(decision.startsRequestSeries, undefined)

// append failure after a successful recompose is reported as such
const plainSession = agent.session
agent.session = {
  append() {
    throw new Error('append refused')
  },
}
state.current = 'chat'
r = await run('ptc')
assert.equal(r.kind, 'error')
assert.match(r.text, /已加载PTC 模式，但记录切换状态失败/)
agent.session = plainSession

// helper sanity
assert.equal(displayName({ id: 'weird', name: 'Weird Mode' }), 'Weird Mode')
assert.equal(matchesPreset({ id: 'chat', name: 'chat' }, 'CHAT'), true)

console.log('host tests passed:', ['list', 'unknown', 'same', 'alias', 'running-guard', 'open-turn-guard', 'recompose+append', 'request-series-restart'].join(', '))
