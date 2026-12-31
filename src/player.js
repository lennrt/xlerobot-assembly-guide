// The films have narration and held views. Their clock is independent of the
// faster 3D timeline. Navigate by stable step IDs and exact frame boundaries.
import { FILMS, FILM_FPS } from '../tutorial/media.js';
import { buildKey } from './engine/workbench.js';

const $ = (id) => document.getElementById(id);
const time = (seconds) => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
export function filmIndex(tl, film, t) {
  // Time belongs to the current frame up to the next frame boundary.
  const frame = Math.floor(t * FILM_FPS + .0001);
  let lo = 0, hi = tl.steps.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (film.steps[tl.steps[mid].id][0] <= frame) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function initPlayer(app, label) {
  const dialog = $('film');
  const video = $('film-video');
  const select = $('film-step');
  const error = $('film-error');
  const packed = $('packed-films');
  const library = packed ? JSON.parse(packed.textContent) : null;
  const files = new Map();
  const urls = new Set();
  let film, target, list, build, pending, stream;
  function objectURL(blob) {
    const url = URL.createObjectURL(blob);
    urls.add(url);
    return url;
  }
  const jump = (i) => {
    target = i;
    if (!video.hidden && Number.isFinite(video.duration) && video.readyState && error.hidden) {
      video.currentTime = film.steps[list.steps[i].id][0] / FILM_FPS;
    }
    select.value = String(i);
    $('film-title').textContent = list.steps[i].title;
  };
  function sync() {
    if (!dialog.open || video.hidden || !video.readyState || video.seeking || !error.hidden) return;
    const i = filmIndex(list, film, video.currentTime);
    if (i !== target) {
      target = i;
      select.value = String(i);
      $('film-title').textContent = list.steps[i].title;
    }
    $('film-status').textContent = time(video.currentTime) + ' / ' + time(film.length / FILM_FPS);
  }
  function fail(text) {
    video.pause();
    error.textContent = text;
    error.hidden = false;
    if (pending) files.delete(build);
    video.hidden = true;
    $('film-choice').hidden = !library;
    $('film-status').textContent = '';
  }
  function play(file) {
    pending = file;
    error.hidden = true;
    $('film-choice').hidden = true;
    video.hidden = false;
    $('film-status').textContent = 'Loading film…';
    video.src = file ? objectURL(file) : stream;
    video.play().catch(() => {
      if (dialog.open && error.hidden && video.paused) $('film-status').textContent = 'Press play to start';
    });
  }
  $('film-local').addEventListener('click', () => $('film-picker').click());
  $('film-picker').addEventListener('change', (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file && dialog.open) play(file);
  });
  $('film-stream').addEventListener('click', () => play());
  $('btn-film').addEventListener('click', () => {
    app.api.pause();
    window.speechSynthesis?.cancel();
    build = buildKey(app);
    film = FILMS[build];
    list = app.tl;
    $('film-name').textContent = label();
    error.hidden = true;
    select.disabled = false;
    select.replaceChildren();
    for (const ch of list.chapters) {
      const group = document.createElement('optgroup');
      group.label = ch.title;
      for (const step of list.steps.slice(ch.first, ch.first + ch.count)) {
        const at = film.steps[step.id][0] / FILM_FPS;
        group.append(new Option(`${time(at)}  ·  ${step.title}`, step.index));
      }
      select.append(group);
    }
    const name = film.file;
    stream = library ? library.base + name + '.mp4' : new URL(`../docs/video/${name}.mp4`, import.meta.url).href;
    $('film-mp4').href = stream;
    if (library) {
      $('film-mp4').target = '_blank';
      $('film-mp4').rel = 'noopener';
      $('film-poster').src = library[name].poster;
    }
    for (const [id, ext] of [['film-srt', 'srt'], ['film-transcript', 'vtt']]) {
      $(id).download = name + '.' + ext;
      $(id).href = library
        ? objectURL(new Blob([library[name][ext]], { type: ext === 'vtt' ? 'text/vtt' : 'application/x-subrip' }))
        : new URL(`../docs/video/${name}.${ext}`, import.meta.url).href;
    }
    const track = document.createElement('track');
    track.kind = 'subtitles';
    track.label = 'English';
    track.srclang = 'en';
    track.src = $('film-transcript').href;
    video.replaceChildren(track);
    video.hidden = true;
    $('film-status').textContent = '';
    $('film-choice').hidden = !library;
    jump(app.index);
    dialog.showModal();
    // In the standalone download wait for a deliberate streaming choice.
    if (!library || files.has(build)) play(files.get(build));
  });
  video.addEventListener('loadedmetadata', () => {
    if (!dialog.open || video.hidden || !video.hasAttribute('src')) return;
    if (!Number.isFinite(video.duration) || Math.abs(video.duration - film.length / FILM_FPS) > .25) {
      fail(`The film length does not match this build. Open ${film.file}.mp4 for the current step times.`);
      return;
    }
    if (pending) files.set(build, pending);
    jump(target);
  });
  video.addEventListener('error', () => {
    if (dialog.open && video.hasAttribute('src') && !video.hidden) {
      fail(`Could not play ${film.file}.mp4. Check that the file is available and your browser supports H.264. You can open a local MP4 or continue in 3D.`);
    }
  });
  for (const type of ['timeupdate', 'seeked', 'ended']) video.addEventListener(type, sync);
  select.addEventListener('change', () => jump(+select.value));
  $('film-inspect').addEventListener('click', () => {
    sync();
    dialog.close();
    if (buildKey(app) === build) app.api.goTo(target, { u: 1, fly: false });
  });
  $('film-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    video.pause();
    video.removeAttribute('src');
    video.replaceChildren();
    video.load(); // release the decoder and terminate any pending download
    for (const url of urls) URL.revokeObjectURL(url);
    urls.clear();
    pending = null;
  });
}
