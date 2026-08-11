// bmv-config.js — Supabase client for a no-build static site.
//
// There is no bundler in this project, so we pull the SDK from a CDN as an
// ES module. Every page that talks to Supabase must load its script with
// <script type="module">.
//
// The anon key is PUBLIC. It ships in your bundle and anyone can read it.
// That is fine and by design — RLS is what protects your data, not this key.
// The service_role key must NEVER appear in any file in this folder.

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

export const SUPABASE_URL = 'https://ldjazwafshjvxynncndk.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxkamF6d2Fmc2hqdnh5bm5jbmRrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzNTU0NTcsImV4cCI6MjEwMTkzMTQ1N30.TxlRLbfNrA6lX4c4XNXE-9iOB3kSL3slMzz9seJgDG8';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// Where each role lands after login. Used by auth-guard.js.
export const HOME_FOR_ROLE = {
  seller:  'seller-dashboard.html',
  buyer:   'buyer-dashboard.html',
  advisor: 'advisor-network.html',
  admin:   'admin-dashboard.html',
};

export const LOGIN_FOR_ROLE = {
  seller:  'seller-login.html',
  buyer:   'buyer-login.html',
  advisor: 'advisor-login.html',
  admin:   'admin-login.html',
};

export const TNC_VERSION = '2026-08-01';
export const NDA_VERSION = '2026-08-01';
