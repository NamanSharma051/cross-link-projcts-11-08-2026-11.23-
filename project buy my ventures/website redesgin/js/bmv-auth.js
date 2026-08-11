// bmv-auth.js — drop-in replacements for the login and signup handlers.
//
// Every auth page in this project currently looks like this:
//
//     window.handleLogin = function (e) {
//       e.preventDefault();
//       setTimeout(function () {
//         window.location.href = 'seller-dashboard.html';
//       }, 900);
//     };
//
// It redirects unconditionally. No credentials are checked, no request is
// made, and there is no session afterwards — so every "protected" page is
// reachable by typing its URL. This file replaces those handlers with real
// ones and adds a guard the protected pages call on load.
//
// Usage on each auth page — set the role, then load as a module:
//
//     <script>window.BMV_ROLE = 'seller';</script>
//     <script type="module" src="js/bmv-auth.js"></script>

import { signUp, signIn, signInWithProvider, signOut, getCurrentUser } from './bmv-api.js';
import { HOME_FOR_ROLE, LOGIN_FOR_ROLE } from './bmv-config.js';

const ROLE = window.BMV_ROLE || 'seller';

function toast(m, k) { if (window.showToast) window.showToast(m, k); else alert(m); }

function nextUrl() {
  const p = new URLSearchParams(window.location.search).get('next');
  return p || HOME_FOR_ROLE[ROLE];
}

function busy(on, label) {
  const btn = document.querySelector('.btn-submit, #submitBtn, button[type="submit"]');
  if (!btn) return;
  btn.disabled = on;
  if (on) { btn.dataset.prev = btn.textContent; btn.textContent = label; }
  else if (btn.dataset.prev) btn.textContent = btn.dataset.prev;
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

window.handleLogin = async function (e) {
  if (e && e.preventDefault) e.preventDefault();
  const email = (document.getElementById('emailInput') || {}).value || '';
  const password = (document.getElementById('passInput') || {}).value || '';

  if (!email || !password) { toast('Enter your email and password.', 'error'); return; }

  busy(true, 'Signing in…');
  try {
    await signIn({ email: email.trim(), password });
    const user = await getCurrentUser();

    // Someone with a buyer account should not land on the seller dashboard
    // just because they used the seller login page.
    if (user && user.role !== ROLE && user.role !== 'admin') {
      toast(`This is a ${user.role} account. Taking you to the right place.`, 'info');
      setTimeout(() => { window.location.href = HOME_FOR_ROLE[user.role]; }, 1200);
      return;
    }
    window.location.href = nextUrl();
  } catch (err) {
    busy(false);
    toast(loginError(err), 'error');
  }
};

function loginError(err) {
  const m = String(err.message || err).toLowerCase();
  if (m.includes('invalid login')) return 'That email and password do not match.';
  if (m.includes('email not confirmed')) return 'Check your inbox and confirm your email first.';
  if (m.includes('rate limit')) return 'Too many attempts. Wait a minute and try again.';
  return err.message || 'Sign-in failed.';
}

// ---------------------------------------------------------------------------
// Signup
// ---------------------------------------------------------------------------

window.handleSignup = async function (e) {
  if (e && e.preventDefault) e.preventDefault();
  const fullName = (document.getElementById('fullName') || {}).value || '';
  const organisation = (document.getElementById('companyName') || {}).value || '';
  const email = (document.getElementById('emailInput') || {}).value || '';
  const password = (document.getElementById('passInput') || {}).value || '';
  const terms = (document.getElementById('termsCheck') || {}).checked;

  if (!fullName.trim()) { toast('Enter your full name.', 'error'); return; }
  if (!email.trim()) { toast('Enter your work email.', 'error'); return; }
  if (password.length < 8) { toast('Password must be at least 8 characters.', 'error'); return; }
  if (!terms) { toast('You need to accept the terms and confidentiality policy.', 'error'); return; }

  busy(true, 'Creating account…');
  try {
    await signUp({ email: email.trim(), password, fullName: fullName.trim(), organisation, role: ROLE });
    toast('Account created. Check your email to confirm, then sign in.', 'success');
    setTimeout(() => { window.location.href = LOGIN_FOR_ROLE[ROLE]; }, 2400);
  } catch (err) {
    busy(false);
    const m = String(err.message || '').toLowerCase();
    toast(m.includes('already registered') ? 'That email already has an account. Try signing in.' : (err.message || 'Sign-up failed.'), 'error');
  }
};

// ---------------------------------------------------------------------------
// OAuth. Your buttons say Google and Meta; Supabase calls the latter
// 'facebook'. Enable both under Authentication → Providers first.
// ---------------------------------------------------------------------------

window.handleSSO = async function (provider) {
  const p = String(provider).toLowerCase() === 'meta' ? 'facebook' : String(provider).toLowerCase(); try { await signInWithProvider(p, ROLE); }
  catch (err) { toast(err.message || 'Could not start sign-in.', 'error'); }
};

window.handleModalLogin = window.handleLogin;
window.handleModalSSO = window.handleSSO;
window.handleLogout = signOut;

// ---------------------------------------------------------------------------
// Guard for protected pages
//
// Add to seller-dashboard, buyer-dashboard, seller-portal, checkout, payment,
// admin-dashboard and the deal-stage pages:
//
//     <script>window.BMV_ROLE = 'seller'; window.BMV_GUARD = true;</script>
//     <script type="module" src="js/bmv-auth.js"></script>
//
// This is a redirect, not security. It stops an unauthenticated visitor
// seeing a broken page; RLS is what stops them reading the data.
// ---------------------------------------------------------------------------

if (window.BMV_GUARD) {
  (async () => {
    const user = await getCurrentUser();
    if (!user) {
      const here = window.location.pathname.split('/').pop();
      window.location.href = `${LOGIN_FOR_ROLE[ROLE]}?next=${encodeURIComponent(here)}`;
      return;
    }
    if (user.role !== ROLE && user.role !== 'admin') {
      window.location.href = HOME_FOR_ROLE[user.role];
      return;
    }
    document.body.dataset.userId = user.id;
    document.body.dataset.userRole = user.role;
    document.querySelectorAll('[data-user-email]').forEach((el) => { el.textContent = user.email; });
  })();
}
