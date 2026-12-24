# dsh-agent-mode-switch

在 **已经开始对话的 DeepSeek Harness 会话**里切换 Agent 模式（预设）——从输入栏的模式选择器，或使用 `/mode` 命令（标准 / 聊天 / PTC / 极简 / 创造，以及任何其他已注册的 preset）。

## 为什么需要它

DeepSeek Harness 内置的模式选择器只允许在会话开始前切换：

- 第一个回合开始后 `agentPresetSelectable` 投影变成 `started`；
- 输入栏里的内置模式芯片随之隐藏；
- 远程 `agentPresets.select()` 抛出 `agent-preset/locked: This session has already started`。

本插件补上这个入口，并且只做 `select()` 原本做的两件事：

```js
const preset = await ctx.agentPresets.recompose(agent.ctx, targetId) // 重绑该 agent 作用域的工具 / 系统提示
agent.session.append('agent-preset/selected', { agentPreset: preset.id }) // 把切换记录到会话
```

切换成功后，下一条被准入的步骤会开启一个新的 **request series**（在 `agent/pre-step` 瀑布中返回 `{ ...decision, startsRequestSeries: true }`，与内置 goal-round 驱动使用同一机制），这样换过的工具目录会以一个全新的请求发出，而不会被当成旧序列的延迟新增。

## 用法

- **输入栏选择器** —— 会话开始后（内置芯片隐藏时）输入栏左侧会出现模式芯片。打开后可以看到所有可用 preset 的名称与说明，点击即切换，当前模式带勾。
- **新任务默认** —— 选择器里每一行右侧都有一个 ☆ 按钮：点击它就把该模式设为**新任务**的默认模式（`agent-preset-registry` 的 `selectedDefault`），该行随后显示 ★；不会改动当前会话。
- **斜杠命令** —— `/mode` 列出当前模式与所有可用 preset；`/mode chat`、`/mode 聊天`、`/mode PTC 模式` … 切换。
- 回合进行中会被拒绝：要求 `agent.status === 'idle'` 且 turn boundary 未打开（真正的重绑在 `agent.runMaintenance` 中完成，期间到达的消息留在 inbox，不会在切换中途开启回合）。
- 重复选择当前模式不会重新 recompose，只安排一次 request-series 重启作为修复手段。

## 安装

在 **设置 → 插件** 中搜索 `dsh-agent-mode-switch`，或：

```sh
dsh plugin add dsh-agent-mode-switch
```

host 插件与浏览器模块由 DeepSeek Harness 自己的插件加载器加载，profile 会热重载；如果选择器没有出现，刷新页面（F5）。

停用/卸载插件后，它的命令与槽位会一并消失，不留下任何状态。会话里已记录的 `agentPreset` 是 DSH 正常的会话事件，会保留。

## 兼容性

- 要求 DSH `>=0.3.0-rc.1 <0.4.0`（`engines.dsh`）。
- 在 DeepSeek Harness 0.3.0-rc.4 桌面版（Windows）实测。
- 无构建步骤、无依赖：纯 ESM host 插件 + 懒加载 CJS 浏览器工厂，由 `cordis.patch.yml` 挂载。

## 文件

| 文件 | 作用 |
| --- | --- |
| `host.js` | 注册 `/mode` 命令：校验、`recompose`、`append('agent-preset/selected')`，并通过 `agent/pre-step` 重启 request series |
| `client.js` | `conversation.input.left` 槽位里的模式选择器，调用 `ctx.remote.commands.execute(sessionId, '/mode <id>')` |
| `cordis.patch.yml` | 把 host 插件挂进 profile |

## 安全与隐私

- **两端都没有网络请求、不写文件、不设定时器、不注册 HTTP 路由。**
- Host：一个斜杠命令（`mode`）和两个事件监听（`agent/pre-step`、`agent/disposed`），只对经本插件切换过模式的会话，把下一个被准入的步骤标记为 `startsRequestSeries: true`。
- Client：一个 `conversation.input.left` 槽位条目（id `agent-mode-switch`，order 6）。仅在会话位于主视图且 `agentPresetSelectable === false` 时渲染；显示时读取一次 preset 列表；用户点选模式时才调用 `/mode`，点击 ☆ 时才调用 `remote.settings.update('agent-preset-registry', { selectedDefault })`。
- 停用或卸载插件会移除命令、槽位和监听（通过 `ctx.effect` / `ctx.on` 注册）。不会向 DSH 安装目录写入任何内容。

## 开发

```sh
# 任意 Node.js >= 22 均可；没有独立 node 的机器可以用 ELECTRON_RUN_AS_NODE=1 跑 Electron 可执行文件
node --check host.js client.js
node test-host.mjs      # /mode 逻辑、守卫、request-series 瀑布
node test-client.mjs    # client 工厂、注入的服务、槽位注册
```

修改 `client.js` 时注意：

- `exports.inject` 必须列出用到的客户端服务：`['slots', 'sessions', 'remote', 'remote.agentPresets', 'remote.commands', 'remote.settings']`；少了 `remote` / `remote.*` 时 `ctx.get('remote')` 是 `undefined`，preset 列表永远加载不出来。
- bundle 是懒加载 CJS 注册工厂：`window.__ModuleLoader__.load({ id, factory(require) { … return module.exports } })`；不要用 `chunk` / ESM。
- 改 `client.js` 后，host 会重建插件产物：`plugins/??dsh-agent-mode-switch/client.js&rev=<12 位 hex>` 里的 `rev` 由文件 mtime/ctime/size 计算得到。

## 许可证

MIT
