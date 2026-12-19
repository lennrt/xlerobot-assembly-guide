// The films have narration and held views. Their clock is independent of the
// faster 3D timeline. Navigate by stable step IDs and exact frame boundaries.
import { FILMS, FILM_FPS } from '../tutorial/media.js';
import { buildKey } from './engine/workbench.js';

const $ = (id) => document.getElementById(id);
const time = (seconds) => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
export function filmIndex(tl, film, t) {
  const frame = Math.round(t * FILM_FPS);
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
  let film, target, list, build;
  const jump = (i) => {
    target = i;
    if (Number.isFinite(video.duration)) {
      video.currentTime = film.steps[list.steps[i].id][0] / FILM_FPS;
    }
    select.value = String(i);
    $('film-title').textContent = list.steps[i].title;
  };
  function sync() {
    if (!dialog.open || !video.readyState || video.seeking || !error.hidden) return;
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
    select.disabled = true;
    $('film-status').textContent = '';
  }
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
    const url = (ext) => new URL(`../docs/video/${film.file}.${ext}`, import.meta.url).href;
    $('film-mp4').href = url('mp4');
    $('film-srt').href = url('srt');
    $('film-transcript').href = url('vtt');
    const track = document.createElement('track');
    track.kind = 'subtitles';
    track.label = 'English';
    track.srclang = 'en';
    track.src = url('vtt');
    video.replaceChildren(track);
    $('film-status').textContent = 'Loading film…';
    dialog.showModal();
    video.src = url('mp4');
    jump(app.index);
    video.play().catch(() => {
      if (dialog.open && error.hidden && video.paused) $('film-status').textContent = 'Press play to start';
    });
  });
  video.addEventListener('loadedmetadata', () => {
    if (!dialog.open) return;
    if (Math.abs(video.duration - film.length / FILM_FPS) > .25) {
      fail('This copy of the film belongs to an earlier guide. Use the current MP4 and subtitles for accurate step times.');
      return;
    }
    jump(target);
  });
  video.addEventListener('error', () => {
    if (dialog.open && video.hasAttribute('src')) fail('This copy of the guide may be missing its film, or your browser may not play H.264. Check the MP4 link below or continue in 3D.');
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
  });
}
