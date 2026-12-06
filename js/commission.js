/* =====================================================================
   SALES COMMISSION: commission-only sales partners earn a % of each
   new client's FIRST invoice (ex VAT), once that invoice is paid in full.

     - Set a rep's rate under Administration > Team members > (person)
       > "Commission % of first invoice". Blank or 0 = no commission.
     - The rep is the client's Owner (whoever registered or claimed it).
     - When the first invoice is paid in full, a commission record is
       created and LOCKED: later changes to the owner or rate don't
       change it. Owner/Admin/Finance mark it paid when the rep is paid.
     - Records live in DB.commissions, so they back up and sync like
       every other record.
   ===================================================================== */
(function(){
const W = window;
const rateOf = uid => { const u = get.user(uid); return u ? (+u.commissionPct || 0) : 0; };
const canPay = () => ['Owner', 'Admin', 'Finance'].includes((me() || {}).sysRole) || !me();
const isLead = () => ['Owner', 'Admin', 'Team leader', 'Finance'].includes((me() || {}).sysRole) || !me();
const lastPayDate = i => (i.payments || []).map(p => p.date).sort().pop() || TODAY;

/* The client's first real invoice (not draft, not cancelled), oldest first. */
function firstInvoice(clientId){
  return DB.invoices.filter(i => i.clientId === clientId && !['draft', 'cancelled'].includes(i.flag))
    .sort((a, b) => (a.issued || '').localeCompare(b.issued || '') || a.id.localeCompare(b.id))[0] || null;
}

/* Create commission records for first invoices that have just been paid in full. Returns true if anything changed. */
function sync(){
  DB.commissions = DB.commissions || [];
  const done = new Set(DB.commissions.map(c => c.clientId)); let changed = false;
  DB.clients.forEach(c => {
    if(done.has(c.id)) return;
    const rate = rateOf(c.owner); if(!rate) return;
    const i = firstInvoice(c.id); if(!i || calc.inv(i).status !== 'Paid') return;
    const amount = Math.round(i.subtotal * rate) / 100;
    DB.commissions.push({id: nextId('COM-', DB.commissions), clientId: c.id, invoiceId: i.id, rep: c.owner, rate, base: i.subtotal, amount,
      earnedAt: lastPayDate(i), status: 'Owed', paidAt: null, paidRef: '', paidBy: null});
    notify('payment', `You earned ${fmtR(amount, true)} commission: ${esc(c.name)} paid ${i.id}`, 'commissions', c.owner);
    log(`Commission of ${fmtR(amount, true)} earned by ${esc(uname(c.owner))} on ${i.id}`, c.id, 'commissions', 'payment', c.owner);
    changed = true;
  });
  return changed;
}

/* Clients a rep owns where commission is still to come (no paid first invoice yet). */
function pipeline(){
  const done = new Set((DB.commissions || []).map(c => c.clientId));
  return DB.clients.filter(c => !done.has(c.id) && rateOf(c.owner) && c.status !== 'Lost / archived').map(c => {
    const i = firstInvoice(c.id); const rate = rateOf(c.owner);
    const q = !i && DB.quotes.filter(x => x.clientId === c.id && x.status === 'Accepted').sort((a, b) => (a.id < b.id ? -1 : 1))[0];
    const base = i ? i.subtotal : null;
    return {c, i, q, rate, est: base === null ? null : Math.round(base * rate) / 100,
      stage: i ? `${i.id} · ${calc.inv(i).status}` : q ? 'Quote accepted, not invoiced yet' : c.status};
  });
}

/* Totals for one rep (or everyone when uid is null). */
function totals(uid){
  sync(); const yr = TODAY.slice(0, 4);
  const mine = (DB.commissions || []).filter(x => !uid || x.rep === uid);
  return {owed: sum(mine.filter(x => x.status === 'Owed'), x => x.amount),
    paidYear: sum(mine.filter(x => x.status === 'Paid' && (x.paidAt || '').startsWith(yr)), x => x.amount),
    earned: sum(mine, x => x.amount), deals: mine.length,
    pending: pipeline().filter(p => !uid || p.c.owner === uid)};
}

Views.commissions = () => {
  if(sync()) save();
  const lead = isLead();
  let who = lead ? uv('comWho', 'all') : DB.me; if(who === 'all') who = null;
  const st = uv('comSt', 'all');
  const reps = DB.users.filter(u => +u.commissionPct > 0 || (DB.commissions || []).some(x => x.rep === u.id));
  const t = totals(who);
  const rows = (DB.commissions || []).filter(x => (!who || x.rep === who) && (st === 'all' || x.status === st)).sort((a, b) => (b.earnedAt || '').localeCompare(a.earnedAt || ''));
  const kp = [
    {l: 'Owed to ' + (who === DB.me ? 'you' : who ? esc(uname(who).split(' ')[0]) : 'reps'), v: fmtR(t.owed), icon: 'hourglass', d: `${(DB.commissions || []).filter(x => x.status === 'Owed' && (!who || x.rep === who)).length} unpaid`},
    {l: 'Paid out this year', v: fmtR(t.paidYear), icon: 'banknote'},
    {l: 'Earned all time', v: fmtR(t.earned), icon: 'trophy', d: `${t.deals} client${t.deals === 1 ? '' : 's'} won`},
    {l: 'In the pipeline', v: fmtR(sum(t.pending, p => p.est || 0)), icon: 'trending-up', d: `${t.pending.length} client${t.pending.length === 1 ? '' : 's'} not paid yet`}];

  const earned = rows.length ? `<div class="tw"><table class="tbl"><thead><tr><th>Client</th>${who ? '' : '<th>Rep</th>'}<th>Invoice</th><th class="r">Invoice ex VAT</th><th class="r">Rate</th><th class="r">Commission</th><th>Earned</th><th>Status</th>${canPay() ? '<th></th>' : ''}</tr></thead><tbody>
    ${rows.map(x => { const c = get.client(x.clientId); return `<tr><td>${c ? `<a href="#client-${c.id}">${esc(c.name)}</a>` : esc(x.clientId)}</td>${who ? '' : `<td>${W.who ? W.who(x.rep) : esc(uname(x.rep))}</td>`}<td class="mono small">${esc(x.invoiceId)}</td><td class="r num">${fmtR(x.base, true)}</td><td class="r num">${x.rate}%</td><td class="r num strong">${fmtR(x.amount, true)}</td><td class="small">${fmtD(x.earnedAt)}</td>
      <td>${x.status === 'Paid' ? `${badge('Paid', 'green')}<div class="muted xs">${fmtD(x.paidAt)}${x.paidRef ? ' · ' + esc(x.paidRef) : ''}</div>` : badge('Owed', 'amber')}</td>
      ${canPay() ? `<td class="r">${x.status === 'Owed' ? `<button class="btn acc xs" data-a="comPay" data-id="${x.id}">${ic('check', 12)}Mark paid</button>` : `<button class="btn ghost xs" data-a="comUnpay" data-id="${x.id}">Undo</button>`}</td>` : ''}</tr>`; }).join('')}</tbody></table></div>`
    : empty('coins', 'No commission earned yet', 'Commission appears here automatically when a client owned by a sales partner pays their first invoice in full.');

  const pend = t.pending.length ? `<div class="tw"><table class="tbl"><thead><tr><th>Client</th>${who ? '' : '<th>Rep</th>'}<th>Where it is</th><th class="r">Rate</th><th class="r">Expected commission</th></tr></thead><tbody>
    ${t.pending.map(p => `<tr><td><a href="#client-${p.c.id}">${esc(p.c.name)}</a></td>${who ? '' : `<td>${W.who ? W.who(p.c.owner) : esc(uname(p.c.owner))}</td>`}<td class="small">${esc(p.stage)}</td><td class="r num">${p.rate}%</td><td class="r num">${p.est === null ? '<span class="muted">When invoiced</span>' : fmtR(p.est, true)}</td></tr>`).join('')}</tbody></table></div>`
    : empty('users', 'No clients in progress', 'Clients owned by sales partners show here until their first invoice is paid.');

  const noReps = !reps.length;
  const html = `<div class="page">${pageHead('Commissions', `Sales partners earn a percentage of each new client's first invoice (ex VAT), once it's paid in full.`,
      `${lead && reps.length ? `<select class="sel sm" data-ch="comWho" aria-label="Whose commission">${opts([['all', 'All reps']].concat(reps.map(u => [u.id, u.id === DB.me ? 'Only me' : u.name])), who || 'all')}</select>` : ''}<select class="sel sm" data-ch="comSt" aria-label="Status">${opts([['all', 'Owed & paid'], ['Owed', 'Owed only'], ['Paid', 'Paid only']], st)}</select>`)}
    ${noReps && lead ? `<div class="callout cyan" style="margin-bottom:16px">${ic('info', 15)}<span><b>No one is on commission yet.</b> Go to <a href="#admin" data-a="comGoUsers">Administration › Team members</a>, open a sales partner and set <b>Commission % of first invoice</b>. Their clients are the ones where they're the <b>Owner</b> (registered or claimed from the lead pool).</span></div>` : ''}
    <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:16px">${kp.map(kpiCell).join('')}</div>
    ${card(`${ic('coins', 15)} Commission earned`, earned, {flush: true})}
    <div class="mt-16">${card(`${ic('hourglass', 15)} Coming up: clients not paid yet`, pend, {flush: true})}</div>
    <p class="muted xs mt-16">How it's worked out: the client's <b>Owner</b> earns their commission rate on the client's <b>first</b> issued invoice (ex VAT). It's recorded the moment that invoice is paid in full, and then stays fixed even if the owner or rate changes later.</p></div>`;
  return {html, crumbs: [['Commissions']], title: 'Commissions'};
};
A.comGoUsers = () => { setv('adm', 'users'); location.hash = 'admin'; rerender(); };
A.comWho = v => { setv('comWho', v); rerender(); };
A.comSt = v => { setv('comSt', v); rerender(); };
A.comPay = d => { const x = DB.commissions.find(c => c.id === d.id); if(!x) return;
  modal({title: `Pay commission · ${esc(uname(x.rep))}`, size: 'sm', body: `<div class="callout" style="margin-bottom:14px">${ic('info', 15)}<span><b>${fmtR(x.amount, true)}</b> for ${esc((get.client(x.clientId) || {}).name || x.clientId)} (${esc(x.invoiceId)})</span></div><div class="form-grid">${field('Date paid', `<input class="inp" type="date" id="cp-date" value="${TODAY}">`)}${field('Payment reference', `<input class="inp" id="cp-ref" placeholder="e.g. EFT ref">`)}</div>`,
    foot: `<button class="btn ghost" data-a="closeTop">Cancel</button><button class="btn acc" data-a="comPaySave" data-id="${x.id}">${ic('check', 14)}Mark as paid</button>`}); };
A.comPaySave = d => { const x = DB.commissions.find(c => c.id === d.id); if(!x) return;
  Object.assign(x, {status: 'Paid', paidAt: val('cp-date') || TODAY, paidRef: val('cp-ref'), paidBy: DB.me});
  notify('payment', `Your commission of ${fmtR(x.amount, true)} was paid`, 'commissions', x.rep);
  log(`Commission ${x.id} of ${fmtR(x.amount, true)} paid to ${esc(uname(x.rep))}`, x.clientId, 'commissions', 'payment');
  closeTop(); commit('Commission marked as paid'); };
A.comUnpay = d => { const x = DB.commissions.find(c => c.id === d.id); if(!x) return;
  Object.assign(x, {status: 'Owed', paidAt: null, paidRef: '', paidBy: null}); audit('Commission set back to owed', x.id); commit('Commission set back to owed'); };

/* Sync whenever a payment is recorded, so the rep is notified straight away. */
const basePay = A.savePayment;
if(basePay) A.savePayment = d => { basePay(d); if(sync()) commit(); };

/* "My commission" strip on a rep's portal */
const baseHome = Views.home;
Views.home = id => {
  const out = baseHome(id);
  if(rateOf(DB.me) && out && out.html){
    const t = totals(DB.me);
    const strip = `<div class="card" style="margin-bottom:16px" data-go="commissions"><div class="card-b row wrap between" style="gap:16px;cursor:pointer"><div class="row" style="gap:10px">${ic('coins', 18)}<div><div class="strong">My commission · ${rateOf(DB.me)}% of each new client's first invoice</div><div class="muted xs">Click to see every client and payment</div></div></div><div class="row" style="gap:24px"><div><div class="muted xs">Owed to you</div><div class="strong num">${fmtR(t.owed)}</div></div><div><div class="muted xs">Paid this year</div><div class="strong num">${fmtR(t.paidYear)}</div></div><div><div class="muted xs">In the pipeline</div><div class="strong num">${fmtR(sum(t.pending, p => p.est || 0))}</div><div class="muted xs">${t.pending.length} client${t.pending.length === 1 ? '' : 's'}</div></div></div></div></div>`;
    const i = out.html.indexOf('<div class="kpis"');
    out.html = i >= 0 ? out.html.slice(0, i) + strip + out.html.slice(i) : out.html.replace('<div class="page">', '<div class="page">' + strip);
  }
  return out;
};

/* navigation: under Commercial */
const g = W.NAV.find(x => x.g === 'Commercial');
if(g && !g.items.some(i => i[0] === 'commissions')) g.items.splice(g.items.findIndex(i => i[0] === 'invoices') + 1, 0, ['commissions', 'Commissions', 'coins']);
const baseAllowed = W.navAllowed;
if(baseAllowed) W.navAllowed = id => id === 'commissions' ? (['Owner', 'Admin', 'Team leader', 'Finance'].includes((me() || {}).sysRole) || !me() || rateOf(DB.me) > 0) : baseAllowed(id);

W.commissionSync = sync; W.commissionTotals = totals;
})();
