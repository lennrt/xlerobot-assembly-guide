# Build XLeRobot with an MCP assistant

Tell your assistant which parts arrived and what you can see. It can look up a drawing, select the same close-up in the 3D guide, and keep a list of unfinished or blocked steps. The server reads the same [tutorial](../tutorial/steps.js) as the viewer. It has no camera, USB, motor or power controls. Follow the manufacturer’s instructions and [check the hardware assumptions](assumptions.md).

## Connect a client

Use Node.js 22 or newer with npm. The [README quick start](../README.md#build-with-an-agent-over-mcp) includes the Codex CLI command. For a different local client, clone this repository, run `npm ci` inside it, and add a **stdio** server using the absolute path to the script. A typical configuration looks like this.

```json
{
  "mcpServers": {
    "xlerobot": {
      "command": "node",
      "args": ["/absolute/path/to/xlerobot-assembly-guide/tools/mcp/server.mjs"]
    }
  }
}
```

On Windows, forward slashes work in the JSON path, for example `C:/Projects/xlerobot-assembly-guide/tools/mcp/server.mjs`. If a desktop app cannot find Node, use the full path to its executable. Restart the client and ask it to call `build_status`. Launch Node directly so stdout contains only protocol messages. A server started manually waits for an MCP client on stdin.

The server works offline after installation. It needs no model key. Your chosen host handles the conversation and may send tool results to its model. Keep private information out of notes and symptom descriptions.

## Ask for a step

> I have a RÅSKOG cart and loose arms. Show me the reverse face of the left shoulder. How many screws are on this side?

In a host with [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview), ask for a step by name, ID or the number in your manual. Tap the illustration to enlarge it. **Back** and **Next** move through the selected build. **Mark done** checks one operation and **Done** undoes it. The four overview scenes have no checkbox. The packing list and motor tables expand on the relevant steps.

If a part looks different, open **Something doesn’t match?** and describe the symptom. The guide offers a question to answer, checks for that build and links to related steps. For example, compare both pairs of clamp holes before fitting the drives. If they differ, stop and obtain matching parts.

[![The inline troubleshooting view asks about the clamp measurements and offers the corresponding drive steps.](preview-mcp-troubleshoot.png)](preview-mcp-troubleshoot.png)

A text-only client can use every tool. Ask for the JPEG explicitly if the client accepts images but lacks Apps. The `build_with_me` prompt starts a walkthrough from the current position and accepts an optional `symptom`. The resource `xlerobot://guide/assumptions` supplies the evidence and safety notes.

## Share a 3D view

1. Ask the agent to call `connect_viewer`. Open its private link on the same machine as the MCP server. Check for **MCP connected**.
2. Ask it to call `navigate` for `L.j1.shoulder`, view 3, on the `cart` build. The viewer shows the reverse face. Change the close-up in the browser, then ask the agent what step and view are selected.
3. Select **Disconnect** to stop sharing with that tab. **Reconnect** restores the server’s position and checklist. After a reload, reopen the original invite. An ordinary copied step address opens a standalone guide.

The viewer is optional. Only `connect_viewer` starts a listener, on a random port at `127.0.0.1`. The link contains a session token. Keep it private. Closing the server invalidates it. The tab shares the build, step, close-up and checked steps. Notes stay out of the viewer. Regular browser progress remains separate. A chat card shows the result of a tool call. Ask for the current step again to refresh it after moving in the browser.

## Resume a build

Progress is in memory by default. To persist it across launches, add an `env` entry beside `command` and `args`, using an existing private directory outside the checkout. The file can be new.

```json
{
  "command": "node",
  "args": ["/absolute/path/to/xlerobot-assembly-guide/tools/mcp/server.mjs"],
  "env": { "XLE_MCP_STATE": "/absolute/path/to/private/xlerobot-progress.json" }
}
```

The file stores each build’s position, close-up, checklist, blockers and one note per operation in plain text. Give each independent project its own file and use one server at a time per file. If another session changed it, restart to load the saved copy. A malformed file stops startup so the original is preserved.

## Tool calls for a harness

Start with `build_status`. A new session opens the cart overview with loose arms. Choose the build before interpreting a printed number. The same operation can have a different number in another manual.

| Build key | Platform | Arms | Operations |
| --- | --- | --- | ---: |
| `cart` | RÅSKOG | Loose | 119 |
| `kit` | Workbench | Loose | 107 |
| `cart-assembled` | RÅSKOG | Preassembled | 73 |
| `kit-assembled` | Workbench | Preassembled | 61 |

| Tool | Example arguments | Result |
| --- | --- | --- |
| `build_status` | `{}` | Active build, chapter IDs, progress, blockers and connection status |
| `get_chapter` | `{"build":"cart","chapter":"armL"}` | Gather list and ordered steps with status |
| `search_steps` | `{"query":"clamp holes","limit":3}` | Ranked matches for the selected build |
| `get_step` | `{"build":"cart","step":"8.01","image":true}` | Step, JPEG, hardware, source, warnings, views and neighbours without moving |
| `navigate` | `{"build":"cart","step":"L.j1.shoulder","view":3}` | Changes the shared position and returns the step |
| `record_progress` | `{"build":"cart","step":"c.fit","status":"blocked","note":"Measured a 2 mm offset"}` | Updates one operation without advancing |
| `troubleshoot` | `{"step":"c.fit","symptom":"The clip holes are off by 2 mm"}` | Illustrated step, stop conditions, checks, a question and related steps |
| `connect_viewer` | `{}` | Private link for this server process |

For navigation, use `move` with `previous`, `next` or `unfinished` instead of `step`. The last choice finds the first unchecked operation, including blocked work. Omit `view` for the whole step. Use `open`, `blocked` or `done` for progress. Only mark work done after the builder confirms it. An omitted note keeps the previous text. An empty note clears it.

Read `structuredContent` or parse the JSON text block. Check `isError` before using the result. If a step is missing, check the build key and search again. An assembled-arm build omits the internal arm assembly steps. Use a read-only lookup against a loose-arm build to compare without losing your place.

For Apps hosts, `get_step`, `navigate`, `record_progress` and `troubleshoot` advertise `ui://xlerobot/step.html` with MIME type `text/html;profile=mcp-app`. Forward the full tool result to the sandbox, including `_meta.illustration`. An explicit `image: true` on a lookup, navigation or diagnosis puts the JPEG in standard image content instead. The App bundles its code locally and makes tool calls through the host. It needs no external scripts or direct network access.

## Verify the integration

Run `npm run test:mcp` for the guide, troubleshooting, stdio, storage and viewer endpoint tests. For a sandboxed Apps host and the real 3D tab, install Playwright with `npm install --no-save playwright`, run `npx playwright install chromium` and then `npm run test:mcp:browser`. Set `CHROMIUM_PATH` to use an existing Chromium-based browser.
