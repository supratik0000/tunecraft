// View switching — home, list (playlist / liked / genre), search, credits.
// Also owns the browser-history-backed back/forward navigation:
// every view mutation funnels through navigate(), which is the ONLY code
// path that writes state.view and pushes a history entry.
import { state } from '../core/state.js';
import { $, $$, esc } from '../core/util.js';
import { renderTracks } from './tracks-render.js';
import { playQueue } from './playback.js';
import { renamePlaylist, deletePlaylist, renderLibrary } from './library-drawer.js';

const VIEWS = ['view-home', 'view-list', 'view-search', 'view-credits'];
function showOnly(id) { VIEWS.forEach((v) => $(v).classList.toggle('hidden', v !== id)); }

function setNavTab(name) {
  $$('.bb-tab').forEach((t) => t.classList.toggle('on', t.dataset.nav === name));
}

function filterByGenre(g) {
  return (g === 'all' || !g) ? state.tracks : state.tracks.filter((t) => t.genre === g);
}

// ══════════════════════════════════════════════════════════════
//  History-backed navigation
//  history.state is the source of truth. Each pushState carries the
//  full view descriptor on tcView + a monotonic tcIdx. navigate() is
//  the only entry point that writes state.view or pushes; popstate
//  re-enters with fromPop:true so the push branch is skipped.
// ══════════════════════════════════════════════════════════════
let navStartIdx = -1;   // tcIdx of our very first push (usually 0)
let currentIdx  = -1;   // tcIdx of the entry currently displayed
let maxSeenIdx  = -1;   // highest tcIdx ever reached — reset on fresh push

function keyOf(v) {
  if (!v) return '';
  switch (v.type) {
    case 'home':     return 'home';
    case 'liked':    return 'liked';
    case 'playlist': return 'playlist:' + v.id;
    case 'genre':    return 'genre:' + v.g;
    case 'search':   return 'search:' + (v.q || '');
    case 'credits':  return 'credits';
    default:         return v.type || '';
  }
}

function hashOf(v) {
  switch (v.type) {
    case 'home':     return '#';
    case 'liked':    return '#liked';
    case 'playlist': return '#playlist=' + encodeURIComponent(v.id);
    case 'genre':    return '#genre='    + encodeURIComponent(v.g);
    case 'search':   return '#search='   + encodeURIComponent(v.q || '');
    case 'credits':  return '#credits';
    default:         return '#';
  }
}

function sameView(a, b) {
  return !!a && !!b && keyOf(a) === keyOf(b);
}

function navigate(view, opts = {}) {
  const fromPop = !!opts.fromPop;
  // De-dupe identical consecutive navigations (e.g., clicking Home while
  // already on Home, or a debounced search firing the same query twice).
  // Bypass on the very first push so bootApp's renderHome() reliably tags
  // the initial history entry (state.view starts as {type:'home'} so the
  // de-dupe would otherwise swallow it).
  if (!fromPop && navStartIdx >= 0 && sameView(state.view, view)) return;

  state.view = view;
  applyRender(view);

  if (fromPop) {
    const st = history.state;
    if (st && typeof st.tcIdx === 'number') currentIdx = st.tcIdx;
  } else {
    currentIdx += 1;
    maxSeenIdx  = currentIdx;                       // fresh push truncates forward tail
    if (navStartIdx < 0) navStartIdx = currentIdx;  // capture our first push
    history.pushState({ tcView: view, tcIdx: currentIdx }, '', hashOf(view));
  }

  updateNavButtons();
}

function applyRender(v) {
  switch (v.type) {
    case 'home':     _renderHome();               break;
    case 'liked':    _renderLiked();              break;
    case 'playlist': _renderPlaylist(v.id);       break;
    case 'genre':    _renderGenre(v.g, v.label);  break;
    case 'search':   _renderSearch(v.q);          break;
    case 'credits':  _renderCredits();            break;
    default:         _renderHome();
  }
}

function updateNavButtons() {
  const back = document.getElementById('nav-back');
  const fwd  = document.getElementById('nav-fwd');
  if (!back || !fwd) return;
  back.disabled = currentIdx <= navStartIdx;
  fwd.disabled  = currentIdx >= maxSeenIdx;
}

function onPopState(e) {
  const st = e.state;
  if (st && st.tcView) {
    // Sanitize: if the entry references a playlist that has since been
    // deleted, rewrite this history entry to home in place so a future
    // forward/back doesn't hit the same landmine.
    if (st.tcView.type === 'playlist'
        && !state.playlists.find((p) => p.id === st.tcView.id)) {
      history.replaceState(
        { tcView: { type: 'home' }, tcIdx: st.tcIdx },
        '',
        hashOf({ type: 'home' }),
      );
      navigate({ type: 'home' }, { fromPop: true });
      return;
    }
    navigate(st.tcView, { fromPop: true });
    return;
  }
  // Landed on an untagged entry (pre-app / sentinel). Rewrite it in place
  // as a tagged home so consecutive back-presses don't inflate the stack.
  history.replaceState(
    { tcView: { type: 'home' }, tcIdx: (navStartIdx >= 0 ? navStartIdx : 0) },
    '',
    hashOf({ type: 'home' }),
  );
  currentIdx = navStartIdx >= 0 ? navStartIdx : 0;
  if (navStartIdx < 0) navStartIdx = currentIdx;
  state.view = { type: 'home' };
  _renderHome();
  updateNavButtons();
}

function initHistoryUi() {
  const back = document.getElementById('nav-back');
  const fwd  = document.getElementById('nav-fwd');
  if (!back || !fwd) return;
  // Sentinel so the first navigate() cleanly becomes our first tagged entry
  // even after a hard reload (where history.state can be null).
  if (!history.state || !history.state.tcView) {
    history.replaceState({ tcSentinel: true }, '', location.href);
  }
  back.addEventListener('click', () => { if (!back.disabled) history.back(); });
  fwd.addEventListener('click',  () => { if (!fwd.disabled)  history.forward(); });
  window.addEventListener('popstate', onPopState);
  updateNavButtons();
}

// ══════════════════════════════════════════════════════════════
//  Public view exports — all one-liners that route through navigate().
//  Internal _render* helpers do the actual DOM work and MUST NOT be
//  called by external code that pushes history (they don't touch it).
// ══════════════════════════════════════════════════════════════

export function renderHome() { navigate({ type: 'home' }); }
function _renderHome() {
  showOnly('view-home');
  setNavTab('home');
  loadMain(state.mainGenre);
  renderLibrary($('ld-filter').value);
}

export function loadMain(genre = state.mainGenre) {
  state.mainGenre = genre;
  const list = filterByGenre(genre);
  state.currentRowList = list;
  renderTracks($('home-cards'), list, { emptyMsg: 'No tracks in this genre' });
}

// Explicit function (not const alias) so nobody accidentally bypasses navigate.
export function goHome() { navigate({ type: 'home' }); }

export function openCredits() { navigate({ type: 'credits' }); }
function _renderCredits() {
  showOnly('view-credits');
  setNavTab('credits');
  $('content').scrollTo({ top: 0 });
}

export function openLiked() { navigate({ type: 'liked' }); }
function _renderLiked() {
  const list = state.tracks.filter((t) => state.likes.has(String(t.id)));
  showListView({
    kind: 'Playlist',
    title: 'Liked Songs',
    sub: `${list.length} song${list.length === 1 ? '' : 's'} you love`,
    list, ctx: {},
  });
  renderLibrary($('ld-filter').value);
}

export function openPlaylist(id) { navigate({ type: 'playlist', id }); }
// ctx.onRefresh MUST call _renderPlaylist, not openPlaylist — otherwise
// removing a track from the current playlist would push a spurious entry.
function _renderPlaylist(id) {
  const p = state.playlists.find((x) => x.id === id);
  if (!p) {
    // Deleted since this history entry was pushed. Rewrite the current
    // entry to home in place so back/forward don't loop back here.
    history.replaceState(
      { tcView: { type: 'home' }, tcIdx: currentIdx },
      '',
      hashOf({ type: 'home' }),
    );
    state.view = { type: 'home' };
    _renderHome();
    return;
  }
  const list = p.trackIds.map((tid) => state.trackById.get(String(tid))).filter(Boolean);
  showListView({
    kind: 'Playlist',
    title: p.name,
    sub:  `${list.length} song${list.length === 1 ? '' : 's'}`,
    list,
    ctx:  { playlistId: id, emptyMsg: 'Add songs from Home or ask the AI assistant', onRefresh: () => _renderPlaylist(id) },
    rename: () => renamePlaylist(p),
    del:    () => deletePlaylist(p),
  });
  renderLibrary($('ld-filter').value);
}

// label is persisted on the view descriptor so back-nav restores it
// without depending on the DOM text of #list-title.
export function openGenre(g, label) { navigate({ type: 'genre', g, label }); }
function _renderGenre(g, label) {
  const list = filterByGenre(g);
  showListView({ kind: 'Genre', title: label, sub: `${list.length} tracks`, list, ctx: {} });
}

function showListView({ kind, title, sub, list, ctx, rename, del }) {
  showOnly('view-list');
  $('list-kind').textContent = kind;
  $('list-title').textContent = title;
  $('list-sub').textContent = sub;
  state.currentRowList = list;
  renderTracks($('list-cards'), list, ctx);

  $('list-play').onclick = () => { if (list.length) playQueue(list, 0); };
  $('list-rename').classList.toggle('hidden', !rename);
  $('list-delete').classList.toggle('hidden', !del);
  if (rename) $('list-rename').onclick = rename;
  if (del)    $('list-delete').onclick = del;

  $('content').scrollTo({ top: 0 });
}

// ── Search ──────────────────────────────────────────────────
let searchTimer;
function doSearch(q) { navigate({ type: 'search', q }); }
function _renderSearch(q) {
  showOnly('view-search');
  $('search-title').textContent = `"${q}"`;
  // Keep the input in sync so back-navigating to a prior query doesn't
  // show results for one string while the input shows another.
  const input = $('search-input');
  if (input && input.value !== q) input.value = q;
  const res = state.tracks.filter((t) =>
    [t.name, t.artist, t.album, t.genre].some((f) => String(f).toLowerCase().includes(q))
  );
  state.currentRowList = res;
  renderTracks($('search-cards'), res, { emptyMsg: 'No matches' });
}

// ── Refresh after AI or in-place mutation ───────────────────
// Must call internal _render* helpers (NOT exported wrappers) so a
// mutation-driven re-render never pushes a duplicate history entry.
export function refreshCurrentView() {
  const v = state.view;
  if (v.type === 'home')          loadMain();
  else if (v.type === 'liked')    _renderLiked();
  else if (v.type === 'playlist') _renderPlaylist(v.id);
  else if (v.type === 'genre')    _renderGenre(v.g, v.label);
  else if (v.type === 'search')   _renderSearch(v.q);
  else if (v.type === 'credits')  _renderCredits();
}

// ── Wire-up ─────────────────────────────────────────────────
export function initViews() {
  // Brand-bar nav tabs
  $$('.bb-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.nav;
      if (target === 'home')    { $('search-input').value = ''; renderHome(); }
      if (target === 'browse')  { renderHome(); document.getElementById('genre-section')?.scrollIntoView({ behavior: 'smooth' }); }
      if (target === 'ai')      { /* handled in ai-panel.js — no view change */ }
      if (target === 'credits') { openCredits(); }
      setNavTab(target);
    });
  });

  // Genre chips (ephemeral — mutate state.mainGenre and re-render in place,
  // NOT tracked in history to avoid cluttering the back stack per chip click)
  $$('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      $$('.chip').forEach((c) => c.classList.remove('on'));
      chip.classList.add('on');
      $('search-input').value = '';
      renderHome();
      loadMain(chip.dataset.genre);
    });
  });

  // Genre cards
  $$('.genre-card').forEach((card) => {
    card.addEventListener('click', () =>
      openGenre(card.dataset.genre, card.querySelector('h3').textContent)
    );
  });

  // Hero buttons
  $('hero-shuffle').addEventListener('click', () => {
    state.shuffled = true;
    $('pb-shuffle').classList.add('on');
    if (state.tracks.length) playQueue(state.tracks, Math.floor(Math.random() * state.tracks.length));
  });
  $('hero-browse').addEventListener('click', () =>
    document.getElementById('genre-section')?.scrollIntoView({ behavior: 'smooth' })
  );
  $('home-shuffle-list').addEventListener('click', () => {
    const list = [...filterByGenre(state.mainGenre)].sort(() => Math.random() - 0.5);
    state.currentRowList = list;
    renderTracks($('home-cards'), list, {});
  });

  // Back / clear buttons
  $('list-back').addEventListener('click', renderHome);
  $('search-clear').addEventListener('click', () => { $('search-input').value = ''; renderHome(); });
  $('credits-back').addEventListener('click', renderHome);

  // Footer's Credits link (nav handler above only binds .bb-tab)
  document.getElementById('af-credits')?.addEventListener('click', openCredits);

  // Top-bar search input
  $('search-input').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    const q = e.target.value.trim().toLowerCase();
    if (!q) {
      if (state.view.type !== 'home') renderHome();
      return;
    }
    searchTimer = setTimeout(() => doSearch(q), 250);
  });

  // History arrows + browser back/forward wiring
  initHistoryUi();
}
