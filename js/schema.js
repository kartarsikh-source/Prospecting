// The shape of the data. Each tab in the Google Sheet = one table here.
// Column ORDER is only used when a tab is first created; after that columns are matched by NAME,
// so you (or Claude) can add extra columns or reorder them in the sheet without breaking the app.

export const TABS = {
  Leads: [
    'id', 'campaign', 'name', 'category', 'area', 'address', 'phone', 'owner', 'units', 'distance_km',
    'status', 'touches', 'last_mailed', 'next_followup', 'response', 'notes', 'source', 'created', 'archived',
    // website leads only (blank for mailed leads)
    'email', 'message', 'interest', 'web_key', 'received',
    'post_id', // social leads only: the post that brought the call or message
    'score' // v2: 0-3 lead score, used to pick the next batch
  ],
  // Facebook/Instagram posts. Claude adds drafts here; you approve them on the Social posts page.
  Posts: ['id', 'date', 'kind', 'topic_id', 'topic', 'versions', 'group_line', 'sources', 'status', 'chosen', 'headline', 'points', 'design', 'caption',
    'publish_at', 'fb_state', 'ig_state', 'fb_link', 'ig_link', 'error', 'likes', 'comments', 'comments_seen', 'posted_at', 'logged', 'created',
    'photo_id'], // Drive file id of the library photo on this draft
  // Photo library. You upload on the Photo library page; Claude fills tags, description and usable.
  PhotoCategories: ['id', 'name', 'folder_id', 'hidden', 'created'],
  Photos: ['id', 'category_id', 'category', 'file_id', 'file_name', 'source', 'width', 'height', 'tags', 'description', 'usable', 'note', 'last_used', 'times_used', 'removed', 'created'],
  Mailings: ['id', 'lead_id', 'lead_name', 'campaign', 'date', 'touch_no', 'piece', 'method', 'cost', 'file_id', 'file_name', 'notes', 'created', 'code'],
  Activity: ['id', 'lead_id', 'lead_name', 'date', 'type', 'status', 'text', 'mailing_id', 'created', 'cost_to_reply', 'touch_no', 'code'],
  Pending: ['id', 'campaign', 'name', 'category', 'area', 'address', 'phone', 'owner', 'units', 'distance_km', 'source', 'note', 'found', 'state'],
  Log: ['key', 'date', 'title', 'done', 'done_at', 'note'],
  Expenses: ['id', 'date', 'category', 'qty', 'amount', 'campaign', 'note'],
  Content: ['id', 'date', 'kind', 'platform', 'title', 'status', 'note'],
  Plan: ['idx', 'kind', 'title', 'campaign', 'minutes', 'steps'],
  Campaigns: ['key', 'name', 'color', 'group', 'gap1', 'gap2', 'unit'],
  Settings: ['key', 'value']
};

export const KEY = {
  Leads: 'id', Mailings: 'id', Activity: 'id', Pending: 'id', Log: 'key',
  Expenses: 'id', Content: 'id', Posts: 'id', PhotoCategories: 'id', Photos: 'id', Plan: 'idx', Campaigns: 'key', Settings: 'key'
};

// Column types (anything not listed is plain text)
export const TYPES = {
  Leads: { score: 'num', units: 'num', distance_km: 'num', touches: 'num', last_mailed: 'date', next_followup: 'date', created: 'date', archived: 'bool' },
  Mailings: { touch_no: 'num', cost: 'num', date: 'date', created: 'date' },
  Activity: { date: 'date', created: 'date', cost_to_reply: 'num', touch_no: 'num' },
  Pending: { units: 'num', distance_km: 'num', found: 'date' },
  Log: { date: 'date', done: 'bool' },
  Expenses: { date: 'date', qty: 'num', amount: 'num' },
  Content: { date: 'date' },
  Posts: { date: 'date', chosen: 'num', likes: 'num', comments: 'num', comments_seen: 'num', logged: 'bool', created: 'date' },
  PhotoCategories: { hidden: 'bool', created: 'date' },
  Photos: { width: 'num', height: 'num', last_used: 'date', times_used: 'num', removed: 'bool', created: 'date' },
  Plan: { idx: 'num', minutes: 'num' },
  Campaigns: { gap1: 'num', gap2: 'num' },
  Settings: {}
};

export const ID_PREFIX = { Leads: 'L-', Mailings: 'M-', Activity: 'A-', Pending: 'P-', Expenses: 'E-', Content: 'C-', Posts: 'S-', PhotoCategories: 'K-', Photos: 'F-' };

export const DEFAULT_PHOTO_CATEGORIES = [
  'Residential - Buying and Mortgage', 'Residential - Selling', 'Residential - Homes', 'Surrey Neighbourhoods',
  'Commercial - Leasing', 'Commercial - Business Buy and Sell'
];

// gap1 = days from touch 1 to touch 2, gap2 = days from touch 2 to touch 3 (matches your existing sheets).
export const DEFAULT_CAMPAIGNS = [
  { key: 'restaurants', name: 'Restaurants', color: '#E2563B', group: 'commercial', gap1: 90, gap2: 90, unit: '' },
  { key: 'business', name: 'Other businesses', color: '#8A4FD6', group: 'commercial', gap1: 90, gap2: 90, unit: '' },
  { key: 'townhouse', name: 'Townhouse complexes', color: '#1E9E6A', group: 'residential', gap1: 42, gap2: 93, unit: 'Units' },
  { key: 'condo', name: 'Condo complexes', color: '#D98A00', group: 'residential', gap1: 42, gap2: 93, unit: 'Units' }
];

// Leads that arrive through the website contact form. They are not mailed, so gap1/gap2 are unused.
export const WEB_CAMPAIGNS = [
  { key: 'web-residential', name: 'Website leads', color: '#0E8F8F', group: 'residential', gap1: 0, gap2: 0, unit: '' },
  { key: 'web-commercial', name: 'Website leads', color: '#0E8F8F', group: 'commercial', gap1: 0, gap2: 0, unit: '' },
  // calls and messages from social posts behave like web leads (no mailings)
  { key: 'web-social-residential', name: 'Social leads', color: '#C02675', group: 'residential', gap1: 0, gap2: 0, unit: '' },
  { key: 'web-social-commercial', name: 'Social leads', color: '#C02675', group: 'commercial', gap1: 0, gap2: 0, unit: '' }
];
export const isWebCampaign = (key) => String(key || '').startsWith('web-');
// What you can set on a website lead (stored in the lead's status column). 'new' = a new web lead you have not contacted yet.
export const WEB_STATUSES = [
  { v: 'new', l: 'New web lead' },
  { v: 'contacted', l: 'Contacted' },
  { v: 'appointment', l: 'Appointment' },
  { v: 'client', l: 'Client' },
  { v: 'not_interested', l: 'Not interested' }
];

// The 8-day cycle: 4 off days then 4 driving days. Steps are separated by "|".
// {topic} is replaced with the rotating post topic. Edit these rows in the Plan tab to change the routine.
export const DEFAULT_PLAN = [
  { idx: 0, kind: 'off', title: 'Print flyers and address the envelopes', campaign: 'restaurants', minutes: 10,
    steps: 'Open the next 20 (highest lead score first, then nearest)|Print the flyer, one per lead. The code and QR print on it automatically|Address the envelopes from the printed list' },
  { idx: 1, kind: 'off', title: 'Mail the flyers at Canada Post', campaign: 'restaurants', minutes: 10,
    steps: 'Take the addressed envelopes to Canada Post|Log the mailing in the app (one tap for all of them)|Log any returned envelopes from earlier batches (lead page, Returned mail)' },
  { idx: 2, kind: 'off', title: 'Edit one short', campaign: '', minutes: 45,
    steps: 'Open your Shorts project for the editing instructions|Edit ONE short (30 to 60 minutes)|Save it ready to post on Saturday' },
  { idx: 3, kind: 'off', title: 'Monthly complex mailing', campaign: 'townhouse', minutes: 15,
    steps: 'Townhouse hand-drop by default (condos go by Canada Post with printed addresses)|On other cycles, send the follow-up letters that are due|Log the mailing in the app' },
  { idx: 4, kind: 'driving', title: 'Residential post (Facebook and Instagram)', campaign: '', minutes: 7,
    steps: 'Topic today: {topic}|Ask Claude to prep it: caption, image prompt and an optional group one-liner|Post it' },
  { idx: 5, kind: 'driving', title: 'Commercial post (Facebook and Instagram)', campaign: '', minutes: 7,
    steps: 'Topic today: {topic}|Ask Claude to prep it: caption, image prompt and an optional group one-liner|Post it' },
  { idx: 6, kind: 'driving', title: 'Follow-up check', campaign: '', minutes: 7,
    steps: 'Review who is due (list below)|Send or schedule the suggested next touch|Flag responders for a personal call' },
  { idx: 7, kind: 'driving', title: 'Post the edited short', campaign: '', minutes: 5,
    steps: 'Post the edited short from your phone|Check the scoreboard on the dashboard (once per cycle)' }
];

// What ticking "Done" does for each task in the 8-day rotation (key = plan idx). Editable in Settings.
// action: none | remember_batch | mail_batch | content
export const TASK_RULE_DEFAULTS = {
  0: { action: 'remember_batch', campaign: 'restaurants', count: 20 },
  1: { action: 'mail_batch', campaign: 'restaurants', count: 20, method: 'Canada Post', piece: 'Restaurant flyer', include_due: false },
  2: { action: 'content', content_kind: 'Short', platform: 'YouTube / Instagram', title: 'Short (edited)', content_status: 'edited', from_status: '' },
  3: { action: 'mail_batch', campaign: 'townhouse', count: 5, method: 'Hand drop', piece: 'Townhouse letter', include_due: true },
  4: { action: 'content', content_kind: 'Residential post', platform: 'Facebook + Instagram', title: 'Residential post', content_status: 'posted', from_status: '' },
  5: { action: 'content', content_kind: 'Commercial post', platform: 'Facebook + Instagram', title: 'Commercial post', content_status: 'posted', from_status: '' },
  6: { action: 'none' },
  7: { action: 'content', content_kind: 'Short', platform: 'YouTube / Instagram', title: 'Short (posted)', content_status: 'posted', from_status: 'edited' }
};

export const POST_TOPICS = {
  4: ['2-bedroom homes', 'buying a home', 'selling a home'],
  5: ['leasing a space', 'buying a business', 'selling a business']
};

export const DEFAULT_SETTINGS = {
  monthly_budget: '100',
  cost_per_piece: '1.14',
  home_address: '',
  cycle_anchor: '2026-11-28',
  app_start: '',
  drive_folder_id: '',
  batch_size: '20',
  max_touches: '3',
  paused: 'false',
  web_leads_sheet_id: ''
};

// Stage = where a lead sits right now (worked out by rules.js, not typed in).
export const STAGES = {
  new: { label: 'New', bg: '#ECEEF2', fg: '#3F4759' },
  mailed: { label: 'Mailed', bg: '#E3ECFF', fg: '#1D3FA8' },
  due: { label: 'Due', bg: '#FFE9D1', fg: '#8A4300' },
  responded: { label: 'Responded', bg: '#DDF3E4', fg: '#14663A' },
  client: { label: 'Client', bg: '#EADCFB', fg: '#5B2A9E' },
  closed: { label: 'Closed', bg: '#E6E8ED', fg: '#3F4759' },
  complete: { label: '3 touches done', bg: '#E6E8ED', fg: '#3F4759' },
  webnew: { label: 'New web lead', bg: '#D7F3F1', fg: '#07635F' },
  contacted: { label: 'Contacted', bg: '#E3ECFF', fg: '#1D3FA8' },
  appointment: { label: 'Appointment', bg: '#FFF1C9', fg: '#7A5200' }
};

export const RESPONSE_OPTIONS = [
  { v: 'interested', l: 'Interested' },
  { v: 'call_back', l: 'Call back' },
  { v: 'appointment', l: 'Appointment booked' },
  { v: 'client', l: 'Became a client' },
  { v: 'not_interested', l: 'Not interested' }
];
export const RESPONSE_LABEL = Object.fromEntries(RESPONSE_OPTIONS.map((o) => [o.v, o.l]));

export const METHODS = ['Canada Post', 'Hand drop', 'Email', 'Other'];
export const EXPENSE_CATEGORIES = ['Stamps', 'Paper', 'Envelopes', 'Ink', 'Printing', 'Other']; // the first four are supplies; Printing (at a shop) and Other are plain spending
export const CONTENT_KINDS = ['Residential post', 'Commercial post', 'Short', 'Other'];

// v2: the code printed on each piece = campaign letter + touch number (R1, T2...). Unknown campaigns use their first letter.
const CODE_LETTER = { restaurants: 'R', business: 'B', townhouse: 'T', condo: 'C' };
export function codeFor(campaign, touch) {
  return (CODE_LETTER[campaign] || String(campaign || '?').replace(/^web-/, '').charAt(0).toUpperCase()) + (touch || 1);
}
