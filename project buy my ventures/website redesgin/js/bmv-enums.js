// bmv-enums.js — v2
//
// The single place where HTML data-val attributes meet database enum
// labels. Nothing in this project should ever send a user-visible string
// to the database.
//
// WHY THIS MATTERS: your HTML carries clean values —
//     <div class="radio-item" data-val="1-5">1–5%</div>
// — but the inline script reads textContent, so what would reach the
// database is "1–5%" with a Unicode en dash. readRadio()/readChips() in
// bmv-api.js read dataset.val and map through this file instead.
//
// Regenerate the right-hand sides after a schema change:
//   select t.typname, string_agg(e.enumlabel, ', ' order by e.enumsortorder)
//     from pg_type t join pg_enum e on e.enumtypid = t.oid
//     join pg_namespace n on n.oid = t.typnamespace
//    where n.nspname = 'public' group by t.typname;

// ---------------------------------------------------------------------------
// SECTOR — public.sector
//
// These thirteen keys come from the SECTORS object already in index.html
// and valuation-report.html. That is the only sector vocabulary in your
// project carrying real meaning: each key has band, typical, cap,
// baseGrowth and depth attached, which is your valuation model. It now
// also lives in the sector_valuation_param table, so the two landing
// pages can stop holding duplicate copies.
//
// No control in seller-portal.html emits these yet — add the #bizSector
// radio-group from SETUP.md step 8.
// ---------------------------------------------------------------------------
export const SECTOR = {
  saas_software:        'saas_software',
  fintech_services:     'fintech_services',
  marketplace_ecom:     'marketplace_ecom',
  education:            'education',
  d2c_consumer:         'd2c_consumer',
  media_content:        'media_content',
  healthcare_clinics:   'healthcare_clinics',
  manufacturing:        'manufacturing',
  services_agency:      'services_agency',
  logistics:            'logistics',
  retail_store:         'retail_store',
  trading_distribution: 'trading_distribution',
  other:                'other',
};

export const SECTOR_LABEL = {
  saas_software:        'SaaS / software',
  fintech_services:     'Fintech / financial services',
  marketplace_ecom:     'Marketplace / e-commerce',
  education:            'Education / training',
  d2c_consumer:         'D2C / consumer brand',
  media_content:        'Media / content',
  healthcare_clinics:   'Healthcare / clinics / diagnostics',
  manufacturing:        'Manufacturing / industrial',
  services_agency:      'Services / agency',
  logistics:            'Logistics / transport',
  retail_store:         'Retail / store / outlet',
  trading_distribution: 'Trading / distribution',
  other:                'Other',
};

// buyer-portal.html's #filterSector currently offers nine display labels.
// These are the four it is missing, plus the mapping for the nine it has.
export const FILTER_SECTOR = {
  'B2B SaaS':        'saas_software',
  'D2C / Consumer':  'd2c_consumer',
  'Fintech':         'fintech_services',
  'Healthtech':      'healthcare_clinics',
  'Marketplace':     'marketplace_ecom',
  'Manufacturing':   'manufacturing',
  'Services':        'services_agency',
  'Logistics':       'logistics',
  'EdTech':          'education',
  // add options for: media_content, retail_store, trading_distribution, other
};

// ---------------------------------------------------------------------------
// Seller flow — data-val  →  enum label
// ---------------------------------------------------------------------------

export const SELLER_KIND = { founder: 'founder', broker: 'broker' };          // #roleType
export const ENTITY_KIND  = { individual: 'individual', firm: 'firm' };       // #entityType

export const LEAD_SOURCE = {                                                  // #referralSource
  instagram: 'instagram',
  print:     'print_media',
  portals:   'ma_portals',
  founders:  'through_founders',
  linkedin:  'linkedin',
  google:    'google_search',
  referral:  'word_of_mouth',
  other:     'other',
};

// Already identical. Kept explicit so an HTML edit cannot silently break it.
export const TEAM_BAND = { '0-10': '0-10', '10-25': '10-25', '25-100': '25-100', '100+': '100+' };

export const BUSINESS_MODE = {                                                // #bizMode
  manufacturing: 'manufacturing',
  retail:        'retail',
  distribution:  'distribution',
  licensing:     'licensing_saas',
  ai:            'ai_bots_vas',
  crypto:        'crypto',
  panels:        'marketplace_panels',
  d2c:           'd2c',
  ecommerce:     'ecommerce',
  agency:        'agency',
  p2p:           'p2p',
  other:         'other',
};

export const EXIT_REASON = {                                                  // #sellReason
  'retirement':   'retirement',
  'new-venture':  'new_venture',
  'challenges':   'business_challenges',
  'health':       'health',
  'time':         'lack_of_time',
  'other-reason': 'other',
};

// The en-dash trap. data-val is ASCII; textContent is not.
export const CHURN_BAND = {                                                   // #churnRate
  '1-5':   'band_1_5',
  '5-10':  'band_5_10',
  '10-25': 'band_10_25',
  '25+':   'band_25_plus',
};

export const BUYER_KIND = {                                                   // #buyerType
  strategic:  'strategic',
  pe:         'pe_growth',
  individual: 'individual_search',
  any:        'any',
};

// ---------------------------------------------------------------------------
// Financial line items — element id → enum label
// ---------------------------------------------------------------------------

export const LIABILITY_FIELDS = {
  lCCOD:   'cc_od',
  lEMI:    'emi',
  lLAP:    'lap',
  lOther:  'other_loan',
  lBonds:  'bonds',
  lEquity: 'other_equity_liability',
};

export const RECEIVABLE_FIELDS = {
  aTrade: 'trade_receivables',
  aTax:   'tax_refunds_pending',
  aOther: 'other',
};

export const ASSET_FIELDS = {
  asLand:  'land',
  asMach:  'machinery_equipment',
  asWC:    'working_capital',
  asImmov: 'immovable',
};

// Upload zone target id → document_kind + bucket.
export const DOCUMENT_SLOTS = {
  dPL:    { kind: 'pnl',                      bucket: 'financial-docs',    required: true  },
  dBS:    { kind: 'balance_sheet',            bucket: 'financial-docs',    required: false },
  dReg:   { kind: 'registration_certificate', bucket: 'registration-docs', required: false },
  dGST:   { kind: 'gstin_certificate',        bucket: 'registration-docs', required: true  },
  dUdyam: { kind: 'udyam_msme',               bucket: 'registration-docs', required: false },
  dOther: { kind: 'other',                    bucket: 'financial-docs',    required: false },
};

// ---------------------------------------------------------------------------
// Display labels for values read back out of the database
// ---------------------------------------------------------------------------

export const CHURN_LABEL = {
  band_1_5: '1–5%', band_5_10: '5–10%', band_10_25: '10–25%', band_25_plus: '25%+',
};

export const REVENUE_BAND_LABEL = {
  under_5cr: 'Under ₹5 Cr', '5_25cr': '₹5 – 25 Cr',
  '25_100cr': '₹25 – 100 Cr', '100cr_plus': '₹100 Cr+',
};

// public.listing_state. The four live values double as buyer-portal's
// "Deal stage" filter.
export const LISTING_STATE_LABEL = {
  draft:             'Draft',
  submitted:         'Pending verification',
  changes_requested: 'Changes requested',
  rejected:          'Rejected',
  live:              'New listing',
  under_offer:       'Under offer',
  closed:            'Closed',
  withdrawn:         'Withdrawn',
  expired:           'Expired',
};

// public.deal_stage — the five deal-stage pages.
export const DEAL_STAGE_LABEL = {
  interest_shown:    'Interest shown',
  nda_signed:        'NDA signed',
  financials_shared: 'Financials shared',
  meeting_scheduled: 'Meeting scheduled',
  diligence:         'In diligence',
  loi_submitted:     'LOI submitted',
  loi_accepted:      'LOI accepted',
  final_offer:       'Final offer',
  closed_won:        'Closed',
  closed_lost:       'Closed (lost)',
};

// public.board_column — the buyer's own kanban. Deliberately separate
// from deal_stage: where a buyer files a card is their opinion, not the
// transaction's actual state.
export const BOARD_COLUMN_LABEL = {
  evaluating:      'Evaluating',
  intro_invited:   'Invited to intro meeting',
  intro_scheduled: 'Intro meeting scheduled',
  top_contender:   'Top contenders',
  initial_offer:   'Initial offer',
  archived:        'Archived',
};

export const ADVISOR_KIND_LABEL = {
  investment_banker:  'Investment Banker',
  transaction_ca:     'Transaction CA',
  ma_counsel:         'M&A Counsel',
  fractional_advisor: 'Fractional advisor',
};

// Reverse maps, for restoring a draft into the UI.
const invert = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k]));
export const BUSINESS_MODE_REVERSE = invert(BUSINESS_MODE);
export const CHURN_BAND_REVERSE    = invert(CHURN_BAND);
export const BUYER_KIND_REVERSE    = invert(BUYER_KIND);
export const TEAM_BAND_REVERSE     = invert(TEAM_BAND);
export const EXIT_REASON_REVERSE   = invert(EXIT_REASON);
