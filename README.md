# dsh-agent-mode-switch

Switch the **agent mode** (preset) of a DeepSeek Harness session **after the conversation has started** — from a picker in the composer, or with the `/mode` command (`standard` / `chat` / `ptc` / `minimal` / `cordis` and any other registered preset).

## Why

DeepSeek Harness only allows switching presets before a session starts:

- the `agentPresetSelectable` projection becomes `started` as soon as the first turn begins;
- the built-in mode chip in the composer hides itself;
- the remote `agentPresets.select()` throws `agent-preset/locked: This session has already started`.

This plugin adds the missing entry point and performs exactly the two steps `select()` performs:

```js
const preset = await ctx.agentPresets.recompose(agent.ctx, targetId) // rebind tools / system prompt for this agent scope
agent.session.append('agent-preset/selected', { agentPreset: preset.id }) // record it on the session
```

After a successful switch the first admitted step of the next turn starts a new **request series** (`{ ...decision, startsRequestSeries: true }` returned from the `agent/pre-step` waterfall — the same mechanism the built-in goal-round driver uses), so the swapped tool catalogue is sent in a fresh request instead of being treated as a deferred addition to the old one.

## Usage

- **Composer picker** — after a session has started (when the built-in chip disappears) a mode chip appears on the left side of the composer. Open it to see every usable preset, its name and its description; click one to switch. The current mode is checked.
- **New-task default** — every row in the picker has a ☆ button: click it to make that preset the default for **new** sessions (`agent-preset-registry` → `selectedDefault`); the row then shows ★. The current session is not touched.
- **Slash command** — `/mode` lists the current mode and every usable preset; `/mode chat`, `/mode 聊天`, `/mode PTC 模式` … switches.
- Running turns are refused: the agent must be `idle` and its turn boundary must not be open (the message waits in the inbox during the rebind via `agent.runMaintenance`, so nothing can start a turn in between).
- Selecting the current mode does not recompose anything; it only arms the request-series restart as a repair action.

## Install

Through **Settings → Plugins** (search for `dsh-agent-mode-switch`), or:

```sh
dsh plugin add dsh-agent-mode-switch
```

The host plugin and the browser module are loaded by DeepSeek Harness's own plugin loader; the profile is hot-reloaded. Refresh the page (F5) if the picker does not show up.

Uninstall by disabling/removing the plugin. It leaves no state behind: its command and slot disappear with the plugin. The `agentPreset` recorded on a session is a normal DSH session event and is left as is.

## Compatibility

- Requires DSH `>=0.3.0-rc.1 <0.4.0` (`engines.dsh`).
- Tested on DeepSeek Harness 0.3.0-rc.4 desktop (Windows).
- No build step, no dependencies: plain ESM host plugin + a lazy-CJS browser factory, wired by `cordis.patch.yml`.

## Files

| File | Role |
| --- | --- |
| `host.js` | registers the `/mode` command; guards, `recompose`, `append('agent-preset/selected')`, request-series restart via `agent/pre-step` |
| `client.js` | `conversation.input.left` slot entry: a mode picker that calls `ctx.remote.commands.execute(sessionId, '/mode <id>')` |
| `cordis.patch.yml` | inserts the host plugin into a profile |

## Side effects and privacy

- **No network requests, no file writes, no timers, no HTTP routes** on either side.
- Host: one slash command (`mode`) and two event listeners (`agent/pre-step`, `agent/disposed`) that only mark the next admitted step as `startsRequestSeries: true` for a session whose mode was switched by this plugin.
- Client: one `conversation.input.left` slot entry (id `agent-mode-switch`, order 6). It renders only when the session is in the main view and `agentPresetSelectable === false`; it asks the remote service for the preset roster when shown, and calls `/mode` only when the user picks a mode, or `remote.settings.update('agent-preset-registry', { selectedDefault })` only when the user clicks the ☆ button.
- Disabling or uninstalling the plugin removes the command, the slot and the listeners (registered through `ctx.effect` / `ctx.on`). Nothing is written into the DSH installation directory.

## Development

```sh
# any Node.js >= 22 works; on a machine without a standalone node, run the
# Electron binary with ELECTRON_RUN_AS_NODE=1 as node.
node --check host.js client.js
node test-host.mjs      # /mode logic, guards, request-series waterfall
node test-client.mjs    # client factory, injected services, slot registration
```

Pitfalls when editing `client.js`:

- `exports.inject` must list the client services the bundle uses: `['slots', 'sessions', 'remote', 'remote.agentPresets', 'remote.commands', 'remote.settings']`. Without `remote`/`remote.*`, `ctx.get('remote')` is `undefined` and the preset list never loads.
- The bundle is a lazy-CJS registration factory: `window.__ModuleLoader__.load({ id, factory(require) { … return module.exports } })`; do not use `chunk` / ESM imports.
- Changing `client.js` makes the host rebuild the plugin artifact: the served URL `plugins/??dsh-agent-mode-switch/client.js&rev=<12 hex>` gets a new `rev` derived from the file's mtime/ctime/size.

## License

MIT
