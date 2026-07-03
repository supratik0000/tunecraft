// Right-side Queue / Up Next slide-out.
// Shows state.queue with the currently-playing row highlighted, lets the
// user jump to any track, remove a track, or clear everything except the
// current one. Stays in sync via 'queue-changed' + 'position-changed'
// events emitted from playback.js.
//
// Shares the right-rail slot with the AI panel — mutually exclusive open.
import { state } from '../core/state.js';
import { $, $$, esc } from '../core/util.js';
import {
  play,
  playbackEvents,
  removeFromQueue,
  clearQueueKeepCurrent,
} from './playback.js';

function isOpen() { return $('queue-panel').classList.contains('open'); }

export function openQueuePanel() {
  // Mutual right-rail exclusion — kick the AI panel out if it's up.
  $('ai-panel')?.classList.remove('open');
  const panel = $('queue-panel');
  panel.classList.add('open');
  panel.setAttribute('aria-hidden', 'false');
  $('pb-queue-btn')?.classList.add('on');
  $('backdrop').classList.add('on');
  render();
  // Move keyboard focus into the panel so Tab / Escape work naturally.
  requestAnimationFrame(() => $('qp-close')?.focus());
}

export function closeQueuePanel() {
  const panel = $('queue-panel');
  panel.classList.remove('open');
  panel.setAttribute('aria-hidden', 'true');
  $('pb-queue-btn')?.classList.remove('on');
  // Backdrop ref-count: only hide if nothing else claims it.
  const otherOpen =
    $('ai-panel').classList.contains('open') ||
    $('libdrawer').classList.contains('open');
  if (!otherOpen) $('backdrop').classList.remove('on');
}

export function toggleQueuePanel() {
  isOpen() ? closeQueuePanel() : openQueuePanel();
}

// Coalesce burst re-renders — several emits fired in the same tick (e.g.
// playQueue → play chain) collapse into a single render. Microtask over
// requestAnimationFrame because rAF is throttled in background tabs.
let renderScheduled = false;
function scheduleRender() {
  if (renderScheduled) return;
  renderScheduled = true;
  queueMicrotask(() => {
    renderScheduled = false;
    if (isOpen()) render();
  });
}

function render() {
  const body = $('qp-body');
  const q = state.queue;
  const clearBtn = $('qp-clear');
  const countEl = $('qp-count');

  countEl.textContent = String(q.length);

  if (!q.length) {
    body.innerHTML = '<div class="qp-empty">Nothing queued — start playing something.</div>';
    clearBtn.disabled = true;
    return;
  }
  clearBtn.disabled = q.length <= 1;

  body.innerHTML = q.map((t, i) => {
    const current = i === state.qIdx;
    const artInner = t.art
      ? `<img src="${esc(t.art)}" alt="">`
      : `<span>${esc(t.emoji || '🎵')}</span>`;
    return `
      <div class="qp-row ${current ? 'qp-current' : ''}" data-idx="${i}" role="listitem" tabindex="0">
        <div class="qp-art">${artInner}</div>
        ${current ? '<span class="qp-nowdot" aria-hidden="true"></span>' : ''}
        <div class="qp-info">
          <div class="qp-name">${esc(t.name)}</div>
          <div class="qp-artist">${esc(t.artist)}</div>
        </div>
        <button class="qp-remove" data-remove="${i}" title="Remove from queue" aria-label="Remove from queue">&times;</button>
      </div>`;
  }).join('');
}

// One delegated click handler on the body — no per-row listeners.
function onBodyClick(e) {
  const removeBtn = e.target.closest('.qp-remove');
  if (removeBtn) {
    e.stopPropagation();
    removeFromQueue(Number(removeBtn.dataset.remove));
    return;
  }
  const row = e.target.closest('.qp-row');
  if (!row) return;
  const idx = Number(row.dataset.idx);
  if (idx === state.qIdx) return;                 // already playing
  const track = state.queue[idx];
  if (track) play(track);                         // play() re-derives qIdx and emits position-changed
}

// Enter / Space on a focused row jumps to that track.
function onBodyKeydown(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const row = e.target.closest('.qp-row');
  if (!row) return;
  e.preventDefault();
  const idx = Number(row.dataset.idx);
  if (idx === state.qIdx) return;
  const track = state.queue[idx];
  if (track) play(track);
}

export function initQueuePanel() {
  $('pb-queue-btn')?.addEventListener('click', toggleQueuePanel);
  $('qp-close')?.addEventListener('click', closeQueuePanel);
  $('qp-clear')?.addEventListener('click', clearQueueKeepCurrent);

  const body = $('qp-body');
  body?.addEventListener('click', onBodyClick);
  body?.addEventListener('keydown', onBodyKeydown);

  // Escape closes the panel when it's on top.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) closeQueuePanel();
  });

  // Stay in sync with every playback mutation and every playhead move.
  playbackEvents.addEventListener('queue-changed', scheduleRender);
  playbackEvents.addEventListener('position-changed', scheduleRender);
}
