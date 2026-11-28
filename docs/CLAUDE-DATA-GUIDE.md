# Prospecting CRM: data guide for Claude

The CRM's data is ONE Google Sheet in Kartar's Drive named **"Prospecting CRM Data"**. Find it with the Google Drive connector (search by title). Read and write it with the Google Sheets connector. The web app reads the same sheet, so anything written here shows up when he taps "Refresh data".

## Golden rules

1. **Never delete rows or tabs.** To remove a lead set `archived` to `TRUE`.
2. **Never rename or reorder the header row.** Match columns by header name. Extra columns are fine.
3. Write dates as text `YYYY-MM-DD`. Write numbers as numbers and `TRUE`/`FALSE` for yes/no.
4. Campaign keys are exactly: `restaurants`, `business`, `townhouse`, `condo` (see the Campaigns tab).
5. Surrey-specific, independents only (no chains), never use MLS data in marketing, follow RECBC and Zolo advertising rules. Never criticise named politicians.
6. Leave `id` blank when adding a lead: the app fills it in. If you do set one, use `L-` plus 8 random letters/numbers.

## Tabs and columns

**Leads** (one row per business or complex): `id, campaign, name, category, area, address, phone, owner, units, distance_km, status, touches, last_mailed, next_followup, response, notes, source, created, archived`
- `category` = cuisine for restaurants, business type for others, "Townhouse"/"Condo" for complexes.
- `status`: `new` (not mailed), `mailed`, `responded`, `client`, `not_interested`. "Due" is worked out by the app from dates, never typed.
- `touches` (0 to 3), `last_mailed`, `next_followup` are kept up to date by the app when a mailing is logged. For a brand-new lead use `status=new`, `touches=0`, blank dates.
- `distance_km` = driving distance from home (home address is in the Settings tab, key `home_address`). Estimate if needed and say so in `notes`.
- `source` = where it came from, e.g. `Claude shortlist 2026-12-03`. `created` = today.

**Mailings** (one row per piece mailed): `id, lead_id, lead_name, campaign, date, touch_no, piece, method, cost, file_id, file_name, notes, created`. `piece` is the flyer or letter name (e.g. "Restaurant flyer v2"). `file_id` is the Drive file of the copy sent.

**Activity** (notes and responses): `id, lead_id, lead_name, date, type, status, text, mailing_id, created`. `type` is `note` or `response`. For a response `status` is `interested`, `call_back`, `client` or `not_interested`. If you log a response, also set the lead's `status` (`responded`, `client` or `not_interested`) and `response`.

**Pending** (shortlist waiting for approval inside the app): `id, campaign, name, category, area, address, phone, owner, units, distance_km, source, note, found, state`. Use `state=pending`. Only use this when Kartar has NOT already approved the leads in chat. If he approved a shortlist in the chat, add them straight to **Leads**.

**Log** (daily task ticks): `key, date, title, done, done_at, note`. `key` is the date `YYYY-MM-DD`.

**Expenses**: `id, date, category, qty, amount, campaign, note`. `category` is Stamps, Printing, Envelopes or Other.

**Content** (posts and shorts): `id, date, kind, platform, title, status, note`.

**Plan** (the 8-day rotation, editable): `idx, kind, title, campaign, minutes, steps`. `idx` 0 to 3 are off days, 4 to 7 are driving days. Steps are separated by `|`. `{topic}` is replaced by the rotating post topic.

**Campaigns**: `key, name, color, group, gap1, gap2, unit`. `gap1` = days from touch 1 to 2, `gap2` = days from touch 2 to 3. Residential 42 and 93, commercial and restaurants 90 and 90.

**Settings**: `key, value` rows: `monthly_budget`, `cost_per_piece`, `home_address`, `cycle_anchor` (the date of Off day 1 of the cycle), `app_start`, `batch_size`, `max_touches`, `drive_folder_id`.

## Common jobs

**Add leads Kartar has approved:** append rows to Leads, one per lead, with `campaign`, `name`, `category`, `area`, `address`, `distance_km`, `status=new`, `touches=0`, `source`, `created`, `archived=FALSE`. Before adding, read the existing Leads and skip any name+address already there.

**Prep the morning email:** read Leads, Mailings and Log. A lead is *due* when `status` is `mailed`, `touches` is 1 or 2, and today is on or after `last_mailed` + the campaign gap (gap1 if touches is 1, gap2 if 2). Responders (`responded`) need a personal follow-up, not a mailing. Max 3 mailings per address, a different message each time. Today's task is Plan row `idx = (days since cycle_anchor) mod 8`. Anything in the past not ticked in Log carries over.

**Import an old sheet:** map its columns to Leads. If it has "Last Mailed" and "Touches", copy them across with `status=mailed`. Keep the old sheet untouched.
