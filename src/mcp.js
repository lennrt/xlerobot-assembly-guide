// Only the link issued by the local MCP server opts into sharing guide state.
// Keep its bearer token out of step links, history entries and browser storage.
export function takeMcpToken() {
  if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1') return;
  const token = /^#mcp=([\w-]{16,128})$/.exec(location.hash)?.[1];
  if (token) history.replaceState(null, '', location.pathname + location.search);
  return token;
}

export function connectMcp(token, apply) {
  const status = document.getElementById('mcp-status');
  const button = document.getElementById('mcp-disconnect');
  const queue = [];
  let revision, timer, request, receiving = false;

  function show(state, label) {
    if (status.dataset.state === state) return;
    status.hidden = false;
    status.dataset.state = state;
    document.getElementById('mcp-label').textContent = label;
  }

  function stop(offline) {
    clearTimeout(timer);
    request?.abort();
    queue.length = 0;
    show(offline ? 'offline' : 'disconnected', offline ? 'MCP unavailable' : 'MCP disconnected');
    button.textContent = 'Reconnect';
    button.title = 'Reload the build and checkmarks from the MCP server';
    button.onclick = start;
  }

  function start() {
    revision = undefined;
    show('connecting', 'Connecting to MCP…');
    button.textContent = 'Disconnect';
    button.title = 'Stop sharing the current step, close-up and checkmarks';
    button.onclick = () => stop(false);
    exchange();
  }

  // One request at a time. An idle poll cannot roll back an action the builder
  // took while waiting for a response. Applying a snapshot never echoes it.
  async function exchange() {
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => stop(true), 8000);
    try {
      const change = queue.shift();
      const response = await fetch('/mcp/sync', {
        method: 'POST', credentials: 'omit', redirect: 'error', signal: controller.signal,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(change ? { revision, ...change } : {}),
      });
      if (!response.ok) throw new Error('MCP link unavailable');
      const state = await response.json();
      if (controller.signal.aborted) return;
      if (!Number.isSafeInteger(state.revision) || !Array.isArray(state.completed)) throw new Error('Invalid guide state');
      if (!queue.length && state.revision !== revision) {
        receiving = true;
        try { apply(state); } finally { receiving = false; }
      }
      revision = state.revision;
      show('connected', 'MCP connected');
      request = null;
      timer = setTimeout(exchange, queue.length ? 0 : 750);
    } catch {
      if (!controller.signal.aborted) stop(true);
    } finally {
      clearTimeout(timeout);
    }
  }

  start();
  return (position, checked) => {
    if (receiving || status.dataset.state !== 'connected') return;
    // Coalesce scrubbing and rapid clicks, keeping checks with their own build.
    const last = queue.at(-1);
    if (last?.build === position.build) {
      Object.assign(last, position);
      if (checked) last.checked = { ...last.checked, ...checked };
    } else queue.push({ ...position, checked });
    if (!request) {
      clearTimeout(timer);
      timer = setTimeout(exchange, 0);
    }
  };
}
