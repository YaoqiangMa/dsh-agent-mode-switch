// Standalone bootstrap test for client.js (no browser / React runtime needed).
import assert from 'node:assert/strict'

let loaded = null
globalThis.window = {
  __ModuleLoader__: {
    load(entry) {
      loaded = entry
    },
  },
}

await import('./client.js')
assert.ok(loaded, 'ModuleLoader.load called')
assert.equal(loaded.id, 'dsh-agent-mode-switch')

const fakeReact = {
  createElement: (...args) => args,
  Fragment: Symbol('Fragment'),
  useCallback: (fn) => fn,
  useSyncExternalStore: () => ({}),
  useState: (initial) => [initial, () => {}],
  useEffect: () => {},
  useRef: (initial) => ({ current: initial }),
}

const fakeReactDom = { createPortal: (children) => children }

let unexpected = null
const exportsObj = loaded.factory((name) => {
  if (name === 'react') return fakeReact
  if (name === 'react-dom') return fakeReactDom
  unexpected = name
  throw new Error('unexpected require: ' + name)
})
assert.equal(unexpected, null)
assert.equal(typeof exportsObj.apply, 'function')
assert.deepEqual(exportsObj.inject, ['slots', 'sessions', 'remote', 'remote.agentPresets', 'remote.commands', 'remote.settings'])

let registered = null
let component = null
let effectRan = 0
const ctx = {
  get() {
    return undefined
  },
  effect(fn) {
    effectRan++
    return fn()
  },
  slots: {
    register(options, comp) {
      registered = options
      component = comp
      return () => {}
    },
  },
}
exportsObj.apply(ctx)
assert.equal(effectRan, 1)
assert.equal(registered.name, 'conversation.input.left')
assert.equal(registered.id, 'agent-mode-switch')
assert.equal(registered.order, 6)
assert.equal(typeof component, 'function')

// ctx.slots.inject branch
let injectCalls = 0
const ctx2 = {
  ...ctx,
  effect: (fn) => fn(),
  slots: { ...ctx.slots, inject(slotName, run) { injectCalls++; assert.equal(slotName, 'conversation.input.left'); return run() } },
}
exportsObj.apply(ctx2)
assert.equal(injectCalls, 1)

console.log('client bootstrap tests passed: id, factory deps, apply, slot registration (both inject & register paths)')
