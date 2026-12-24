// dsh-agent-mode-switch — browser side.
//
// Once a session has started the built-in mode chip (conversation.input.left
// id "agent-preset") hides itself, because `agentPresetSelectable` is false.
// This slot brings a mode picker back: a trigger chip plus a menu whose rows
// carry the preset name and its description (the same copy the built-in
// picker shows). Every switch is delegated to the host `/mode <id>` command,
// which performs the guarded rebind and records `agent-preset/selected`.

window.__ModuleLoader__.load({
  id: 'dsh-agent-mode-switch',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement

    // Display copy for the shipped presets (zh). The built-in picker resolves
    // these through the UI locale dictionary; the roster itself carries no
    // name/description for shipped presets, only for user-authored ones.
    const MODE_LABELS = {
      standard: '标准模式',
      chat: '聊天模式',
      ptc: 'PTC 模式',
      minimal: '极简模式',
      cordis: '创造模式',
    }

    const MODE_DESCRIPTIONS = {
      standard: '处理代码、文件和资料，适合大多数任务。Agent 会按需使用检索、编辑和终端等工具。',
      chat: '接近 DeepSeek 网页端的对话体验：按需联网搜索、阅读链接后作答。不读写文件，也不运行命令。',
      ptc: '包含标准模式的所有能力，更适合批量调用工具，并对结果进行筛选、整理、去重、统计或汇总的任务。',
      minimal: 'Agent 使用终端和图片读取工具，并支持上下文压缩，适合测试和对比其基础表现。',
      cordis: '用对话定制 DSH：让 Agent 编写插件，添加新功能或界面；也能组合工具和提示词，创建自己的模式。',
    }

    /** Shipped preset ids only carry dictionary copy while unnamed. */
    function isShipped(preset) {
      const name = preset && preset.name
      return (!name || !String(name).trim()) && Object.prototype.hasOwnProperty.call(MODE_LABELS, preset && preset.id)
    }

    function labelOf(preset) {
      if (isShipped(preset)) return MODE_LABELS[preset.id]
      const name = preset && preset.name
      if (name && String(name).trim()) return String(name).trim()
      if (preset && preset.id && MODE_LABELS[preset.id]) return MODE_LABELS[preset.id]
      return preset && preset.id ? String(preset.id) : ''
    }

    function descriptionOf(preset) {
      if (isShipped(preset)) return MODE_DESCRIPTIONS[preset.id] || ''
      const description = preset && preset.description
      if (description && String(description).trim()) return String(description).trim()
      return ''
    }

    function errorText(error) {
      if (!error) return '未知错误'
      return error.message ? String(error.message) : String(error)
    }

    const TRIGGER_STYLE = {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '4px',
      height: '28px',
      maxWidth: '200px',
      padding: '0 6px 0 8px',
      borderRadius: '8px',
      border: '1px solid var(--dsw-alias-border-l2)',
      background: 'var(--dsw-alias-bg-layer-2)',
      color: 'var(--dsw-alias-label-secondary)',
      fontSize: '12px',
      fontFamily: 'inherit',
      cursor: 'pointer',
      outline: 'none',
    }

    const TRIGGER_LABEL_STYLE = {
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    }

    const TRIGGER_CARET_STYLE = {
      fontSize: '10px',
      lineHeight: 1,
      opacity: 0.7,
      flex: 'none',
    }

    const MENU_STYLE = {
      position: 'fixed',
      zIndex: 2147483000,
      boxSizing: 'border-box',
      maxHeight: 'min(50vh, 380px)',
      overflowY: 'auto',
      padding: '4px',
      borderRadius: '12px',
      border: '1px solid var(--dsw-alias-border-l2)',
      background: 'var(--dsw-alias-bg-layer-2)',
      boxShadow: '0 12px 32px rgba(0, 0, 0, 0.28)',
      display: 'flex',
      flexDirection: 'column',
      gap: '2px',
    }

    const ITEM_STYLE = {
      display: 'flex',
      flexDirection: 'column',
      gap: '2px',
      width: '100%',
      padding: '6px 8px',
      borderRadius: '8px',
      border: 'none',
      textAlign: 'left',
      background: 'transparent',
      fontFamily: 'inherit',
      cursor: 'pointer',
    }

    const ITEM_NAME_STYLE = {
      fontSize: '13px',
      lineHeight: '20px',
      color: 'var(--dsw-alias-label-primary)',
    }

    const ITEM_DESC_STYLE = {
      fontSize: '12px',
      lineHeight: '16px',
      color: 'var(--dsw-alias-label-caption)',
      whiteSpace: 'normal',
    }

    const STAR_STYLE = {
      flex: 'none',
      alignSelf: 'stretch',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '30px',
      borderRadius: '8px',
      border: 'none',
      background: 'transparent',
      color: 'var(--dsw-alias-label-caption)',
      fontSize: '14px',
      cursor: 'pointer',
      fontFamily: 'inherit',
    }

    const FOOTER_STYLE = {
      marginTop: '2px',
      padding: '6px 8px 2px',
      borderTop: '1px solid var(--dsw-alias-border-l2)',
      fontSize: '11px',
      lineHeight: '16px',
      color: 'var(--dsw-alias-label-caption)',
    }

    const TOAST_STYLE = {
      position: 'fixed',
      left: '50%',
      bottom: '132px',
      transform: 'translateX(-50%)',
      zIndex: 2147483000,
      maxWidth: 'min(560px, 86vw)',
      padding: '8px 14px',
      borderRadius: '10px',
      border: '1px solid var(--dsw-alias-border-l2)',
      background: 'var(--dsw-alias-bg-layer-2)',
      color: 'var(--dsw-alias-label-primary)',
      fontSize: '12px',
      lineHeight: 1.5,
      whiteSpace: 'pre-wrap',
      boxShadow: '0 8px 28px rgba(0, 0, 0, 0.28)',
      pointerEvents: 'none',
    }

    function createModeSwitch(ctx) {
      function ModeSwitch(props) {
        const sessionId = props.sessionId || (props.session && props.session.id) || ''
        const sessions = ctx.get('sessions')
        const list = sessions && sessions.list

        const subscribe = React.useCallback(
          (onChange) => (list ? list.subscribe(onChange) : () => {}),
          [list],
        )
        const getSnapshot = React.useCallback(() => (list ? list.getSnapshot() : null), [list])
        const snapshot = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

        const summary = snapshot && snapshot.byId ? snapshot.byId[sessionId] : undefined
        const values = summary && summary.projectionValues ? summary.projectionValues : undefined
        const current = values && values.agentPreset ? values.agentPreset : null
        const selectable = values ? values.agentPresetSelectable : undefined
        const mainView = (summary && summary.retainedBy && summary.retainedBy.mainView) || 0
        const visible = !!sessionId && mainView > 0 && !!current && selectable === false

        const [modes, setModes] = React.useState(null)
        const [busy, setBusy] = React.useState(false)
        const [toast, setToast] = React.useState(null)
        const [open, setOpen] = React.useState(false)
        const [hoverId, setHoverId] = React.useState(null)
        const [menuBox, setMenuBox] = React.useState(null)
        const triggerRef = React.useRef(null)
        const menuRef = React.useRef(null)

        React.useEffect(() => {
          if (!visible || modes !== null) return undefined
          let alive = true
          try {
            const remote = ctx.get('remote')
            const agentPresets = remote && remote.agentPresets
            if (!agentPresets || typeof agentPresets.list !== 'function') {
              setModes([])
              setToast('读取模式列表失败：远程服务不可用')
              return undefined
            }
            Promise.resolve(agentPresets.list()).then(
              (res) => {
                if (!alive) return
                if (res && res.ok) {
                  setModes((res.value.presets || []).filter((p) => p && !p.broken))
                } else {
                  setModes([])
                  setToast('读取模式列表失败：' + errorText(res && res.error))
                }
              },
              (error) => {
                if (!alive) return
                setModes([])
                setToast('读取模式列表失败：' + errorText(error))
              },
            )
          } catch (error) {
            setModes([])
            setToast('读取模式列表失败：' + errorText(error))
          }
          return () => {
            alive = false
          }
        }, [visible, modes])

        React.useEffect(() => {
          if (!toast) return undefined
          const timer = setTimeout(() => setToast(null), 6000)
          return () => clearTimeout(timer)
        }, [toast])

        // Close the menu when the session becomes invisible / non-main.
        React.useEffect(() => {
          if (!visible && open) setOpen(false)
        }, [visible, open])

        React.useEffect(() => {
          if (!open) return undefined
          const measure = () => {
            const trigger = triggerRef.current
            if (!trigger) return
            const rect = trigger.getBoundingClientRect()
            const width = Math.min(
              Math.max(rect.width, 320),
              Math.max(240, Math.min(420, window.innerWidth - 16)),
            )
            const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
            const bottom = Math.max(8, window.innerHeight - rect.top + 6)
            setMenuBox({ left, bottom, width })
          }
          measure()
          const onPointerDown = (event) => {
            const menu = menuRef.current
            const trigger = triggerRef.current
            if (menu && menu.contains(event.target)) return
            if (trigger && trigger.contains(event.target)) return
            setOpen(false)
          }
          const onKeyDown = (event) => {
            if (event.key === 'Escape') {
              setOpen(false)
              const trigger = triggerRef.current
              if (trigger && typeof trigger.focus === 'function') trigger.focus()
            }
          }
          document.addEventListener('mousedown', onPointerDown, true)
          document.addEventListener('keydown', onKeyDown, true)
          window.addEventListener('resize', measure)
          window.addEventListener('scroll', measure, true)
          return () => {
            document.removeEventListener('mousedown', onPointerDown, true)
            document.removeEventListener('keydown', onKeyDown, true)
            window.removeEventListener('resize', measure)
            window.removeEventListener('scroll', measure, true)
          }
        }, [open])

        const pick = React.useCallback(
          async (nextId) => {
            if (!nextId || nextId === current || busy) return
            setBusy(true)
            try {
              const remote = ctx.get('remote')
              if (!remote || !remote.commands || typeof remote.commands.execute !== 'function') {
                setToast('切换模式失败：远程命令服务不可用')
                return
              }
              const res = await remote.commands.execute(sessionId, '/mode ' + nextId, [])
              if (!res || !res.ok) {
                setToast('切换模式失败：' + errorText(res && res.error))
                return
              }
              if (res.value === undefined) {
                setToast('切换模式失败：/mode 命令不可用（agent-mode-switch 插件是否已加载？）')
                return
              }
              const result = res.value.result
              if (result && result.kind === 'error') setToast(result.text || '切换模式失败')
            } catch (error) {
              setToast('切换模式失败：' + errorText(error))
            } finally {
              setBusy(false)
            }
          },
          [busy, current, sessionId],
        )

        // New tasks (new sessions) take their preset from the registry's
        // `selectedDefault` settings field; the roster marks that row
        // `isDefault`. Setting it does not touch the current session.
        const setDefault = React.useCallback(
          async (presetId) => {
            if (!presetId || busy) return
            setBusy(true)
            try {
              const remote = ctx.get('remote')
              const settings = remote && remote.settings
              if (!settings || typeof settings.update !== 'function') {
                setToast('设置新任务默认失败：远程设置服务不可用')
                return
              }
              const res = await settings.update('agent-preset-registry', { selectedDefault: presetId }, undefined)
              if (!res || !res.ok) {
                setToast('设置新任务默认失败：' + errorText(res && res.error))
                return
              }
              setModes((prev) => (prev
                ? prev.map((p) => Object.assign({}, p, { isDefault: p.id === presetId }))
                : prev))
              const found = (modes || []).find((p) => p.id === presetId)
              const name = found ? labelOf(found) : String(presetId)
              setToast('已将「' + name + '」设为新任务默认，新建任务时会使用它。')
            } catch (error) {
              setToast('设置新任务默认失败：' + errorText(error))
            } finally {
              setBusy(false)
            }
          },
          [busy, modes],
        )

        if (!visible) return null

        const options = (modes || []).slice()
        if (current && !options.some((p) => p.id === current)) options.unshift({ id: current })
        const currentRow = options.find((p) => p.id === current) || { id: current }
        const currentLabel = labelOf(currentRow)
        const defaultRow = options.find((p) => p.isDefault)
        const defaultLabel = defaultRow ? labelOf(defaultRow) : ''
        const disabled = busy || !modes || modes.length === 0

        const trigger = h(
          'button',
          {
            type: 'button',
            ref: triggerRef,
            'aria-haspopup': 'listbox',
            'aria-expanded': open,
            'aria-label': '切换本会话的模式：' + currentLabel,
            title: '切换本会话的 Agent 模式（下一条消息起生效）',
            disabled,
            style: Object.assign({}, TRIGGER_STYLE, disabled ? { opacity: 0.55, cursor: 'default' } : null),
            onClick: () => {
              setOpen((value) => !value)
              setHoverId(null)
            },
          },
          h('span', { style: TRIGGER_LABEL_STYLE }, currentLabel),
          h('span', { 'aria-hidden': 'true', style: TRIGGER_CARET_STYLE }, '▾'),
        )

        const menu = open && menuBox
          ? ReactDOM.createPortal(
              h(
                'div',
                {
                  ref: menuRef,
                  role: 'listbox',
                  'aria-label': '切换本会话的模式',
                  style: Object.assign({}, MENU_STYLE, {
                    left: menuBox.left + 'px',
                    bottom: menuBox.bottom + 'px',
                    width: menuBox.width + 'px',
                  }),
                },
                options.map((preset) => {
                  const selected = preset.id === current
                  const isDefault = !!preset.isDefault
                  const description = descriptionOf(preset)
                  const hovered = hoverId === preset.id
                  return h(
                    'div',
                    {
                      key: preset.id,
                      onMouseEnter: () => setHoverId(preset.id),
                      onMouseLeave: () => setHoverId((id) => (id === preset.id ? null : id)),
                      style: { display: 'flex', alignItems: 'stretch', gap: '2px' },
                    },
                    h(
                      'button',
                      {
                        type: 'button',
                        role: 'option',
                        'aria-selected': selected,
                        disabled: busy,
                        style: Object.assign({}, ITEM_STYLE, {
                          flex: '1',
                          minWidth: '0',
                          background: hovered ? 'rgba(127, 127, 127, 0.14)' : 'transparent',
                        }),
                        onFocus: () => setHoverId(preset.id),
                        onClick: () => {
                          setOpen(false)
                          setHoverId(null)
                          if (!selected) void pick(preset.id)
                        },
                      },
                      h(
                        'span',
                        { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
                        h('span', { style: ITEM_NAME_STYLE }, labelOf(preset)),
                        selected ? h('span', { 'aria-hidden': 'true', style: { fontSize: '12px', color: 'var(--dsw-alias-label-caption)' } }, '✓') : null,
                      ),
                      description ? h('span', { style: ITEM_DESC_STYLE }, description) : null,
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        'aria-label': isDefault ? labelOf(preset) + ' 已是新任务默认' : '把 ' + labelOf(preset) + ' 设为新任务默认',
                        'aria-pressed': isDefault,
                        title: isDefault ? '新任务默认：' + labelOf(preset) : '设为新任务默认',
                        disabled: busy,
                        style: Object.assign({}, STAR_STYLE, isDefault ? { color: 'var(--dsw-alias-label-primary)', cursor: 'default' } : null),
                        onClick: (event) => {
                          if (event && event.stopPropagation) event.stopPropagation()
                          if (!isDefault) void setDefault(preset.id)
                        },
                      },
                      isDefault ? '★' : '☆',
                    ),
                  )
                }),
                h(
                  'div',
                  { style: FOOTER_STYLE },
                  defaultLabel ? '新任务默认：' + defaultLabel + '（点 ☆ 更改）' : '点 ☆ 把某个模式设为新任务默认',
                ),
              ),
              document.body,
            )
          : null

        return h(
          React.Fragment,
          null,
          h('span', { style: { display: 'inline-flex', alignItems: 'center' } }, trigger),
          menu,
          toast ? h('div', { role: 'status', style: TOAST_STYLE }, toast) : null,
        )
      }

      return ModeSwitch
    }

    function apply(ctx) {
      const ModeSwitch = createModeSwitch(ctx)
      const registerSlot = (slotName, options, component) => {
        const run = () => ctx.slots.register({ name: slotName, ...options }, component)
        // `slots.inject` runs the callback whenever the slot declaration exists
        // (now or later) and keeps it tied to this plugin's lifetime. Older
        // hosts without it get the plain registration path.
        if (ctx.slots && typeof ctx.slots.inject === 'function') return ctx.slots.inject(slotName, run)
        return run()
      }
      ctx.effect(() =>
        registerSlot(
          'conversation.input.left',
          { id: 'agent-mode-switch', order: 6, label: '切换模式' },
          ModeSwitch,
        ),
      )
    }

    exports.apply = apply
    exports.inject = ['slots', 'sessions', 'remote', 'remote.agentPresets', 'remote.commands', 'remote.settings']
    return module.exports
  },
})
