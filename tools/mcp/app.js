import { App } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'XLeRobot assembly step', version: '1.0.0' });
const el = selector => document.querySelector(selector);
const text = (selector, value) => { el(selector).textContent = value ?? ''; };
let current, pending = false;

function rows(selector, items, tag = 'p') {
  el(selector).replaceChildren(...items.map(item => {
    const row = document.createElement(tag);
    row.textContent = item;
    return row;
  }));
}

function zoom(expanded) {
  el('.grid').classList.toggle('expanded', expanded);
  el('#zoom').ariaPressed = String(expanded);
  el('#zoom').ariaLabel = expanded ? 'Fit illustration' : 'Enlarge illustration';
}
el('#zoom').onclick = () => zoom(!el('.grid').classList.contains('expanded'));

function table(data) {
  el('#reference').hidden = !data;
  if (!data) return;
  const groups = data.boards ?? data.checklist ?? [
    { title: 'In the kit', rows: data.inTheKit }, { title: 'You supply', rows: data.youSupply },
  ];
  text('#table-title', data.inTheKit ? 'Packing list' : 'Motor IDs by controller');
  const host = el('#table-body');
  host.replaceChildren();
  for (const group of groups) {
    const heading = document.createElement('h2');
    heading.textContent = group.title;
    const list = document.createElement('ul');
    const items = group.rows ?? group.motors.map(m =>
      [m.label, 'ID ' + m.id, m.joint, m.installed && 'installed'].filter(Boolean));
    for (const entry of items) {
      const row = document.createElement('li');
      row.textContent = entry.join(' · ');
      list.append(row);
    }
    host.append(heading, list);
  }
}

function render(result) {
  text('#status', '');
  if (result.isError || !result.structuredContent?.step) {
    text('#problem', result.content?.find(c => c.type === 'text')?.text ?? 'The guide could not load this step.');
    return;
  }
  text('#problem', '');
  current = result.structuredContent;
  const { step, build, progress, diagnosis } = current;
  const jpeg = result._meta?.illustration ?? result.content?.find(c => c.type === 'image')?.data;
  zoom(false);
  el('#zoom').hidden = !jpeg;
  if (jpeg) el('#picture').src = 'data:image/jpeg;base64,' + jpeg;
  el('#picture').alt = step.title;
  text('#count', `${progress.completed} of ${progress.total} done`);
  const platform = build.startsWith('cart') ? 'Cart' : 'Bench';
  const arms = build.endsWith('assembled') ? 'Assembled arms' : 'Loose arms';
  text('#eyebrow', `${platform} · ${arms}  /  ${step.chapterTitle} · ${step.number}`);
  text('h1', step.title);
  text('#instruction', step.text);
  text('#warning', step.warnings.join(' '));
  rows('#hardware', step.hardware.map(h => [`${h.count} × ${h.name}`, h.tool].filter(Boolean).join(' · ')));
  rows('#extra', step.tips);
  text('#source', step.source?.check ? step.source.title : step.source?.label);
  text('#note', [step.status === 'blocked' && 'Blocked', step.note].filter(Boolean).join(' · '));
  el('#checks').hidden = !diagnosis;
  if (diagnosis) {
    text('#question', diagnosis.question);
    text('#stop', diagnosis.stop);
    rows('#list', diagnosis.checks, 'li');
    el('#related').replaceChildren(...diagnosis.relatedSteps.filter(s => s.id !== step.id).map(s => {
      const button = document.createElement('button');
      button.textContent = s.number + ' · ' + s.title;
      button.onclick = () => go(s.id);
      return button;
    }));
  }
  el('#previous').disabled = !current.previous;
  el('#next').disabled = !current.next;
  el('#done').hidden = step.overview;
  el('#done').ariaPressed = String(step.status === 'done');
  text('#done', step.status === 'done' ? '✓ Done' : 'Mark done');
  table(step.table);
  for (const detail of document.querySelectorAll('details')) detail.open = false;
  el('input').value = '';
  el('article').hidden = false;
  el('nav').hidden = false;
}

// Resolve navigation against the card the reader clicked. Other chat turns
// and the 3D tab may since have moved the shared cursor to a different step.
async function act(name, args) {
  if (pending) return;
  pending = true;
  el('main').ariaBusy = 'true';
  try {
    const result = await app.callServerTool({ name, arguments: { build: current.build, ...args } });
    render(result);
    if (!result.isError && app.getHostCapabilities()?.updateModelContext) {
      const { build, step } = current;
      await app.updateModelContext({ content: [{ type: 'text',
        text: `XLeRobot card: ${build}, ${step.id}, ${step.title}, ${step.status ?? 'overview'}.` }] }).catch(() => {});
    }
  } catch {
    text('#problem', 'Could not update the guide. Ask the assistant to check the current step.');
  } finally {
    pending = false;
    el('main').ariaBusy = 'false';
  }
}

const go = step => act('navigate', { step });
el('#previous').onclick = () => go(current.previous);
el('#next').onclick = () => go(current.next);
el('#done').onclick = () => act('record_progress', {
  step: current.step.id, status: current.step.status === 'done' ? 'open' : 'done',
});
el('#ask').onclick = () => {
  const symptom = el('input').value.trim();
  if (symptom) act('troubleshoot', { step: current.step.id, symptom });
  else el('input').reportValidity();
};
el('input').onkeydown = event => {
  if (event.key === 'Enter' && !event.isComposing) el('#ask').click();
};

function theme({ theme }) {
  if (theme) document.documentElement.style.colorScheme = theme;
}
app.onhostcontextchanged = theme;
app.ontoolresult = render;
app.ontoolcancelled = () => text('#status', 'Step request cancelled.');
app.connect().then(() => theme(app.getHostContext() ?? {}))
  .catch(() => text('#status', 'Open this step from an MCP Apps host, or ask for the JPEG.'));
