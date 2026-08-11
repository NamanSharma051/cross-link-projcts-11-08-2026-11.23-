// bmv-api.js — data access layer for schema v2.
//
// Replaces the earlier bmv-api.js, which targeted the v1 names. What
// changed:
//
//   contact              → profile          (user_id is the PK, not id)
//   account              → business         (user may own several)
//   competitive_landscape→ market_position
//   loan/advance/asset   → liability/receivable/asset, keyed by financials_id
//   listing_teaser       → listing_card
//   buyer_preferences    → buyer_profile
//   buyer_pipeline       → buyer_board_card + deal
//   advisor              → advisor_profile, read via advisor_card
//   visitor_query        → enquiry
//   nda_acceptance.nda_type → .kind
//   listing.account_id   → listing.business_id
//
// Nothing here writes payment state, listing state, or a coupon
// discount. Those are decided server-side.

import { supabase, TNC_VERSION, NDA_VERSION, HOME_FOR_ROLE, LOGIN_FOR_ROLE } from './bmv-config.js';
import * as E from './bmv-enums.js';

// ===========================================================================
// Value readers — read data-val, never textContent
// ===========================================================================

export function readRadio(groupId, map) {
  const el = document.querySelector(`#${groupId} .radio-item.selected`);
  if (!el) return null;
  const raw = el.dataset.val;
  if (!map) return raw;
  const mapped = map[raw];
  if (mapped === undefined) {
    console.error(`[bmv] #${groupId}: data-val "${raw}" has no mapping in bmv-enums.js`);
    return null;
  }
  return mapped;
}

export function readChips(groupId, map) {
  const out = [];
  document.querySelectorAll(`#${groupId} .chip-item.selected`).forEach((el) => {
    const raw = el.dataset.val;
    const mapped = map ? map[raw] : raw;
    if (mapped === undefined) {
      console.error(`[bmv] #${groupId}: data-val "${raw}" has no mapping in bmv-enums.js`);
      return;
    }
    out.push(mapped);
  });
  return out;
}

export function val(id) {
  const el = document.getElementById(id);
  return el ? el.value.trim() : '';
}

/**
 * Money inputs are type="text", so people type "3,00,00,000", "₹3 Cr",
 * "45 lakh". Blank returns null, not 0 — "no loans" and "zero loans" are
 * different facts and should not collapse into one.
 */
export function parseMoney(input) {
  if (input == null) return null;
  let s = String(input).trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/[₹,\s]/g, '');
  let mult = 1;
  if (/(cr|crore|crores)$/.test(s)) { mult = 1e7; s = s.replace(/(cr|crore|crores)$/, ''); }
  else if (/(l|lac|lakh|lakhs)$/.test(s)) { mult = 1e5; s = s.replace(/(l|lac|lakh|lakhs)$/, ''); }
  else if (/k$/.test(s)) { mult = 1e3; s = s.replace(/k$/, ''); }
  const n = parseFloat(s);
  return isFinite(n) ? Math.round(n * mult * 100) / 100 : null;
}

export const parseIntOrNull = (v) => {
  const n = parseInt(String(v).replace(/[,\s]/g, ''), 10);
  return isFinite(n) ? n : null;
};
export const parseFloatOrNull = (v) => {
  const n = parseFloat(String(v).replace(/[,%\s]/g, ''));
  return isFinite(n) ? n : null;
};

// ===========================================================================
// Auth
// ===========================================================================

/**
 * With email confirmation ON, signUp returns a user but NO session — so a
 * client-side insert into `profile` would run as anonymous and RLS would
 * (correctly) reject it. Everything the profile row needs is passed in
 * options.data instead, and handle_new_user() writes both rows.
 */
export async function signUp({ email, password, fullName, organisation, role }) {
  const { data, error } = await supabase.auth.signUp({
    email, password,
    options: {
      data: {
        role,                                  // handle_new_user() reads this
        full_name: fullName,
        organisation_name: organisation || null,
      },
      emailRedirectTo: `${window.location.origin}/${LOGIN_FOR_ROLE[role]}`,
    },
  });
  if (error) throw error;
  return data;
}

export async function signIn({ email, password }) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signInWithProvider(provider, role) {
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${window.location.origin}/${HOME_FOR_ROLE[role]}`, queryParams: { role } },
  });
  if (error) throw error;
}

export async function signOut() {
  await supabase.auth.signOut();
  window.location.href = 'index.html';
}

export async function getSession() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export async function getCurrentUser() {
  const s = await getSession();
  if (!s) return null;
  const { data } = await supabase
    .from('app_user').select('id, email, role, email_verified, is_suspended')
    .eq('id', s.user.id).maybeSingle();
  return data;
}

export async function getProfile() {
  const s = await getSession();
  if (!s) return null;
  const { data } = await supabase.from('profile').select('*').eq('user_id', s.user.id).maybeSingle();
  return data;
}

// ===========================================================================
// Seller — draft autosave
// ===========================================================================

let draftTimer = null;

export async function saveDraft(step, payload) {
  const s = await getSession();
  if (!s) return;
  const { error } = await supabase.from('listing_draft')
    .upsert({ user_id: s.user.id, step, payload }, { onConflict: 'user_id' });
  if (error) console.error('[bmv] draft save failed', error);
}

export function queueDraftSave(step, getPayload, delay = 1500) {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => saveDraft(step, getPayload()), delay);
}

export async function loadDraft() {
  const s = await getSession();
  if (!s) return null;
  const { data } = await supabase.from('listing_draft')
    .select('step, payload, business_id, updated_at').eq('user_id', s.user.id).maybeSingle();
  return data;
}

export async function clearDraft() {
  const s = await getSession();
  if (s) await supabase.from('listing_draft').delete().eq('user_id', s.user.id);
}

// ===========================================================================
// Storage — private buckets, signed URLs only
// ===========================================================================

const LIMITS = {
  'financial-docs': 50 * 1024 * 1024,
  'registration-docs': 10 * 1024 * 1024,
  'identity-docs': 10 * 1024 * 1024,
};

export async function uploadDocument({ file, bucket, businessId, kind }) {
  if (!file) return null;
  const limit = LIMITS[bucket] || 10 * 1024 * 1024;
  if (file.size > limit) {
    throw new Error(`${file.name} is ${(file.size / 1048576).toFixed(1)} MB — limit is ${limit / 1048576} MB.`);
  }
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase();
  const path = `${businessId}/${kind}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, { upsert: false });
  if (error) throw error;

  const { error: dbErr } = await supabase.from('document').insert({
    business_id: businessId, kind, bucket, storage_path: path,
    original_filename: file.name, size_bytes: file.size, mime_type: file.type || null,
  });
  if (dbErr) throw dbErr;
  return path;
}

export async function uploadIdentityDoc(file, userId) {
  if (!file) return null;
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase();
  const path = `${userId}/govt_id/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('identity-docs').upload(path, file);
  if (error) throw error;
  await supabase.from('document').insert({
    user_id: userId, kind: 'govt_id', bucket: 'identity-docs', storage_path: path,
    original_filename: file.name, size_bytes: file.size,
  });
  return path;
}

/** Short expiry, minted per request. Never getPublicUrl() on these buckets. */
export async function signedUrl(bucket, path, seconds = 300) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, seconds);
  if (error) throw error;
  return data.signedUrl;
}

// ===========================================================================
// Seller — submit
// ===========================================================================

export async function submitListing(payload) {
  const { data, error } = await supabase.rpc('submit_seller_listing', { payload });
  if (error) throw error;
  return data;   // { business_id, listing_id, financials_id, market_position_id }
}

export async function fetchMyBusinesses() {
  const { data, error } = await supabase
    .from('business')
    .select('*, listing(id, reference_code, state, asking_price, published_at), financials(ttm_revenue, ttm_profit, annual_growth_pct, is_current)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

/** Buyers who have opened a deal on the seller's listings. */
export async function fetchInboundDeals() {
  const { data, error } = await supabase
    .from('deal')
    .select('id, stage, access, opened_at, listing_id, buyer_id')
    .order('opened_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function setDealAccess(dealId, access) {
  const { error } = await supabase.from('deal').update({ access }).eq('id', dealId);
  if (error) throw error;
}

// ===========================================================================
// Buyer — browse
// ===========================================================================

export async function fetchListings({
  sector, revenueBand, listingState, city, evMin, evMax,
  sort = 'newest', limit = 12, offset = 0,
} = {}) {
  let q = supabase.from('listing_card').select('*', { count: 'exact' });
  if (sector) q = q.eq('sector', sector);
  if (revenueBand) q = q.eq('revenue_band', revenueBand);
  if (listingState) q = q.eq('listing_state', listingState);
  if (city) q = q.eq('city', city);
  if (evMin != null) q = q.gte('asking_price', evMin);
  if (evMax != null) q = q.lte('asking_price', evMax);

  if (sort === 'revenue') q = q.order('ttm_revenue', { ascending: false, nullsFirst: false });
  else if (sort === 'deal') q = q.order('asking_price', { ascending: false, nullsFirst: false });
  else if (sort === 'margin') q = q.order('net_margin_pct', { ascending: false, nullsFirst: false });
  else q = q.order('published_at', { ascending: false, nullsFirst: false });

  const { data, error, count } = await q.range(offset, offset + limit - 1);
  if (error) throw error;
  return { rows: data || [], total: count || 0 };
}

/** Real facet counts — replaces the hardcoded 38 / 24 / 19. */
export async function fetchSectorStats() {
  const { data, error } = await supabase.from('sector_stats').select('*');
  if (error) throw error;
  return Object.fromEntries((data || []).map((r) => [r.sector, r.listing_count]));
}

/**
 * "Sign NDA to unlock". One RPC writes the acceptance, the deal and the
 * board card together — two client calls would leave an acceptance on
 * record with no deal behind it if the second one failed.
 *
 * Signing does not itself reveal the financials. The seller still has to
 * approve access; app.can_see_financials() requires deal + NDA + approval.
 */
export async function openDeal(listingId) {
  const { data, error } = await supabase.rpc('open_deal', {
    p_listing_id: listingId, p_nda_version: NDA_VERSION,
  });
  if (error) throw error;
  return data;
}

export async function hasSignedNDA(listingId) {
  const { count } = await supabase.from('nda_acceptance')
    .select('id', { count: 'exact', head: true })
    .eq('listing_id', listingId).eq('kind', 'buyer');
  return (count || 0) > 0;
}

export async function saveBuyerProfile(prefs) {
  const s = await getSession();
  if (!s) throw new Error('Not signed in.');
  const { error } = await supabase.from('buyer_profile')
    .upsert({ user_id: s.user.id, ...prefs }, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function saveSearch(name, criteria, alertOnMatch = false) {
  const s = await getSession();
  if (!s) throw new Error('Not signed in.');
  const { error } = await supabase.from('saved_search')
    .upsert({ user_id: s.user.id, name, criteria, alert_on_match: alertOnMatch },
      { onConflict: 'user_id,name' });
  if (error) throw error;
}

// ---- buyer kanban ---------------------------------------------------------
// board_column is the buyer's private opinion. deal.stage is where the
// transaction actually is. Moving a card does not change the deal.

export async function fetchBoard() {
  const { data, error } = await supabase
    .from('buyer_board_card')
    .select('*, listing_card!inner(*)')
    .order('position');
  if (error) throw error;
  return data || [];
}

export async function moveCard(cardId, boardColumn, position) {
  const { error } = await supabase.from('buyer_board_card')
    .update({ board_column: boardColumn, position }).eq('id', cardId);
  if (error) throw error;
}

// ===========================================================================
// Deals
// ===========================================================================

export async function fetchDeal(dealId) {
  const { data, error } = await supabase
    .from('deal')
    .select('*, meeting(*), offer(*), deal_event(*)')
    .eq('id', dealId).single();
  if (error) throw error;
  return data;
}

export async function advanceDeal(dealId, stage) {
  const { error } = await supabase.from('deal').update({ stage }).eq('id', dealId);
  if (error) throw error;   // the trigger writes the deal_event row
}

export async function scheduleMeeting(dealId, { scheduledFor, durationMin, locationUrl, agenda }) {
  const s = await getSession();
  const { error } = await supabase.from('meeting').insert({
    deal_id: dealId, scheduled_for: scheduledFor, duration_min: durationMin || 30,
    location_url: locationUrl || null, agenda: agenda || null, created_by: s?.user.id,
  });
  if (error) throw error;
}

export async function submitOffer(dealId, offer) {
  const { data: existing } = await supabase.from('offer')
    .select('version').eq('deal_id', dealId).order('version', { ascending: false }).limit(1);
  const version = (existing?.[0]?.version || 0) + 1;

  const { error } = await supabase.from('offer').insert({
    deal_id: dealId, version, submitted_at: new Date().toISOString(), ...offer,
  });
  if (error) throw error;
  return version;
}

// ===========================================================================
// Advisors
// ===========================================================================

export async function fetchAdvisors({ kind, sector, city } = {}) {
  let q = supabase.from('advisor_card').select('*');
  if (kind) q = q.eq('kind', kind);
  if (sector) q = q.contains('sectors', [sector]);
  if (city) q = q.contains('cities', [city]);
  const { data, error } = await q.order('rating', { ascending: false, nullsFirst: false });
  if (error) throw error;
  return data || [];   // rating and review_count already averaged by the view
}

export async function requestAdvisorIntro(advisorId, message, listingId = null) {
  const s = await getSession();
  if (!s) throw new Error('Sign in to request an introduction.');
  const { error } = await supabase.from('advisor_intro_request')
    .insert({ advisor_id: advisorId, user_id: s.user.id, listing_id: listingId, message });
  if (error) throw error;
}

export async function saveAdvisorProfile(profile) {
  const s = await getSession();
  if (!s) throw new Error('Not signed in.');
  const { error } = await supabase.from('advisor_profile')
    .upsert({ user_id: s.user.id, ...profile }, { onConflict: 'user_id' });
  if (error) throw error;
}

// ===========================================================================
// Funnel
// ===========================================================================

/** Calculator parameters, so the multiples live in one place, not two HTML files. */
export async function fetchValuationParams() {
  const { data, error } = await supabase.from('sector_valuation_param').select('*');
  if (error) throw error;
  return Object.fromEntries((data || []).map((r) => [r.sector, r]));
}

const band = (v) => v == null ? null
  : v < 5e7 ? 'under_5cr' : v < 2.5e8 ? '5_25cr' : v < 1e9 ? '25_100cr' : '100cr_plus';

/** Bands only. No user id, no company name — the promise on the page holds. */
export async function logValuationRun({ sector, revenue, profit, growth, flags, low, high }) {
  await supabase.from('valuation_run').insert({
    sector,
    revenue_band: band(revenue),
    profit_band: band(profit),
    growth_band: growth == null ? null
      : growth < 0 ? 'negative' : growth < 25 ? 'low' : growth < 75 ? 'mid' : 'high',
    quality_flags: flags || [],
    indicative_low: low, indicative_high: high,
  });
}

export async function submitExitReadiness({ answers, score, name, email, phone }) {
  const s = await getSession();
  const { error } = await supabase.from('exit_readiness_run').insert({
    user_id: s?.user.id || null,
    lead_name: name || null, lead_email: email || null, lead_phone: phone || null,
    answers, score,
  });
  if (error) throw error;
}

/** contact-us.html and careers.html both post name, email and message. */
export async function submitEnquiry({ kind = 'contact', name, email, phone, message }) {
  const { error } = await supabase.from('enquiry').insert({ kind, name, email, phone, message });
  if (error) throw error;
}

// ===========================================================================
// Pricing
// ===========================================================================

export async function fetchPricing() {
  const { data, error } = await supabase.from('pricing_plan')
    .select('code, name, listing_fee_monthly, closure_fee_pct, verification_fee, term_months')
    .eq('is_active', true).order('effective_from', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

/** Server-side. The browser does not get to decide what a coupon is worth. */
export async function validateCoupon(code) {
  const { data, error } = await supabase.rpc('validate_coupon', { p_code: code });
  if (error) throw error;
  return data;
}

export { supabase, E as ENUMS, TNC_VERSION, NDA_VERSION };
