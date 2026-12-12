/* =====================================================================
   GROWTH: the three pages that run BEMO's sales machine.
     #growth    Growth dashboard: are we finding, reaching and winning clients?
     #outreach  Email outreach: approve today's batch, see what was sent
     #salesteam Sales team: the call pool, each partner's calls, meetings,
                clients won, revenue generated and commission
   Built only from records the CRM already keeps (Lead Acquisition prospects,
   their drafts, Sales-pool tasks, clients, invoices, commissions), plus the
   email log from the database (bemo_outbox_list) for delivery status.
   ===================================================================== */
(function(){
const W = window;
const LE = W.LeadEngine;
const d10 = s => String(s || '').slice(0, 10);
const reviewOf = l => (l.review || {}).status || 'New';
const leads = () => (DB.acqLeads || []).filter(l => !l.belowThreshold);
const country = l => (l.company || {}).country || (l.company || {}).province || 'Unknown';
const FLAG = {}; // flag emoji show as letters on Windows, so markets are written out
const mk = l => esc(country(l) === 'Dubai (UAE)' ? 'United Arab Emirates' : country(l));
const AUTOMATION = ['nobooking', 'noportal', 'noquote', 'afterhours'];
const ISSUE = {down: 'Site down', placeholder: 'Holding page', none: 'No website', old: 'Outdated site', mobile: 'Not mobile-friendly', https: 'Not secure', dated: 'Dated site',
  noform: 'No enquiry form', nobooking: 'No online booking', noportal: 'No client portal', noquote: 'No quote form', afterhours: 'Nothing after hours'};
const issueOf = l => (l.draft && l.draft.issue) || (l.opportunity || {}).issue || null;
const angle = l => AUTOMATION.includes(issueOf(l)) ? 'Automation' : issueOf(l) ? 'Website' : '—';
const isCall = t => t.workstream === 'Sales calls';
const inDays = (s, n) => s && d10(s) >= addDays(TODAY, -(n - 1)) && d10(s) <= TODAY;
const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
const meetingAt = l => { const m = (l.meetings || [])[0]; if(m) return m.at || m.date || m.created || l.updatedAt; const c = (l.conversations || []).find(x => /meeting/i.test((x.channel || '') + ' ' + (x.outcome || ''))); return c ? c.at : (reviewOf(l) === 'Meeting booked' ? l.updatedAt : null); };
const repliedAt = l => { const c = (l.conversations || []).find(x => !/No answer|Consent request sent|Outreach email sent|Proposal sent|Voicemail/i.test(x.outcome || '')); return c ? c.at : null; };
const clientOf = l => l.transfer && l.transfer.clientId ? get.client(l.transfer.clientId) : null;
const paidOn = (clientIds, from) => sum(DB.invoices.filter(i => clientIds.has(i.clientId)), i => sum((i.payments || []).filter(p => !from || d10(p.date || p.at) >= from), p => +p.amount || 0));

/* email log from the database (delivery status), loaded once per visit */
let LOG = null, LOGERR = null, LOADING = false;
function loadLog(force){
  if(LOADING || (LOG && !force)) return; if(!W.cloudRpc){ LOGERR = 'offline'; return; }
  LOADING = true;
  W.cloudRpc('bemo_outbox_list', {p_days: 60}).then(({data, error}) => { LOADING = false; if(error){ LOGERR = error.message; } else { LOG = data || []; LOGERR = null; } if(['outreach', 'growth'].includes(ROUTE.page)) rerender(); })
    .catch(e => { LOADING = false; LOGERR = e.message; });
}
const logFor = id => (LOG || []).filter(x => x.kind === 'outreach' && x.ref === id)[0] || null;

/* =================================================================== GROWTH DASHBOARD */
Views.growth = () => {
  loadLog();
  const P = +uv('grP', 30); const from = addDays(TODAY, -(P - 1)); const pFrom = addDays(from, -P);
  const L = leads(); const calls = (DB.tasks || []).filter(isCall);
  const inP = s => s && d10(s) >= from && d10(s) <= TODAY, inPrev = s => s && d10(s) >= pFrom && d10(s) < from;
  const won = L.filter(l => clientOf(l)), wonIds = new Set(won.map(l => l.transfer.clientId));
  const count = f => ({now: f(inP), prev: f(inPrev)});
  const m = {
    found: count(f => L.filter(l => f(l.createdAt)).length),
    sent: count(f => L.filter(l => l.draft && f(l.draft.sentAt)).length),
    called: count(f => calls.filter(t => t.status === 'Done' && f(t.doneAt)).length),
    replies: count(f => L.filter(l => f(repliedAt(l))).length),
    meetings: count(f => L.filter(l => f(meetingAt(l))).length),
    clients: count(f => won.filter(l => f(l.transfer.at)).length),
    revenue: {now: paidOn(wonIds, from), prev: paidOn(wonIds, pFrom) - paidOn(wonIds, from)}
  };
  const delta = ({now, prev}) => now === prev ? {d: 'Same as previous ' + P + ' days', tone: ''} : !prev ? {d: 'New this period', tone: 'up'} : {d: `${now > prev ? '+' : ''}${Math.round((now - prev) / prev * 100)}% vs previous ${P} days`, tone: now > prev ? 'up' : 'down'};
  const pipeline = sum(DB.quotes.filter(q => ['Sent', 'Viewed'].includes(q.status)), q => +q.total || +q.value || 0);
  const kp = [
    Object.assign({l: 'Leads found', v: m.found.now, icon: 'radar', go: 'leads'}, delta(m.found)),
    Object.assign({l: 'Emails sent', v: m.sent.now, icon: 'send', go: 'outreach'}, delta(m.sent)),
    Object.assign({l: 'Calls made by partners', v: m.called.now, icon: 'phone-outgoing', go: 'salesteam'}, delta(m.called)),
    Object.assign({l: 'Replies & conversations', v: m.replies.now, icon: 'message-circle'}, delta(m.replies)),
    Object.assign({l: 'Meetings booked', v: m.meetings.now, icon: 'calendar-check'}, delta(m.meetings)),
    Object.assign({l: 'Clients won', v: m.clients.now, icon: 'trophy'}, delta(m.clients)),
    Object.assign({l: 'Revenue collected', v: fmtRk(m.revenue.now), icon: 'banknote'}, delta(m.revenue)),
    {l: 'Open quotes (pipeline)', v: fmtRk(pipeline), icon: 'file-text', d: `${DB.quotes.filter(q => ['Sent', 'Viewed'].includes(q.status)).length} awaiting a decision`, go: 'quotes'}];

  // funnel: everything found in the period, how far it got
  const F = L.filter(l => inP(l.createdAt));
  const reached = F.filter(l => (l.draft && l.draft.sentAt) || calls.some(t => t.leadId === l.id && t.status === 'Done'));
  const steps = [['Found', F.length, 'Businesses the autopilot loaded'], ['Reached', reached.length, 'Emailed, or called by a partner'],
    ['Replied', F.filter(repliedAt).length, 'Replied or had a real conversation'], ['Meeting booked', F.filter(meetingAt).length, 'Discovery call booked'],
    ['Client', F.filter(clientOf).length, 'Converted to a client'], ['Paid', F.filter(l => clientOf(l) && paidOn(new Set([l.transfer.clientId])) > 0).length, 'Paid an invoice']];
  const top = Math.max(1, ...steps.map(s => s[1]));
  const funnel = `<div class="pf-funnel">${steps.map((s, i) => `<div class="pf-step"><div class="pf-lbl"><b>${s[0]}</b><span class="muted xs">${s[2]}</span></div><div class="pf-bar"><i style="width:${Math.max(s[1] ? 4 : 0, Math.round(s[1] / top * 100))}%"></i><span class="num">${s[1]}</span></div><div class="pf-cv num muted">${i ? pct(s[1], steps[i - 1][1]) : ''}</div></div>`).join('')}</div>
    <p class="muted xs mt-8">Businesses found in the last ${P} days, and how far each one has got so far. Percentages compare each step with the one above.</p>`;

  // daily activity, last 14 days
  const daysL = []; for(let i = 13; i >= 0; i--) daysL.push(addDays(TODAY, -i));
  const per = (list, f) => daysL.map(d => list.filter(x => d10(f(x)) === d).length);
  const trendData = [{name: 'Leads found', values: per(L, l => l.createdAt), color: 'var(--c1)'}, {name: 'Emails sent', values: per(L.filter(l => l.draft), l => l.draft.sentAt), color: 'var(--c2)'},
    {name: 'Calls made', values: per(calls.filter(t => t.status === 'Done'), t => t.doneAt), color: 'var(--c3)'}];
  const trend = trendData.some(s => s.values.some(Boolean)) ? `<div class="legend" style="margin-bottom:8px">${trendData.map(s => `<span><i style="background:${s.color}"></i>${s.name}</span>`).join('')}</div>${chBars({labels: daysL.map(d => fmtDs(d)), series: trendData, fmt: v => String(Math.round(v))})}`
    : empty('bar-chart-3', 'No activity yet', 'The autopilot loads leads every morning; emails and calls appear here as they happen.');

  // by market
  const byM = {}; L.forEach(l => { const k = country(l) === 'Dubai (UAE)' ? 'United Arab Emirates' : country(l); const o = byM[k] = byM[k] || {found: 0, sent: 0, called: 0, replies: 0, meetings: 0, clients: 0, ids: new Set()};
    if(inP(l.createdAt)) o.found++; if(l.draft && inP(l.draft.sentAt)) o.sent++; if(calls.some(t => t.leadId === l.id && t.status === 'Done' && inP(t.doneAt))) o.called++;
    if(inP(repliedAt(l))) o.replies++; if(inP(meetingAt(l))) o.meetings++; if(clientOf(l) && inP(l.transfer.at)){ o.clients++; o.ids.add(l.transfer.clientId); } });
  const mRows = Object.keys(byM).map(k => Object.assign({k}, byM[k])).filter(x => x.found || x.sent || x.called || x.clients).sort((a, b) => b.clients - a.clients || b.meetings - a.meetings || b.found - a.found);
  const markets = mRows.length ? `<div class="tw"><table class="tbl"><thead><tr><th>Market</th><th class="r">Found</th><th class="r">Emailed</th><th class="r">Called</th><th class="r">Replies</th><th class="r">Meetings</th><th class="r">Clients</th><th class="r">Revenue</th></tr></thead><tbody>
    ${mRows.map(x => `<tr><td>${FLAG[x.k] || ''} ${esc(x.k)}</td><td class="r num">${x.found}</td><td class="r num">${x.sent}</td><td class="r num">${x.called}</td><td class="r num">${x.replies}</td><td class="r num">${x.meetings}</td><td class="r num">${x.clients}</td><td class="r num">${fmtRk(paidOn(x.ids))}</td></tr>`).join('')}</tbody></table></div>`
    : empty('globe', 'No market data yet', '');

  // what's working: reply/meeting rate by the problem we led with
  const byI = {}; L.filter(l => l.draft && l.draft.sentAt).forEach(l => { const k = issueOf(l) || 'other'; const o = byI[k] = byI[k] || {sent: 0, replies: 0, meetings: 0}; o.sent++; if(repliedAt(l)) o.replies++; if(meetingAt(l)) o.meetings++; });
  const iRows = Object.keys(byI).map(k => Object.assign({k}, byI[k])).sort((a, b) => b.sent - a.sent);
  const working = iRows.length ? `<div class="tw"><table class="tbl"><thead><tr><th>Email angle</th><th>Type</th><th class="r">Sent</th><th class="r">Reply rate</th><th class="r">Meeting rate</th></tr></thead><tbody>
    ${iRows.map(x => `<tr><td>${esc(ISSUE[x.k] || x.k)}</td><td>${badge(AUTOMATION.includes(x.k) ? 'Automation' : 'Website', AUTOMATION.includes(x.k) ? 'cyan' : 'blue')}</td><td class="r num">${x.sent}</td><td class="r num">${pct(x.replies, x.sent)}</td><td class="r num">${pct(x.meetings, x.sent)}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted xs mt-8" style="padding:0 14px 12px">All emails ever sent. Record replies on the lead (<b>Record conversation</b>) so these rates stay accurate.</p>`
    : empty('mail', 'No emails sent yet', 'Once approved emails go out, this shows which angle gets the most replies and meetings.');

  // health checks: what needs attention
  const toApprove = L.filter(l => l.draft && !l.draft.sentAt && !l.draft.rejected && ['New', 'Reviewed'].includes(reviewOf(l))).length;
  const queued = L.filter(l => l.draft && !l.draft.sentAt && reviewOf(l) === 'Approved for contact').length;
  const unclaimed = (DB.tasks || []).filter(t => isCall(t) && !t.assignee && t.status !== 'Done');
  const stale = unclaimed.filter(t => d10(t.created) <= addDays(TODAY, -2)).length;
  const partners = DB.users.filter(u => u.sysRole === 'Sales' && u.status !== 'On leave');
  const failed = (LOG || []).filter(x => x.kind === 'outreach' && ['failed', 'rejected', 'no_key'].includes(x.status) && inDays(x.created, 7)).length;
  const alerts = [
    !partners.length ? ['alert-triangle', 'amber', `<b>No sales partners set up.</b> ${unclaimed.length} call${unclaimed.length === 1 ? ' is' : 's are'} waiting with nobody to claim them. Add partners under Administration → Team members (System role: Sales).`, 'admin'] : null,
    toApprove ? ['mail', 'cyan', `<b>${toApprove} email${toApprove === 1 ? '' : 's'} waiting for your approval.</b> Approve them today and they go out tomorrow morning.`, 'outreach'] : null,
    stale ? ['clock', 'amber', `<b>${stale} call${stale === 1 ? ' has' : 's have'} sat unclaimed for 2+ days.</b> Nudge your partners or assign them.`, 'salesteam'] : null,
    failed ? ['alert-octagon', 'red', `<b>${failed} email${failed === 1 ? '' : 's'} failed to send this week.</b> See the Sent tab on Email outreach.`, 'outreach'] : null,
    queued ? ['send', 'green', `${queued} approved email${queued === 1 ? ' goes' : 's go'} out on the next morning run (weekdays).`, 'outreach'] : null
  ].filter(Boolean);
  const health = alerts.length ? alerts.map(([i, tone, t, go]) => `<div class="callout ${tone}" style="margin-bottom:8px;cursor:pointer" data-go="${go}">${ic(i, 15)}<span>${t}</span></div>`).join('') : `<div class="callout green">${ic('check-circle', 15)}<span>Nothing needs your attention right now.</span></div>`;

  const html = `<div class="page">${pageHead('Growth', `Are we finding, reaching and winning clients? Last ${P} days, compared with the ${P} days before.`,
      `<select class="sel sm" data-ch="grP" aria-label="Period">${opts([['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days']], String(P))}</select>`)}
    <div style="margin-bottom:16px">${health}</div>
    <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:16px">${kp.map(kpiCell).join('')}</div>
    <div class="grid g-21">${card(`${ic('filter', 15)} From found to paid`, funnel)}${card(`${ic('users', 15)} Sales partners`, partnerBoard(P), {flush: true})}</div>
    <div class="mt-16">${card(`${ic('bar-chart-3', 15)} Daily activity · last 14 days`, trend)}</div>
    <div class="grid g-2 mt-16">${card(`${ic('globe', 15)} By market · last ${P} days`, markets, {flush: true})}${card(`${ic('lightbulb', 15)} What's working`, working, {flush: true})}</div>
  </div>`;
  return {html, crumbs: [['Growth']], title: 'Growth'};
};
A.grP = v => { setv('grP', +v); rerender(); };

/* partner numbers, shared by the dashboard and the Sales team page */
function partnerStats(uid, P){
  const from = addDays(TODAY, -(P - 1)); const inP = s => s && d10(s) >= from && d10(s) <= TODAY;
  const tasks = (DB.tasks || []).filter(t => isCall(t) && t.assignee === uid);
  const clients = DB.clients.filter(c => c.owner === uid); const ids = new Set(clients.map(c => c.id));
  const leadsOf = (DB.acqLeads || []).filter(l => tasks.some(t => t.leadId === l.id));
  const coms = (DB.commissions || []).filter(c => c.rep === uid);
  return {claimed: tasks.filter(t => t.status !== 'Done').length, done: tasks.filter(t => t.status === 'Done' && inP(t.doneAt)).length, doneAll: tasks.filter(t => t.status === 'Done').length,
    meetings: leadsOf.filter(l => inP(meetingAt(l))).length, clients: clients.filter(c => inP(c.created)).length, clientsAll: clients.length,
    revenue: paidOn(ids), revenueP: paidOn(ids, from), owed: sum(coms.filter(c => c.status === 'Owed'), c => c.amount), earned: sum(coms, c => c.amount)};
}
function partnerBoard(P){
  const ps = DB.users.filter(u => u.sysRole === 'Sales');
  if(!ps.length) return `<div style="padding:16px">${empty('user-plus', 'No partners yet', 'Add each commission partner under Administration → Team members with System role <b>Sales</b> and their commission %.', `<button class="btn sm pri" data-go="admin">Add partners</button>`)}</div>`;
  const rows = ps.map(u => Object.assign({u}, partnerStats(u.id, P))).sort((a, b) => b.revenueP - a.revenueP || b.done - a.done);
  // compact list: fits the narrow column without sideways scrolling
  return `<div class="col" style="gap:0">${rows.map(r => `<div style="padding:12px 16px;border-bottom:1px solid var(--line)">
      <div class="row" style="justify-content:space-between;gap:8px">${who(r.u.id)}<b class="num">${fmtRk(r.revenueP)}</b></div>
      <div class="muted xs" style="margin-top:4px">${r.done} call${r.done === 1 ? '' : 's'} · ${r.meetings} meeting${r.meetings === 1 ? '' : 's'} · ${r.clients} client${r.clients === 1 ? '' : 's'} won${r.claimed ? ` · ${r.claimed} in progress` : ''}</div></div>`).join('')}
    <div style="padding:10px 16px"><a href="#salesteam" class="xs">Full Sales team view →</a></div></div>`;
}

/* =================================================================== EMAIL OUTREACH */
const OTABS = [['approve', 'To approve'], ['queued', 'Approved · sending next run'], ['followups', 'Follow-ups'], ['sent', 'Sent'], ['held', 'Not sending']];
/* a lead is still "cold" (follow-ups may go) while nothing has happened since our email */
const stillCold = l => reviewOf(l) === 'Contacted' && l.draft && l.draft.sentAt && !l.draft.bounced && !(l.conversations || []).length && !(l.meetings || []).length && !(l.transfer && l.transfer.clientId);
const fuItems = state => leads().filter(l => (l.followups || []).length).flatMap(l => l.followups.map(f => ({l, f})))
  .filter(({l, f}) => state === 'sent' ? f.sentAt : state === 'approved' ? f.approved && !f.sentAt && !f.rejected && stillCold(l) : !f.approved && !f.sentAt && !f.rejected && stillCold(l))
  .sort((a, b) => state === 'sent' ? String(b.f.sentAt).localeCompare(String(a.f.sentAt)) : String(a.f.due).localeCompare(String(b.f.due)));
function outreachRows(tab){
  if(tab === 'followups') return fuItems('approve');
  const L = leads().filter(l => l.draft && l.draft.body);
  if(tab === 'approve') return L.filter(l => !l.draft.sentAt && !l.draft.rejected && ['New', 'Reviewed'].includes(reviewOf(l)));
  if(tab === 'queued') return L.filter(l => !l.draft.sentAt && !l.draft.rejected && reviewOf(l) === 'Approved for contact');
  if(tab === 'sent') return L.filter(l => l.draft.sentAt).sort((a, b) => String(b.draft.sentAt).localeCompare(String(a.draft.sentAt)));
  return L.filter(l => !l.draft.sentAt && (l.draft.rejected || ['Unsuitable', 'Do not contact'].includes(reviewOf(l))));
}
Views.outreach = () => {
  loadLog();
  const tab = uv('orTab', 'approve'); const q = String(uv('orQ', '')).toLowerCase(); const mf = uv('orM', ''); const af = uv('orA', '');
  const counts = Object.fromEntries(OTABS.map(([k]) => [k, outreachRows(k).length]));
  if(tab === 'followups') return followupsView(counts);
  let rows = outreachRows(tab).filter(l => (!mf || country(l).includes(mf)) && (!af || angle(l) === af)
    && (!q || [l.company.name, l.draft.subject, l.draft.to, l.company.city].join(' ').toLowerCase().includes(q)));
  if(tab !== 'sent') rows = rows.sort((a, b) => (b.score || {}).total - (a.score || {}).total);
  const sel = UI.v.orSel || (UI.v.orSel = new Set()); [...sel].forEach(id => { if(!rows.some(l => l.id === id)) sel.delete(id); });
  const page = +uv('orPage', 0), per = 50, pages = Math.max(1, Math.ceil(rows.length / per)); const view = rows.slice(Math.min(page, pages - 1) * per).slice(0, per);
  const sent = leads().filter(l => l.draft && l.draft.sentAt);
  const failed = (LOG || []).filter(x => x.kind === 'outreach' && ['failed', 'rejected'].includes(x.status));
  const kp = [{l: 'To approve', v: counts.approve, icon: 'inbox', tone: counts.approve ? 'up' : '', d: counts.approve ? 'Approve today, sent tomorrow' : 'All caught up'},
    {l: 'Approved', v: counts.queued, icon: 'clock', d: 'Sent next weekday 04:30'},
    {l: 'Sent · 7 days', v: sent.filter(l => inDays(l.draft.sentAt, 7)).length, icon: 'send', d: `${sent.filter(l => inDays(l.draft.sentAt, 1)).length} today`},
    {l: 'Replies / meetings', v: `${sent.filter(repliedAt).length} / ${sent.filter(meetingAt).length}`, icon: 'message-circle', d: `${pct(sent.filter(repliedAt).length, sent.length)} reply rate`},
    {l: 'Bounced', v: sent.filter(l => l.draft.bounced).length + failed.length, icon: 'alert-octagon', tone: sent.some(l => l.draft.bounced) || failed.length ? 'down' : '',
      d: sent.length ? `${pct(sent.filter(l => l.draft.bounced).length, sent.length)} of sent · keep under 5%` : 'Addresses that did not exist'}];
  const markets = [...new Set(leads().filter(l => l.draft).map(l => country(l) === 'Dubai (UAE)' ? 'United Arab Emirates' : country(l)))].sort();
  const delivery = l => { if(l.draft && l.draft.bounced) return `<span data-tip="${esc(l.draft.bounceReason || '')}">${badge('Bounced', 'red')}</span>`; const x = logFor(l.id); if(!x) return LOG ? '<span class="muted xs">Not in log</span>' : ''; return x.status === 'sent' ? badge('Delivered to Brevo', 'green') : badge(x.status === 'rejected' ? 'Rejected by Brevo' : x.status, 'red'); };
  const head = tab === 'sent' ? '<th>Sent</th><th>Business</th><th>To</th><th>Subject</th><th>Delivery</th><th>Now</th>'
    : `<th style="width:30px"><input type="checkbox" data-ch="orAll" ${view.length && view.every(l => sel.has(l.id)) ? 'checked' : ''} aria-label="Select all on this page"></th><th>Business</th><th>Angle</th><th>To</th><th>Subject</th><th class="r">Score</th>`;
  const row = l => { const d = l.draft; const to = (l.contacts || []).find(x => x.email === d.to) || {};
    const toCell = `<div class="trunc" style="max-width:190px">${esc(to.name || d.to)}</div>${to.name ? `<div class="muted xs trunc" style="max-width:190px">${esc(d.to)}</div>` : ''}`;
    if(tab === 'sent') return `<tr data-a="orOpen" data-id="${l.id}" style="cursor:pointer"><td class="num">${esc(fmtDs(d10(d.sentAt)))}</td><td><b>${esc(l.company.name)}</b><div class="muted xs">${mk(l)}</div></td><td>${toCell}</td><td class="trunc" style="max-width:260px">${esc(d.subject)}</td><td>${delivery(l)}</td><td>${badge(reviewOf(l), reviewOf(l) === 'Meeting booked' ? 'green' : reviewOf(l) === 'Contacted' ? 'amber' : 'gray')}</td></tr>`;
    return `<tr><td><input type="checkbox" data-ch="orSel" data-id="${l.id}" ${sel.has(l.id) ? 'checked' : ''} aria-label="Select ${esc(l.company.name)}"></td>
      <td data-a="orOpen" data-id="${l.id}" style="cursor:pointer"><b>${esc(l.company.name)}</b><div class="muted xs">${esc([l.company.city, country(l) === 'Dubai (UAE)' ? 'UAE' : country(l)].filter(Boolean).join(', '))}${d.writtenBy !== 'rules' ? ' · hand-written' : ''}${d.rejectedReason ? ' · ' + esc(d.rejectedReason) : ''}</div></td><td>${badge(ISSUE[issueOf(l)] || angle(l), angle(l) === 'Automation' ? 'cyan' : 'blue')}</td><td>${toCell}</td>
      <td data-a="orOpen" data-id="${l.id}" style="cursor:pointer" class="trunc"><span style="max-width:240px;display:inline-block" class="trunc">${esc(d.subject)}</span></td><td class="r num">${(l.score || {}).total || ''}</td></tr>`; };
  const bulk = tab === 'sent' ? '' : `<div class="la-bulk" style="${sel.size ? '' : 'display:none'}"><b>${sel.size} selected</b>
    ${tab !== 'queued' ? `<button class="btn sm pri" data-a="orBulk" data-s="approve">${ic('check', 13)}Approve and send</button>` : `<button class="btn sm" data-a="orBulk" data-s="hold">${ic('pause', 13)}Hold</button>`}
    ${tab === 'approve' ? `<button class="btn sm ghost" data-a="orBulk" data-s="reject">Don't send</button>` : ''}${tab === 'held' ? '' : ''}<button class="btn sm ghost" data-a="orClear">Clear</button></div>`;
  const html = `<div class="page">${pageHead('Email outreach', 'Your daily email batch: every email is written for one business. Approve them here; approved emails go out on the next weekday morning run and the lead moves to Contacted.',
      `<button class="btn" data-a="orRefresh">${ic('refresh-cw', 14)}Refresh delivery status</button>`)}
    <div class="kpis" style="grid-template-columns:repeat(5,minmax(0,1fr));margin-bottom:14px">${kp.map(kpiCell).join('')}</div>
    <div class="card"><div class="card-b" style="padding-bottom:6px">
      ${tabsc('orTab', OTABS.map(([k, t]) => [k, t, counts[k]]), tab)}
      <div class="la-filters" style="margin-top:12px"><div class="inp-wrap la-search">${ic('search', 14)}<input class="inp sm" id="or-q" placeholder="Search business, subject, email…" value="${esc(q)}" data-in="orQ" autocomplete="off"></div>
        <select class="sel sm" data-ch="orM" aria-label="Market">${opts([['', 'All markets']].concat(markets.map(x => [x, x])), mf)}</select>
        <select class="sel sm" data-ch="orA" aria-label="Angle">${opts([['', 'Website & automation'], ['Website', 'Website'], ['Automation', 'Automation']], af)}</select>
        ${tab !== 'sent' && view.length ? `<button class="btn ghost sm" data-a="orSelAll">Select all ${rows.length}</button>` : ''}</div>
      ${bulk}</div>
      ${rows.length ? `<div class="tw"><table class="tbl la-tbl"><thead><tr>${head}</tr></thead><tbody>${view.map(row).join('')}</tbody></table></div>
        ${pages > 1 ? `<div class="row" style="justify-content:space-between;padding:10px 14px"><span class="muted xs">${rows.length} emails · page ${Math.min(page, pages - 1) + 1} of ${pages}</span><span class="row" style="gap:6px"><button class="btn sm" data-a="orPg" data-d="-1" ${page <= 0 ? 'disabled' : ''}>Previous</button><button class="btn sm" data-a="orPg" data-d="1" ${page >= pages - 1 ? 'disabled' : ''}>Next</button></span></div>` : ''}`
      : `<div style="padding:24px">${empty(tab === 'approve' ? 'check-circle' : 'mail', {approve: 'Nothing to approve', queued: 'Nothing queued', sent: 'Nothing sent yet', held: 'Nothing on hold'}[tab], tab === 'approve' ? 'New drafts arrive every morning with the lead finder.' : '')}</div>`}
    </div>
    <p class="muted xs mt-12">Click a business to read the full email, edit it, approve it or stop it. Replies go to your Zoho inbox: record them on the lead with <b>Record conversation</b> so the reply rates stay accurate.</p></div>`;
  return {html, crumbs: [['Growth', 'growth'], ['Email outreach']], title: 'Email outreach'};
};
const _seg = A.seg; A.seg = d => { if(d.key === 'orTab'){ UI.v.orSel = new Set(); setv('orPage', 0); } _seg(d); };
A.orQ = v => { setv('orQ', v, false); setv('orPage', 0); rerender(); const e = document.getElementById('or-q'); if(e){ e.focus(); e.setSelectionRange(e.value.length, e.value.length); } };
A.orM = v => { setv('orM', v); setv('orPage', 0); rerender(); };
A.orA = v => { setv('orA', v); setv('orPage', 0); rerender(); };
A.orPg = d => { setv('orPage', Math.max(0, +uv('orPage', 0) + +d.d)); rerender(); };
A.orSel = (v, d) => { const s = UI.v.orSel || (UI.v.orSel = new Set()); v ? s.add(d.id) : s.delete(d.id); rerender(); };
A.orAll = v => { const s = UI.v.orSel || (UI.v.orSel = new Set()); const tab = uv('orTab', 'approve'); const page = +uv('orPage', 0);
  outreachRows(tab).slice(page * 50, page * 50 + 50).forEach(l => v ? s.add(l.id) : s.delete(l.id)); rerender(); };
A.orSelAll = () => { const s = UI.v.orSel || (UI.v.orSel = new Set()); const q = String(uv('orQ', '')).toLowerCase(), mf = uv('orM', ''), af = uv('orA', '');
  outreachRows(uv('orTab', 'approve')).filter(l => (!mf || country(l).includes(mf)) && (!af || angle(l) === af) && (!q || [l.company.name, l.draft.subject, l.draft.to].join(' ').toLowerCase().includes(q))).forEach(l => s.add(l.id)); rerender(); };
A.orClear = () => { UI.v.orSel = new Set(); rerender(); };
A.orRefresh = () => { LOG = null; loadLog(true); toast('Refreshing delivery status…'); };
A.orBulk = d => { const ids = [...(UI.v.orSel || [])]; if(!ids.length) return;
  const go = () => { let n = 0; ids.forEach(id => { const l = (DB.acqLeads || []).find(x => x.id === id); if(!l || !l.draft || l.draft.sentAt) return;
      if(d.s === 'approve'){ delete l.draft.rejected; l.review = {status: 'Approved for contact', by: DB.me, at: nowStamp()}; }
      else if(d.s === 'reject'){ l.draft.rejected = true; l.review = {status: 'Reviewed', by: DB.me, at: nowStamp()}; }
      else if(d.s === 'hold'){ l.review = {status: 'Reviewed', by: DB.me, at: nowStamp()}; }
      l.updatedAt = new Date().toISOString(); n++; });
    UI.v.orSel = new Set(); log(`${d.s === 'approve' ? 'Approved' : d.s === 'reject' ? 'Stopped' : 'Held'} ${n} outreach email${n === 1 ? '' : 's'}`, null, 'outreach', 'note');
    commit(d.s === 'approve' ? `${n} approved. They go out on the next weekday morning run.` : `${n} updated`); };
  if(d.s === 'approve' && ids.length > 20) return confirmBox({title: `Approve ${ids.length} emails?`, text: 'Each one goes to a different business on the next weekday morning run, within the daily sending limit. You can still stop any of them from the Approved tab before then.', ok: `Approve ${ids.length}`, onOk: go});
  go(); };
A.orOpen = d => { const l = (DB.acqLeads || []).find(x => x.id === d.id); if(!l || !l.draft) return; const x = l.draft; const r = reviewOf(l); const lg = logFor(l.id);
  const can = !x.sentAt && !x.rejected;
  modal({title: l.company.name, size: 'lg', body: `<div class="row wrap" style="gap:8px;margin-bottom:10px">${mk(l)} · ${badge(ISSUE[issueOf(l)] || angle(l), angle(l) === 'Automation' ? 'cyan' : 'blue')} ${badge(r)}${x.sentAt ? ' ' + badge('Sent ' + fmtD(d10(x.sentAt)), 'green') : ''}${lg && lg.status !== 'sent' ? ' ' + badge('Delivery: ' + lg.status, 'red') : ''}</div>
      <div class="muted xs">To</div><div style="margin-bottom:8px">${esc(x.to)}</div>
      <div class="muted xs">Subject</div><div class="strong" style="margin-bottom:8px">${esc(x.subject)}</div>
      <div style="white-space:pre-wrap;line-height:1.55;border:1px solid var(--line);border-radius:10px;padding:12px">${esc(x.body)}</div>
      ${x.why ? `<p class="muted xs mt-8"><b>Why this angle:</b> ${esc(x.why)}</p>` : ''}${x.rejectedReason ? `<p class="muted xs mt-8"><b>Not sending:</b> ${esc(x.rejectedReason)}</p>` : ''}`,
    foot: `<a class="btn ghost" href="#leads-${l.id}" data-a="closeTop">Open lead</a>${can && r !== 'Approved for contact' ? `<button class="btn" data-a="laDraftEdit" data-id="${l.id}">Edit</button><button class="btn" data-a="orOne" data-id="${l.id}" data-s="reject">Don't send</button><button class="btn pri" data-a="orOne" data-id="${l.id}" data-s="approve">Approve and send</button>` : can ? `<button class="btn" data-a="orOne" data-id="${l.id}" data-s="hold">Hold</button>` : ''}`});
};
A.orOne = d => { UI.v.orSel = new Set([d.id]); closeTop(); A.orBulk({s: d.s}); };

/* ---------- Follow-ups tab: day 3, 7 and 14 emails in the same thread, approved here ---------- */
function followupsView(counts){
  const st = uv('fuSt', 'approve'); const items = fuItems(st); const sel = UI.v.fuSel || (UI.v.fuSel = new Set());
  const keyOf = ({l, f}) => l.id + '|' + f.step;
  [...sel].forEach(k => { if(!items.some(x => keyOf(x) === k)) sel.delete(k); });
  const subs = [['approve', 'To approve', fuItems('approve').length], ['approved', 'Approved', fuItems('approved').length], ['sent', 'Sent', fuItems('sent').length]];
  const rows = items.slice(0, 100).map(x => { const {l, f} = x; const k = keyOf(x);
    return `<tr>${st !== 'sent' ? `<td><input type="checkbox" data-ch="fuSel" data-k="${esc(k)}" ${sel.has(k) ? 'checked' : ''} aria-label="Select"></td>` : ''}
      <td data-a="fuOpen" data-k="${esc(k)}" style="cursor:pointer"><b>${esc(l.company.name)}</b><div class="muted xs">${esc(country(l) === 'Dubai (UAE)' ? 'UAE' : country(l))}</div></td>
      <td>${badge('Follow-up ' + f.step + ' of 3', f.step === 3 ? 'amber' : 'cyan')}</td>
      <td class="num">${esc(st === 'sent' ? fmtDs(d10(f.sentAt)) : fmtDs(f.due))}</td>
      <td class="trunc" style="max-width:240px">${esc(f.to)}</td>
      <td data-a="fuOpen" data-k="${esc(k)}" style="cursor:pointer" class="trunc"><span class="trunc" style="max-width:220px;display:inline-block">${esc(f.subject)}</span></td></tr>`; }).join('');
  const html = `<div class="page">${pageHead('Email outreach', 'Follow-ups go out in the same thread 3, 7 and 14 days after the first email, only while the business hasn\'t replied. Record replies on the lead and the follow-ups stop by themselves.')}
    <div class="card"><div class="card-b" style="padding-bottom:6px">
      ${tabsc('orTab', OTABS.map(([k, t]) => [k, t, counts[k]]), 'followups')}
      <div class="row wrap" style="gap:8px;margin-top:12px">${subs.map(([k, t, n]) => `<button class="fchip ${st === k ? 'on' : ''}" data-a="fuSt" data-v="${k}">${t} <span class="ct">${n}</span></button>`).join('')}
        ${st !== 'sent' && items.length ? `<button class="btn ghost sm" data-a="fuSelAll">Select all ${items.length}</button>` : ''}</div>
      ${st !== 'sent' && sel.size ? `<div class="la-bulk"><b>${sel.size} selected</b>${st === 'approve' ? `<button class="btn sm pri" data-a="fuBulk" data-s="approve">${ic('check', 13)}Approve</button>` : ''}<button class="btn sm ghost" data-a="fuBulk" data-s="hold">Don't send</button><button class="btn sm ghost" data-a="fuClear">Clear</button></div>` : ''}
    </div>
    ${items.length ? `<div class="tw"><table class="tbl la-tbl"><thead><tr>${st !== 'sent' ? '<th style="width:30px"></th>' : ''}<th>Business</th><th>Step</th><th>${st === 'sent' ? 'Sent' : 'Due'}</th><th>To</th><th>Subject</th></tr></thead><tbody>${rows}</tbody></table></div>`
      : `<div style="padding:24px">${empty('mail', {approve: 'No follow-ups waiting', approved: 'Nothing queued', sent: 'No follow-ups sent yet'}[st], st === 'approve' ? 'They are written the day before they are due: day 3, 7 and 14 after each first email.' : '')}</div>`}
    </div><p class="muted xs mt-12">Approved follow-ups go out in each market's morning, before new first emails, within the daily sending limit.</p></div>`;
  return {html, crumbs: [['Growth', 'growth'], ['Email outreach']], title: 'Email outreach'};
}
const fuFind = k => { const [id, step] = String(k).split('|'); const l = (DB.acqLeads || []).find(x => x.id === id); const f = l && (l.followups || []).find(x => String(x.step) === step); return {l, f}; };
A.fuSt = d => { setv('fuSt', d.v); UI.v.fuSel = new Set(); rerender(); };
A.fuSel = (v, d) => { const s = UI.v.fuSel || (UI.v.fuSel = new Set()); v ? s.add(d.k) : s.delete(d.k); rerender(); };
A.fuSelAll = () => { const s = UI.v.fuSel || (UI.v.fuSel = new Set()); fuItems(uv('fuSt', 'approve')).forEach(({l, f}) => s.add(l.id + '|' + f.step)); rerender(); };
A.fuClear = () => { UI.v.fuSel = new Set(); rerender(); };
A.fuBulk = d => { const keys = [...(UI.v.fuSel || [])]; let n = 0;
  keys.forEach(k => { const {l, f} = fuFind(k); if(!f || f.sentAt) return; if(d.s === 'approve'){ f.approved = true; f.approvedAt = new Date().toISOString(); f.approvedBy = DB.me; delete f.rejected; } else { f.rejected = true; f.approved = false; }
    l.updatedAt = new Date().toISOString(); n++; });
  UI.v.fuSel = new Set(); log(`${d.s === 'approve' ? 'Approved' : 'Stopped'} ${n} follow-up email${n === 1 ? '' : 's'}`, null, 'outreach', 'note');
  commit(d.s === 'approve' ? `${n} follow-up${n === 1 ? '' : 's'} approved. They go out on their due day.` : `${n} stopped`); };
A.fuOpen = d => { const {l, f} = fuFind(d.k); if(!f) return;
  modal({title: `${l.company.name} · follow-up ${f.step} of 3`, size: 'lg', body: `<div class="muted xs">To</div><div style="margin-bottom:8px">${esc(f.to)}</div><div class="muted xs">Subject</div><div class="strong" style="margin-bottom:8px">${esc(f.subject)}</div>
      <div style="white-space:pre-wrap;line-height:1.55;border:1px solid var(--line);border-radius:10px;padding:12px">${esc(f.body)}</div>
      <p class="muted xs mt-8">Due ${esc(fmtD(f.due))}. First email sent ${esc(fmtD(d10(l.draft.sentAt)))}: "${esc(l.draft.subject)}".</p>`,
    foot: `<a class="btn ghost" href="#leads-${l.id}" data-a="closeTop">Open lead</a>${!f.sentAt ? `<button class="btn" data-a="fuOne" data-k="${esc(d.k)}" data-s="hold">Don't send</button>${!f.approved ? `<button class="btn pri" data-a="fuOne" data-k="${esc(d.k)}" data-s="approve">Approve</button>` : ''}` : ''}`}); };
A.fuOne = d => { UI.v.fuSel = new Set([d.k]); closeTop(); A.fuBulk({s: d.s}); };

/* =================================================================== SALES TEAM */
Views.salesteam = () => {
  const P = +uv('stP', 30); const calls = (DB.tasks || []).filter(isCall);
  const open = calls.filter(t => t.status !== 'Done'); const pool = open.filter(t => !t.assignee); const claimed = open.filter(t => t.assignee);
  const partners = DB.users.filter(u => u.sysRole === 'Sales');
  const stats = partners.map(u => Object.assign({u}, partnerStats(u.id, P))).sort((a, b) => b.revenue - a.revenue || b.done - a.done);
  const tot = k => sum(stats, s => s[k]);
  const kp = [{l: 'Calls waiting in the pool', v: pool.length, icon: 'inbox', tone: pool.length ? 'up' : '', d: `${pool.filter(t => d10(t.created) <= addDays(TODAY, -2)).length} older than 2 days`},
    {l: 'Claimed, not done', v: claimed.length, icon: 'phone-call'}, {l: `Calls done · ${P} days`, v: tot('done'), icon: 'check-circle'},
    {l: `Meetings booked · ${P} days`, v: tot('meetings'), icon: 'calendar-check'}, {l: `Clients won · ${P} days`, v: tot('clients'), icon: 'trophy'},
    {l: 'Revenue from partner clients', v: fmtRk(tot('revenue')), icon: 'banknote', d: `${fmtRk(tot('revenueP'))} in the last ${P} days`},
    {l: 'Commission owed', v: fmtRk(tot('owed')), icon: 'coins', go: 'commissions', d: `${fmtRk(tot('earned'))} earned in total`}];
  const table = stats.length ? `<div class="tw"><table class="tbl"><thead><tr><th>Partner</th><th class="r">Rate</th><th class="r">Claimed now</th><th class="r">Calls done</th><th class="r">Meetings</th><th class="r">Clients won</th><th class="r">Revenue generated</th><th class="r">Commission owed</th></tr></thead><tbody>
      ${stats.map(s => `<tr><td>${who(s.u.id, s.u.status === 'On leave' ? 'On leave' : '')}</td><td class="r num">${s.u.commissionPct ? s.u.commissionPct + '%' : '—'}</td><td class="r num">${s.claimed}</td><td class="r num">${s.done}</td><td class="r num">${s.meetings}</td><td class="r num">${s.clients}</td><td class="r num">${fmtRk(s.revenue)}</td><td class="r num">${fmtRk(s.owed)}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted xs" style="padding:8px 14px 12px">Calls, meetings and clients: last ${P} days. Revenue generated: everything paid by clients the partner owns. Commission: ${link('commissions', 'Commissions page')}.</p>`
    : `<div style="padding:16px">${empty('user-plus', 'No sales partners yet', 'Add each partner under Administration → Team members with System role <b>Sales</b> and their <b>Commission % of first invoice</b>. They sign in, open Tasks, and claim calls from the Sales pool.', `<button class="btn sm pri" data-go="admin">Add partners</button>`)}</div>`;
  const leadOf = t => t.leadId ? (DB.acqLeads || []).find(l => l.id === t.leadId) : null;
  const best = t => (String(t.description || '').match(/Best time: ([^\n(]+)/) || [])[1] || '';
  const poolRows = pool.sort((a, b) => (a.priority === 'High' ? 0 : 1) - (b.priority === 'High' ? 0 : 1) || String(a.created).localeCompare(String(b.created))).slice(0, 60);
  const poolT = poolRows.length ? `<div class="tw"><table class="tbl"><thead><tr><th>Call</th><th>Why</th><th>Best time (SA)</th><th>Added</th><th>Priority</th>${partners.length ? '<th>Assign to</th>' : ''}</tr></thead><tbody>
      ${poolRows.map(t => { const l = leadOf(t); return `<tr><td><a href="#leads-${esc(t.leadId || '')}"><b>${esc(t.title.replace(/^(Follow-up call: |Call )/, ''))}</b></a><div class="muted xs">${/^Follow-up/.test(t.title) ? 'Follow-up after email' : 'First call'}</div></td>
        <td>${l ? badge(ISSUE[issueOf(l)] || angle(l), angle(l) === 'Automation' ? 'cyan' : 'blue') : ''}</td><td class="num xs">${esc(best(t))}</td><td class="num">${esc(fmtDs(d10(t.created)))}</td><td>${badge(t.priority || 'Medium', t.priority === 'High' ? 'amber' : 'gray')}</td>
        ${partners.length ? `<td><select class="sel sm" data-ch="stAssign" data-id="${t.id}" aria-label="Assign"><option value="">Choose…</option>${partners.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></td>` : ''}</tr>`; }).join('')}</tbody></table></div>${pool.length > 60 ? `<p class="muted xs" style="padding:8px 14px">+ ${pool.length - 60} more in Tasks.</p>` : ''}`
    : `<div style="padding:16px">${empty('check-circle', 'The pool is empty', 'New calls arrive every morning: South African businesses with no website, or a website that needs updating.')}</div>`;
  const recent = calls.filter(t => t.status === 'Done').sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt))).slice(0, 15);
  const outcome = t => { const l = leadOf(t); const c = l && (l.conversations || []).slice(-1)[0]; return c ? esc(c.outcome || c.channel || '') : l ? esc(reviewOf(l)) : ''; };
  const recentT = recent.length ? `<div class="tw"><table class="tbl"><thead><tr><th>Done</th><th>Business</th><th>By</th><th>Outcome</th></tr></thead><tbody>${recent.map(t => `<tr><td class="num">${esc(fmtDs(d10(t.doneAt)))}</td><td><a href="#leads-${esc(t.leadId || '')}">${esc(t.title.replace(/^(Follow-up call: |Call )/, ''))}</a></td><td>${who(t.assignee)}</td><td>${outcome(t)}</td></tr>`).join('')}</tbody></table></div>`
    : `<div style="padding:16px">${empty('phone', 'No calls completed yet', '')}</div>`;
  const html = `<div class="page">${pageHead('Sales team', 'Your commission partners call South African businesses that need a website. Here you see the pool, who is calling, and what they bring in.',
      `<button class="btn pri" data-a="cqStart">${ic('phone-call', 14)}Start calling</button><select class="sel sm" data-ch="stP" aria-label="Period">${opts([['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days']], String(P))}</select><a class="btn" href="#tasks">${ic('list-checks', 14)}Open Tasks</a>`)}
    <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:16px">${kp.map(kpiCell).join('')}</div>
    ${card(`${ic('users', 15)} Partners`, table, {flush: true})}
    <div class="mt-16">${card(`${ic('inbox', 15)} Waiting in the Sales pool (${pool.length})`, poolT, {flush: true})}</div>
    <div class="grid g-2 mt-16">${card(`${ic('phone-call', 15)} Claimed, in progress (${claimed.length})`, claimed.length ? `<div class="tw"><table class="tbl"><thead><tr><th>Call</th><th>Partner</th><th>Claimed</th></tr></thead><tbody>${claimed.slice(0, 20).map(t => `<tr><td><a href="#leads-${esc(t.leadId || '')}">${esc(t.title.replace(/^(Follow-up call: |Call )/, ''))}</a></td><td>${who(t.assignee)}</td><td class="num">${esc(fmtDs(d10(t.claimedAt || t.created)))}</td></tr>`).join('')}</tbody></table></div>` : `<div style="padding:16px">${empty('phone-call', 'Nothing claimed', '')}</div>`, {flush: true})}
      ${card(`${ic('check-circle', 15)} Recently completed`, recentT, {flush: true})}</div></div>`;
  return {html, crumbs: [['Growth', 'growth'], ['Sales team']], title: 'Sales team'};
};
A.stP = v => { setv('stP', +v); rerender(); };
A.stAssign = (v, d) => { if(!v) return; const t = (DB.tasks || []).find(x => x.id === d.id); if(!t || t.assignee) return;
  t.assignee = v; t.pool = null; t.assignedBy = DB.me; t.claimedAt = nowStamp(); if(t.status === 'Backlog') t.status = 'To do';
  notify('task', `You've been given a call: ${t.title}`, 'tasks-' + t.id, v); commit(`Assigned to ${uname(v)}`); };
const link = (go, t) => `<a href="#${go}">${t}</a>`;

/* =================================================================== navigation */
const NAV = W.NAV;
if(!NAV.some(g => g.g === 'Growth')){
  const items = [['growth', 'Growth dashboard', 'trending-up'], ['outreach', 'Email outreach', 'send', 'outreach'], ['salesteam', 'Sales team', 'users-round', 'salesteam']];
  NAV.splice(1, 0, {g: 'Growth', items});
  // Lead Acquisition, Sales performance and Commissions live with the rest of the sales machine
  for(const [gname, id] of [['Clients', 'leads'], ['Commercial', 'performance'], ['Commercial', 'commissions']]){
    const g = NAV.find(x => x.g === gname); const i = g ? g.items.findIndex(x => x[0] === id) : -1;
    if(i >= 0){ const [it] = g.items.splice(i, 1); NAV.find(x => x.g === 'Growth').items.splice(id === 'leads' ? 1 : 99, 0, it); }
  }
}
const baseCounts = W.opsCounts;
W.opsCounts = () => Object.assign(baseCounts ? baseCounts() : {}, {
  outreach: (outreachRows('approve').length + fuItems('approve').length) || '',
  salesteam: (DB.tasks || []).filter(t => isCall(t) && !t.assignee && t.status !== 'Done').length || ''});
const boss = () => { const r = (me() || {}).sysRole; return !me() || ['Owner', 'Admin', 'Team leader'].includes(r); };
const baseAllowed = W.navAllowed;
if(baseAllowed) W.navAllowed = id => ['growth', 'outreach', 'salesteam'].includes(id) ? boss() : baseAllowed(id);
})();
