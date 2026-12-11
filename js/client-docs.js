/* =====================================================================
   CLIENT DOCUMENTATION SYSTEM (CDS)
     #cds            overview: six modules, what needs attention, the register
     #cds-m1 … m6    one module: its master templates and documents (m6 = client records)
     #cds-t-<id>     one master template: wording, version, owner, legal review
     #cds-c-<id>     the official record of one client (module 06)
     #cds-DOC-1001   one document: fill in, approve, issue, sign

   Rules it enforces
     - One master per document. People fill in fields; only Owner/Admin change wording.
     - A document's wording is frozen when it is approved, so later changes to the
       master, the client or the company never alter it.
     - Signed versions are never edited. A change starts a new draft version and the
       signed one stays in the history.
     - Every step records who did it and when.
   Data: DB.cdsDocs, DB.cdsAccess, DB.cdsChanges, settings.cds (masters), client.docs / project.docs (setup).
   ===================================================================== */
(function(){
const W = window;
const T = W.CDS_TEMPLATES, M = W.CDS_MODULES, STAGES = W.CDS_STAGES, SV = W.CDS_SERVICES;
const tpl = id => T.find(t => t.id === id);
const list = k => DB[k] || (DB[k] = []);
const docs = () => list('cdsDocs');
const getDoc = id => docs().find(d => d.id === id);
const cfg = () => DB.settings.cds || (DB.settings.cds = {tpls: {}, keepYears: 5});
const copy = o => JSON.parse(JSON.stringify(o));
const role = () => (me() || {}).sysRole || 'Owner';
const boss = () => ['Owner', 'Admin'].includes(role());
const canApprove = () => boss() || (W.can && W.can('approve_docs'));
const canSee = t => !(t.commercial && role() === 'Delivery');
const visible = () => docs().filter(d => tpl(d.tpl) && canSee(tpl(d.tpl)));
const ownerUser = () => DB.users.find(u => u.sysRole === 'Owner') || DB.users[0] || {};
const companyName = () => DB.settings.company.name || 'BEMO-SOLUTIONS';
const blank = v => v == null || (Array.isArray(v) ? !v.some(r => r.some(x => String(x || '').trim())) : !String(v).trim());
const S_TONE = {Draft: 'gray', 'In review': 'amber', Approved: 'blue', Issued: 'cyan', Signed: 'green', Completed: 'green', Void: 'red'};
const sBadge = s => badge(s, S_TONE[s]);
const RULE_TONE = {Core: 'blue', Conditional: 'gray', 'Company-wide': 'cyan'};

/* the steps a document goes through depend on what kind it is */
const isForm = t => !!t.blankOk;
const stepsOf = t => isForm(t) ? ['Draft', 'Issued', 'Completed'] : t.internal ? ['Draft', 'In review', 'Approved'] : ['Draft', 'In review', 'Approved', 'Issued'].concat(t.sign ? ['Signed'] : []);
const endOf = t => stepsOf(t).slice(-1)[0];
const isDone = d => !!d && d.status === endOf(tpl(d.tpl));
const editable = d => d.status === 'Draft' || (isForm(tpl(d.tpl)) && d.status === 'Issued');

/* ---------------- master templates ---------------- */
function master(id){
  const t = tpl(id), m = (cfg().tpls || {})[id] || {};
  return {v: m.v || 1, body: m.body || t.body, owner: m.owner || ownerUser().id, legal: m.legal || null, history: m.history || [], changed: !!m.body};
}
function setMaster(id, patch){ const c = cfg(); c.tpls = c.tpls || {}; c.tpls[id] = Object.assign({}, c.tpls[id], patch); }
const fieldsOf = t => t.groups.flatMap(g => g.f);
const groupsFor = d => tpl(d.tpl).groups.filter(g => !g.s || g.s.some(s => (d.services || []).includes(s)));

/* ---------------- what a project needs ---------------- */
const FLAGS = [
  ['tech', 'We are building something', 'Website, automation, software or a working AI tool'],
  ['nda', 'Confidential information is shared before the agreement', 'Adds the NDA'],
  ['personal', 'We handle personal information for them', 'Adds the Data Processing Agreement'],
  ['access', 'We need access to their accounts or systems', 'Adds the access form'],
  ['complex', 'It connects several systems or has stages', 'Adds the architecture plan'],
  ['support', 'They are buying ongoing support', 'Adds the support agreement']];
function guessServices(clientId, projectId){
  const p = get.project(projectId); const q = DB.quotes.filter(x => x.clientId === clientId).slice(-1)[0]; const di = DB.discoveries.filter(x => x.clientId === clientId).slice(-1)[0];
  const s = String((p && p.category) || (q && q.type) || (di && di.category) || '').toLowerCase(); const out = [];
  if(/web|site|landing|shop|hybrid/.test(s)) out.push('website');
  if(/autom|workflow|integrat|hybrid/.test(s)) out.push('automation');
  if(/\bai\b|assistant|chatbot|artificial/.test(s)) out.push('ai');
  if(/app|portal|software|custom|crm|system(?! integ)/.test(s) && !/\bai\b/.test(s)) out.push('software');
  return out;
}
const holder = (clientId, projectId) => get.project(projectId) || get.client(clientId);
function setup(clientId, projectId){
  const h = holder(clientId, projectId) || {}, s = h.docs || {}, services = s.services || guessServices(clientId, projectId), f = s.flags || {};
  return {services, flags: Object.assign({}, f, {tech: f.tech === undefined ? services.some(x => x !== 'ai') : f.tech}), na: s.na || {}};
}
function editSetup(clientId, projectId, fn){ const h = holder(clientId, projectId); if(!h) return; const s = setup(clientId, projectId); h.docs = {services: s.services.slice(), flags: Object.assign({}, (h.docs || {}).flags), na: Object.assign({}, s.na)}; fn(h.docs); }
const projectsOf = cid => DB.projects.filter(p => p.clientId === cid);
/* a project document made before the project existed still counts when the client has only that one project */
const belongs = (d, pid) => d.projectId === (pid || null) || (!d.projectId && !!pid && projectsOf(d.clientId).length === 1);
function findDoc(tid, clientId, projectId){
  const t = tpl(tid); const c = docs().filter(d => d.tpl === tid && d.status !== 'Void' && (t.scope === 'company' || (d.clientId === clientId && (t.scope === 'client' || belongs(d, projectId)))));
  return c.sort((a, b) => String(a.created).localeCompare(String(b.created)) || (+a.id.slice(4)) - (+b.id.slice(4))).slice(-1)[0] || null;
}
function checklist(clientId, projectId){
  const s = setup(clientId, projectId);
  return T.filter(t => t.scope !== 'company' && canSee(t)).map(t => {
    const d = findDoc(t.id, clientId, projectId); const on = !t.when || !!s.flags[t.when];
    return {t, d, need: !s.na[t.id] && (on || !!d), na: !!s.na[t.id], done: isDone(d)};
  });
}

/* ---------------- values carried over from the records and earlier documents ---------------- */
function ctx(clientId, projectId, quoteId, services){
  const c = get.client(clientId) || {}, p = get.project(projectId) || {};
  const q = get.quote(quoteId) || get.quote(p.quoteId) || DB.quotes.filter(x => x.clientId === clientId && (!x.projectId || x.projectId === projectId) && x.status !== 'Declined').slice(-1)[0] || {};
  const prev = id => (findDoc(id, clientId, projectId) || {}).values || {};
  return {c, p, q, u: me() || {}, C: DB.settings.company, F: DB.settings.workflow || {}, services: services || [], prev, prevId: id => (findDoc(id, clientId, projectId) || {}).id || ''};
}
function defaultOf(f, x){ let v; try { v = typeof f.d === 'function' ? f.d(x) : f.d; } catch(e){ v = ''; } if(f.t === 'table') return copy(Array.isArray(v) ? v : []); return v == null || v === '—' ? '' : String(v); }
function fill(d, onlyBlank){
  const x = ctx(d.clientId, d.projectId, d.quoteId, d.services); let n = 0;
  groupsFor(d).forEach(g => g.f.forEach(f => { if(onlyBlank && !blank(d.values[f.k])) return; const v = defaultOf(f, x); if(!blank(v)) n++; if(!onlyBlank || !blank(v)) d.values[f.k] = v; }));
  return n;
}

/* ---------------- turning the wording into a document ---------------- */
const G = '\u0001'; // marks a gap that still has to be filled in
function vars(d){
  const c = get.client(d.clientId) || {}, C = DB.settings.company, b = c.billing || {}; const gap = l => G + l + G;
  return {'client': b.regName || c.name || gap('Client name'), 'client.contact': c.contact || gap('Client contact'), 'company': companyName(),
    'company.reg': C.reg ? 'registration number ' + C.reg : gap('BEMO registration number'), 'company.address': C.address || gap('BEMO address'), 'company.email': C.email || gap('BEMO email')};
}
function build(d){
  const t = tpl(d.tpl), F = {}; fieldsOf(t).forEach(f => F[f.k] = f); const V = d.values || {}, X = vars(d), out = [], groups = {}; t.groups.forEach(g => groups[g.g] = g);
  const show = (f, v) => f.t === 'date' ? fmtD(v) : String(v).trim();
  const truth = k => SV.some(s => s[0] === k) ? (d.services || []).includes(k) : !blank(V[k]) && V[k] !== 'No';
  const tok = s => s.replace(/\[\[([\w.]+)\]\]/g, (m, k) => X[k] !== undefined ? X[k] : F[k] ? (blank(V[k]) ? G + F[k].l + G : show(F[k], V[k])) : m);
  const none = f => ({t: 'p', x: f.req ? G + f.l + G : 'None.'});
  const skip = [];
  (d.body || master(d.tpl).body).split('\n').forEach(raw => {
    let s = raw.trim(); if(!s) return;
    s = s.replace(/\{\{if (!?)(\w+)\}\}(.+?)\{\{end\}\}/g, (m, no, k, inner) => truth(k) !== !!no ? inner : '');
    let m = s.match(/^\{\{if (!?)(\w+)\}\}$/); if(m){ skip.push(truth(m[2]) === !!m[1]); return; }
    if(s === '{{end}}'){ skip.pop(); return; }
    if(skip.some(Boolean)) return;
    if((m = s.match(/^\{\{(\w+)(?: (.+))?\}\}$/))){
      const [, cmd, arg] = m, f = F[arg], v = V[arg];
      if(cmd === 'page') return out.push({t: 'page'});
      if(cmd === 'sign') return out.push({t: 'sign', who: arg || 'both'});
      if(cmd === 'form' && groups[arg]) return out.push({t: 'form', rows: groups[arg].f.map(q => [q.l, blank(V[q.k]) ? '' : show(q, V[q.k]), q.t || 'text', q.h || ''])});
      if(!f) return;
      if(blank(v)) return out.push(none(f));
      if(cmd === 'table') return out.push({t: 'table', cols: f.cols, w: f.w || [], rows: v.filter(r => r.some(x => String(x || '').trim())).map(r => f.cols.map((_, i) => String(r[i] || '').trim() || (f.req ? G + f.cols[i] + G : '—')))});
      const L = String(v).split('\n').map(x => x.trim()).filter(Boolean);
      return L.forEach(x => out.push({t: cmd === 'list' ? 'li' : 'p', x}));
    }
    s = tok(s);
    if(s.startsWith('## ')) out.push({t: 'h', x: s.slice(3)});
    else if(s.startsWith('!! ')) out.push({t: 'note', x: s.slice(3)});
    else if(s.startsWith('- ')) out.push({t: 'li', x: s.slice(2)});
    else if((m = s.match(/^(\d+\.\d+) (.+)$/))) out.push({t: 'n', n: m[1], x: m[2]});
    else out.push({t: 'p', x: s});
  });
  return out;
}
const blocksOf = d => d.frozen ? d.frozen.blocks : build(d);
function missing(d){
  const out = []; const add = l => { if(!out.includes(l)) out.push(l); };
  groupsFor(d).forEach(g => g.f.filter(f => f.req).forEach(f => { const v = (d.values || {})[f.k];
    if(blank(v)) add(f.l); else if(f.t === 'table' && v.some(r => r.some(x => String(x || '').trim()) && f.cols.some((_, i) => !String(r[i] || '').trim()))) add(f.l + ': some cells are empty'); }));
  if(!isForm(tpl(d.tpl))) JSON.stringify(build(d).filter(b => b.t !== 'table')).replace(/\\u0001(.+?)\\u0001/g, (m, l) => { add(l.replace(/\\"/g, '"')); });
  return out;
}
const rich = s => esc(s).replace(/\u0001(.*?)\u0001/g, '<span class="cd-gap">$1</span>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

function docHtml(d){
  const t = tpl(d.tpl), B = W.brand, c = get.client(d.clientId), fz = d.frozen || {}; const bl = blocksOf(d); let h = '', ul = false;
  const end = () => { if(ul){ h += '</ul>'; ul = false; } };
  bl.forEach(b => {
    if(b.t === 'li'){ if(!ul){ h += '<ul>'; ul = true; } h += `<li>${rich(b.x)}</li>`; return; }
    end();
    if(b.t === 'h') h += `<h3>${rich(b.x)}</h3>`;
    if(b.t === 'p') h += `<p${/^\*\*[^*]+\*\*$/.test(b.x) ? ' class="cd-sub"' : ''}>${rich(b.x)}</p>`;
    if(b.t === 'n') h += `<p class="cd-n"><span>${b.n}</span><span>${rich(b.x)}</span></p>`;
    if(b.t === 'note') h += `<p class="cd-note">${rich(b.x)}</p>`;
    if(b.t === 'page') h += '<div class="cd-break"></div>';
    if(b.t === 'form') h += `<div class="cd-form">${b.rows.map(([l, v, ty, hint]) => `<div class="cd-q"><div class="cd-l">${esc(l)}${hint && !v ? `<small>${esc(hint)}</small>` : ''}</div><div class="cd-a ${v ? '' : 'cd-empty ' + (ty === 'area' || ty === 'list' ? 'cd-tall' : '')}">${esc(v).replace(/\n/g, '<br>')}</div></div>`).join('')}</div>`;
    if(b.t === 'table') h += `<table class="cd-t"><thead><tr>${b.cols.map((x, i) => `<th${b.w[i] ? ` style="width:${b.w[i]}%"` : ''}>${esc(x)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map(x => `<td>${rich(x).replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    if(b.t === 'sign') h += signHtml(d, b.who, fz);
  });
  end();
  if(d.signed && d.signed.online){ const s = d.signed, o = s.online, full = x => fmtD(x.slice(0, 10)) + ' at ' + x.slice(11, 16); h += `<div class="cd-rec"><b>Signature record.</b> ${isForm(t) ? 'Confirmed' : 'Signed'} online for the client by ${esc(s.name)}${s.title ? ', ' + esc(s.title) : ''} on ${full(s.at)}. ${o.verified ? `Email address confirmed with a code: ${esc(o.email)}.` : `Sent to ${esc(o.email)}.`} IP address: ${esc(o.ip || 'not available')}.${s.us ? ` Signed for ${esc(companyName())} by ${esc(s.ours)} on ${full(s.us.at)}.` : ''} Document fingerprint (SHA-256): ${esc(o.hash)}.</div>`; }
  else if(d.signed) h += `<div class="cd-rec"><b>Signature record.</b> Signed for the client by ${esc(d.signed.name)}${d.signed.title ? ', ' + esc(d.signed.title) : ''} on ${fmtD(d.signed.date)} (${esc(d.signed.how.toLowerCase())}).${d.signed.ours ? ` Signed for BEMO by ${esc(d.signed.ours)}.` : ''} Recorded by ${esc(uname(d.signed.by))} on ${fmtDT(d.signed.at)}.</div>`;
  const stamp = d.status === 'Void' ? 'Void' : t.internal ? 'Internal' : ['Draft', 'In review'].includes(d.status) && !isForm(t) ? 'Draft' : d.status === 'Signed' ? 'Signed' : '';
  const b = (c || {}).billing || {};
  return `<div class="doc bdoc cdoc">${B.head(esc(t.name), d.id + ' · v' + d.v, stamp)}
    <div class="bd-parties"><div><div class="bd-lbl">${t.internal ? 'Project' : 'From'}</div><b>${esc(t.internal ? (get.project(d.projectId) || {}).name || 'Not linked yet' : companyName())}</b><div class="bd-muted">${t.internal ? '' : [DB.settings.company.email, DB.settings.company.phone].filter(Boolean).map(esc).join('<br>')}</div></div>
      <div>${c ? `<div class="bd-lbl">${t.internal ? 'Client' : 'Prepared for'}</div><b>${esc(fz.client || b.regName || c.name)}</b><div class="bd-muted">${t.internal ? '' : [c.contact, c.email].filter(x => x && x !== '—').map(esc).join('<br>')}</div>` : ''}</div>
      <div class="bd-meta"><div><span>Date</span>${fmtD(fz.date || TODAY)}</div><div><span>Version</span>${d.v}</div></div></div>
    <div class="cd-body">${h}</div>${B.foot(esc(d.id) + ' · version ' + d.v)}</div>`;
}
function signHtml(d, who, fz){
  const c = get.client(d.clientId) || {}, s = d.signed || {}, us = s.us || {}, seen = 'Signed, see the signature record below';
  const box = (side, key, name, title, date, mark) => `<div class="cd-sign"><div class="bd-lbl">${esc(side)}</div>${[['Name', name], ['Job title', title], ['Signature', ''], ['Date', date]].map(([l, v]) => `<div class="cd-line ${l === 'Signature' ? 'cd-sigline' : ''}"><span>${l}</span><i data-sg="${key}-${{Name: 'name', 'Job title': 'title', Signature: 'sig', Date: 'date'}[l]}">${l === 'Signature' ? mark || '' : esc(v || '')}</i></div>`).join('')}</div>`;
  const o = ownerUser();
  return `<div class="cd-signs ${who === 'client' ? 'one' : ''}">${who === 'client' ? '' : box(companyName(), 'o', s.ours || o.name, us.title || o.title || o.role, s.ours ? fmtD(us.at ? us.at.slice(0, 10) : s.date) : '', s.us ? sigMark(us.path, s.ours) : s.ours ? seen : '')}${box(fz.client || (c.billing || {}).regName || c.name || 'The client', 'c', s.name || (d.values || {}).cSign || c.contact, s.title || c.title, s.date ? fmtD(s.date) : '', s.online ? sigMark(s.online.path, s.name) : s.date ? seen : '')}</div>`;
}
/* the email and plain-text versions come from the same blocks */
function docText(d){
  const un = s => s.replace(/\u0001(.*?)\u0001/g, '[$1]').replace(/\*\*/g, '');
  return blocksOf(d).map(b => b.t === 'h' ? '\n' + un(b.x).toUpperCase() : b.t === 'li' ? '- ' + un(b.x) : b.t === 'n' ? b.n + ' ' + un(b.x) : b.t === 'form' ? b.rows.map(r => r[0] + (r[1] ? '\n' + r[1] : '\n') + '\n').join('\n') : b.t === 'table' ? b.rows.map(r => '- ' + r.map((x, i) => b.cols[i] + ': ' + un(x)).join('; ')).join('\n') : b.t === 'sign' ? '\nName:\nJob title:\nSignature:\nDate:' : b.t === 'page' ? '' : un(b.x)).join('\n').trim();
}
function docEmail(d){
  const B = W.brand.B, st = `font-family:${B.sans};font-size:14px;line-height:1.55;color:${B.ink};`; const cell = (x, extra) => `<td valign="top" style="${st}padding:8px 6px;border-bottom:1px solid ${B.line};${extra || ''}">${x}</td>`;
  const tb = rows => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:4px 0 12px">${rows}</table>`;
  const inner = blocksOf(d).map(b => b.t === 'h' ? `<h3 style="margin:20px 0 6px;font-family:${B.serif};font-size:17px;color:${B.navy}">${rich(b.x)}</h3>`
    : b.t === 'li' ? `<p style="${st}margin:0 0 4px 6px">&bull;&nbsp; ${rich(b.x)}</p>` : b.t === 'n' ? `<p style="${st}margin:0 0 8px"><b>${b.n}</b>&nbsp; ${rich(b.x)}</p>`
    : b.t === 'note' ? `<p style="${st}margin:8px 0;padding:10px 12px;background:${B.cyanSoft};border-radius:8px">${rich(b.x)}</p>`
    : b.t === 'form' ? tb(b.rows.map(r => `<tr>${cell(esc(r[0]), 'width:46%;color:' + B.soft)}${cell(esc(r[1]).replace(/\n/g, '<br>') || '&nbsp;', 'font-weight:600')}</tr>`).join(''))
    : b.t === 'table' ? tb(`<tr>${b.cols.map(x => cell(`<b>${esc(x)}</b>`, `border-bottom:2px solid ${B.navy}`)).join('')}</tr>` + b.rows.map(r => `<tr>${r.map(x => cell(rich(x))).join('')}</tr>`).join(''))
    : b.t === 'sign' ? tb(['Name', 'Job title', 'Signature', 'Date'].map(l => `<tr>${cell(l, 'width:30%;color:' + B.soft)}${cell('&nbsp;')}</tr>`).join('')) : b.t === 'page' ? '' : `<p style="${st}margin:0 0 8px">${rich(b.x)}</p>`).join('');
  return W.brand.frame(esc(tpl(d.tpl).name), d.id, inner);
}

/* ---------------- history ---------------- */
function ev(d, type, what){ const E = d.events = d.events || []; const last = E[E.length - 1];
  if(type === 'edit' && last && last.type === 'edit' && last.by === DB.me && last.v === d.v && last.at.slice(0, 13) === nowStamp().slice(0, 13)){ last.at = nowStamp(); return; }
  E.push({at: nowStamp(), by: DB.me, type, what, v: d.v}); }
function step(d, status, what, kind){ d.status = status; ev(d, kind || status.toLowerCase(), what); log(`${esc(what)}: <b>${esc(tpl(d.tpl).name)}</b> (${d.id} v${d.v})`, d.clientId, 'cds-' + d.id, 'note'); }
const freeze = d => { d.frozen = {blocks: build(d), date: TODAY, client: vars(d).client.replace(/\u0001/g, ''), master: master(d.tpl).v}; };

/* ---------------- shared pieces ---------------- */
const icn = (i, cls = '') => `<span class="cd-ic ${cls}">${ic(i, 17)}</span>`;
const isNew = () => docs().length === 0;
function docRows(rows, key, withClient = true){
  return table({key, rows, go: d => 'cds-' + d.id, emptyMsg: empty('folder-open', 'No documents here yet', 'Use a template to create the first one.'), cols: [
    {k: 'name', l: 'Document', r: d => `<div class="row">${icn(tpl(d.tpl).icon)}<div style="min-width:0"><div class="cell-t">${esc(tpl(d.tpl).name)}</div><div class="muted xs mono">${d.id} · v${d.v}</div></div></div>`, sv: d => tpl(d.tpl).name},
    ...(withClient ? [{k: 'clientId', l: 'Client', r: d => d.clientId ? clientLink(d.clientId) : '<span class="muted">Whole company</span>', sv: d => (get.client(d.clientId) || {name: '~'}).name}] : []),
    {k: 'projectId', l: 'Project', r: d => { const p = get.project(d.projectId); return p ? `<span class="trunc" style="max-width:200px;display:inline-block;vertical-align:middle">${esc(p.name)}</span>` : '<span class="muted">—</span>'; }},
    {k: 'owner', l: 'Owner', r: d => who(d.owner), sv: d => uname(d.owner)},
    {k: 'status', l: 'Status', r: d => sBadge(d.status)},
    {k: 'updated', l: 'Last change', r: d => `<span class="num">${fmtDT(d.updated)}</span>`}]});
}
const gaps = () => [['Registration number', 'reg'], ['Business address', 'address'], ['Email', 'email'], ['Information Officer', 'infoOfficer']].filter(([, k]) => !DB.settings.company[k]).map(x => x[0]);

/* =================================================================== PAGES */
Views.cds = id => {
  if(W.navAllowed && !W.navAllowed('cds')) return {html: `<div class="page">${empty('lock', 'Not part of your portal', 'Your role does not include client documents. The owner can change this in Administration.')}</div>`, crumbs: [['Restricted']], title: 'Restricted'};
  if(!id) return overview();
  if(/^m[1-5]$/.test(id)) return modulePage(+id[1]);
  if(id === 'm6') return recordsPage();
  if(id.startsWith('t-') && tpl(id.slice(2))) return masterPage(id.slice(2));
  if(id.startsWith('c-')) return clientRecord(id.slice(2));
  const d = getDoc(id); if(d && canSee(tpl(d.tpl))) return docPage(d);
  return {html: `<div class="page">${empty('search-x', 'Document not found', 'It may have been deleted.', '<a class="btn" href="#cds">Back to Client Documentation</a>')}</div>`, crumbs: [['Client Documentation', 'cds'], ['Not found']], title: 'Client Documentation'};
};
const newBtn = (a = '') => `<button class="btn pri" data-a="cdsNew" ${a}>${ic('file-plus-2', 14)}New document</button>`;

function overview(){
  const V = visible(), q = (UI.q.cds || '').toLowerCase(), f = UI.f.cds || '';
  const FL = [['', 'All'], ['Draft', 'Draft'], ['In review', 'In review'], ['Approved', 'Approved'], ['Issued', 'Issued'], ['done', 'Signed and completed']];
  const inF = (d, v) => !v || (v === 'done' ? ['Signed', 'Completed'].includes(d.status) : d.status === v);
  const rows = V.filter(d => inF(d, f) && (!q || [d.id, tpl(d.tpl).name, (get.client(d.clientId) || {}).name, (get.project(d.projectId) || {}).name].join(' ').toLowerCase().includes(q))).sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  const att = [];
  if(canApprove()) V.filter(d => d.status === 'In review').forEach(d => att.push({d, t: 'Waiting for your approval', i: 'stamp'}));
  V.filter(d => d.status === 'Issued' && !isDone(d)).forEach(d => { const n = days((d.issued || {}).date || TODAY, TODAY); if(weSign(d)) return att.unshift({d, t: 'The client has signed. Sign it for BEMO.', i: 'pen-line'}); if(d.online && d.online.done) return att.unshift({d, t: 'Answers are in. Some are still missing.', i: 'inbox'}); att.push({d, t: `${tpl(d.tpl).sign ? 'Waiting for the client’s signature' : 'Waiting for the client’s answers'}${n > 0 ? `, ${n} day${n === 1 ? '' : 's'}` : ', sent today'}`, i: 'hourglass', late: n >= 5}); });
  V.filter(d => d.status === 'Approved' && !isDone(d)).forEach(d => att.push({d, t: 'Approved, ready to send', i: 'send'}));
  V.filter(d => d.status === 'Draft' && d.owner === DB.me).forEach(d => att.push({d, t: 'Your draft', i: 'pen-line'}));
  const mod = m => { const n = T.filter(t => t.m === m.n).length; const dn = V.filter(d => tpl(d.tpl).m === m.n).length;
    return `<a class="cd-mod" href="#cds-${m.id}"><div class="row between"><span class="cd-num">0${m.n}</span>${ic(m.icon, 18)}</div><h3>${m.name}</h3><p>${m.sub}</p><div class="cd-mf">${m.n === 6 ? `${DB.clients.length} client record${DB.clients.length === 1 ? '' : 's'}` : `${n} templates · ${dn} document${dn === 1 ? '' : 's'}`}</div></a>`; };
  const gp = boss() ? gaps() : [];
  const unl = boss() ? T.filter(t => t.legal && !master(t.id).legal) : [];
  const html = `<div class="page">${pageHead('Client Documentation', `Six modules, ${T.length} master templates and one official record for every client.`, newBtn())}
    ${gp.length ? `<div class="callout amber" style="margin-bottom:14px">${ic('alert-triangle', 15)}<span class="grow"><b>Your contracts need these company details:</b> ${gp.join(', ').toLowerCase()}.</span><a class="btn sm" href="#admin" data-a="cdsCompany">Add them</a></div>` : ''}
    ${unl.length ? `<div class="callout" style="margin-bottom:14px">${ic('scale', 15)}<span><b>${unl.length} legal template${unl.length === 1 ? '' : 's'} not yet reviewed by a lawyer:</b> ${unl.map(t => `<a href="#cds-t-${t.id}">${esc(t.name)}</a>`).join(', ')}.</span></div>` : ''}
    <div class="cd-mods">${M.map(mod).join('')}</div>
    ${att.length ? `<div style="margin-top:16px">${card('Needs attention', `<div class="list">${att.slice(0, 8).map(a => `<div class="li" data-go="cds-${a.d.id}">${icn(a.i, a.late ? 'late' : '')}<div class="grow"><div class="t">${esc(tpl(a.d.tpl).name)}${a.d.clientId ? ' · ' + esc((get.client(a.d.clientId) || {}).name || '') : ''}</div><div class="s ${a.late ? 'down' : ''}">${a.t}</div></div>${sBadge(a.d.status)}</div>`).join('')}</div>`, {flush: true, hint: att.length > 8 ? `8 of ${att.length}` : ''})}</div>` : ''}
    <div class="cd-reg"><h2>Document register</h2><div class="toolbar">${searchBox('cds', 'Search documents or clients')}${FL.map(([v, l]) => `<button class="fchip ${f === v ? 'on' : ''}" data-a="cdsFilter" data-v="${v}">${l}<span class="ct">${V.filter(d => inF(d, v)).length}</span></button>`).join('')}</div>
    ${card(null, isNew() ? empty('file-plus-2', 'No client documents yet', 'Open a client and use the Documents tab to see exactly what they need, or start from a template here.', newBtn()) : docRows(rows, 'cds'), {flush: true})}</div></div>`;
  return {html, crumbs: [['Client Documentation']], title: 'Client Documentation'};
}

function modulePage(n){
  const m = M[n - 1], ts = T.filter(t => t.m === n && canSee(t)), rows = visible().filter(d => tpl(d.tpl).m === n).sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  const html = `<div class="page">${pageHead(`<span class="cd-hn">0${n}</span> ${m.name}`, m.sub, newBtn(`data-m="${n}"`))}
    ${modNav(n)}
    ${card('Master templates', `<div class="list">${ts.map(t => { const ms = master(t.id); const used = rows.filter(d => d.tpl === t.id).length; return `<div class="li cd-tli" data-go="cds-t-${t.id}">${icn(t.icon)}<div class="grow"><div class="t">${esc(t.name)}</div><div class="s">${esc(t.about)}</div><div class="cd-tags">${badge(t.rule, RULE_TONE[t.rule], 'nodot')}${t.whenText ? `<span class="muted xs">${esc(t.whenText)}</span>` : ''}${t.legal ? `<span class="xs ${ms.legal ? 'up' : 'warn'}">${ms.legal ? 'Reviewed by a lawyer' : 'Needs a lawyer’s review'}</span>` : ''}</div></div><div class="cd-tend"><span class="muted xs">v${ms.v} · ${used} in use</span><button class="btn sm" data-a="cdsNew" data-tpl="${t.id}">${ic('plus', 13)}Use template</button></div></div>`; }).join('')}</div>`, {flush: true})}
    <div class="mt-16">${card('Documents in this module', docRows(rows, 'cdsm' + n), {flush: true})}</div></div>`;
  return {html, crumbs: [['Client Documentation', 'cds'], [m.name]], title: m.name};
}
const modNav = n => `<div class="tabs" role="tablist">${M.map(m => `<a class="tab ${m.n === n ? 'on' : ''}" role="tab" aria-selected="${m.n === n}" href="#cds-${m.id}">0${m.n} ${m.name}</a>`).join('')}</div>`;

/* ---------------- one master template ---------------- */
const sample = id => { const t = tpl(id); const c = {}; return {id: 'Master', tpl: id, v: master(id).v, status: 'Master', values: c, services: SV.map(s => s[0]), clientId: null}; };
function masterPage(id){
  const t = tpl(id), ms = master(id), m = M[t.m - 1]; const used = docs().filter(d => d.tpl === id).length;
  const left = `<div class="stack">
    ${card('About', `<p class="sub" style="line-height:1.55;margin:0 0 12px">${esc(t.about)}</p><dl class="kv" style="grid-template-columns:110px 1fr"><dt>Used</dt><dd>${badge(t.rule, RULE_TONE[t.rule], 'nodot')}${t.whenText ? `<div class="muted xs mt-8">${esc(t.whenText)}</div>` : ''}</dd><dt>Stage</dt><dd>${t.stage ? t.stage + '. ' + STAGES[t.stage - 1] : 'Any time'}</dd><dt>Version</dt><dd>${ms.v}</dd><dt>Owner</dt><dd>${boss() ? `<select class="sel sm" data-ch="cdsMOwner" data-id="${id}" aria-label="Owner">${userOpts(ms.owner)}</select>` : who(ms.owner)}</dd><dt>Steps</dt><dd>${stepsOf(t).join(', ')}</dd><dt>Documents</dt><dd>${used} created from it</dd></dl>`)}
    ${t.legal ? card('Legal review', ms.legal ? `<p class="small" style="margin:0">Reviewed by <b>${esc(ms.legal.who)}</b> on ${fmtD(ms.legal.date)}, for version ${ms.legal.v}. Recorded by ${esc(uname(ms.legal.by))}.</p>` : `<p class="small" style="margin:0 0 10px;line-height:1.5">This wording is a solid starting point. It is not legal advice. Have a lawyer check it before a client signs it.</p>${boss() ? `<button class="btn sm" data-a="cdsLegal" data-id="${id}">${ic('scale', 13)}Record a lawyer’s review</button>` : ''}`) : ''}
    ${t.tip ? `<div class="callout">${ic('info', 15)}<span>${esc(t.tip)}</span></div>` : ''}
    ${ms.history.length ? card('Changes to the wording', `<div class="list">${ms.history.slice().reverse().map(h => `<div class="li"><div class="grow"><div class="t" style="white-space:normal">${esc(h.note)}</div><div class="s">Version ${h.v} · ${esc(uname(h.by))} · ${fmtDT(h.at)}</div></div></div>`).join('')}</div>`, {flush: true}) : ''}</div>`;
  const html = `<div class="page full">${pageHead(esc(t.name), 'The official master. Documents are always created from this wording.', `<button class="btn" data-a="cdsPrintM" data-id="${id}">${ic('printer', 14)}Print / PDF</button>${boss() ? `<button class="btn" data-a="cdsEditM" data-id="${id}">${ic('pen-line', 14)}Edit wording</button>` : ''}<button class="btn pri" data-a="cdsNew" data-tpl="${id}">${ic('plus', 14)}Use template</button>`)}
    <div class="cd-work locked">${left}<div class="cd-prev">${docHtml(sample(id))}</div></div></div>`;
  return {html, crumbs: [['Client Documentation', 'cds'], [m.name, 'cds-' + m.id], [t.name]], title: t.name};
}
function lint(id, body){
  const t = tpl(id), keys = fieldsOf(t).map(f => f.k), X = Object.keys(vars({})), bad = []; let open = 0;
  body.replace(/\[\[(.*?)\]\]/g, (m, k) => { if(!keys.includes(k) && !X.includes(k)) bad.push(m); });
  body.replace(/\{\{(.*?)\}\}/g, (m, s) => { const [c, ...r] = s.split(' '), a = r.join(' ').replace(/^!/, '');
    if(c === 'if'){ open++; if(!keys.includes(a) && !SV.some(x => x[0] === a)) bad.push(m); } else if(c === 'end') open--;
    else if(c === 'form'){ if(!t.groups.some(g => g.g === a)) bad.push(m); } else if(['table', 'list', 'text'].includes(c)){ if(!keys.includes(a)) bad.push(m); } else if(!['sign', 'page'].includes(c)) bad.push(m); });
  if(open) bad.push('an {{if}} without its {{end}}');
  return [...new Set(bad)];
}
A.cdsEditM = d => { const t = tpl(d.id), ms = master(d.id);
  modal({title: 'Edit wording · ' + esc(t.name), size: 'xl', body: `<div class="callout" style="margin-bottom:12px">${ic('info', 15)}<span><b>##</b> starts a heading, <b>-</b> a bullet, <b>!!</b> a highlighted note, and <b>**text**</b> is bold. Keep anything inside <b>[[ ]]</b> and <b>{{ }}</b>: that is where the client’s details go. Documents that are already approved keep their old wording.</span></div>
    <textarea class="ta cd-src" id="cd-src" spellcheck="true">${esc(ms.body)}</textarea><div class="mt-12">${field('What did you change? *', '<input class="inp" id="cd-note" placeholder="e.g. Shortened the payment clause">')}</div>${t.legal && ms.legal ? `<div class="callout amber mt-12">${ic('scale', 15)}<span>Saving removes the lawyer’s review mark, because the new wording has not been checked.</span></div>` : ''}`,
    foot: `${ms.changed ? `<button class="btn" data-a="cdsResetM" data-id="${d.id}" style="margin-right:auto">Use the original wording</button>` : ''}<button class="btn ghost" data-a="closeTop">Cancel</button><button class="btn pri" data-a="cdsSaveM" data-id="${d.id}">Save as version ${ms.v + 1}</button>`}); };
function saveM(id, body, note){ const ms = master(id); setMaster(id, {body, v: ms.v + 1, legal: null, history: ms.history.concat({v: ms.v + 1, at: nowStamp(), by: DB.me, note})}); log(`Changed the master <b>${esc(tpl(id).name)}</b> to version ${ms.v + 1}`, null, 'cds-t-' + id, 'note'); closeAll(); commit('Master template saved'); }
A.cdsSaveM = d => { if(!boss()) return; const body = val('cd-src'), note = val('cd-note'); const bad = lint(d.id, body); if(!body) return toast('The wording is empty', 'err'); if(bad.length) return toast('Check these: ' + esc(bad.slice(0, 3).join(', ')), 'err'); if(body === master(d.id).body.trim()) return toast('Nothing was changed', 'info'); if(!note) return toast('Say what you changed', 'err'); saveM(d.id, body, note); };
A.cdsResetM = d => { if(boss()) saveM(d.id, tpl(d.id).body, 'Went back to the original wording'); };
A.cdsMOwner = (v, d) => { setMaster(d.id, {owner: v}); audit('Template owner changed', tpl(d.id).name); commit('Owner updated'); };
A.cdsPrintM = d => W.printHtml(docHtml(sample(d.id)), tpl(d.id).name + ' (master)');
A.cdsLegal = d => modal({title: 'Record a lawyer’s review', size: 'sm', body: `<div class="col gap-12">${field('Lawyer or firm *', '<input class="inp" id="cl-who">')}${field('Date reviewed', `<input class="inp" type="date" id="cl-date" value="${TODAY}">`)}</div>`, foot: `<button class="btn ghost" data-a="closeTop">Cancel</button><button class="btn pri" data-a="cdsLegalOk" data-id="${d.id}">Save</button>`});
A.cdsLegalOk = d => { if(!boss() || !requireFields([['cl-who', 'Lawyer or firm']])) return; const ms = master(d.id); setMaster(d.id, {legal: {who: val('cl-who'), date: val('cl-date') || TODAY, v: ms.v, by: DB.me}}); audit('Legal review recorded', tpl(d.id).name); closeTop(); commit('Legal review recorded'); };
A.cdsCompany = () => { setv('adm', 'company'); go('admin'); };
A.cdsFilter = d => { UI.f.cds = d.v; rerender(); };

/* ---------------- creating ---------------- */
function create(tid, clientId, projectId, services){
  const t = tpl(tid); const client = t.scope === 'company' ? null : clientId; const pid = t.scope === 'project' ? projectId || null : null;
  const x = ctx(client, pid); const n = Math.max(1000, ...docs().map(d => +String(d.id).replace(/\D/g, '') || 0)) + 1;
  const d = {id: 'DOC-' + n, tpl: tid, clientId: client, projectId: pid, quoteId: x.q.id || null, services: services || setup(client, pid).services, owner: DB.me, v: 1, status: 'Draft', values: {}, created: nowStamp(), createdBy: DB.me, updated: nowStamp(), versions: [], events: []};
  fill(d); ev(d, 'create', 'Created the document'); docs().push(d);
  log(`Created <b>${esc(t.name)}</b> (${d.id})`, client, 'cds-' + d.id, 'note'); closeAll(); save(); go('cds-' + d.id); renderShellCounts(); toast(d.id + ' created. Known details are already filled in.');
}
A.cdsStart = d => create(d.tpl, d.client, d.project || null);
A.cdsNew = d => {
  d = d || {}; closePop(); const ts = T.filter(t => canSee(t) && (!d.m || t.m === +d.m)); const t0 = d.tpl || ts[0].id;
  modal({title: 'New document', body: `<div class="col gap-12">${field('Template', `<select class="sel" id="cn-tpl" data-ch="cdsNT">${M.filter(m => ts.some(t => t.m === m.n)).map(m => `<optgroup label="0${m.n} ${esc(m.name)}">${opts(ts.filter(t => t.m === m.n).map(t => [t.id, t.name]), t0)}</optgroup>`).join('')}</select>`)}
    <div id="cn-who" class="col gap-12">${field('Client *', `<select class="sel" id="cn-client" data-ch="cdsNC">${clientOpts(d.client || '', 'Choose a client')}</select>`)}<div id="cn-pw">${field('Project', `<select class="sel" id="cn-proj" data-ch="cdsNP"></select>`)}</div></div>
    <div id="cn-sv">${field('What is the project?', `<div class="row wrap" style="gap:6px">${SV.map(([k, l]) => `<label class="cd-chk"><input type="checkbox" class="cn-s" value="${k}"><span>${l}</span></label>`).join('')}</div>`)}<div class="muted xs mt-8">The document shows only the parts for the services you choose.</div></div></div>`,
    foot: `<button class="btn ghost" data-a="closeTop">Cancel</button><button class="btn pri" data-a="cdsCreate">Create document</button>`});
  A.cdsNC(d.client || ''); if(d.project){ document.getElementById('cn-proj').value = d.project; A.cdsNP(); } A.cdsNT(t0); };
A.cdsNT = v => { const t = tpl(v), s = (id, on) => { const e = document.getElementById(id); if(e) e.style.display = on ? '' : 'none'; }; s('cn-who', t.scope !== 'company'); s('cn-pw', t.scope === 'project'); s('cn-sv', !!t.adapts); };
A.cdsNC = v => { const e = document.getElementById('cn-proj'), ps = projectsOf(v); e.innerHTML = opts(ps.map(p => [p.id, p.name]), ps.length === 1 ? ps[0].id : '', {blank: 'No project yet'}); A.cdsNP(); };
A.cdsNP = () => { const c = val('cn-client'); const s = c ? setup(c, val('cn-proj')).services : []; $$('.cn-s').forEach(x => x.checked = s.includes(x.value)); };
A.cdsCreate = () => { const tid = val('cn-tpl'), t = tpl(tid), cid = val('cn-client'), pid = t.scope === 'project' ? val('cn-proj') : null, sv = $$('.cn-s').filter(x => x.checked).map(x => x.value);
  if(t.scope !== 'company' && !cid) return toast('Choose a client', 'err'); if(t.adapts && !sv.length) return toast('Choose at least one service', 'err');
  if(t.adapts) editSetup(cid, pid, s => { s.services = sv; });
  const ex = findDoc(tid, cid, pid); const mk = () => create(tid, cid, pid, t.adapts ? sv : null);
  if(!ex) return mk();
  closeTop(); confirmBox({title: 'This document already exists', text: `${t.scope === 'company' ? 'There is already a' : 'This client already has a'} ${esc(t.name)}: <a href="#cds-${ex.id}"><b>${ex.id}</b></a> (${ex.status.toLowerCase()}). To change it, open it and start a new version.`, ok: 'Create another', onOk: mk}); };

/* =================================================================== ONE DOCUMENT */
function ctl(d, f){
  const v = d.values[f.k], at = `data-in="cdsF" data-id="${d.id}" data-k="${f.k}"`, id = 'f-' + f.k;
  if(f.t === 'select') return `<select class="sel" id="${id}" ${at}>${opts(f.o, v, {blank: 'Choose'})}</select>`;
  if(f.t === 'date') return `<input class="inp" type="date" id="${id}" value="${esc(v || '')}" ${at}>`;
  if(f.t === 'area' || f.t === 'list') return `<textarea class="ta cd-ta" id="${id}" ${at} ${f.t === 'list' ? 'placeholder="One per line"' : ''}>${esc(v || '')}</textarea>`;
  if(f.t === 'table'){ const rows = Array.isArray(v) && v.length ? v : [f.cols.map(() => '')];
    return `<div class="cd-ed" style="--cols:${(f.w || f.cols.map(() => 1)).map(x => `minmax(0,${x}fr)`).join(' ')}"><div class="cd-er cd-eh">${f.cols.map(c => `<span>${esc(c)}</span>`).join('')}<span></span></div>${rows.map((r, i) => `<div class="cd-er">${f.cols.map((c, j) => { const a = `${at} data-r="${i}" data-c="${j}" id="${id}-${i}-${j}" aria-label="${esc(c)}, row ${i + 1}"`; return f.sel && f.sel[j] ? `<select class="sel" ${a}>${opts(f.sel[j], r[j], {blank: 'Choose'})}</select>` : `<textarea class="ta cd-ta cd-cell" ${a}>${esc(r[j] || '')}</textarea>`; }).join('')}<button class="ib sm" data-a="cdsRow" data-id="${d.id}" data-k="${f.k}" data-del="${i}" aria-label="Remove row ${i + 1}">${ic('x', 13)}</button></div>`).join('')}<button class="btn ghost xs" data-a="cdsRow" data-id="${d.id}" data-k="${f.k}">${ic('plus', 12)}Add row</button></div>`; }
  return `<input class="inp" id="${id}" value="${esc(v || '')}" ${at}>`;
}
function missHtml(d){ const m = missing(d); if(!m.length) return `<div class="callout green">${ic('check-circle-2', 15)}<span>Everything required is filled in.</span></div>`;
  return `<div class="callout ${isForm(tpl(d.tpl)) ? '' : 'amber'}">${ic('list-todo', 15)}<span><b>Still needed:</b> ${m.slice(0, 7).map(esc).join('; ')}${m.length > 7 ? ` and ${m.length - 7} more` : ''}.</span></div>`; }
function docPage(d){
  const t = tpl(d.tpl), c = get.client(d.clientId), ed = editable(d), st = stepsOf(t), cur = st.indexOf(d.status), m = M[t.m - 1]; const inForce = (d.versions || []).slice().reverse().find(v => ['Signed', 'Completed'].includes(v.status) || (!t.sign && !isForm(t) && ['Issued', 'Approved'].includes(v.status)));
  const b = (a, l, i, cls = '') => `<button class="btn ${cls}" data-a="${a}" data-id="${d.id}">${ic(i, 14)}${l}</button>`; const act = [];
  if(d.status !== 'Void') act.push(b('cdsPrint', 'Print / PDF', 'printer'));
  if(isForm(t)){ if(d.status === 'Draft') act.push(b('cdsIssue', 'Send as email', 'mail')); if(['Draft', 'Issued'].includes(d.status) && !linkOpen(d) && !(d.online && d.online.done)) act.push(b('cdsOnline', 'Send online link', 'send')); if(d.status !== 'Completed' && d.status !== 'Void') act.push(b('cdsComplete', 'Mark as completed', 'check', 'pri')); }
  else {
    if(d.status === 'Draft') act.push(canApprove() ? b('cdsApprove', 'Approve', 'check', 'pri') : b('cdsSubmit', 'Send for approval', 'send', 'pri'));
    if(d.status === 'In review'){ act.push(b('cdsBack', 'Back to draft', 'undo-2')); if(canApprove()) act.push(b('cdsApprove', 'Approve', 'check', 'pri')); }
    if(d.status === 'Approved'){ act.push(b('cdsBack', 'Back to draft', 'undo-2')); if(!t.internal) act.push(b(t.scope === 'company' ? 'cdsPublish' : 'cdsIssue', t.scope === 'company' ? 'Mark as published' : t.sign ? 'Send as email' : 'Send to client', t.sign ? 'mail' : 'send', t.sign ? '' : 'pri')); if(t.sign) act.push(b('cdsOnline', 'Send to sign online', 'pen-line', 'pri')); }
    if(t.sign && d.status === 'Issued'){ if(weSign(d)) act.push(b('cdsOurs', 'Sign for BEMO', 'pen-line', 'pri')); else { if(!linkOpen(d)) act.push(b('cdsOnline', 'Send to sign online', 'send')); act.push(b('cdsSign', 'Record signature', 'pen-line', linkOpen(d) ? '' : 'pri')); } }
  }
  if(isDone(d) || d.status === 'Issued') act.push(b('cdsVersion', 'New version', 'copy-plus'));
  const form = ed ? `<div class="stack"><div id="cd-miss">${missHtml(d)}</div>${t.tip ? `<div class="callout">${ic('info', 15)}<span>${esc(t.tip)}</span></div>` : ''}${t.adapts ? card('Services', `<div class="row wrap" style="gap:6px">${SV.map(([k, l]) => `<label class="cd-chk"><input type="checkbox" data-ch="cdsDSvc" data-id="${d.id}" data-s="${k}" ${(d.services || []).includes(k) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`) : ''}
    ${groupsFor(d).map((g, i) => card(esc(g.g), `<div class="col gap-12">${g.f.map(f => `<div class="field"><label ${f.t === 'table' ? '' : `for="f-${f.k}"`}>${esc(f.l)}${f.req ? ' *' : ''}</label>${f.h ? `<div class="muted xs cd-h">${esc(f.h)}</div>` : ''}${ctl(d, f)}</div>`).join('')}</div>`, i ? {} : {act: `<button class="btn ghost xs" data-a="cdsRefill" data-id="${d.id}" data-tip="Fills empty fields from the client, project and earlier documents">${ic('refresh-cw', 12)}Fill from records</button>`})).join('')}${info(d, t)}</div>` : `<div class="stack">${d.status === 'Void' ? `<div class="callout red">${ic('ban', 15)}<span>This document is void. ${esc(d.voidWhy || '')}</span></div>` : `<div class="callout">${ic('lock', 15)}<span>${d.status === 'In review' ? 'Locked while it is being reviewed.' : 'The wording is locked. ' + (d.status === 'Approved' ? 'Move it back to draft to change it.' : 'Start a new version to change it.')}</span></div>`}${d.signed && d.signed.link ? `<a class="btn" href="${esc(d.signed.link)}" target="_blank" rel="noopener">${ic('external-link', 14)}Open the signed copy</a>` : ''}${info(d, t)}</div>`;
  const html = `<div class="page full"><div class="dh"><div class="dh-l">${icn(t.icon, 'lg')}<div style="min-width:0"><h1>${esc(t.name)}</h1><div class="meta"><span class="mono">${d.id}</span>${c ? `<a href="#client-${c.id}">${esc(c.name)}</a>` : '<span>Whole company</span>'}<span>Version ${d.v}</span>${sBadge(d.status)}</div></div></div><div class="ph-act">${act.join('')}</div></div>
    ${d.status === 'Void' ? '' : `<div class="stepper" style="margin-bottom:16px">${st.map((s, i) => `<div class="step ${i < cur || (i === cur && i === st.length - 1) ? 'done' : i === cur ? 'cur' : ''}"><div class="n">${i < cur || (i === cur && i === st.length - 1) ? '✓ ' : ''}${i + 1}</div><div class="t">${s}</div></div>`).join('')}</div>`}
    ${inForce && !isDone(d) ? `<div class="callout green" style="margin-bottom:14px">${ic('shield-check', 15)}<span class="grow">Version ${inForce.v} stays in force until this version is ${endOf(t).toLowerCase()}.</span><button class="btn sm" data-a="cdsOld" data-id="${d.id}" data-v="${inForce.v}">View version ${inForce.v}</button></div>` : ''}
    ${nextStep(d)}<div class="cd-work ${ed ? '' : 'locked'}">${form}<div class="cd-prev" id="cd-prev">${docHtml(d)}</div></div></div>`;
  return {html, crumbs: [['Client Documentation', 'cds'], c ? [c.name, 'cds-c-' + c.id] : [m.name, 'cds-' + m.id], [t.name]], title: t.name};
}
function info(d, t){
  const ps = projectsOf(d.clientId);
  return onlineCard(d) + card('Details', `<dl class="kv" style="grid-template-columns:100px 1fr"><dt>Owner</dt><dd><select class="sel sm" data-ch="cdsOwner" data-id="${d.id}" aria-label="Owner">${userOpts(d.owner)}</select></dd>${t.scope === 'project' ? `<dt>Project</dt><dd>${['Signed', 'Completed', 'Void'].includes(d.status) ? esc((get.project(d.projectId) || {name: 'Not linked'}).name) : `<select class="sel sm" data-ch="cdsProj" data-id="${d.id}" aria-label="Project">${opts(ps.map(p => [p.id, p.name]), d.projectId || '', {blank: 'Not linked yet'})}</select>`}</dd>` : ''}<dt>Created</dt><dd>${esc(uname(d.createdBy))}, ${fmtDT(d.created)}</dd>${d.approved ? `<dt>Approved</dt><dd>${esc(uname(d.approved.by))}, ${fmtDT(d.approved.at)}</dd>` : ''}${d.issued ? `<dt>Issued</dt><dd>${fmtD(d.issued.date)}${d.issued.to ? ' to ' + esc(d.issued.to) : ''}</dd>` : ''}${d.signed ? `<dt>Signed</dt><dd>${esc(d.signed.name)}, ${fmtD(d.signed.date)}</dd>` : ''}</dl>
    <div class="row mt-12" style="gap:6px">${d.status === 'Draft' && d.v === 1 ? `<button class="btn ghost xs" data-a="cdsDel" data-id="${d.id}">${ic('trash-2', 12)}Delete draft</button>` : d.status !== 'Void' ? `<button class="btn ghost xs" data-a="cdsVoid" data-id="${d.id}">${ic('ban', 12)}Make void</button>` : ''}</div>`) +
    ((d.versions || []).length ? card('Earlier versions', `<div class="list">${d.versions.slice().reverse().map(v => `<div class="li" data-a="cdsOld" data-id="${d.id}" data-v="${v.v}"><div class="grow"><div class="t">Version ${v.v}</div><div class="s">${v.signed ? `Signed by ${esc(v.signed.name)}, ${fmtD(v.signed.date)}` : v.approved ? 'Approved ' + fmtDT(v.approved.at) : ''}</div></div>${sBadge(v.status)}</div>`).join('')}</div>`, {flush: true}) : '') +
    card('History', `<div class="list">${(d.events || []).slice().reverse().slice(0, 30).map(e => `<div class="li">${e.by === 'client' ? icn('user-check') : av(e.by, 'sm')}<div class="grow"><div class="t" style="white-space:normal">${esc(e.what)}</div><div class="s">${e.by === 'client' ? 'Client, online' : esc(uname(e.by))} · ${fmtDT(e.at)} · v${e.v}</div></div></div>`).join('')}</div>`, {flush: true});
}
const repaint = debounce(id => { const d = getDoc(id), p = document.getElementById('cd-prev'), m = document.getElementById('cd-miss'); if(!d || ROUTE.id !== id) return; if(p) p.innerHTML = docHtml(d); if(m) m.innerHTML = missHtml(d); }, 220);
const touch = d => { d.updated = nowStamp(); ev(d, 'edit', 'Edited the details'); };
A.cdsF = (v, x) => { const d = getDoc(x.id); if(!d || !editable(d)) return; const f = fieldsOf(tpl(d.tpl)).find(f => f.k === x.k);
  if(f.t === 'table'){ let r = d.values[f.k]; if(!Array.isArray(r) || !r.length) r = d.values[f.k] = [f.cols.map(() => '')]; (r[+x.r] = r[+x.r] || f.cols.map(() => ''))[+x.c] = v; } else d.values[f.k] = v;
  if(f.flag && (v === 'Yes' || v === 'No')) editSetup(d.clientId, d.projectId, s => { s.flags[f.flag] = v === 'Yes'; });
  touch(d); save(); repaint(d.id); };
A.cdsRow = x => { const d = getDoc(x.id); if(!d || !editable(d)) return; const f = fieldsOf(tpl(d.tpl)).find(f => f.k === x.k); const r = d.values[f.k] = Array.isArray(d.values[f.k]) && d.values[f.k].length ? d.values[f.k] : [f.cols.map(() => '')]; if(x.del !== undefined) r.splice(+x.del, 1); else r.push(f.cols.map(() => '')); touch(d); save(); rerender(); if(x.del === undefined){ const e = document.getElementById(`f-${f.k}-${r.length - 1}-0`); if(e) e.focus(); } };
A.cdsDSvc = (on, x) => { const d = getDoc(x.id); if(!editable(d)) return; d.services = SV.map(s => s[0]).filter(s => s === x.s ? on : (d.services || []).includes(s)); editSetup(d.clientId, d.projectId, s => { s.services = d.services.slice(); }); fill(d, true); touch(d); commit(); };
A.cdsRefill = x => { const d = getDoc(x.id); const n = fill(d, true); if(n) touch(d); commit(n ? `${n} field${n === 1 ? '' : 's'} filled in` : 'Nothing new found in the records', n ? 'ok' : 'info'); };
A.cdsOwner = (v, x) => { const d = getDoc(x.id); d.owner = v; ev(d, 'owner', 'Owner changed to ' + uname(v)); commit('Owner updated'); };
A.cdsProj = (v, x) => { const d = getDoc(x.id); d.projectId = v || null; ev(d, 'link', v ? 'Linked to ' + get.project(v).name : 'Project link removed'); commit('Project updated'); };
A.cdsPrint = x => { const d = getDoc(x.id); W.printHtml(docHtml(d), [d.id, 'v' + d.v, tpl(d.tpl).name, (get.client(d.clientId) || {}).name].filter(Boolean).join(' ')); };
function complete(d){ const m = missing(d); if(m.length) toast(`Fill in first: ${esc(m.slice(0, 3).join('; '))}${m.length > 3 ? ` and ${m.length - 3} more` : ''}`, 'err'); return !m.length; }
A.cdsSubmit = x => { const d = getDoc(x.id); if(d.status !== 'Draft' || !complete(d)) return; step(d, 'In review', 'Sent for approval'); d.updated = nowStamp(); DB.users.filter(u => ['Owner', 'Admin'].includes(u.sysRole) && u.id !== DB.me).forEach(u => notify('review', `${tpl(d.tpl).name} (${d.id}) needs your approval`, 'cds-' + d.id, u.id)); commit('Sent for approval'); };
A.cdsApprove = x => { const d = getDoc(x.id); if(!canApprove()) return toast('Only an owner or admin can approve documents', 'err'); if(!['Draft', 'In review'].includes(d.status) || !complete(d)) return; freeze(d); d.approved = {by: DB.me, at: nowStamp()}; d.updated = nowStamp(); step(d, 'Approved', 'Approved'); if(d.owner !== DB.me) notify('review', `${tpl(d.tpl).name} (${d.id}) was approved`, 'cds-' + d.id, d.owner); commit('Approved. The wording is now locked.'); };
A.cdsBack = x => { const d = getDoc(x.id); if(!['In review', 'Approved'].includes(d.status)) return; d.frozen = null; d.approved = null; d.updated = nowStamp(); step(d, 'Draft', 'Moved back to draft', 'back'); commit('Back to draft'); };
A.cdsPublish = x => { const d = getDoc(x.id); legalCheck(d, () => { d.issued = {date: TODAY, by: DB.me, to: ''}; d.updated = nowStamp(); step(d, 'Issued', 'Published'); commit('Marked as published'); }); };
function legalCheck(d, next){ const t = tpl(d.tpl); if(!t.legal || master(t.id).legal) return next(); confirmBox({title: 'Not yet reviewed by a lawyer', text: `No lawyer’s review is recorded for the <b>${esc(t.name)}</b> template. You can still continue, but the review should come first.`, ok: 'Continue anyway', onOk: next}); }
A.cdsIssue = x => { const d = getDoc(x.id), t = tpl(d.tpl), c = get.client(d.clientId); if(!c) return;
  legalCheck(d, () => { const name = String(c.contact || '').replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').split(' ')[0] || 'there';
    const ask = t.sign ? 'Please read it, sign it and send it back to us.' : isForm(t) ? 'Please send us your answers. Short answers are fine, and we can also complete it together on a call.' : t.id === 'welcome' ? 'It explains how we work and what happens next.' : 'Please keep it for your records.';
    W.sendModal({title: 'Send ' + esc(t.name), clientId: c.id, projectId: d.projectId, to: c.email, subject: `${t.name} (${d.id}) from ${companyName()}`, text: `Dear ${name},\n\nHere is your ${t.name}. ${ask}\n\nKind regards`, details: docText(d), html: () => docEmail(d), docName: 'document', attach: true, allowRecord: true, print: () => A.cdsPrint({id: d.id}),
      done: (how, to) => { d.issued = {date: TODAY, by: DB.me, to, how}; d.updated = nowStamp(); c.lastContact = TODAY; step(d, 'Issued', `Issued (${how}) to ${to}`, 'issued'); commit('Recorded as issued'); }}); }); };
A.cdsComplete = x => { const d = getDoc(x.id); if(!complete(d)) return; dropLink(d); freeze(d); d.updated = nowStamp(); step(d, 'Completed', 'Completed'); commit('Completed and locked'); if(d.tpl === 'intake') applyIntake(d); };
/* one central client record: the intake answers update it, after a look at what changes */
const MAP = [['contact', 'contact', 'Main contact'], ['role', 'title', 'Job title'], ['email', 'email', 'Email'], ['phone', 'phone', 'Phone'], ['whatsapp', 'whatsapp', 'WhatsApp'], ['website', 'website', 'Website'], ['industry', 'industry', 'Industry'], ['size', 'size', 'Employees']];
const BMAP = [['regName', 'regName', 'Registered name'], ['regNo', 'regNo', 'Registration number'], ['vatNo', 'vatNo', 'VAT or tax number'], ['address', 'address', 'Address'], ['billEmail', 'email', 'Invoice email'], ['billContact', 'contact', 'Accounts contact']];
function intakeChanges(d){ const c = get.client(d.clientId) || {}, V = d.values, b = c.billing || {};
  return MAP.filter(([f, k]) => !blank(V[f]) && V[f] !== c[k]).map(([f, k, l]) => [l, c[k], V[f]]).concat(BMAP.filter(([f, k]) => !blank(V[f]) && V[f] !== b[k]).map(([f, k, l]) => [l, b[k], V[f]])); }
function applyIntake(d){ const c = get.client(d.clientId), V = d.values, b = c.billing || {}, ch = intakeChanges(d);
  if(!ch.length) return;
  confirmBox({title: 'Update the client record?', text: `These answers are new:<br><br>${ch.map(([l, o, n]) => `<b>${l}:</b> ${esc(n)}${o && o !== '—' ? ` <span class="muted">(was ${esc(o)})</span>` : ''}`).join('<br>')}`, ok: 'Update record', onOk: () => { MAP.forEach(([f, k]) => { if(!blank(V[f])) c[k] = V[f]; }); c.billing = Object.assign({}, b); BMAP.forEach(([f, k]) => { if(!blank(V[f])) c.billing[k] = V[f]; }); log('Updated the client record from the intake form', c.id, 'client-' + c.id, 'note'); commit('Client record updated'); }}); }
A.cdsSign = x => { if(weSign(getDoc(x.id))) return A.cdsOurs(x); const d = getDoc(x.id), t = tpl(d.tpl), c = get.client(d.clientId);
  modal({title: 'Record signature', body: `${t.tip && t.id === 'agreement' ? `<div class="callout" style="margin-bottom:12px">${ic('info', 15)}<span>${esc(t.tip)}</span></div>` : ''}<div class="form-grid">${field('Signed by, for the client *', `<input class="inp" id="sg-name" value="${esc(d.values.cSign || c.contact || '')}">`)}${field('Job title', `<input class="inp" id="sg-title" value="${esc(c.title || '')}">`)}${field('Date signed *', `<input class="inp" type="date" id="sg-date" value="${TODAY}" max="${TODAY}">`)}${field('How', `<select class="sel" id="sg-how">${opts(['Signed by hand', 'E-signature service'].concat(t.legal ? [] : ['Accepted by email']), '')}</select>`)}${t.sign === 'both' ? field('Signed by, for BEMO *', `<input class="inp" id="sg-ours" value="${esc(ownerUser().name || '')}">`, 'span2') : ''}${field('Link to the signed copy', `<input class="inp" id="sg-link" placeholder="https://drive.google.com/…">`, 'span2')}</div><p class="muted xs mt-12">Keep the signed file in your shared drive and paste its link here, so the whole team can open it.</p>`,
    foot: `<button class="btn ghost" data-a="closeTop">Cancel</button><button class="btn pri" data-a="cdsSignOk" data-id="${d.id}">Save signature</button>`}); };
function registerAccess(d){ if(d.tpl === 'access') (d.values.systems || []).filter(r => r[0]).forEach(r => { if(!list('cdsAccess').some(a => a.clientId === d.clientId && !a.revoked && a.system === r[0] && a.account === r[1])) DB.cdsAccess.push({id: nextId('ACC-', DB.cdsAccess), clientId: d.clientId, projectId: d.projectId, system: r[0], account: r[1] || '', level: r[2] || '', people: String(d.values.team || '').split('\n').filter(Boolean).join(', '), granted: d.values.from || d.signed.date, until: d.values.to || null, revoked: null, docId: d.id, by: DB.me}); }); }
A.cdsSignOk = x => { const d = getDoc(x.id), t = tpl(d.tpl); if(!requireFields([['sg-name', 'Who signed'], ['sg-date', 'Date signed']].concat(t.sign === 'both' ? [['sg-ours', 'Who signed for BEMO']] : []))) return; const link = val('sg-link'); if(link && !/^https?:\/\//i.test(link)) return toast('The link must start with https://', 'err');
  d.signed = {name: val('sg-name'), title: val('sg-title'), date: val('sg-date'), how: val('sg-how'), ours: val('sg-ours') || '', link, by: DB.me, at: nowStamp()}; d.updated = nowStamp(); step(d, 'Signed', 'Signed by ' + d.signed.name);
  registerAccess(d); dropLink(d);
  closeTop(); commit('Signature recorded');
  const q = get.quote(d.quoteId), p = get.project(d.projectId);
  if(d.tpl === 'proposal' && q && ['Sent', 'Viewed', 'Approved'].includes(q.status) && A.acceptQuote) A.acceptQuote({id: q.id});
  if(d.tpl === 'acceptance' && p && p.status !== 'Completed') confirmBox({title: 'Mark the project as completed?', text: `The client has accepted <b>${esc(p.name)}</b>.`, ok: 'Mark as completed', onOk: () => A.projStatus('Completed', {id: p.id})}); };
A.cdsVersion = x => { const d = getDoc(x.id); confirmBox({title: `Start version ${d.v + 1}?`, text: `Version ${d.v} is kept exactly as it is in the history. The new version starts as a draft with the same details.`, ok: 'Start new version', onOk: () => { dropLink(d);
  d.versions = (d.versions || []).concat(copy({v: d.v, status: d.status, values: d.values, services: d.services, frozen: d.frozen || {blocks: build(d), date: TODAY, client: vars(d).client}, approved: d.approved || null, issued: d.issued || null, signed: d.signed || null}));
  d.v++; d.online = null; d.frozen = d.approved = d.issued = d.signed = null; d.updated = nowStamp(); step(d, 'Draft', `Started version ${d.v}`, 'version'); commit(`Version ${d.v} started`); }}); };
A.cdsOld = x => { const d = getDoc(x.id), v = d.versions.find(v => v.v === +x.v); const o = Object.assign({}, d, v); modal({title: `${esc(tpl(d.tpl).name)} · version ${v.v}`, badge: sBadge(v.status), size: 'xl', body: docHtml(o), foot: `${v.signed && v.signed.link ? `<a class="btn" style="margin-right:auto" href="${esc(v.signed.link)}" target="_blank" rel="noopener">Open the signed copy</a>` : ''}<button class="btn" data-a="cdsPrintOld" data-id="${d.id}" data-v="${v.v}">${ic('printer', 14)}Print / PDF</button><button class="btn pri" data-a="closeTop">Close</button>`}); };
A.cdsPrintOld = x => { const d = getDoc(x.id), v = d.versions.find(v => v.v === +x.v); W.printHtml(docHtml(Object.assign({}, d, v)), `${d.id} v${v.v} ${tpl(d.tpl).name}`); };
A.cdsDel = x => { const d = getDoc(x.id); if(d.createdBy !== DB.me && !(W.can && W.can('delete_data'))) return toast('Only the person who made this draft, or the owner, can delete it', 'err'); confirmBox({title: 'Delete this draft?', text: 'It has not been approved or sent. This cannot be undone.', ok: 'Delete draft', danger: true, onOk: () => { DB.cdsDocs = docs().filter(y => y.id !== d.id); log(`Deleted the draft ${esc(tpl(d.tpl).name)} (${d.id})`, d.clientId, null, 'note'); save(); go(d.clientId ? 'cds-c-' + d.clientId : 'cds'); toast('Draft deleted'); }}); };
A.cdsVoid = x => modal({title: 'Make this document void', size: 'sm', body: `<p class="sub small" style="margin:0 0 12px">It stays in the record, marked as void, and no longer counts for this client.</p>${field('Reason *', '<input class="inp" id="vd-why">')}`, foot: `<button class="btn ghost" data-a="closeTop">Cancel</button><button class="btn danger" data-a="cdsVoidOk" data-id="${x.id}">Make void</button>`});
A.cdsVoidOk = x => { if(!requireFields([['vd-why', 'Reason']])) return; const d = getDoc(x.id); if(['Signed', 'Completed'].includes(d.status) && !canApprove()) return toast('Only an owner or admin can void a signed document', 'err'); dropLink(d); if(!d.frozen) freeze(d); d.voidWhy = val('vd-why'); d.updated = nowStamp(); step(d, 'Void', 'Made void: ' + d.voidWhy); closeTop(); commit('Document is void'); };

/* =================================================================== ONLINE: clients answer and sign through a private link
   The database side is supabase/7-online-documents.sql; the client's page is sign.html on the website.
   Results arrive as rows in DB.cdsOnline and takeIn() puts them into the document once. */
const canOnline = t => isForm(t) || !!t.sign;
const linkOpen = d => !!(d.online && !d.online.done && !d.online.off && d.online.v === d.v && d.status === 'Issued');
const weSign = d => tpl(d.tpl).sign === 'both' && d.status === 'Issued' && !!(d.signed && d.signed.online);   // the client has signed, BEMO has not
const local = iso => { const x = new Date(iso); return isNaN(x) ? nowStamp() : new Date(x - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
async function online(fn, args){
  if(!W.cloudRpc) throw new Error('Online links only work in the live CRM, after you sign in.');
  const {data, error} = await W.cloudRpc(fn, args);
  if(error) throw new Error(/PGRST202|could not find the function/i.test((error.code || '') + ' ' + error.message) ? 'One setup step is missing: run 7-online-documents.sql in Supabase.' : error.message);
  if(data && data.ok === false) throw new Error(data.error);
  return data;
}
/* the document's own styles travel with it, so it looks the same to the client now and later */
function docCss(){ const keep = /\.(doc|bdoc|cdoc|bd-[\w-]+|cd-(body|sub|n|note|gap|t|form|q|l|a|empty|tall|signs?|line|sigline|rec|break|sig))\b/; const out = [];
  const walk = (rules, wrap) => Array.from(rules).forEach(r => { if(r.selectorText){ if(keep.test(r.selectorText) && !/^\.logo/.test(r.selectorText)) out.push(wrap ? wrap + '{' + r.cssText + '}' : r.cssText); } else if(r.cssRules && r.media) walk(r.cssRules, '@media ' + r.media.mediaText); });
  Array.from(document.styleSheets).forEach(s => { let r; try { r = s.cssRules; } catch(e){ return; } walk(r); }); return out.join('\n'); }
function onlinePayload(d){ const t = tpl(d.tpl), c = get.client(d.clientId) || {};
  const p = {client: vars(d).client.replace(/\u0001/g, ''), company: companyName(), signer: d.values.cSign || (c.contact !== '—' && c.contact) || '', signerTitle: c.title && c.title !== '—' ? c.title : ''};
  if(isForm(t)) p.groups = groupsFor(d).map(g => ({g: g.g, f: g.f.filter(f => f.t !== 'table').map(f => ({k: f.k, l: f.l, t: f.t || 'text', o: f.o, h: f.h}))}));
  else { p.html = docHtml(Object.assign({}, d, {status: 'Issued', signed: null})); p.css = docCss(); }
  return p; }
A.cdsOnline = x => { const d = getDoc(x.id), t = tpl(d.tpl), c = get.client(d.clientId); if(!c || !canOnline(t) || !['Issued', isForm(t) ? 'Draft' : 'Approved'].includes(d.status)) return;
  legalCheck(d, () => { const name = String(c.contact || '').replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s+/i, '').replace('—', '').split(' ')[0] || 'there', bye = `Kind regards\n${(me() || {}).name || ''}\n${companyName()}`;
    const msg = isForm(t) ? `Dear ${name},\n\nPlease answer the questions in our ${t.name}. Short answers are fine, and your answers save as you go.\n\n${bye}` : `Dear ${name},\n\nYour ${t.name} is ready. Please read it and sign it online. It takes a few minutes, and you do not need an account.\n\n${bye}`;
    modal({title: isForm(t) ? 'Let the client answer online' : 'Let the client sign online', size: 'lg', body: `${linkOpen(d) ? `<div class="callout amber" style="margin-bottom:12px">${ic('info', 15)}<span>There is already a link for this document. It stops working when you make a new one.</span></div>` : ''}<div class="form-grid">${field('Client’s name', `<input class="inp" id="on-name" value="${esc(c.contact && c.contact !== '—' ? c.contact : '')}">`)}${field('Client’s email *', `<input class="inp" id="on-to" type="email" value="${esc(c.email && c.email !== '—' ? c.email : '')}">`)}${field('Subject *', `<input class="inp" id="on-subj" value="${esc(`${t.name} from ${companyName()}`)}">`)}${field('Link works for', `<select class="sel" id="on-days">${opts([['7', '7 days'], ['14', '14 days'], ['30', '30 days']], '14')}</select>`)}${field('Message', `<textarea class="ta" id="on-msg" style="min-height:190px;font-family:inherit">${esc(msg)}</textarea>`, 'span2')}</div><div class="callout mt-12">${ic(isForm(t) ? 'list-checks' : 'shield-check', 15)}<span>${isForm(t) ? 'The email has a button to their private page. Their answers come straight into this document.' : 'The email has a button to their private page. Before signing, they enter a code sent to this email address, so check that it is right.'}</span></div>`,
      foot: `<button class="btn ghost" data-a="closeTop">Cancel</button><button class="btn" data-a="cdsOnlineGo" data-id="${d.id}" data-tip="Nothing is emailed. Send the link yourself, for example on WhatsApp.">${ic('link', 14)}Only make the link</button><button class="btn pri" data-a="cdsOnlineGo" data-id="${d.id}" data-mail="1">${ic('send', 14)}Email it now</button>`}); }); };
A.cdsOnlineGo = async (x, el) => { const d = getDoc(x.id), t = tpl(d.tpl), c = get.client(d.clientId); const to = val('on-to'), label = el.innerHTML;
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return toast('Enter a valid email address', 'err'); if(x.mail && (!val('on-subj') || !val('on-msg'))) return toast('Add a subject and a message', 'err');
  const answers = {}; if(isForm(t)) groupsFor(d).forEach(g => g.f.forEach(f => { if(typeof d.values[f.k] === 'string' && d.values[f.k]) answers[f.k] = d.values[f.k]; }));
  const msg = val('on-msg'), subject = val('on-subj'); el.disabled = true; el.textContent = 'One moment…';
  try {
    const r = await online('cds_online_create', {p: {doc: d.id, v: d.v, client: c.id, kind: isForm(t) ? 'form' : 'sign', both: t.sign === 'both', title: t.name, email: to, name: val('on-name'), days: val('on-days'), subject, message: x.mail ? msg : '', payload: onlinePayload(d), answers}});
    const sent = r.email === 'sent'; d.online = {id: r.id, url: r.url, v: d.v, to, at: nowStamp(), by: DB.me, expires: r.expires, sent}; d.issued = {date: TODAY, by: DB.me, to, how: sent ? 'online link, emailed' : 'online link'}; d.updated = nowStamp(); c.lastContact = TODAY;
    step(d, 'Issued', sent ? `Online link emailed to ${to}` : `Online link made for ${to}`, 'issued');
    if(sent) DB.conversations.unshift({id: nextId('CV-', DB.conversations), clientId: c.id, channel: 'email', subject, participants: [c.contact, me().name], assigned: DB.me, projectId: d.projectId || null, followUp: 'Awaiting client', messages: [{from: me().name, at: nowStamp(), body: msg + `\n\n[Private link to ${t.name} (${d.id})]`, attachments: [], to}]});
    closeTop(); commit(x.mail && !sent ? 'The link is ready, but the email did not go out. Copy the link and send it yourself.' : sent ? 'Emailed to the client' : 'Link ready to copy', x.mail && !sent ? 'err' : 'ok');
  } catch(e){ el.disabled = false; el.innerHTML = label; toast(esc(e.message), 'err'); } };
A.cdsOnlineCopy = async x => { const d = getDoc(x.id); try { await navigator.clipboard.writeText(d.online.url); toast('Link copied. Only send it to the client.'); } catch(e){ modal({title: 'Copy this link', size: 'sm', body: `<textarea class="ta" readonly style="min-height:90px">${esc(d.online.url)}</textarea>`, foot: '<button class="btn pri" data-a="closeTop">Done</button>'}); } };
function dropLink(d){ if(!d.online || d.online.done || d.online.off) return; d.online.off = true; if(W.cloudRpc) online('cds_online_cancel', {p_doc: d.id}).catch(e => toast('The online link could not be switched off: ' + esc(e.message), 'err')); }
A.cdsOnlineOff = x => { const d = getDoc(x.id); confirmBox({title: 'Switch off this link?', text: 'The client will no longer be able to open it. You can make a new one at any time.', ok: 'Switch off', onOk: async () => { try { await online('cds_online_cancel', {p_doc: d.id}); d.online.off = true; d.updated = nowStamp(); ev(d, 'link', 'Online link switched off'); commit('Link switched off'); } catch(e){ toast(esc(e.message), 'err'); } }}); };
function onlineCard(d){ const o = d.online; if(!linkOpen(d)) return '';
  if(W.cloudRpc) setTimeout(async () => { try { const s = await online('cds_online_status', {p_doc: d.id}); const el = document.getElementById('cd-on'); if(!el || !s || ROUTE.id !== d.id) return; el.textContent = s.status === 'expired' ? 'This link has expired. Make a new one.' : s.status === 'done' ? 'Finished. It will show here in a moment.' : s.opened ? `Opened ${fmtDT(local(s.opened))}${isForm(tpl(d.tpl)) && s.answered ? `, ${s.answered} answers so far` : ''}` : 'Not opened yet'; } catch(e){} }, 60);
  return card('Online link', `<div class="strong" id="cd-on">Waiting for the client</div><div class="muted xs mt-4" style="overflow-wrap:anywhere">${o.sent ? 'Emailed to' : 'Made for'} ${esc(o.to)}, works until ${fmtD(local(o.expires).slice(0, 10))}</div><div class="row wrap mt-12" style="gap:6px"><button class="btn sm" data-a="cdsOnlineCopy" data-id="${d.id}">${ic('copy', 12)}Copy link</button><button class="btn sm" data-a="cdsOnline" data-id="${d.id}">${ic('refresh-cw', 12)}New link</button><button class="btn ghost sm" data-a="cdsOnlineOff" data-id="${d.id}">Switch off</button></div>`); }

/* results coming in: one open browser does this, once per result */
function takeIn(){
  if(!DB || !DB.users || !DB.users.length || (W.engineAllowed && !W.engineAllowed())) return; const rows = list('cdsOnline').filter(r => !r.applied); if(!rows.length) return;
  rows.forEach(r => { r.applied = true; const d = getDoc(r.doc), s = r.result || {}; if(!d || !tpl(d.tpl)) return;
    const t = tpl(d.tpl), at = local(s.at), note = what => { (d.events = d.events || []).push({at, by: 'client', type: 'online', what, v: r.v}); };
    if(d.v !== r.v || d.status !== 'Issued' || (d.online && d.online.id !== r.link)){ note(`${s.name} used an older link for version ${r.v}. Nothing was changed.`); notify('review', `${t.name} (${d.id}): ${s.name} used an older link. Please check it.`, 'cds-' + d.id); return; }
    d.online = Object.assign({}, d.online, {id: r.link, done: at}); d.updated = nowStamp(); const c = get.client(d.clientId); if(c) c.lastContact = at.slice(0, 10);
    const sig = {name: s.name, title: s.title || '', date: at.slice(0, 10), how: 'Signed online', ours: '', link: '', by: 'client', at, online: {path: s.path || '', email: s.email, ip: s.ip || '', hash: s.hash, verified: !!s.verified}};
    if(r.kind === 'form'){
      fieldsOf(t).forEach(f => { const v = (r.answers || {})[f.k]; if(typeof v !== 'string' || !v.trim() || v === d.values[f.k]) return; d.values[f.k] = v; if(f.flag && (v === 'Yes' || v === 'No')) editSetup(d.clientId, d.projectId, q => { q.flags[f.flag] = v === 'Yes'; }); });
      note(`${s.name} answered online`);
      if(!missing(d).length){ if(/\{\{sign/.test(d.body || master(t.id).body)) d.signed = sig; freeze(d); d.status = 'Completed'; note('Completed'); }
    } else { d.signed = sig; note(`${s.name} signed online`); if(t.sign !== 'both'){ d.status = 'Signed'; registerAccess(d); } }
    log(`${esc(s.name)} ${r.kind === 'form' ? 'answered' : 'signed'} online: <b>${esc(t.name)}</b> (${d.id} v${d.v})`, d.clientId, 'cds-' + d.id, 'note', 'sys');
  });
  save(); const typing = document.activeElement && document.activeElement.matches && document.activeElement.matches('input,textarea,select');
  if(!(W.STACK && W.STACK.length) && !typing) rerender(); if(W.renderShellCounts) W.renderShellCounts();
}
setInterval(() => { try { takeIn(); } catch(e){ console.warn('Online documents', e); } }, 4000);

/* what is left to do after the client has finished */
function nextStep(d){ const p = get.project(d.projectId), q = get.quote(d.quoteId); const box = (t, a, l) => `<div class="callout cyan" style="margin-bottom:14px">${ic('arrow-right-circle', 15)}<span class="grow">${t}</span><button class="btn sm pri" ${a}>${l}</button></div>`;
  if(weSign(d)) return box(`<b>${esc(d.signed.name)} has signed.</b> It is complete once BEMO signs too.`, `data-a="cdsOurs" data-id="${d.id}"`, 'Sign for BEMO');
  if(d.status === 'Issued' && isForm(tpl(d.tpl)) && d.online && d.online.done) return `<div class="callout cyan" style="margin-bottom:14px">${ic('inbox', 15)}<span>The client has sent their answers. Fill in what is missing with them, then mark it as completed.</span></div>`;
  if(d.tpl === 'intake' && d.status === 'Completed' && intakeChanges(d).length) return box('Some of these answers are not in the client record yet.', `data-a="cdsIntake" data-id="${d.id}"`, 'Update client record');
  if(d.tpl === 'proposal' && d.status === 'Signed' && q && ['Sent', 'Viewed', 'Approved'].includes(q.status)) return box(`The client accepted this proposal. Quote ${q.id} is still open.`, `data-a="acceptQuote" data-id="${q.id}"`, 'Record acceptance');
  if(d.tpl === 'acceptance' && d.status === 'Signed' && p && p.status !== 'Completed') return box(`The client accepted <b>${esc(p.name)}</b>.`, `data-a="cdsProjDone" data-id="${p.id}"`, 'Mark project as completed');
  return ''; }
A.cdsIntake = x => applyIntake(getDoc(x.id));
A.cdsProjDone = x => A.projStatus('Completed', {id: x.id});

/* BEMO's signature */
let PAD = null;
A.cdsOurs = x => { const d = getDoc(x.id), t = tpl(d.tpl), u = (boss() && me()) || ownerUser(); if(!canApprove()) return toast('Only an owner or admin can sign for BEMO', 'err');
  modal({title: 'Sign for ' + esc(companyName()), body: `${t.id === 'agreement' && t.tip ? `<div class="callout" style="margin-bottom:12px">${ic('info', 15)}<span>${esc(t.tip)}</span></div>` : ''}<p class="sub" style="margin:0 0 12px">${esc(d.signed.name)} signed the ${esc(t.name)} on ${fmtDT(d.signed.at)}.</p><div class="form-grid">${field('Your name *', `<input class="inp" id="os-name" value="${esc(u.name || '')}">`)}${field('Job title', `<input class="inp" id="os-title" value="${esc(u.title || u.role || '')}">`)}</div><div class="field mt-12"><label>Signature</label><div style="position:relative;border:1px solid var(--line);border-radius:10px;background:#fff;height:150px"><canvas id="os-cv" style="width:100%;height:100%;touch-action:none;cursor:crosshair;display:block" aria-label="Draw your signature"></canvas><button class="btn xs" style="position:absolute;right:8px;top:8px" data-a="cdsPadClear">Clear</button></div><div class="muted xs mt-4">Draw it here, or leave the box empty to sign with your typed name.</div></div><label class="row mt-12" style="gap:8px;cursor:pointer"><input type="checkbox" id="os-ok"><span>I have read this document and may sign it for ${esc(companyName())}.</span></label>`,
    foot: `<button class="btn ghost" data-a="closeTop">Cancel</button><button class="btn pri" data-a="cdsOursOk" data-id="${d.id}">Sign</button>`});
  PAD = padOn(document.getElementById('os-cv')); };
A.cdsPadClear = () => PAD && PAD.clear();
A.cdsOursOk = async (x, el) => { const d = getDoc(x.id); if(!requireFields([['os-name', 'Your name']])) return; if(!document.getElementById('os-ok').checked) return toast('Tick the box to confirm', 'err'); if(!weSign(d)) return closeTop();
  el.disabled = true; try { const r = await online('cds_online_countersign', {p_id: d.online.id, p_ours: {name: val('os-name'), title: val('os-title'), path: PAD.path(), token: String(d.online.url || '').split('#')[1] || ''}}); const o = r.ours;
    d.signed.ours = o.name; d.signed.us = {title: o.title, path: o.path, at: local(o.at)}; d.updated = nowStamp(); step(d, 'Signed', `Signed for ${companyName()} by ${o.name}`); registerAccess(d); closeTop(); commit('Signed by both sides. The client gets an email with the signed copy.'); }
  catch(e){ el.disabled = false; toast(esc(e.message), 'err'); } };
/* strokes are kept as numbers on a 600 x 170 sheet, the same as on the client's page */
function padOn(cv){ const X = 600, Y = 170, x = cv.getContext('2d'); let st = [], cur = null; const count = () => st.reduce((n, s) => n + s.length, 0); const box = () => { const r = cv.getBoundingClientRect(), s = Math.min(r.width / X, r.height / Y); return {r, s, ox: (r.width - X * s) / 2, oy: (r.height - Y * s) / 2}; };
  const paint = () => { const {r, s, ox, oy} = box(), k = W.devicePixelRatio || 1; if(!r.width) return; cv.width = r.width * k; cv.height = r.height * k; x.setTransform(s * k, 0, 0, s * k, ox * k, oy * k); x.lineWidth = 3.4; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#0B1220'; st.forEach(p => { x.beginPath(); p.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.stroke(); }); };
  const at = e => { const {r, s, ox, oy} = box(), c = (v, m) => Math.round(Math.min(m, Math.max(0, v)) * 10) / 10; return [c((e.clientX - r.left - ox) / s, X), c((e.clientY - r.top - oy) / s, Y)]; };
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); cur = [at(e)]; st.push(cur); e.preventDefault(); });
  cv.addEventListener('pointermove', e => { if(!cur) return; const p = at(e), l = cur[cur.length - 1]; if(Math.hypot(p[0] - l[0], p[1] - l[1]) > 1.2 && count() < 4000){ cur.push(p); paint(); } });
  ['pointerup', 'pointercancel'].forEach(n => cv.addEventListener(n, () => { cur = null; })); requestAnimationFrame(paint);
  return {clear: () => { st = []; paint(); }, path: () => count() < 6 ? '' : st.map(p => 'M' + p.map(q => q.join(' ')).join('L')).join('')}; }
const sigMark = (path, name) => path && /^[ML0-9 .]*$/.test(path) ? `<svg class="cd-sig" viewBox="0 0 600 170" height="46" role="img" aria-label="Signature of ${esc(name)}"><path d="${path}" fill="none" stroke="#0B1220" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>` : `<span class="cd-sig">${esc(name)}</span>`;

/* =================================================================== CHECKLIST (client and project pages) */
W.cdsPanel = (clientId, projectId) => {
  const c = get.client(clientId); if(!c) return ''; const ps = projectsOf(clientId); let pid = projectId || null;
  if(!projectId){ const k = UI.v['cdsP' + clientId]; pid = k === undefined ? (ps.filter(p => p.status !== 'Completed').slice(-1)[0] || ps.slice(-1)[0] || {}).id || null : k || null; }
  const s = setup(clientId, pid), L = checklist(clientId, pid), need = L.filter(x => x.need), done = need.filter(x => x.done).length; const next = need.find(x => !x.done), off = L.filter(x => !x.need);
  const dt = `data-client="${clientId}" data-project="${pid || ''}"`;
  const li = x => `<div class="li cd-ck ${x.done ? 'ok' : ''}" ${x.d ? `data-go="cds-${x.d.id}"` : ''}><span class="cd-dot ${x.done ? 'ok' : x.d ? 'on' : ''}">${x.done ? ic('check', 12) : ''}</span><div class="grow"><div class="t">${esc(x.t.name)}</div><div class="s">${x.d ? `${x.d.id} · v${x.d.v} · ${esc(uname(x.d.owner))}` : esc(x.t.whenText || x.t.about)}</div></div>${x.d ? sBadge(x.d.status) : `<button class="btn ghost xs" data-a="cdsNa" data-tpl="${x.t.id}" ${dt}>Not needed</button><button class="btn sm ${x === next ? 'pri' : ''}" data-a="cdsStart" data-tpl="${x.t.id}" ${dt}>Start</button>`}</div>`;
  return `<div class="cd-panel"><div class="stack">
    ${card(null, `<div class="row between wrap" style="gap:12px"><div><div class="strong">${done} of ${need.length} documents done</div><div class="muted small">${next ? `Next: ${esc(next.t.name)}` : 'Everything this project needs is in place.'}</div></div><div class="row wrap" style="gap:8px">${!projectId && ps.length ? `<select class="sel sm" data-ch="cdsPick" data-client="${clientId}" aria-label="Project">${opts(ps.map(p => [p.id, p.name]), pid || '', {blank: 'No project'})}</select>` : ''}<a class="btn sm" href="#cds-c-${clientId}">${ic('archive', 13)}Client record</a></div></div><div class="pg mt-12 ${need.length && done === need.length ? 'green' : ''}"><i style="width:${need.length ? Math.round(done / need.length * 100) : 0}%"></i></div>`)}
    ${STAGES.map((st, i) => { const r = need.filter(x => x.t.stage === i + 1); return r.length ? card(`<span class="cd-sn">${i + 1}</span>${st}`, `<div class="list">${r.map(li).join('')}</div>`, {flush: true, hint: r.every(x => x.done) ? 'Done' : ''}) : ''; }).join('')}
  </div><div class="stack">
    ${card('What does this project involve?', `<div class="muted xs" style="margin-bottom:8px">This decides which documents are needed.</div><div class="row wrap" style="gap:6px">${SV.map(([k, l]) => `<label class="cd-chk"><input type="checkbox" data-ch="cdsSvc" data-s="${k}" ${dt} ${s.services.includes(k) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div><div class="cd-flags">${FLAGS.map(([k, l, h]) => `<label><input type="checkbox" data-ch="cdsFlag" data-f="${k}" ${dt} ${s.flags[k] ? 'checked' : ''}><span>${l}<small>${h}</small></span></label>`).join('')}</div>`)}
    ${off.length ? card('Not needed here', `<div class="list">${off.map(x => `<div class="li"><div class="grow"><div class="t">${esc(x.t.name)}</div><div class="s">${x.na ? 'Marked as not needed' : esc(x.t.whenText || '')}</div></div>${x.na ? `<button class="btn ghost xs" data-a="cdsNa" data-tpl="${x.t.id}" data-undo="1" ${dt}>Add back</button>` : ''}</div>`).join('')}</div>`, {flush: true}) : ''}
  </div></div>`;
};
A.cdsPick = (v, d) => { UI.v['cdsP' + d.client] = v; rerender(); };
A.cdsSvc = (on, d) => { editSetup(d.client, d.project, s => { s.services = SV.map(x => x[0]).filter(x => x === d.s ? on : s.services.includes(x)); }); commit(); };
A.cdsFlag = (on, d) => { editSetup(d.client, d.project, s => { s.flags[d.f] = on; }); commit(); };
A.cdsNa = d => { editSetup(d.client, d.project, s => { if(d.undo) delete s.na[d.tpl]; else s.na[d.tpl] = {by: DB.me, at: nowStamp()}; }); log(`${esc(tpl(d.tpl).name)} ${d.undo ? 'added back to' : 'marked as not needed on'} the document checklist`, d.client, 'client-' + d.client, 'note'); commit(); };
W.cdsCount = (clientId, projectId) => visible().filter(d => d.status !== 'Void' && (projectId ? d.projectId === projectId : d.clientId === clientId)).length;

/* =================================================================== 06 CLIENT RECORDS */
function recordsPage(){
  const q = (UI.q.cdsr || '').toLowerCase(); const rows = DB.clients.filter(c => !q || [c.name, c.contact].join(' ').toLowerCase().includes(q)); const D = visible();
  const of = c => D.filter(d => d.clientId === c.id && d.status !== 'Void');
  const html = `<div class="page">${pageHead('<span class="cd-hn">06</span> Client Records', 'One official record for every client. The CRM fills it in as you work.')}${modNav(6)}<div class="toolbar">${searchBox('cdsr', 'Search clients')}</div>
    ${card(null, table({key: 'cdsr', rows, go: c => 'cds-c-' + c.id, emptyMsg: empty('building-2', 'No clients yet', 'Client records appear here as soon as you add a client.'), cols: [
      {k: 'name', l: 'Client', r: c => `<div class="row">${coIc(c)}<div><div class="cell-t">${esc(c.name)}</div><div class="muted xs">${esc(c.contact)}</div></div></div>`}, {k: 'status', l: 'Status', r: c => badge(c.status)},
      {k: 'docs', l: 'Documents', cls: 'r', r: c => of(c).length, sv: c => of(c).length}, {k: 'sg', l: 'Signed', cls: 'r', r: c => of(c).filter(d => d.status === 'Signed').length, sv: c => of(c).filter(d => d.status === 'Signed').length},
      {k: 'wt', l: 'Waiting for client', cls: 'r', r: c => of(c).filter(d => d.status === 'Issued' && !isDone(d)).length, sv: c => of(c).filter(d => d.status === 'Issued' && !isDone(d)).length},
      {k: 'ac', l: 'Open access', cls: 'r', r: c => list('cdsAccess').filter(a => a.clientId === c.id && !a.revoked).length, sv: c => list('cdsAccess').filter(a => a.clientId === c.id && !a.revoked).length}]}), {flush: true})}</div>`;
  return {html, crumbs: [['Client Documentation', 'cds'], ['Client Records']], title: 'Client Records'};
}
function clientRecord(id){
  const c = get.client(id); if(!c) return {html: `<div class="page">${empty('search-x', 'Client not found', '')}</div>`, crumbs: [['Client Documentation', 'cds'], ['Not found']], title: 'Client record'};
  const D = visible().filter(d => d.clientId === id), P = projectsOf(id), money = !W.navAllowed || W.navAllowed('invoices'), b = c.billing || {};
  const acc = list('cdsAccess').filter(a => a.clientId === id), chg = list('cdsChanges').filter(x => x.clientId === id), conv = DB.conversations.filter(x => x.clientId === id), inv = DB.invoices.filter(x => x.clientId === id), quo = DB.quotes.filter(x => x.clientId === id);
  const vers = D.flatMap(d => (d.versions || []).map(v => ({d, v})).concat({d, v: d})).sort((a, z) => a.d.id.localeCompare(z.d.id) || z.v.v - a.v.v);
  const apr = D.flatMap(d => (d.events || []).filter(e => ['in review', 'approved', 'issued', 'signed', 'completed', 'void', 'back', 'version'].includes(e.type)).map(e => ({d, e}))).sort((a, z) => z.e.at.localeCompare(a.e.at));
  const R = [['profile', 'Client profile', 'building-2'], ['projects', 'Project history', 'folder-kanban', P.length], ['docs', 'Document register', 'files', D.length], ['versions', 'Version history', 'history', vers.length], ['approvals', 'Approval history', 'stamp', apr.length], ['comms', 'Communication history', 'messages-square', conv.length], ...(money ? [['pay', 'Payment records', 'receipt', inv.length]] : []), ['access', 'Access register', 'key-round', acc.length], ['changes', 'Change history', 'git-pull-request', chg.length], ['closure', 'Closure records', 'archive', P.length]];
  let tab = uv('cdsRec', 'profile'); if(!R.some(r => r[0] === tab)) tab = 'profile'; let body = '';
  const kv = r => `<dl class="kv">${r.map(([l, v]) => `<dt>${l}</dt><dd>${v && v !== '—' ? esc(v) : '<span class="muted">Not recorded</span>'}</dd>`).join('')}</dl>`;
  if(tab === 'profile') body = `<div class="grid g2">${card('Company', kv([['Trading name', c.name], ['Registered name', b.regName], ['Registration no.', b.regNo], ['VAT or tax no.', b.vatNo], ['Industry', c.industry], ['Employees', c.size], ['Address', b.address || c.location], ['Website', c.website], ['Client since', fmtD(c.created)]]), {act: `<button class="btn ghost xs" data-a="cdsBill" data-id="${id}">${ic('pen-line', 12)}Edit</button>`})}
    <div class="stack">${card('Representatives', kv([['Main contact', c.contact], ['Job title', c.title], ['Email', c.email], ['Phone', c.phone], ['WhatsApp', c.whatsapp], ['Client owner', uname(c.owner)]]), {act: `<button class="btn ghost xs" data-a="editClient" data-id="${id}">${ic('pen-line', 12)}Edit</button>`})}${card('Billing', kv([['Accounts contact', b.contact], ['Invoice email', b.email]]), {act: `<button class="btn ghost xs" data-a="cdsBill" data-id="${id}">${ic('pen-line', 12)}Edit</button>`})}</div></div>`;
  if(tab === 'projects') body = card('Project history', table({key: 'crp', rows: P, go: p => 'project-' + p.id, emptyMsg: empty('folder-kanban', 'No projects yet', ''), cols: [{k: 'name', l: 'Project', r: p => `<span class="cell-t">${esc(p.name)}</span>`}, {k: 'status', l: 'Status', r: p => badge(p.status)}, {k: 'team', l: 'Team', sort: false, r: p => avs(uniq([p.pm, p.tech].concat(p.team || [])).filter(Boolean), 5)}, {k: 'start', l: 'Started', r: p => fmtD(p.start)}, {k: 'target', l: 'Target', r: p => fmtD(p.target)}, {k: 'completed', l: 'Completed', r: p => fmtD(p.completed)}]}), {flush: true});
  if(tab === 'docs') body = card('Document register', docRows(D, 'crd', false), {flush: true, act: `<button class="btn sm" data-a="cdsNew" data-client="${id}">${ic('plus', 13)}New document</button>`});
  if(tab === 'versions') body = card('Version history', table({key: 'crv', rows: vers, act: x => x.v === x.d ? `data-go="cds-${x.d.id}"` : `data-a="cdsOld" data-id="${x.d.id}" data-v="${x.v.v}"`, emptyMsg: empty('history', 'No versions yet', ''), cols: [{k: 'doc', l: 'Document', r: x => `<span class="cell-t">${esc(tpl(x.d.tpl).name)}</span> <span class="muted xs mono">${x.d.id}</span>`, sv: x => tpl(x.d.tpl).name}, {k: 'v', l: 'Version', r: x => x.v.v, sv: x => x.v.v}, {k: 's', l: 'Status', r: x => sBadge(x.v.status), sv: x => x.v.status}, {k: 'a', l: 'Approved', r: x => x.v.approved ? `${esc(uname(x.v.approved.by))}, ${fmtDT(x.v.approved.at)}` : '<span class="muted">—</span>', sort: false}, {k: 'g', l: 'Signed', r: x => x.v.signed ? `${esc(x.v.signed.name)}, ${fmtD(x.v.signed.date)}` : '<span class="muted">—</span>', sort: false}]}), {flush: true});
  if(tab === 'approvals') body = card('Approval history', apr.length ? `<div class="list">${apr.slice(0, 80).map(({d, e}) => `<div class="li" data-go="cds-${d.id}">${av(e.by, 'sm')}<div class="grow"><div class="t">${esc(e.what)}</div><div class="s">${esc(tpl(d.tpl).name)} · ${d.id} v${e.v} · ${esc(uname(e.by))}</div></div><span class="muted xs">${fmtDT(e.at)}</span></div>`).join('')}</div>` : empty('stamp', 'No approvals yet', 'Approvals, issues and signatures appear here.'), {flush: true});
  if(tab === 'comms'){ const tl = W.clientTimeline(id).filter(x => ['email', 'whatsapp', 'call', 'meeting', 'note'].includes(x.kind)).slice(0, 40); body = card('Communication history', tl.length ? `<div class="tl">${tl.map(W.tlItem).join('')}</div>` : empty('messages-square', 'Nothing recorded yet', 'Emails, calls, meetings and notes appear here.'), {act: `<button class="btn sm" data-a="logActivity" data-client="${id}">${ic('plus', 13)}Log activity</button>`}); }
  if(tab === 'pay' && money){ const due = calc.outstanding(c); body = `<div class="kpis" style="grid-template-columns:repeat(3,1fr);margin-bottom:14px">${kpiCell({l: 'Quotes', v: quo.length})}${kpiCell({l: 'Invoices', v: inv.length})}${kpiCell({l: 'Balance outstanding', v: fmtR(due, true), tone: due ? 'down' : ''})}</div>` + card('Quotations', table({key: 'crq', rows: quo, go: q => 'quote-' + q.id, emptyMsg: empty('file-text', 'No quotes yet', ''), cols: [{k: 'id', l: 'Quote', r: q => `<span class="mono">${q.id}</span>`}, {k: 'title', l: 'Title'}, {k: 'status', l: 'Status', r: q => badge(q.status)}, {k: 't', l: 'Total', cls: 'r', r: q => `<span class="num">${fmtR(calc.quote(q).total, true)}</span>`, sv: q => calc.quote(q).total}]}), {flush: true}) + `<div class="mt-16">${card('Invoices and payments', table({key: 'cri', rows: inv, act: i => `data-a="openInvoice" data-id="${i.id}"`, emptyMsg: empty('receipt', 'No invoices yet', ''), cols: W.invCols()}), {flush: true})}</div>`; }
  if(tab === 'access') body = card('Access register', table({key: 'cra', rows: acc, emptyMsg: empty('key-round', 'No access recorded', 'Systems are added here when the access form is signed.'), cols: [{k: 'system', l: 'System', r: a => `<span class="cell-t">${esc(a.system)}</span><div class="muted xs">${esc(a.account)}</div>`}, {k: 'level', l: 'Access'}, {k: 'people', l: 'Who'}, {k: 'granted', l: 'From', r: a => fmtD(a.granted)}, {k: 'until', l: 'Until', r: a => a.until ? `<span class="${!a.revoked && a.until < TODAY ? 'down' : ''}">${fmtD(a.until)}</span>` : '—'}, {k: 'revoked', l: 'Status', r: a => a.revoked ? badge('Removed ' + fmtDs(a.revoked), 'gray') : a.until && a.until < TODAY ? badge('Past its end date', 'red') : badge('Active', 'green')}, {k: 'x', l: '', sort: false, r: a => a.revoked ? `<span class="muted xs">${esc(uname(a.revokedBy))}</span>` : `<button class="btn xs" data-a="cdsRevoke" data-id="${a.id}">Access removed</button>`}]}), {flush: true, act: `<button class="btn sm" data-a="cdsAcc" data-client="${id}">${ic('plus', 13)}Add access</button>`}) + `<p class="muted xs mt-12">Never write passwords here. Keep them in a password manager.</p>`;
  if(tab === 'changes') body = card('Change history', table({key: 'crc', rows: chg.slice().reverse(), emptyMsg: empty('git-pull-request', 'No changes recorded', 'Record every request that is outside the agreed scope, with its price, before you start it.'), cols: [{k: 'title', l: 'Change', r: x => `<span class="cell-t">${esc(x.title)}</span><div class="muted xs">${esc((get.project(x.projectId) || {name: 'No project'}).name)}</div>`}, {k: 'cost', l: 'Extra price', r: x => esc(x.cost || 'None')}, {k: 'time', l: 'Extra time', r: x => esc(x.time || 'None')}, {k: 'at', l: 'Requested', r: x => fmtD(x.at)}, {k: 'status', l: 'Status', r: x => badge(x.status, x.status === 'Approved' ? 'green' : x.status === 'Declined' ? 'red' : 'amber')}, {k: 'ap', l: 'Decided by', sort: false, r: x => x.status === 'Requested' ? `<button class="btn xs" data-a="cdsChgDo" data-id="${x.id}">Record decision</button>` : `${esc(x.decidedBy)}, ${fmtD(x.decidedAt)}`}]}), {flush: true, act: `<button class="btn sm" data-a="cdsChg" data-client="${id}">${ic('plus', 13)}Add change</button>`});
  if(tab === 'closure') body = P.length ? `<div class="stack">${P.map(p => closure(c, p, acc, inv, money)).join('')}</div>` : card(null, empty('archive', 'Nothing to close yet', 'Each project gets a closing checklist here.'));
  const html = `<div class="page full"><div class="dh"><div class="dh-l">${coIc(c, 'lg')}<div><h1>${esc(c.name)}</h1><div class="meta"><span>Official client record</span>${badge(c.status)}</div></div></div><div class="ph-act"><a class="btn" href="#client-${id}">Open client page</a></div></div>
    <div class="split cd-split"><div class="card"><div class="card-b subnav cd-subnav">${R.map(([k, l, i, n]) => `<button class="${k === tab ? 'on' : ''}" data-a="seg" data-key="cdsRec" data-v="${k}">${ic(i, 15)}<span class="grow">${l}</span>${n !== undefined ? `<span class="muted xs">${n}</span>` : ''}</button>`).join('')}</div></div><div style="min-width:0">${body}</div></div></div>`;
  return {html, crumbs: [['Client Documentation', 'cds'], ['Client Records', 'cds-m6'], [c.name]], title: c.name + ' · Record'};
}
function closure(c, p, acc, inv, money){
  const s = setup(c.id, p.id); const dn = id => isDone(findDoc(id, c.id, p.id)); const open = acc.filter(a => !a.revoked && (a.projectId === p.id || !a.projectId)); const iv = inv.filter(i => i.projectId === p.id), owed = sum(iv, i => calc.inv(i).outstanding), pend = list('cdsChanges').filter(x => x.projectId === p.id && x.status === 'Requested').length;
  const rows = [['Acceptance form signed', dn('acceptance')], ...(s.flags.tech ? [['Handover guide given to the client', dn('handover')]] : []), ['No change requests waiting for a decision', !pend], ...(money ? [['All invoices paid', iv.length > 0 && owed <= 0, iv.length ? (owed > 0 ? fmtR(owed, true) + ' outstanding' : '') : 'No invoices linked to this project']] : []), ['Our access removed', !open.length, open.length ? open.length + ' still active' : ''], ['Project marked as completed', p.status === 'Completed']];
  const n = rows.filter(r => r[1]).length; const keep = p.completed ? iso(new Date(Date.UTC(+p.completed.slice(0, 4) + (+cfg().keepYears || 5), +p.completed.slice(5, 7) - 1, +p.completed.slice(8, 10)))) : null;
  return card(esc(p.name), `<div class="list">${rows.map(([l, ok, h]) => `<div class="li cd-ck"><span class="cd-dot ${ok ? 'ok' : ''}">${ok ? ic('check', 12) : ''}</span><div class="grow"><div class="t">${l}</div>${h ? `<div class="s">${esc(h)}</div>` : ''}</div></div>`).join('')}</div>${keep ? `<p class="muted xs" style="padding:10px 16px;margin:0;border-top:1px solid var(--line)">Keep these records until ${fmtD(keep)}, then review them for deletion.</p>` : ''}`, {flush: true, hint: `${n} of ${rows.length} done`, act: n === rows.length ? badge('Closed', 'green') : ''});
}
A.cdsBill = d => { const c = get.client(d.id), b = c.billing || {}; modal({title: 'Company and billing details', body: `<div class="form-grid">${[['regName', 'Registered name', 'span2'], ['regNo', 'Registration number', ''], ['vatNo', 'VAT or tax number', ''], ['address', 'Business address', 'span2'], ['contact', 'Accounts contact', ''], ['email', 'Invoice email', '']].map(([k, l, s]) => field(l, `<input class="inp" id="bl-${k}" value="${esc(b[k] || '')}">`, s)).join('')}</div>`, foot: `<button class="btn ghost" data-a="closeTop">Cancel</button><button class="btn pri" data-a="cdsBillOk" data-id="${c.id}">Save</button>`}); };
A.cdsBillOk = d => { const c = get.client(d.id); c.billing = {}; ['regName', 'regNo', 'vatNo', 'address', 'contact', 'email'].forEach(k => c.billing[k] = val('bl-' + k)); log('Updated company and billing details', c.id, 'cds-c-' + c.id, 'note'); closeTop(); commit('Details saved'); };
const projSel = (cid, id) => field('Project', `<select class="sel" id="${id}">${opts(projectsOf(cid).map(p => [p.id, p.name]), (projectsOf(cid).slice(-1)[0] || {}).id, {blank: 'No project'})}</select>`);
A.cdsAcc = d => modal({title: 'Add access', body: `<div class="callout amber" style="margin-bottom:12px">${ic('lock', 15)}<span>Never write a password here.</span></div><div class="form-grid">${field('System *', '<input class="inp" id="ac-sys" placeholder="e.g. Website hosting">')}${field('Account or address', '<input class="inp" id="ac-acc">')}${field('Level of access', '<input class="inp" id="ac-lvl" placeholder="e.g. Editor">')}${field('Who has access', `<input class="inp" id="ac-who" value="${esc(me().name)}">`)}${field('Until', '<input class="inp" type="date" id="ac-to">')}${projSel(d.client, 'ac-p')}</div>`, foot: `<button class="btn ghost" data-a="closeTop">Cancel</button><button class="btn pri" data-a="cdsAccOk" data-client="${d.client}">Add</button>`});
A.cdsAccOk = d => { if(!requireFields([['ac-sys', 'System']])) return; list('cdsAccess').push({id: nextId('ACC-', DB.cdsAccess), clientId: d.client, projectId: val('ac-p') || null, system: val('ac-sys'), account: val('ac-acc'), level: val('ac-lvl'), people: val('ac-who'), granted: TODAY, until: val('ac-to') || null, revoked: null, docId: null, by: DB.me}); log(`Access added: ${esc(val('ac-sys'))}`, d.client, 'cds-c-' + d.client, 'note'); closeTop(); commit('Access recorded'); };
A.cdsRevoke = d => { const a = DB.cdsAccess.find(x => x.id === d.id); confirmBox({title: 'Record that access was removed?', text: `Confirm that nobody at BEMO can sign in to <b>${esc(a.system)}</b> any more. This only updates the record. It does not change the account itself.`, ok: 'Access was removed', onOk: () => { a.revoked = TODAY; a.revokedBy = DB.me; log(`Access removed: ${esc(a.system)}`, a.clientId, 'cds-c-' + a.clientId, 'note'); commit('Access register updated'); }}); };
A.cdsChg = d => modal({title: 'Add a change request', body: `<div class="form-grid">${field('What does the client want changed? *', '<textarea class="ta" id="cg-t"></textarea>', 'span2')}${field('Extra price', '<input class="inp" id="cg-c" placeholder="e.g. R2 500">')}${field('Extra time', '<input class="inp" id="cg-d" placeholder="e.g. 3 working days">')}${projSel(d.client, 'cg-p')}</div>`, foot: `<button class="btn ghost" data-a="closeTop">Cancel</button><button class="btn pri" data-a="cdsChgOk" data-client="${d.client}">Add change</button>`});
A.cdsChgOk = d => { if(!requireFields([['cg-t', 'The change']])) return; list('cdsChanges').push({id: nextId('CHG-', DB.cdsChanges), clientId: d.client, projectId: val('cg-p') || null, title: val('cg-t'), cost: val('cg-c'), time: val('cg-d'), status: 'Requested', at: TODAY, by: DB.me}); log(`Change requested: ${esc(val('cg-t'))}`, d.client, 'cds-c-' + d.client, 'note'); closeTop(); commit('Change recorded'); };
A.cdsChgDo = d => { const x = DB.cdsChanges.find(x => x.id === d.id), c = get.client(x.clientId); modal({title: 'Record the decision', size: 'sm', body: `<p class="sub" style="margin:0 0 12px">${esc(x.title)}</p><div class="col gap-12">${field('Decision', `<select class="sel" id="cd-d">${opts(['Approved', 'Declined'], 'Approved')}</select>`)}${field('Decided by *', `<input class="inp" id="cd-w" value="${esc(c.contact || '')}">`)}${field('Date', `<input class="inp" type="date" id="cd-a" value="${TODAY}">`)}</div>`, foot: `<button class="btn ghost" data-a="closeTop">Cancel</button><button class="btn pri" data-a="cdsChgSave" data-id="${x.id}">Save</button>`}); };
A.cdsChgSave = d => { if(!requireFields([['cd-w', 'Decided by']])) return; const x = DB.cdsChanges.find(x => x.id === d.id); Object.assign(x, {status: val('cd-d'), decidedBy: val('cd-w'), decidedAt: val('cd-a') || TODAY, recordedBy: DB.me}); log(`Change ${x.status.toLowerCase()} by ${esc(x.decidedBy)}: ${esc(x.title)}`, x.clientId, 'cds-c-' + x.clientId, 'note'); closeTop(); commit('Decision saved'); };

/* navigation */
const g = W.NAV.find(x => x.g === 'Clients');
if(g && !g.items.some(i => i[0] === 'cds')) g.items.splice(1, 0, ['cds', 'Client Documentation', 'folder-check', 'cds']);
const baseAllowed = W.navAllowed; if(baseAllowed) W.navAllowed = id => id === 'cds' ? role() !== 'Read-only' : baseAllowed(id);
const baseCounts = W.opsCounts; W.opsCounts = () => Object.assign(baseCounts ? baseCounts() : {}, {cds: canApprove() ? visible().filter(d => d.status === 'In review').length || '' : ''});
W.CDS = {visible, name: d => tpl(d.tpl).name, build, docHtml, docText, docEmail, missing, master, lint, checklist, setup, stepsOf, sample, takeIn};
})();
