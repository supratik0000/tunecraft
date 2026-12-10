// Sign-in / sign-up overlay. Owns the auth modal DOM and exposes
// promises the rest of the app awaits on.
import { api, setToken, clearToken } from './api.js';
import { state } from './state.js';
import { $ } from './util.js';
import { player } from '../audio/player.js';

let authMode = 'login';
let onSignedInCallback = null;

export function onSignedIn(cb) { onSignedInCallback = cb; }

export function showAuth() { $('auth').classList.remove('hidden'); $('app').classList.add('hidden'); }
export function showApp()  { $('auth').classList.add('hidden');    $('app').classList.remove('hidden'); }

export function setAuthMode(mode) {
  authMode = mode;
  const signup = mode === 'signup';
  $('auth').classList.toggle('signup', signup);
  $('auth-title').textContent = signup ? 'Create your account' : 'Welcome back';
  $('auth-sub').textContent   = signup ? 'Set up your personal Tunecraft library.' : 'Sign in to your Tunecraft account.';
  $('af-submit').textContent  = signup ? 'Create account' : 'Sign in';
  $('auth-toggle').innerHTML  = signup
    ? 'Already have an account? <a id="auth-switch">Sign in</a>'
    : 'New here? <a id="auth-switch">Create an account</a>';
  $('auth-switch').onclick = () => setAuthMode(signup ? 'login' : 'signup');
  $('auth-err').textContent = '';
}

// Typical email-domain typos → the canonical version we suggest.
const COMMON_TYPOS = {
  'gmail.con': 'gmail.com', 'gmail.co': 'gmail.com', 'gnail.com': 'gmail.com',
  'gmai.com': 'gmail.com', 'gmial.com': 'gmail.com', 'gmail.cm': 'gmail.com',
  'yahoo.con': 'yahoo.com', 'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com',
  'hotmial.com': 'hotmail.com', 'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com',
  'icould.com': 'icloud.com', 'iclud.com': 'icloud.com',
};

function suggestEmailFix(email) {
  const at = email.indexOf('@');
  if (at < 1) return null;
  const domain = email.slice(at + 1).toLowerCase();
  const fixed = COMMON_TYPOS[domain];
  return fixed ? email.slice(0, at + 1) + fixed : null;
}

export function initAuth() {
  setAuthMode('login');

  // ── Password-visibility eye toggle ─────────────────────
  $('af-pass-eye').addEventListener('click', () => {
    const input = $('af-pass');
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    $('eye-open').classList.toggle('hidden', !showing);
    $('eye-closed').classList.toggle('hidden', showing);
    $('af-pass-eye').setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
  });

  // ── Live email feedback (typo suggestion) ──────────────
  $('af-email').addEventListener('input', () => {
    const email = $('af-email').value.trim();
    const hint = $('af-email-hint');
    if (!email || !email.includes('@')) { hint.replaceChildren(); return; }
    const fix = suggestEmailFix(email);
    if (fix) {
      // Build the link as DOM nodes: `fix` contains what the user typed,
      // so it must be set as text, never parsed as HTML.
      const link = document.createElement('a');
      link.id = 'email-fix';
      link.textContent = fix;
      link.onclick = () => { $('af-email').value = fix; hint.replaceChildren(); };
      hint.replaceChildren('Did you mean ', link, '?');
    } else {
      hint.replaceChildren();
    }
  });

  $('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('af-email').value.trim();
    const password = $('af-pass').value;
    const displayName = $('af-name').value.trim();
    const btn = $('af-submit'); btn.disabled = true;
    $('auth-err').textContent = '';
    try {
      const path = authMode === 'signup' ? '/auth/register' : '/auth/login';
      const data = await api(path, { method: 'POST', body: { email, password, displayName } });
      setToken(data.token);
      state.user = data.user;
      await onSignedInCallback?.();
    } catch (err) {
      showAuthError(err);
    } finally {
      btn.disabled = false;
    }
  });

  $('signout-btn').addEventListener('click', signOut);
  $('avatar-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    $('usermenu').classList.toggle('hidden');
  });
  document.addEventListener('click', () => $('usermenu').classList.add('hidden'));
  $('usermenu').addEventListener('click', (e) => e.stopPropagation());
}

// Turn a raw error into a helpful auth message. When Sign In gets a 401,
// offer a shortcut to the signup form (new users often land on Sign In by
// default and don't notice the "Create an account" link). Symmetric case
// for Create Account 409 (email already exists → offer Sign In).
function showAuthError(err) {
  const el = $('auth-err');
  if (authMode === 'login' && err.status === 401) {
    el.innerHTML = 'Incorrect email or password. Don\'t have an account? <a id="err-switch-to-signup">Create one instead →</a>';
    $('err-switch-to-signup').onclick = () => {
      setAuthMode('signup');
      $('af-pass').value = '';                    // treat old value as stale
      ($('af-name').value ? $('af-pass') : $('af-name')).focus();
    };
  } else if (authMode === 'signup' && err.status === 409) {
    el.innerHTML = 'That email is already registered. <a id="err-switch-to-login">Sign in instead →</a>';
    $('err-switch-to-login').onclick = () => {
      setAuthMode('login');
      $('af-pass').focus();
    };
  } else {
    el.textContent = err.message;
  }
}

export function signOut() {
  clearToken();
  state.user = null;
  player.stop();
  $('usermenu').classList.add('hidden');
  showAuth();
}
