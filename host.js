/**
 * dsh-agent-mode-switch — host side.
 *
 * Why this plugin exists
 * ----------------------
 * The built-in agent-preset picker (and the remote `agentPresets.select`
 * method behind it) refuses to switch once the session has started: the
 * projection `agentPresetSelectable` becomes `'started'` as soon as the first
 * turn begins, and `select()` then throws `agent-preset/locked`.
 *
 * `select()` itself is just:
 *
 *     const preset = await recompose(agent.ctx, id)
 *     agent.session.append('agent-preset/selected', { agentPreset: preset.id })
 *
 * guarded by a "no open turn yet" check.  When the user explicitly asks to
 * switch with `/mode <id>` we redo exactly that sequence — with the guard
 * made stricter (the agent must be idle and no turn boundary may be open)
 * so we never rebind tools in the middle of a turn.
 *
 * Starting a new request series
 * -----------------------------
 * A preset switch replaces the whole tool catalogue. Tool declarations are
 * projected from the Session's recorded request series: a tool that is
 * missing from that series is announced as a deferred addition, and a
 * provider rejects a request whose tools are all deferred. So the first
 * admitted step after a switch must start a new request series. The shipped
 * goal-round driver does the same: it returns `{ ...decision,
 * startsRequestSeries: true }` from the `agent/pre-step` waterfall. We arm a
 * per-session flag before the switch and consume it on the next admitted
 * (enter, non-empty, not aborted) step.
 *
 * The `/mode` command is the single source of truth: the composer chip in
 * client.js only calls `ctx.remote.commands.execute(sessionId, '/mode …')`.
 */

export const name = 'agent-mode-switch'
export const inject = ['commands', 'agentPresets', 'agents']

const EXTRA_LABELS = {
  standard: '标准模式',
  chat: '聊天模式',
  ptc: 'PTC 模式',
  minimal: '极简模式',
  cordis: '创造模式',
}

export function displayName(preset) {
  const label = EXTRA_LABELS[preset.id]
  if (label) return label
  if (preset.name && String(preset.name).trim()) return String(preset.name).trim()
  return String(preset.id)
}

/** Does this preset answer to the text the user typed after `/mode`? */
export function matchesPreset(preset, input) {
  const wanted = String(input || '').trim().toLowerCase()
  if (!wanted) return false
  const label = displayName(preset)
  const candidates = [preset.id, preset.name, label, label.replace(/模式$/, '')]
  return candidates.some((value) => typeof value === 'string' && value.trim().toLowerCase() === wanted)
}

function describe(preset) {
  const label = displayName(preset)
  return label === preset.id ? label : `${label}（${preset.id}）`
}

function messageOf(error) {
  if (!error) return '未知错误'
  return error.message ? String(error.message) : String(error)
}

export function apply(ctx) {
  // Armed for sessions whose next admitted step must start a new request
  // series. Deleted on `agent/disposed`.
  const pendingSeries = new Set()
  // Per-session promise chain so two concurrent /mode calls cannot interleave
  // their recompose + append pair.
  const switches = new Map()

  // A decision that enters a step starts a new request series. Rejections,
  // aborted turns and empty claimed batches (pure tool continuation) leave the
  // flag armed. `next()` may have produced `startsRequestSeries` itself; the
  // spread keeps it.
  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    const agent = payload?.agent
    if (agent === undefined || agent.session === undefined) return decision
    if (decision?.kind !== 'enter') return decision
    if (!pendingSeries.has(agent.session.id)) return decision
    if (payload.signal?.aborted === true) return decision
    if (Array.isArray(decision.messages) && decision.messages.length === 0) return decision
    pendingSeries.delete(agent.session.id)
    return { ...decision, startsRequestSeries: true }
  })

  ctx.on('agent/disposed', (payload) => {
    const id = payload?.agent?.session?.id
    if (id === undefined) return
    pendingSeries.delete(id)
    switches.delete(id)
  })

  const enqueueSwitch = (sessionId, task) => {
    const previous = switches.get(sessionId) ?? Promise.resolve()
    const run = previous.then(task, task)
    const tracked = run.then(() => undefined, () => undefined)
    switches.set(sessionId, tracked)
    tracked.then(() => {
      if (switches.get(sessionId) === tracked) switches.delete(sessionId)
    })
    return run
  }

  ctx.effect(() => ctx.commands.register({
    name: 'mode',
    description: '切换本会话的 Agent 模式（对话开始后也可用；不带参数列出全部模式）',
    input: { hint: '模式 id 或名称（standard / chat / ptc …）；留空查看列表' },
    handler: async ({ agent, rawInput }) => {
      const query = String(rawInput || '').trim()

      let presets
      try {
        presets = await ctx.agentPresets.list()
      } catch (error) {
        return { kind: 'error', text: `读取模式列表失败：${messageOf(error)}` }
      }
      const usable = (presets || []).filter((preset) => preset && !preset.broken)

      let currentId
      try {
        currentId = ctx.agentPresets.composedPreset(agent.ctx)
      } catch (error) {
        return { kind: 'error', text: `读取当前模式失败：${messageOf(error)}` }
      }
      const currentPreset = currentId ? (usable.find((preset) => preset.id === currentId) ?? { id: currentId }) : null

      const wantsList = !query || query.toLowerCase() === 'list' || query === '?' || query === 'help' || query === '帮助'
      if (wantsList) {
        const rows = usable.map((preset) => `- ${describe(preset)}${preset.id === currentId ? '  ← 当前' : ''}`)
        const text = [
          `当前模式：${currentPreset ? displayName(currentPreset) : '（未知）'}`,
          ...rows,
          '切换：/mode <模式 id 或名称>',
        ].join('\n')
        return { kind: 'success', text }
      }

      const target = usable.find((preset) => matchesPreset(preset, query))
      if (!target) {
        return {
          kind: 'error',
          text: `未找到模式“${query}”。可用：${usable.map((preset) => `${displayName(preset)}(${preset.id})`).join('、')}`,
        }
      }
      if (target.id === currentId) {
        // Explicitly selecting the current mode is a harmless repair action:
        // the next request rebuilds its tool declarations from scratch.
        pendingSeries.add(agent.session.id)
        return { kind: 'success', text: `当前已是${displayName(target)}，无需切换（下一次请求会重新同步工具声明）。` }
      }

      // -- safety: never swap the toolset under a running turn -------------------
      if (agent.status !== 'idle') {
        return { kind: 'error', text: '会话正在生成回复，请等本轮结束（或停止生成）后再切换模式。' }
      }
      let boundary
      try {
        boundary = ctx.agents.turnBoundaryOf(agent.session)
      } catch {
        boundary = undefined
      }
      if (boundary && boundary.openTurnStartSeq !== null) {
        return { kind: 'error', text: '当前还有一个未结束的回合（生成中或等待工具/审批）。请等它结束（或取消）后再切换模式。' }
      }

      // -- the same two steps `select()` performs, without the `started` lock ----
      // `runMaintenance` atomically claims the agent's idle phase, so a message
      // arriving while we rebind waits in the inbox and runs on the new preset;
      // nothing can start a turn between our idle check and the rebind.
      const sessionId = agent.session.id
      let preset
      let loadedPreset
      try {
        preset = await enqueueSwitch(sessionId, async () => {
          // Arm before awaiting: a prompt admitted during the await must not
          // send a request from the new tool catalogue against the old series.
          pendingSeries.add(sessionId)
          const runSwitch = async () => {
            const next = await ctx.agentPresets.recompose(agent.ctx, target.id)
            loadedPreset = next
            agent.session.append('agent-preset/selected', { agentPreset: next.id })
            return next
          }
          try {
            return typeof agent.runMaintenance === 'function'
              ? await agent.runMaintenance(runSwitch)
              : await runSwitch()
          } catch (error) {
            if (!loadedPreset) {
              let composed
              try {
                composed = ctx.agentPresets.composedPreset(agent.ctx)
              } catch {
                composed = undefined
              }
              // The switch did not land: do not restart the series.
              if (composed !== target.id) pendingSeries.delete(sessionId)
            }
            throw error
          }
        })
      } catch (error) {
        const message = messageOf(error)
        if (loadedPreset) {
          return { kind: 'error', text: `已加载${displayName(loadedPreset)}，但记录切换状态失败：${message}` }
        }
        if (/already has active work/.test(message)) {
          return { kind: 'error', text: '会话正忙（正在生成回复或执行其他操作），请稍后再切换模式。' }
        }
        return { kind: 'error', text: `切换失败：${message}` }
      }
      return { kind: 'success', text: `已切换至${displayName(preset)}，下一条消息起生效。` }
    },
  }), 'agent-mode-switch: /mode command')
}
