// Fixed sheets keep a part, its fasteners, the reverse view and all its
// cautions on one page. Layout remains fluid on narrow screens.
import fs from 'node:fs';
const css = fs.readFileSync(new URL('./manual.css', import.meta.url), 'utf8');

function groups(list, size) {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));
}

const logo = `<svg width="40" height="40" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" fill="#111e2f" rx="7"/>
  <path fill="white" d="M4 6h12l28 36H32z"/><path fill="#ff802f" d="M32 6h12L16 42H4z"/>
  <circle fill="#ff802f" cx="24" cy="24" r="8.5"/><circle fill="#111e2f" cx="24" cy="24" r="3.8"/></svg>`;
const box = '<i class="box" aria-hidden="true"></i>';
const join = (items, fn) => items.map(fn).join('\n');

export function manual(b) {
  const { esc, pad } = b;
  const pages = [], refs = new Map();
  // Resolve references after pagination, including the page numbers on the
  // chapter links and the material lists facing the builder at the bench.
  function sheet(id, topic, klass, body) {
    refs.set(id, pages.length + 1);
    pages.push({ id, topic, klass, body });
  }
  function number(id) {
    if (!refs.has(id)) throw new Error(`Unresolved manual reference #${id}`);
    return pad(refs.get(id));
  }
  const link = (id, text) => `<a href="#${id}">${text} <span class="mono">p. ${number(id)}</span></a>`;
  const pageStep = (s) => `<a href="#${s.file}">${s.num} · ${esc(s.title)}</a>`;
  const title = (label, heading, note) => `<div class="title"><span class="eyebrow">${label}</span><h2>${heading}</h2>${note ? `<p>${note}</p>` : ''}</div>`;
  const chapter = (c) => `<strong>${c.num}</strong> ${esc(c.title)}`;
  const other = `<a href="manual-${b.other}.html">${b.otherTitle}</a>`;
  const picture = (s) => `<a class="view" href="${s.pic}" title="Open the full illustration"><img width="1800" height="1200" src="${s.pic}" alt="${esc(s.title)}"></a>`;
  const list = b.catalogue.flatMap((section) => section.items.map((i) => ({ ...i, group: section.title, supplied: section.supplied })));

  sheet('cover', 'Unofficial assembly guide', 'cover', () => `
    <div class="signature">By Lennart Rudolph · <a href="https://github.com/lennrt">@lennrt</a> · <a href="../LICENSE">Apache 2.0</a></div>
    <div class="eyebrow">${esc(b.version)}</div>
    <h1>Assembly guide</h1>
    <p class="deck">XLeRobot 0.4.0 &nbsp; / &nbsp; Two-wheel servo edition</p>
    <div class="hero">${picture(b.steps[0])}</div>
    <nav class="facts">
      <a href="#contents"><strong>${b.chapters.length}</strong> chapters</a>
      <a href="#${b.steps[4].file}"><strong>${b.operations}</strong> build steps</a>
      <a href="#parts"><strong>${list.length}</strong> part types</a>
      <a href="${b.steps[0].film}"><strong>${b.time}</strong> film</a>
    </nav>
    <div class="intro">
      <div><h3>Choose your build</h3>
      <p>${b.assembled ? 'Start with two wired SO-101 arms. Check their IDs and fit any missing wrist cameras.' : 'Start with loose SO-101 parts. Build each arm from the base to the camera.'}</p>
      <p>Other arm option &nbsp;·&nbsp; ${other}</p></div>
      <div><h3>Before you begin</h3>
      <p>Use this independent guide with the <a href="${b.official}">manufacturer’s video</a> and your packing list. Follow the instructions for your revision.</p>
      <p>${link('checks', 'Check these fits')}</p></div>
    </div>`);

  sheet('contents', 'Contents', 'contents', () => `
    ${title('Navigation', 'Find your place', 'Open a step number for the 3D guide or its time for the film. Select an illustration to enlarge it.')}
    <nav class="index" aria-label="Chapters">
      <div class="index-row labels"><span></span><span>Chapter</span><span>Film</span><span>Page</span></div>
      ${join(b.chapters, (c) => `<a href="#${c.items[0].file}" class="index-row">
        <b>${c.num}</b><div><strong>${esc(c.title)}</strong><p>${esc(c.summary || '')}</p></div>
        <span class="mono">${c.time}</span><span class="mono">${number(c.items[0].file)}</span></a>`)}
    </nav>
    <nav class="shortcuts">${link('checks', 'Fit checks')} ${link('hardware', 'Hardware')} ${link('parts', 'Parts')} ${link('gather', 'Chapter lists')}</nav>
    <div class="explain"><strong>At the bench</strong><p>Left and right are the robot’s sides, seen from behind. Orange highlights active parts and hardware. Follow the numbered panels in order. Tick the box by a step after inspecting the result.</p></div>`);

  sheet('checks', 'Fit checks', 'checks', () => `
    ${title('Before assembly', 'Check these fits', `These ${b.flags.length} steps use the CAD models or photos of finished robots. Compare the details with your kit and the <a href="${b.official}">official video</a>. See the <a href="assumptions.md">assumptions</a> for sources and limits.`)}
    <div class="caution"><strong>${b.cart ? 'Check both wheel clamps' : 'Secure the bench build'}</strong>
    <p>${b.cart ? 'The reference clip and mount measure 35.6 and 33.6 mm between centres. The fitted views assume a matched pair. Stop if the holes differ. Never force or drill the pieces.' : 'The supports in the drawings are illustrative. Secure the assemblies in rated fixtures and keep both tyres clear. Do not energise loose modules.'}</p></div>
    <ul class="checklist">${join(b.flags, (s) => `<li>${box}${pageStep(s)}<span>${s.check}</span></li>`)}</ul>
    <aside class="explain"><strong>Keep power off while connecting leads</strong>
    <p>Disconnect USB and servo power. Match the voltage, polarity and current ratings before connection. A 12 V supply can damage a 7.4 V motor. The examples in this book have not been tested on a physical kit.</p></aside>`);

  sheet('hardware', 'Hardware', 'hardware', () => `
    ${title('Inventory', 'Sort the hardware', 'Count the fixings shown in this build. Sort by diameter, length under the head and drive type. Keep reused screws with the part they came from.')}
    <table><thead><tr><th></th><th>Qty</th><th>Fixing</th><th>Tool</th></tr></thead><tbody>
    ${join(b.fasteners, (f) => `<tr><td>${box}</td><td class="num">${f.qty}</td><td>${esc(f.name)}</td><td>${esc(f.tool)}</td></tr>`)}
    </tbody></table>
    <div class="explain"><strong>Match each fixing to its location</strong>
    <p>For a fixing named by location, verify diameter, length, engagement and head style on your kit. Check for captive inserts before adding nuts. The drawings illustrate the fit. Never select a screw by scaling its picture.</p></div>`);

  const parts = groups(list, 12);
  parts.forEach((items, i) => {
    sheet(i ? 'parts-' + i : 'parts', `Parts &nbsp; ${i + 1} / ${parts.length}`, 'parts', () => `
      <div class="parts-title"><h2>Parts</h2><p>${b.grid}</p></div>
      <div class="parts-grid">${join(items, (it) => `<figure>
        <div class="line"><span>${esc(it.group)}${it.supplied ? ' · You supply' : ''}</span><b>× ${it.qty}</b></div>
        <a href="${it.pic}"><img width="900" height="660" alt="" src="${it.pic}"></a>
        <figcaption><strong>${esc(it.name)}</strong><p>${esc(it.note || '')}</p></figcaption>
      </figure>`)}</div>`);
  });

  const prep = b.chapters.filter((c) => c.gather.length);
  // The two loose-arm lists are the longest. Keep them beside each other.
  const sheets = [prep.slice(0, 3), prep.slice(3)].filter((items) => items.length);
  sheets.forEach((items, i) => {
    for (const c of items) refs.set('gather-' + c.num, pages.length + 1);
    sheet(i ? 'gather-list-' + i : 'gather', `Chapter lists &nbsp; ${i + 1} / ${sheets.length}`, 'gather', () => `
      ${title('Preparation', 'Gather by chapter')}
      ${join(items, (c) => `<article id="gather-${c.num}">
        <h3>${link(c.items[0].file, chapter(c))}</h3>
        <dl>${join(c.gather, ([name, detail]) => `<dt>${esc(name)}</dt><dd>${esc(detail)}</dd>`)}</dl>
        </article>`)}`);
  });

  const form = (s) => ['p.kit', 'p.label', 'p.bus'].includes(s.id);
  function extra(s) {
    if (s.table === 'kit') return `<div class="inventory">
      <h3>In the kit</h3>${join(b.kit, ([n, name]) => `<div>${box}<b>${n} ×</b><span>${esc(name)}</span></div>`)}
      <h3>You supply</h3>${join(b.supply, ([name, note]) => `<div>${box}<span><b>${esc(name)}</b> · ${esc(note)}</span></div>`)}
      </div>`;
    if (s.id === 'p.label') return `<div class="motors"><h3>Motor labels and ID readback</h3>
      <p>Tick a box only after reading back the ID on the correct bus. ${b.assembled ? 'Confirm the factory IDs on the arm chains. Assign IDs only to the four extra motors.' : 'Assign one motor at a time with the others disconnected.'}</p>
      <div>${join(b.ids, (board) => `<table><thead><tr><th colspan="3">${esc(board.title)}</th></tr></thead><tbody>${join(board.motors, (m) => `<tr>
        <td>${box}</td><td class="num">${m.label}</td><td>${esc(m.joint)}${m.installed ? ' · fitted' : ''}</td></tr>`)}</tbody></table>`)}</div>
      </div>`;
    if (s.id === 'p.bus') return `<div class="bus-plan"><h3>Controller record</h3>
      <p>Record which USB port or stable device name goes to each controller. The two arms can repeat IDs 1–6 because their buses stay separate.</p>
      ${join(b.motors, (board) => `<article><h4>${esc(board.title)}</h4>
      <dl>${join(board.rows, ([id, label]) => `<dt>ID ${id}</dt><dd>${esc(label)}</dd>`)}</dl>
      <div class="write">Device name</div></article>`)}
      </div>`;
    return '';
  }

  function step(s) {
    const source = s.ref ? `<a href="${esc(s.ref.href)}" title="${esc(s.ref.text)}">${esc(s.ref.name)}</a>` : '';
    const hasTable = form(s);
    const cross = s.id === 'f.read' ? link('p-bus', 'Controller record') : '';
    return `<article id="${s.file}" class="step${hasTable ? ' form' : ''}">
      <div class="heading">${s.ci ? box : ''}<a href="${s.link}" class="step-num" title="Open in the interactive guide">${s.num}</a>
      <h3>${esc(s.title)}</h3><a href="${s.film}" class="clock" title="Open the narrated film at this step">${s.time}</a></div>
      <div class="operation">${picture(s)}
        <div class="details">
          ${s.group ? `<div class="eyebrow">${esc(s.group)}</div>` : ''}
          <p>${s.text}</p>
          ${join(s.warn, (w) => `<div class="caution">${w}</div>`)}
          ${join(s.tips, (tip) => `<p class="tip">${tip}</p>`)}
          ${cross}
        </div>
      </div>
      <div class="meta">
        <div>${join(s.hardware, (h) => `<b>${esc(h)}</b>`)}</div>
        <span class="${s.check ? 'mark' : ''}">${source}</span>
      </div>
      ${extra(s)}
      </article>`;
  }

  for (const c of b.chapters) {
    for (let i = 0; i < c.items.length;) {
      // One sheet per kit/ID form. Use a full-width figure for an unmatched
      // operation such as the pre-fit check at the start of the cart chapter.
      const worksheet = form(c.items[i]);
      const count = worksheet || (c.items[i + 1] && form(c.items[i + 1])) || (!i && c.items.length % 2) ? 1 : 2;
      const selected = c.items.slice(i, i + count);
      for (const s of selected) refs.set(s.file, pages.length + 1);
      const klass = selected.length === 2 ? 'pair' : worksheet ? 'worksheet' : 'feature';
      sheet('sheet-' + selected[0].file, chapter(c), 'operations ' + klass, () => `
        <div class="chapter"><p>${esc(c.summary || '')}</p>${c.gather.length ? link('gather-' + c.num, 'Gather') : ''}</div>
        ${join(selected, step)}`);
      i += count;
    }
  }

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="author" content="Lennart Rudolph">
<title>XLeRobot 0.4.0 · ${esc(b.version)} · Assembly guide</title>
<style>
${css.trim()}
</style>
</head>
<body>
<main>
${join(pages, ({ id, topic, klass, body }, i) => `<section class="sheet ${klass}" id="${id}">
  <header><a class="brand" href="#cover">${logo} XLeRobot <span>0.4.0</span></a><div>${topic}</div></header>
  <div class="body">${body()}</div>
  <footer><a href="#contents">Contents</a><span>${esc(b.version)}</span><span>${pad(i + 1)} / ${pad(pages.length)}</span></footer>
</section>`)}
</main>
</body>
</html>
`.replace(/^[\t ]+\n/gm, '');
}
