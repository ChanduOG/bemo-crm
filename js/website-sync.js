/* ============ CRM email (no n8n) ============
   Every email the CRM sends (client emails, replies, quotes, invoices, lead proposals) goes to the
   database function bemo_team_send (crm/supabase/8-team-email.sql). The database sends it through
   Brevo from the verified BEMO sender, shows the team member's name, and sets Reply-To to the team
   member's own address, so replies arrive in their own mailbox.

   Website form enquiries no longer need syncing: the website saves them straight into the CRM
   (bemo_web_intake), so they appear in the Intake Inbox by themselves.

   window.WebsiteSync keeps its old shape so the rest of the CRM needs no changes:
   connected(), post({action:'send', ...}), sync(), schedule(). */
(function(){
  const connected = () => !!(window.CLOUD_ON && window.CRM_SB);
  let composeLead = null;

  const B = () => (window.brand && window.brand.B) || {navy: '#0B1220', ink: '#1A2233', soft: '#5E6782', line: '#E6E9F2', bg: '#EEF2F8', panel: '#F6F8FC', teal: '#0A6E86', cyan: '#20C7D9',
    sans: "'Segoe UI',Helvetica,Arial,sans-serif", serif: "Georgia,'Times New Roman',serif"};
  const h = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const clean = html => String(html || '').slice(0, 80000)
    .replace(/<(script|style|iframe|object|embed|form)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/?(script|iframe|object|embed|form|meta|link|base|input|button)[^>]*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*(javascript|data):[^"']*\2/gi, '$1="#"');

  /* Branded letter: the same layout n8n used to build */
  function letter(b){
    const c = B(), co = (DB.settings.company || {}), company = co.name || 'BEMO-SOLUTIONS', u = me() || {};
    const site = String(co.website || 'www.bemosolutions.co.za').replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const contact = u.email || co.email || '';
    const P = t => `<p style="margin:0 0 14px;font-family:${c.sans};font-size:15px;line-height:1.6;color:${c.ink}">${t}</p>`;
    const paras = t => h(t).split(/\n{2,}/).map(x => P(x.replace(/\n/g, '<br>'))).join('');
    const sig = b.signature || {};
    const signature = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 4px"><tr><td width="4" bgcolor="${c.cyan}" style="background:${c.cyan};border-radius:4px">&nbsp;</td>` +
      `<td style="padding:2px 0 2px 14px;font-family:${c.sans};font-size:14px;line-height:1.55;color:${c.soft}">${sig.name ? `<b style="font-size:16px;color:${c.navy}">${h(sig.name)}</b><br>` : ''}` +
      `${sig.title ? h(sig.title) + ' &middot; ' : ''}${h(company)}<br>${contact ? `<a href="mailto:${h(contact)}" style="color:${c.teal};text-decoration:none">${h(contact)}</a> &middot; ` : ''}` +
      `<a href="https://${h(site)}" style="color:${c.teal};text-decoration:none">${h(site)}</a></td></tr></table>`;
    const q = b.quote && b.quote.text ? b.quote : null;
    const quoted = q ? `<p style="margin:26px 0 8px;font-family:${c.sans};font-size:13px;color:${c.soft}">On ${h(q.at)}, ${h(q.from)} wrote:</p>` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="3" bgcolor="${c.line}" style="background:${c.line}">&nbsp;</td>` +
      `<td bgcolor="${c.panel}" style="background:${c.panel};padding:12px 16px;font-family:${c.sans};font-size:14px;line-height:1.55;color:${c.soft};white-space:pre-wrap">${h(String(q.text).slice(0, 8000))}</td></tr></table>` : '';
    const doc = b.html ? clean(b.html) : '';
    const cover = b.cover || b.text || '';
    const body = (doc ? (b.signatureAfter ? paras(cover) + doc + signature : paras(cover) + signature + doc) : paras(b.text) + signature) + quoted;
    const mark = window.brand && window.brand.mark ? window.brand.mark(34) : '';
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(b.subject)}</title></head>
<body style="margin:0;padding:0;background:${c.bg}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.bg}" style="background:${c.bg}"><tr><td align="center" style="padding:24px 12px 32px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">
<tr><td bgcolor="${c.navy}" style="background:${c.navy};padding:22px 32px;border-radius:16px 16px 0 0">${mark}<span style="font-family:${c.serif};font-size:18px;font-weight:700;color:#fff;vertical-align:middle;margin-left:10px">${h(company)}</span></td></tr>
<tr><td height="4" bgcolor="${c.cyan}" style="height:4px;line-height:4px;font-size:0;background:${c.cyan}">&nbsp;</td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:30px 32px 24px;border-radius:0 0 16px 16px">${body}</td></tr>
<tr><td style="padding:14px 8px;font-family:${c.sans};font-size:12px;color:${c.soft};text-align:center">Just reply to this email to reach ${h(String(sig.name || company).split(' ')[0])} directly.</td></tr>
</table></td></tr></table></body></html>`;
  }

  /* Same call shape the CRM used for n8n: post({action:'send', to, subject, text, html, cover, fromName, signature, quote, kind, ref}) */
  async function post(b){
    if(!b || b.action !== 'send') return {ok: true};
    if(!connected()) throw new Error('Email sending needs the online CRM (sign in first)');
    const to = String(b.to || '').trim();
    if(!/^\S+@\S+\.\S+$/.test(to)) throw new Error('A valid recipient email is required');
    if(!String(b.text || b.cover || '').trim() && !b.html) throw new Error('The message is empty');
    const subject = String(b.subject || '').trim() || '(no subject)';
    const text = [String(b.cover || b.text || ''), window.brand && window.brand.textSignature ? window.brand.textSignature() : ''].join('\n');
    const {data, error} = await window.CRM_SB.rpc('bemo_team_send', {p_kind: b.kind || 'client', p_ref: b.ref || null, p_to: to, p_to_name: b.toName || null,
      p_subject: subject.slice(0, 250), p_html: letter(Object.assign({}, b, {subject})), p_text: text, p_from_name: b.fromName || null});
    if(error){
      if(/bemo_team_send/.test(error.message || '') && /find|exist/i.test(error.message || '')) throw new Error('Run crm/supabase/8-team-email.sql in Supabase first');
      throw new Error(/rate_limited/.test(error.message || '') ? 'Too many emails in a minute. Wait a moment and try again' : (error.message || 'Not sent'));
    }
    if(data && data.status === 'suppressed') throw new Error('This address is on the do-not-contact list');
    if(data && data.status === 'no_key') throw new Error('The Brevo key is not set in Supabase yet (step 5 of 4-bemo-autopilot.sql)');
    if(data && data.status === 'failed') throw new Error(data.error || 'Brevo refused the email');
    return Object.assign({ok: true}, data);
  }

  const isMine = m => !m.inbound && DB.users.some(u => u.name === m.from);
  const lastInbound = cv => { for(let i = cv.messages.length - 1; i >= 0; i--){ if(!isMine(cv.messages[i])) return cv.messages[i]; } return null; };
  function markContacted(client){
    DB.enquiries.filter(e => e.clientId === client.id && (e.status === 'Unprocessed' || e.status === 'New')).forEach(e => { e.status = 'Contacted'; });
    if(client.status === 'New enquiry' || client.status === 'Contact pending') client.status = 'Contacted';
    client.lastContact = TODAY;
  }

  async function sendEmail(cv, text){
    const c = get.client(cv.clientId); const li = lastInbound(cv); const u = me() || {};
    const to = (li && li.fromAddr) || cv.to || (c && c.email) || '';
    if(!/^\S+@\S+\.\S+$/.test(to)) throw new Error('No email address for this client. Add one on the client record first.');
    const subject = !cv.messages.length || /^re:/i.test(cv.subject) ? cv.subject : 'Re: ' + cv.subject;
    const company = (DB.settings.company && DB.settings.company.name) || 'BEMO-SOLUTIONS';
    await post({action: 'send', kind: cv.messages.length ? 'reply' : 'client', ref: cv.id, to, toName: c && c.contact, subject, text, fromName: u.name ? `${u.name} | ${company}` : company,
      signature: {name: u.name || '', title: u.title || u.role || ''}, quote: li ? {from: li.from, at: fmtDT(li.at), text: li.body} : null});
    cv.messages.push({from: u.name || company, at: nowStamp(), body: text, attachments: [], sent: true, to});
    cv.followUp = 'Awaiting client'; cv.unread = false;
    if(c) markContacted(c);
  }

  const busyBtn = (el, on, label) => { if(!el) return; el.disabled = on; if(on) el.textContent = 'Sending…'; else el.innerHTML = ic('send', 13) + label; };

  const baseSendReply = A.sendReply;
  A.sendReply = async (d, el) => {
    const cv = get.conv(d.id);
    if(!cv || cv.channel !== 'email' || !connected()) return baseSendReply(d, el);
    const text = String(val('rp-' + d.id) || '').trim(); if(!text) return toast('Write a reply first', 'err');
    busyBtn(el, true);
    try { await sendEmail(cv, text); log(`Emailed reply on “${esc(cv.subject)}”`, cv.clientId, 'comms', 'email'); commit('Email sent'); }
    catch(err){ toast('Not sent: ' + err.message, 'err'); busyBtn(el, false, 'Send email'); }
  };

  const baseSendCompose = A.sendCompose;
  A.sendCompose = async (d, el) => {
    if(val('cm-ch') !== 'email' || !connected()) return baseSendCompose(d, el);
    if(!requireFields([['cm-client','Client'],['cm-subj','Subject'],['cm-body','Message']])) return;
    const c = get.client(val('cm-client'));
    const cv = {id: nextId('CV-', DB.conversations), clientId: c.id, channel: 'email', subject: val('cm-subj'), participants: [c.contact, me().name],
      assigned: DB.me, projectId: val('cm-proj') || null, followUp: 'Awaiting client', messages: [], to: String(val('cm-to') || '').trim()};
    if(composeLead) cv.leadId = composeLead;
    busyBtn(el, true);
    try {
      await sendEmail(cv, val('cm-body'));
      DB.conversations.unshift(cv); composeLead = null;
      log(`Email sent: “${esc(cv.subject)}”`, c.id, 'comms', 'email');
      closeTop(); setv('convSel', cv.id, false); setv('ctabc', 'all'); save(); go('comms'); toast('Email sent');
    } catch(err){ toast('Not sent: ' + err.message, 'err'); busyBtn(el, false, 'Send email'); }
  };

  function patchCompose(){
    const btn = document.querySelector('[data-a="sendCompose"]'), ch = document.getElementById('cm-ch');
    if(!btn || !ch || !connected()) return;
    const span = [...document.querySelectorAll('.callout span')].find(s => /records the message/.test(s.textContent));
    const orig = span ? span.innerHTML : '';
    const title = [...document.querySelectorAll('h1,h2,h3,.mh,.modal-title,.mt')].find(x => x.textContent.trim() === 'Log a message' || x.textContent.trim() === 'New email');
    const upd = () => {
      const em = ch.value === 'email';
      if(title) title.textContent = em ? 'New email' : 'Log a message';
      btn.innerHTML = ic(em ? 'send' : 'check', 14) + (em ? 'Send email' : 'Save to history');
      if(span) span.innerHTML = em ? 'This email is <b>sent</b> from the BEMO address with your name. Replies go to your own mailbox.' : orig;
    };
    ch.addEventListener('change', upd); upd();
  }
  const baseCompose = A.compose;
  A.compose = d => { composeLead = null; baseCompose(d); patchCompose(); };

  /* Intake Inbox: one-click "Email lead" for the selected enquiry */
  A.emailLead = d => {
    const e = get.enquiry(d.id); if(!e) return;
    if(!e.clientId && DB.users.length && window.finishProcess){ try { window.finishProcess(e); } catch(err){} }
    if(!e.clientId) return toast('Process the enquiry first so it has a client', 'err');
    baseCompose({client: e.clientId, to: e.email, subject: 'Your discovery call request with ' + ((DB.settings.company && DB.settings.company.name) || 'BEMO-SOLUTIONS')});
    composeLead = e.leadId || null; patchCompose();
  };
  const inboxView = Views.inbox;
  Views.inbox = id => {
    const r = inboxView(id);
    const m = r.html.match(/class="ibx-m on[^"]*" data-go="inbox-([^"]+)"/);
    const e = m && get.enquiry(m[1]);
    r.html = r.html.replace('<button class="btn pri" data-a="newEnquiry">', `<button class="btn ghost" data-a="webConn" data-tip="Email sending status" aria-label="Email sending status">${ic('send',14)}</button><button class="btn pri" data-a="newEnquiry">`);
    if(connected() && e && e.email) r.html = r.html.replace('<button class="btn pri" data-a="newEnquiry">', `<button class="btn ghost" data-a="emailLead" data-id="${esc(e.id)}">${ic('mail',14)}Email ${esc(String(e.from).split(' ')[0])}</button><button class="btn pri" data-a="newEnquiry">`);
    r.html = r.html.replace(/Email, WhatsApp and website forms are not connected yet\.[^<]*<b>New enquiry<\/b>;[^<]*/, connected()
      ? 'Website form enquiries arrive here by themselves. Log calls and WhatsApp messages with <b>New enquiry</b>. '
      : 'Website form enquiries arrive here once you sign in to the online CRM. Log calls and WhatsApp messages with <b>New enquiry</b>. ');
    return r;
  };

  /* Communications: real "Send email" */
  const commsView = Views.comms;
  Views.comms = (...args) => {
    const r = commsView(...args);
    if(!connected()) return r;
    const m = r.html.match(/data-a="sendReply" data-id="([^"]+)"/); const sel = m && get.conv(m[1]);
    if(sel && sel.channel === 'email'){
      if(sel.unread){ sel.unread = false; save(); }
      r.html = r.html.replace(`${ic('flask-conical',12)} Saved to the history only — send it from your mail or WhatsApp app.`, `${ic('send',12)} Sends from the BEMO address with your name. Replies go to your own mailbox.`)
                     .replace(`${ic('check',13)}Save reply</button>`, `${ic('send',13)}Send email</button>`);
    }
    r.html = r.html.replace(/class="ibx-m ([^"]*)" data-a="convSel" data-id="([^"]+)"/g, (all, cls, id) => { const cv = get.conv(id); return cv && cv.unread ? `class="ibx-m ${cls} unread" data-a="convSel" data-id="${id}"` : all; });
    return r;
  };

  /* Email status (replaces the old n8n "Website connection" window) */
  A.webConn = A.webSync = async () => {
    if(!connected()) return modal({title: 'Email sending', body: `<p class="sub small" style="line-height:1.55">Email is sent by the online CRM database through Brevo. Sign in to the online CRM to send email and receive website enquiries.</p>`, foot: `<button class="btn pri" data-a="closeTop">OK</button>`});
    let rows = [], err = '';
    try { const {data, error} = await window.CRM_SB.rpc('bemo_outbox_list', {p_days: 7}); if(error) throw error; rows = data || []; } catch(e){ err = e.message || String(e); }
    const n = s => rows.filter(x => x.status === s).length;
    modal({title: 'Email sending', size: 'lg', body: `<div class="callout cyan" style="margin-bottom:12px">${ic('send',15)}<span>The CRM sends email through Brevo straight from the database. No n8n or extra app needed. Website form enquiries save into the Intake Inbox by themselves.</span></div>
      ${err ? `<div class="callout amber">${ic('alert-triangle',15)}<span>${esc(err)}</span></div>` : `<p class="small" style="margin-bottom:10px">Last 7 days: <b>${n('sent')}</b> sent · <b>${n('rejected') + n('failed')}</b> failed · <b>${n('no_key')}</b> waiting for the Brevo key</p>
      <div class="tw" style="max-height:340px;overflow:auto"><table class="tbl"><thead><tr><th>When</th><th>To</th><th>Subject</th><th>Status</th></tr></thead><tbody>${rows.slice(0, 60).map(x => `<tr><td class="num xs">${esc(String(x.created || '').slice(0, 16).replace('T', ' '))}</td><td class="xs">${esc(x.to)}</td><td class="xs trunc" style="max-width:260px">${esc(x.subject)}</td><td>${badge(x.status === 'sent' ? 'Sent' : x.status === 'no_key' ? 'No key' : 'Failed', x.status === 'sent' ? 'green' : 'red', 'nodot')}${x.error ? `<div class="muted xs">${esc(String(x.error).slice(0, 120))}</div>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No emails in the last 7 days.</td></tr>'}</tbody></table></div>`}`,
      foot: `<button class="btn pri" data-a="closeTop">Close</button>`});
  };

  const noop = () => {};
  window.WebsiteSync = {sync: async () => ({ok: true}), schedule: noop, post, connected, lastInbound: cv => lastInbound(cv), importMessages: () => 0, payload: () => ({}), leadStatus: () => ''};
})();
