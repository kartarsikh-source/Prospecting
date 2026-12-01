// Pop-up forms: log a mailing, log a response, add/edit a lead, import, expense, content.
import { html, raw, todayISO, parseDelimited, num } from './util.js';
import { METHODS, RESPONSE_OPTIONS, EXPENSE_CATEGORIES, CONTENT_KINDS } from './schema.js';
import { store, liveMailings, leadById, logMailing, logResponse, addLead, updateLead, setLeadStatus, addLeads, addExpense, addContent, settingNum } from './store.js';
import { rowsToLeads } from './rules.js';
import { openModal, field, optionList, prepFile, toast, app, campName } from './ui.js';

const NO_MORE = ['responded', 'client', 'closed', 'complete'];

export function openLogMailing(leadIds, title = 'Log a mailing') {
  const leads = leadIds.map(leadById).filter(Boolean);
  if (!leads.length) return toast('Pick at least one lead first.', 'err');
  const skip = leads.filter((l) => NO_MORE.includes(l.stage));
  const camp = leads[0].campaign;
  const prev = liveMailings().filter((m) => m.campaign === camp).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const pieces = [...new Set(liveMailings().map((m) => m.piece).filter(Boolean))];
  const names = leads.slice(0, 3).map((l) => l.name).join(', ') + (leads.length > 3 ? ` and ${leads.length - 3} more` : '');
  openModal({
    title,
    submit: 'Log mailing',
    body: html`
      <p class="muted"><strong>${leads.length}</strong> ${leads.length === 1 ? 'lead' : 'leads'}: ${names}</p>
      ${field('Date mailed', html`<input type="date" name="date" value="${todayISO()}" required>`)}
      ${field('Which flyer or letter was it?', html`<input name="piece" list="pieceList" value="${prev ? prev.piece : ''}" placeholder="e.g. Restaurant flyer v2" required><datalist id="pieceList">${pieces.map((p) => html`<option value="${p}">`)}</datalist>`, 'Use the same name each time so Insights can compare them.')}
      ${field('How was it sent?', html`<select name="method">${optionList(METHODS, prev ? prev.method : 'Canada Post')}</select>`)}
      ${field('Cost per piece ($)', html`<input type="number" step="0.01" min="0" name="cost" value="${settingNum('cost_per_piece', 1.14)}">`)}
      ${field('Copy of what you sent (optional)', html`<input type="file" name="file" accept="image/*,application/pdf">`, leads.length > 1 ? 'The same copy is saved against each lead.' : 'A photo or PDF, saved to your Google Drive.')}
      ${field('Notes (optional)', html`<input name="notes">`)}
      ${skip.length ? html`<label class="check"><input type="checkbox" name="skip" checked> Skip ${skip.length} that already replied or finished all touches</label>` : ''}`,
    onSubmit: async (fd) => {
      const ids = leads.filter((l) => !(fd.get('skip') && NO_MORE.includes(l.stage))).map((l) => l.id);
      if (!ids.length) throw new Error('Nothing left to log after skipping.');
      const f = fd.get('file');
      const file = f && f.size ? await prepFile(f) : null;
      if (file && ids.length === 1) file.name = `${leads[0].name} - ${fd.get('date')} - touch ${leads[0].touches + 1}.${(file.name.split('.').pop() || 'jpg')}`;
      await logMailing({ leadIds: ids, date: fd.get('date'), piece: String(fd.get('piece')).trim(), method: fd.get('method'), cost: fd.get('cost'), notes: fd.get('notes'), file });
      toast(`Logged ${ids.length} mailing${ids.length === 1 ? '' : 's'}`, 'ok');
      app.render();
    }
  });
}

export function openLogResponse(leadId) {
  const l = leadById(leadId);
  openModal({
    title: `Response from ${l.name}`,
    submit: 'Save response',
    body: html`
      ${field('Date', html`<input type="date" name="date" value="${todayISO()}" required>`)}
      ${field('What happened?', html`<select name="status">${optionList(RESPONSE_OPTIONS, 'interested')}</select>`)}
      ${field('Note', html`<textarea name="text" rows="3" placeholder="Who called, what they said, what to do next"></textarea>`)}`,
    onSubmit: async (fd) => {
      await logResponse(leadId, { date: fd.get('date'), status: fd.get('status'), text: String(fd.get('text') || '').trim() });
      toast('Response saved', 'ok');
      app.render();
    }
  });
}

export function openLeadForm({ campaign = 'restaurants', lead = null } = {}) {
  const camps = store.t.Campaigns.map((c) => ({ v: c.key, l: c.name }));
  const l = lead || {};
  const rel = l.status === 'client' ? 'client' : l.status === 'not_interested' ? 'not_interested' : l.status === 'responded' ? 'responded' : 'active';
  openModal({
    title: lead ? 'Edit lead' : 'Add a lead',
    wide: true,
    body: html`
      <div class="grid2">
        ${field('Campaign', html`<select name="campaign">${optionList(camps, l.campaign || campaign)}</select>`)}
        ${field('Name', html`<input name="name" value="${l.name || ''}" required>`)}
        ${field('Cuisine / type', html`<input name="category" value="${l.category || ''}" placeholder="e.g. Punjabi, Townhouse">`)}
        ${field('Area', html`<input name="area" value="${l.area || ''}" placeholder="e.g. Newton">`)}
        ${field('Address', html`<input name="address" value="${l.address || ''}">`)}
        ${field('Phone', html`<input name="phone" value="${l.phone || ''}">`)}
        ${field('Owner / contact', html`<input name="owner" value="${l.owner || ''}">`)}
        ${field('Units (complexes)', html`<input type="number" name="units" value="${l.units ?? ''}">`)}
        ${field('Distance from home (km)', html`<input type="number" step="0.1" name="distance_km" value="${l.distance_km ?? ''}">`)}
        ${lead ? field('Relationship', html`<select name="rel">${optionList([{ v: 'active', l: 'Active (mailing)' }, { v: 'responded', l: 'Responded' }, { v: 'client', l: 'Client' }, { v: 'not_interested', l: 'Not interested' }], rel)}</select>`) : ''}
      </div>
      ${field('Notes', html`<textarea name="notes" rows="3">${l.notes || ''}</textarea>`)}`,
    onSubmit: async (fd) => {
      const f = Object.fromEntries(fd.entries());
      if (!String(f.name).trim()) throw new Error('Name is required.');
      if (lead) {
        const p = { campaign: f.campaign, name: f.name.trim(), category: f.category, area: f.area, address: f.address, phone: f.phone, owner: f.owner, units: f.units === '' ? null : num(f.units), distance_km: f.distance_km === '' ? null : num(f.distance_km), notes: f.notes };
        await updateLead(lead.id, p);
        if (f.rel !== rel) await setLeadStatus(lead.id, f.rel === 'active' ? 'mailed' : f.rel);
      } else {
        await addLead(f);
      }
      toast('Saved', 'ok');
      app.render();
    }
  });
}

export function openImport(campaign) {
  const camps = store.t.Campaigns.map((c) => ({ v: c.key, l: c.name }));
  openModal({
    title: 'Import leads',
    wide: true,
    submit: 'Import',
    body: html`
      <p class="muted">In Google Sheets choose <strong>File → Download → Comma-separated values</strong>, then pick the file here. Or paste the rows below (copy straight from a sheet). The first row must be headings such as <em>Restaurant, Cuisine, Address, Last Mailed, Touches, Response</em>. Duplicates are skipped.</p>
      ${field('Import into', html`<select name="campaign">${optionList(camps, campaign)}</select>`)}
      ${field('CSV file', html`<input type="file" name="file" accept=".csv,text/csv,text/plain">`)}
      ${field('…or paste rows here', html`<textarea name="paste" rows="6"></textarea>`)}`,
    onSubmit: async (fd) => {
      let text = String(fd.get('paste') || '');
      const f = fd.get('file');
      if (f && f.size) text = await f.text();
      const rows = parseDelimited(text);
      const leads = rowsToLeads(rows, fd.get('campaign'), 'import');
      if (!leads.length) throw new Error('No leads found. Make sure the first row has headings and one of them is Name, Restaurant, Complex or Business.');
      const r = await addLeads(leads);
      toast(`Added ${r.added}${r.skipped ? `, skipped ${r.skipped} duplicates` : ''}`, 'ok');
      app.render();
    }
  });
}

export function openExpense() {
  openModal({
    title: 'Add an expense',
    body: html`
      ${field('Date', html`<input type="date" name="date" value="${todayISO()}" required>`)}
      ${field('What was it?', html`<select name="category">${optionList(EXPENSE_CATEGORIES, 'Stamps')}</select>`)}
      ${field('Quantity (stamps bought, etc.)', html`<input type="number" name="qty">`)}
      ${field('Total cost ($)', html`<input type="number" step="0.01" min="0" name="amount" required>`)}
      ${field('Campaign (optional)', html`<select name="campaign"><option value="">All campaigns</option>${optionList(store.t.Campaigns.map((c) => ({ v: c.key, l: c.name })), '')}</select>`)}
      ${field('Note', html`<input name="note">`)}`,
    onSubmit: async (fd) => {
      if (!(num(fd.get('amount')) > 0)) throw new Error('Enter the total cost.');
      await addExpense(Object.fromEntries(fd.entries()));
      toast('Expense added', 'ok');
      app.render();
    }
  });
}

export function openContentForm() {
  openModal({
    title: 'Add a content item',
    body: html`
      ${field('Date', html`<input type="date" name="date" value="${todayISO()}" required>`)}
      ${field('Type', html`<select name="kind">${optionList(CONTENT_KINDS, 'Residential post')}</select>`)}
      ${field('Platform', html`<input name="platform" value="Facebook + Instagram">`)}
      ${field('Topic / title', html`<input name="title" required>`)}
      ${field('Status', html`<select name="status">${optionList(['planned', 'posted'], 'posted')}</select>`)}
      ${field('Note', html`<input name="note">`)}`,
    onSubmit: async (fd) => {
      if (!String(fd.get('title')).trim()) throw new Error('Add a topic or title.');
      await addContent(Object.fromEntries(fd.entries()));
      toast('Added', 'ok');
      app.render();
    }
  });
}
