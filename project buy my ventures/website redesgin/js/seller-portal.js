// seller-portal.js — v2
//
// Loads AFTER the existing inline script in seller-portal.html and
// overrides only the three things that touch data:
//
//   window.submitListing   was a setTimeout revealing a success panel
//   window.handleUpload    displayed the filename and discarded the File
//   window.applyCoupon     compared the code in page JavaScript
//
// Everything else in that inline script — panel navigation, chip
// toggling, addPartner, removePartner, the pincode lookup — still works
// and should be left alone.
//
//   <script type="module" src="js/seller-portal.js"></script>

import {
  supabase, readRadio, readChips, val, parseMoney, parseIntOrNull, parseFloatOrNull,
  getSession, loadDraft, clearDraft, queueDraftSave,
  uploadDocument, uploadIdentityDoc, submitListing, validateCoupon,
  ENUMS as E, TNC_VERSION,
} from './bmv-api.js';

const toast = (m, k) => (window.showToast ? window.showToast(m, k) : console.log(`[${k}] ${m}`));

// ---------------------------------------------------------------------------
// File registry
//
// The original handleUpload wrote the name into a <p> and let the File go
// out of scope, so by submit time there was nothing left to upload.
// (It also set textContent to '&#10003; ', which renders the entity
// literally rather than as a tick — fixed here too.)
// ---------------------------------------------------------------------------

const files = {};

window.handleUpload = function (input, targetId) {
  const f = input.files && input.files[0];
  if (!f) return;

  const slot = E.DOCUMENT_SLOTS[targetId];
  const limitMB = slot && slot.bucket === 'financial-docs' ? 50 : 10;
  if (f.size > limitMB * 1024 * 1024) {
    toast(`${f.name} is ${(f.size / 1048576).toFixed(1)} MB. Limit is ${limitMB} MB.`, 'error');
    input.value = '';
    return;
  }

  files[targetId] = f;
  const el = document.getElementById(targetId);
  if (el) el.textContent = '\u2713 ' + f.name;
};

// ---------------------------------------------------------------------------
// Coupon — validated server-side
// ---------------------------------------------------------------------------

window.applyCoupon = async function () {
  const code = val('couponCode');
  const msg = document.getElementById('couponMsg');
  if (!msg) return;
  msg.style.display = 'block';

  if (!code) {
    msg.textContent = 'Please enter a coupon code.';
    msg.style.color = '#ef4444';
    return;
  }

  try {
    const r = await validateCoupon(code);
    msg.textContent = r.valid
      ? `Coupon applied. Listing fee is now ₹${r.final_amount} for the first month.`
      : r.message;
    msg.style.color = r.valid ? 'var(--sell)' : '#ef4444';
  } catch (err) {
    msg.textContent = 'Could not check that code right now.';
    msg.style.color = '#ef4444';
  }
};

// ---------------------------------------------------------------------------
// Partner cards
//
// addPartner() builds its inputs from an HTML string with no id and no
// name, so nothing can read them back by id. Reading positionally within
// .partner-card works with the markup as it stands. If you reorder those
// fields, add data-field="firstName" to the template and switch to a
// named lookup — position matching breaks silently after an edit.
// ---------------------------------------------------------------------------

function collectPartners() {
  const out = [];
  document.querySelectorAll('#partnersList .partner-card').forEach((card) => {
    const inputs = card.querySelectorAll('input[type="text"], input[type="tel"], input[type="url"]');
    const [first, last, phone, linkedin, address] = Array.from(inputs).map((x) => x.value.trim());
    if (!first) return;                       // untouched card
    const fileInput = card.querySelector('input[type="file"]');
    out.push({
      first_name:   first,
      last_name:    last || null,
      phone:        phone ? phone.replace(/\D/g, '') : null,
      linkedin_url: linkedin || null,
      address_line: address || null,
      _file:        fileInput?.files?.[0] || null,
    });
  });
  return out;
}

// ---------------------------------------------------------------------------
// Build the RPC payload
//
// Shape must match submit_seller_listing() in bmv_rpc_v2.sql:
//   profile · business · partners · financials · liabilities ·
//   receivables · assets · market_position · competitors · listing
// ---------------------------------------------------------------------------

function collectForm(businessId) {
  const rows = (map, idKey, amountKey) =>
    Object.entries(map)
      .map(([id, kind]) => ({ kind, [amountKey]: parseMoney(val(id)) }))
      .filter((r) => r[amountKey] !== null);

  return {
    business_id: businessId || null,

    profile: {
      first_name:        val('f1First'),
      middle_name:       val('f1Middle') || null,
      last_name:         val('f1Last') || null,
      phone:             val('f1Phone').replace(/\D/g, '') || null,
      address_line:      val('f1Addr') || null,
      pincode:           val('f1Pincode') || null,
      district:          val('f1District') || null,
      state:             val('f1State') || null,
      linkedin_url:      val('f1LinkedIn') || null,
      seller_kind:       readRadio('roleType', E.SELLER_KIND),
      lead_source:       readChips('referralSource', E.LEAD_SOURCE)[0] || null,
      lead_source_other: null,
    },

    business: {
      legal_name:          val('bizName'),
      description:         val('bizDesc') || null,
      entity_kind:         readRadio('entityType', E.ENTITY_KIND),

      // NOT NULL in v2 — the RPC rejects a submission without it, on
      // purpose. Add the #bizSector radio-group from SETUP.md step 8.
      sector:              readRadio('bizSector', E.SECTOR),

      website_url:         val('bizWeb') || null,
      launch_year:         parseIntOrNull(val('bizYear')),
      registered_address:  val('bizAddr') || null,
      pincode:             val('bizPincode') || null,
      district:            val('bizDistrict') || null,
      state:               val('bizState') || null,
      team_band:           readRadio('teamSize', E.TEAM_BAND),
      business_modes:      readChips('bizMode', E.BUSINESS_MODE),
      exit_reason:         readRadio('sellReason', E.EXIT_REASON),
      exit_reason_other:   val('sellOtherText') || null,
    },

    partners: collectPartners().map(({ _file, ...p }) => p),

    financials: {
      ttm_revenue:       parseMoney(val('ttmRev')),
      ttm_profit:        parseMoney(val('ttmProfit')),
      annual_growth_pct: parseFloatOrNull(val('annGrowth')),
    },

    liabilities: rows(E.LIABILITY_FIELDS,  'kind', 'amount'),
    receivables: rows(E.RECEIVABLE_FIELDS, 'kind', 'amount'),
    assets:      rows(E.ASSET_FIELDS,      'kind', 'book_value'),

    market_position: {
      active_customers: parseIntOrNull(val('activeCust')),
      churn_band:       readRadio('churnRate', E.CHURN_BAND),
      moat:             val('moat') || null,
    },

    competitors: val('competitors')
      .split(/[\n,]+/).map((s) => s.trim()).filter(Boolean)
      .slice(0, 10)                              // the DB trigger caps at 10
      .map((name) => ({ name: name.slice(0, 100) })),

    listing: {
      asking_price:     parseMoney(val('askPrice')),
      preferred_buyers: readChips('buyerType', E.BUYER_KIND),
      self_declared:    !!document.getElementById('selfDecl')?.checked,
      tnc_version:      TNC_VERSION,
    },
  };
}

// ---------------------------------------------------------------------------
// Draft autosave
// ---------------------------------------------------------------------------

let currentBusinessId = null;

function currentStep() {
  const panels = document.querySelectorAll('.form-panel');
  for (let i = 0; i < panels.length; i++) if (panels[i].classList.contains('active')) return i + 1;
  return 1;
}

const snapshot = () => collectForm(currentBusinessId);

document.addEventListener('input', () => queueDraftSave(currentStep(), snapshot));
document.addEventListener('click', (e) => {
  if (e.target.closest('.chip-item, .radio-item, .btn-next, .btn-back')) {
    queueDraftSave(currentStep(), snapshot, 400);
  }
});

async function restoreDraft() {
  const d = await loadDraft();
  if (!d?.payload) return;
  const f = d.payload;
  currentBusinessId = d.business_id || f.business_id || null;

  const set = (id, v) => { const el = document.getElementById(id); if (el && v != null) el.value = v; };

  const P = f.profile || {};
  set('f1First', P.first_name);   set('f1Middle', P.middle_name);  set('f1Last', P.last_name);
  set('f1Phone', P.phone);        set('f1Addr', P.address_line);   set('f1Pincode', P.pincode);
  set('f1District', P.district);  set('f1State', P.state);         set('f1LinkedIn', P.linkedin_url);

  const B = f.business || {};
  set('bizName', B.legal_name);   set('bizDesc', B.description);   set('bizWeb', B.website_url);
  set('bizYear', B.launch_year);  set('bizAddr', B.registered_address);
  set('bizPincode', B.pincode);   set('bizDistrict', B.district);  set('bizState', B.state);
  set('sellOtherText', B.exit_reason_other);

  const F = f.financials || {};
  set('ttmRev', F.ttm_revenue); set('ttmProfit', F.ttm_profit); set('annGrowth', F.annual_growth_pct);

  const M = f.market_position || {};
  set('activeCust', M.active_customers); set('moat', M.moat);

  set('askPrice', f.listing?.asking_price);
  if (f.competitors) set('competitors', f.competitors.map((c) => c.name).join('\n'));

  const pick = (groupId, reverse, stored, multi) => {
    if (stored == null) return;
    (multi ? stored : [stored]).forEach((v) => {
      const el = document.querySelector(`#${groupId} [data-val="${reverse[v]}"]`);
      if (el) el.classList.add('selected');
    });
  };
  pick('bizMode',   E.BUSINESS_MODE_REVERSE, B.business_modes, true);
  pick('teamSize',  E.TEAM_BAND_REVERSE,     B.team_band, false);
  pick('sellReason',E.EXIT_REASON_REVERSE,   B.exit_reason, false);
  pick('churnRate', E.CHURN_BAND_REVERSE,    M.churn_band, false);
  pick('buyerType', E.BUYER_KIND_REVERSE,    f.listing?.preferred_buyers, true);

  toast(`Draft restored from step ${d.step}.`, 'info');
}

// ---------------------------------------------------------------------------
// Submit
// ---------------------------------------------------------------------------

window.submitListing = async function () {
  const decl = document.getElementById('selfDecl');
  const btn = document.getElementById('submitBtn');

  if (!decl?.checked) {
    toast('Please accept the self-declaration before submitting.', 'error');
    return;
  }

  const session = await getSession();
  if (!session) {
    toast('Your session expired. Sign in again — your draft is saved.', 'error');
    setTimeout(() => { window.location.href = 'seller-login.html'; }, 1800);
    return;
  }

  const payload = collectForm(currentBusinessId);

  if (!payload.business.sector) {
    toast('Please pick a sector — buyers filter by it, so a listing without one is invisible.', 'error');
    return;
  }

  const missing = Object.entries(E.DOCUMENT_SLOTS).filter(([id, s]) => s.required && !files[id]);
  if (missing.length) {
    toast('The P&L and GSTIN certificate are both required before submitting.', 'error');
    return;
  }

  if (btn) { btn.disabled = true; btn.textContent = 'Saving your listing…'; }

  try {
    // One transactional RPC across ten tables. Ten client round-trips
    // would leave a business with financials and no listing whenever the
    // connection drops partway, with no way for the seller to resume.
    const result = await submitListing(payload);
    currentBusinessId = result.business_id;

    if (btn) btn.textContent = 'Uploading documents…';
    for (const [targetId, slot] of Object.entries(E.DOCUMENT_SLOTS)) {
      if (!files[targetId]) continue;
      await uploadDocument({
        file: files[targetId], bucket: slot.bucket,
        businessId: result.business_id, kind: slot.kind,
      });
    }

    for (const p of collectPartners()) {
      if (p._file) await uploadIdentityDoc(p._file, session.user.id);
    }

    await clearDraft();

    document.getElementById('previewCard')?.style.setProperty('display', 'none');
    document.getElementById('submitActions')?.style.setProperty('display', 'none');
    const ss = document.getElementById('successState');
    if (ss) ss.style.display = 'block';
    window.scrollTo({ top: document.getElementById('start-listing').offsetTop - 80, behavior: 'smooth' });

  } catch (err) {
    console.error('[bmv] submit failed', err);
    toast(friendly(err), 'error');
    if (btn) { btn.disabled = false; btn.textContent = 'Submit for Verification →'; }
  }
};

/** Postgres constraint messages are precise and unreadable. Translate the ones a seller can act on. */
function friendly(err) {
  const m = String(err.message || err);
  if (m.includes('Sector is required'))     return 'Please pick a sector before submitting.';
  if (m.includes('launch_year'))            return 'Launch year must be between 1900 and this year.';
  if (m.includes('pincode'))                return 'Pincode must be six digits and cannot start with 0.';
  if (m.includes('10 competitors'))         return 'You can list at most 10 competitors.';
  if (m.includes('3 partners'))             return 'You can add at most 3 partners.';
  if (m.includes('Not your business'))      return 'That listing belongs to another account.';
  if (m.includes('row-level security'))     return 'Your session expired. Please sign in again.';
  if (err.code === '23505')                 return 'This business already has a listing — edit it from your dashboard.';
  return 'Something went wrong: ' + m;
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

(async function init() {
  const session = await getSession();
  if (!session) {
    window.location.href = 'seller-login.html?next=seller-portal.html';
    return;
  }

  await restoreDraft();

  const { data: p } = await supabase.from('profile')
    .select('first_name, last_name, phone').eq('user_id', session.user.id).maybeSingle();

  const set = (id, v) => { const el = document.getElementById(id); if (el && !el.value && v) el.value = v; };
  if (p) { set('f1First', p.first_name); set('f1Last', p.last_name); set('f1Phone', p.phone); }
  set('f1Email', session.user.email);
})();
