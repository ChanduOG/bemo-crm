/* =====================================================================
   CLIENT DOCUMENTATION SYSTEM: the 16 master templates.
   Each template has FIELDS (what the team fills in) and BODY (the standard wording).

   Wording format, one item per line:
     ## Heading            a section heading
     plain text            a paragraph; **bold** works; "3.1 text" becomes a numbered clause
     - text                a bullet
     !! text               a highlighted note
     [[key]]               puts a field's value here (a gap shows until it is filled in)
     {{form Group}}        every question in that field group, with its answer
     {{table key}} {{list key}} {{text key}}     a table, bullet list or long answer
     {{if website}} ... {{end}}                  only for that service, or only if a field has a value
     {{sign}} / {{sign client}}                  signature boxes for both sides, or the client only
     {{page}}              start a new printed page
   The Owner can edit the wording inside the CRM; the edited version is kept in settings.cds.
   ===================================================================== */
(function(){
const W = window;
const bullets = a => (a || []).filter(Boolean).join('\n');
const WEB = ['website'], AUT = ['automation'], AI = ['ai'], SW = ['software'];
const YN = ['Yes', 'No', 'Not sure'];

W.CDS_MODULES = [
  {n: 1, id: 'm1', name: 'Welcome & Intake', icon: 'hand', sub: 'Understand the client and their business.'},
  {n: 2, id: 'm2', name: 'Proposals & Contracts', icon: 'file-signature', sub: 'Define the commercial relationship.'},
  {n: 3, id: 'm3', name: 'Legal & Compliance', icon: 'shield-check', sub: 'Protect information, access and responsibilities.'},
  {n: 4, id: 'm4', name: 'Technical Documentation', icon: 'file-code-2', sub: 'Define what the team must build.'},
  {n: 5, id: 'm5', name: 'Delivery & Handover', icon: 'package-check', sub: 'Test, approve and transfer the solution.'},
  {n: 6, id: 'm6', name: 'Client Records', icon: 'archive', sub: 'Maintain the official history and evidence.'}
];
W.CDS_STAGES = ['Enquiry received', 'Discovery completed', 'Proposal issued', 'Project approved', 'Project preparation', 'Project completed'];
W.CDS_SERVICES = [['website', 'Website'], ['automation', 'Automation'], ['ai', 'AI consultancy'], ['software', 'Custom software']];

/* field: {k:key, l:label, t:type, o:options, d:default or x => value, req:1, h:hint, s:services}
   types: text (default), area, date, select, list (one per line), table (cols) */
W.CDS_TEMPLATES = [

/* ============================== 01 WELCOME & INTAKE ============================== */
{id: 'welcome', m: 1, stage: 1, scope: 'client', rule: 'Core', name: 'Client Welcome Pack', icon: 'hand',
 about: 'Who we are, how we work, communication, expectations and next steps.', end: 'issued',
 groups: [{g: 'Personalise', f: [
   {k: 'lead', l: 'Their main contact at BEMO', req: 1, d: x => x.u.name},
   {k: 'leadMail', l: 'Contact email', req: 1, d: x => x.u.email || x.C.email},
   {k: 'leadPhone', l: 'Contact phone', d: x => x.u.phone && x.u.phone !== '—' ? x.u.phone : x.C.phone},
   {k: 'hours', l: 'Working hours', req: 1, d: 'Monday to Friday, 08:00 to 17:00 South African time'},
   {k: 'reply', l: 'How fast we reply', req: 1, d: 'within one working day'},
   {k: 'next', l: 'Next steps for this client', t: 'list', req: 1, d: 'Complete the Client & Business Intake Form.\nChoose a time for your discovery call.\nSend us your logo and any documents you think will help.'}]}],
 body: `Dear [[client.contact]],
Thank you for choosing to talk to [[company]]. This pack explains who we are, how we work and what happens next. It takes about three minutes to read.
## Who we are
We build websites, business automation, AI solutions and custom software for companies that want less admin and better results. You deal directly with the people who do the work.
## How a project runs
- **1. Welcome.** You complete one short form about your business.
- **2. Discovery.** We talk through your challenges, how you work today and the result you want.
- **3. Proposal.** You receive one document with our recommended solution, the price and the timeline.
- **4. Agreement.** You sign the agreement and the scope of work, and pay the deposit. Work starts after that.
- **5. Build.** We build, show you progress and ask for your feedback at agreed points.
- **6. Handover.** You test the finished solution, approve it and receive a guide on how to use it.
## Your main contact
[[lead]] looks after your project from start to finish.
Email: [[leadMail]]
{{if leadPhone}}
Phone: [[leadPhone]]
{{end}}
Working hours: [[hours]]
## Communication
- We reply [[reply]].
- Decisions, approvals and changes are always confirmed by email, so both sides have a record.
- You will always know what we are working on and what we need from you.
## What we need from you
- One person who can make decisions and give approvals.
- Content, logins and feedback on the dates we agree. Late information moves the delivery date.
- Honest feedback early, while changes are still quick and cheap.
## What you can expect from us
- A written scope and price before any work begins.
- No surprise costs. Extra work is quoted and approved before we start it.
- Careful handling of your information and your passwords.
## Next steps
{{list next}}
We look forward to working with you.
[[company]]`},

{id: 'intake', m: 1, stage: 1, scope: 'client', rule: 'Core', name: 'Client & Business Intake Form', icon: 'clipboard-list', blankOk: 1, end: 'completed',
 about: 'Business details, representatives, contact information and billing details.',
 groups: [
  {g: 'Your business', f: [
   {k: 'regName', l: 'Registered business name', req: 1, d: x => x.c.name},
   {k: 'tradeName', l: 'Trading name, if different'},
   {k: 'regNo', l: 'Registration number', d: x => (x.c.billing || {}).regNo},
   {k: 'vatNo', l: 'VAT or tax number', d: x => (x.c.billing || {}).vatNo},
   {k: 'industry', l: 'What does your business do?', d: x => x.c.industry},
   {k: 'size', l: 'Number of employees', d: x => x.c.size},
   {k: 'website', l: 'Website', d: x => x.c.website},
   {k: 'address', l: 'Business address', t: 'area', d: x => (x.c.billing || {}).address || x.c.location}]},
  {g: 'People we will work with', f: [
   {k: 'contact', l: 'Main contact', req: 1, d: x => x.c.contact},
   {k: 'role', l: 'Job title', d: x => x.c.title},
   {k: 'email', l: 'Email address', req: 1, d: x => x.c.email},
   {k: 'phone', l: 'Phone number', d: x => x.c.phone},
   {k: 'whatsapp', l: 'WhatsApp number', d: x => x.c.whatsapp},
   {k: 'decider', l: 'Who approves work and signs agreements?', h: 'Name, job title and email'},
   {k: 'techContact', l: 'Who looks after your website, email and systems?', h: 'Name and contact details, if it is someone else'}]},
  {g: 'Billing', f: [
   {k: 'billEmail', l: 'Where should invoices go?', d: x => (x.c.billing || {}).email || x.c.email},
   {k: 'billContact', l: 'Accounts contact', d: x => (x.c.billing || {}).contact},
   {k: 'billAddress', l: 'Billing address, if different', t: 'area'},
   {k: 'po', l: 'Do you need a purchase order number on invoices?', t: 'select', o: ['Yes', 'No']},
   {k: 'currency', l: 'Preferred currency', t: 'select', o: ['ZAR', 'USD', 'EUR', 'GBP']}]},
  {g: 'Working together', f: [
   {k: 'channel', l: 'How do you prefer to be contacted?', t: 'select', o: ['Email', 'Phone', 'WhatsApp', 'Video call']},
   {k: 'times', l: 'Best days and times to reach you'},
   {k: 'need', l: 'In one or two sentences, what do you need help with?', t: 'area'}]}],
 body: `Please complete what you can. If you are unsure about a question, leave it and we will go through it together.
## 1. Your business
{{form Your business}}
## 2. People we will work with
{{form People we will work with}}
## 3. Billing
{{form Billing}}
## 4. Working together
{{form Working together}}
## Confirmation
The information above is correct to the best of my knowledge. I understand that [[company]] uses it to prepare for, quote and deliver our work, as explained in its Privacy Notice.
{{sign client}}`},

{id: 'discovery', m: 1, stage: 2, scope: 'project', rule: 'Core', name: 'Discovery & Requirements Questionnaire', icon: 'compass', blankOk: 1, end: 'completed', adapts: 1,
 about: 'Business challenges, current processes, desired outcomes and project requirements. Shows only the questions for the chosen service.',
 groups: [
  {g: 'The business need', f: [
   {k: 'challenge', l: 'What is the main problem you want to solve?', t: 'area', req: 1, d: x => x.p.description},
   {k: 'today', l: 'How do you handle it today?', t: 'area'},
   {k: 'cost', l: 'What does the problem cost you in time, money or lost customers?', t: 'area'},
   {k: 'outcome', l: 'What must be different when the project is finished?', t: 'area', req: 1},
   {k: 'measure', l: 'How will you know it worked?', h: 'A number, if possible'},
   {k: 'deadline', l: 'Is there a date it must be ready by, and why?'},
   {k: 'budget', l: 'What budget have you set aside?'},
   {k: 'decide', l: 'Who else is involved in the decision?'}]},
  {g: 'Website', s: WEB, f: [
   {k: 'wGoal', l: 'What should visitors do on the website?', h: 'Call, book, buy, request a quote', t: 'area'},
   {k: 'wAudience', l: 'Who are the visitors you want to attract?', t: 'area'},
   {k: 'wPages', l: 'Which pages do you need?', t: 'list'},
   {k: 'wContent', l: 'Do you have text, photos and a logo, or must we create them?', t: 'area'},
   {k: 'wBrand', l: 'Brand colours and fonts, and websites you like', t: 'area'},
   {k: 'wFunctions', l: 'What must the website be able to do?', h: 'Forms, bookings, payments, client login, languages', t: 'area'},
   {k: 'wDomain', l: 'Who manages your domain name, hosting and email?', t: 'area'}]},
  {g: 'Automation', s: AUT, f: [
   {k: 'aTasks', l: 'Which tasks do you repeat every day or week?', t: 'list'},
   {k: 'aFlow', l: 'Describe the main process step by step, from start to finish', t: 'area'},
   {k: 'aVolume', l: 'How often does it happen, and how long does it take each time?'},
   {k: 'aTools', l: 'Which software is involved?', t: 'list'},
   {k: 'aErrors', l: 'Where do mistakes or delays happen?', t: 'area'},
   {k: 'aHuman', l: 'Which steps must a person still check or approve?', t: 'area'},
   {k: 'aResult', l: 'What should happen automatically when we are done?', t: 'area'}]},
  {g: 'AI', s: AI, f: [
   {k: 'iUse', l: 'Where do you think AI could help your business?', t: 'area'},
   {k: 'iData', l: 'What information would the AI work with, and where is it kept?', t: 'area'},
   {k: 'iQuality', l: 'How complete and up to date is that information?', t: 'area'},
   {k: 'iUsers', l: 'Who will use it, your staff or your customers?'},
   {k: 'iRisk', l: 'What would happen if the AI gave a wrong answer?', t: 'area'},
   {k: 'iNow', l: 'Which AI tools do you already use, if any?'}]},
  {g: 'Custom software', s: SW, f: [
   {k: 'sUsers', l: 'Who will use the system, and how many people?', t: 'area'},
   {k: 'sRoles', l: 'What may each type of user see and do?', t: 'area'},
   {k: 'sFeatures', l: 'Which features must it have from day one?', t: 'list'},
   {k: 'sLater', l: 'Which features can wait?', t: 'list'},
   {k: 'sFlow', l: 'Describe the main workflow from start to finish', t: 'area'},
   {k: 'sConnect', l: 'Which other systems must it connect to?', t: 'list'},
   {k: 'sReports', l: 'Which reports or exports do you need?', t: 'area'}]},
  {g: 'Information and access', f: [
   {k: 'personal', l: 'Will we handle personal information about your customers or staff?', t: 'select', o: YN, h: 'Names, contact details, ID numbers, health or financial information', flag: 'personal'},
   {k: 'personalWhat', l: 'If yes, what kind of information?', t: 'area'},
   {k: 'needAccess', l: 'Will we need access to your accounts or systems?', t: 'select', o: YN, flag: 'access'},
   {k: 'accessWhat', l: 'If yes, which ones?', t: 'list'},
   {k: 'rules', l: 'Are there industry rules or company policies we must follow?', t: 'area'}]}],
 body: `These questions help us recommend the right solution. Short answers are fine. We will go through them together on the discovery call.
## The business need
{{form The business need}}
{{if website}}
## Website
{{form Website}}
{{end}}
{{if automation}}
## Automation
{{form Automation}}
{{end}}
{{if ai}}
## AI
{{form AI}}
{{end}}
{{if software}}
## Custom software
{{form Custom software}}
{{end}}
## Information and access
{{form Information and access}}`},

/* ============================== 02 PROPOSALS & CONTRACTS ============================== */
{id: 'proposal', m: 2, stage: 3, scope: 'project', rule: 'Core', name: 'Service Proposal & Quotation', icon: 'file-text', sign: 'client', commercial: 1,
 about: 'Recommended solution, deliverables, pricing, estimated timeline and validity, in one document.',
 groups: [
  {g: 'The solution', f: [
   {k: 'title', l: 'Project title', req: 1, d: x => x.p.name || x.q.title},
   {k: 'need', l: 'What the client needs', t: 'area', req: 1, d: x => [x.prev('discovery').challenge, x.prev('discovery').outcome].filter(Boolean).join('\n') || x.p.description || x.q.description},
   {k: 'solution', l: 'What we recommend', t: 'area', req: 1, d: x => x.q.description},
   {k: 'deliverables', l: 'What they will receive', t: 'list', req: 1, d: x => bullets(x.q.scope) || bullets((x.p.workstreams || []).map(w => w.name))},
   {k: 'excluded', l: 'What is not included', t: 'list', d: 'Work that is not listed in this proposal.\nFees charged by other companies, such as domain names, hosting, software licences and messaging costs, unless listed below.'}]},
  {g: 'Price and timeline', f: [
   {k: 'prices', l: 'Price breakdown', t: 'table', req: 1, cols: ['Description', 'Amount'], w: [70, 30], d: x => (x.q.items || []).map(i => [i.desc + (i.qty > 1 ? ' (' + i.qty + ')' : ''), fmtR(i.qty * i.price, true)])},
   {k: 'total', l: 'Total price', req: 1, d: x => x.q.id ? fmtR(calc.quote(x.q).total, true) + (x.q.vat ? ' including VAT' : '') : ''},
   {k: 'payments', l: 'Payment schedule', t: 'table', req: 1, cols: ['When', 'Amount'], w: [70, 30], d: x => { const d = x.F.depositPct || 40; const t = x.q.id ? calc.quote(x.q).total : 0; return [['Deposit, before work starts', d + '%' + (t ? ' (' + fmtR(t * d / 100, true) + ')' : '')], ['Balance, when the project is approved and before final handover', (100 - d) + '%' + (t ? ' (' + fmtR(t - t * d / 100, true) + ')' : '')]]; }},
   {k: 'timeline', l: 'Estimated timeline', t: 'table', req: 1, cols: ['Stage', 'Estimated time'], w: [65, 35], d: [['Planning and design', ''], ['Build', ''], ['Testing and changes', ''], ['Launch and handover', '']]},
   {k: 'valid', l: 'Valid until', t: 'date', req: 1, d: x => addDays(x.q.sent || TODAY, x.q.validDays || 30)},
   {k: 'quoteRef', l: 'CRM quote number', d: x => x.q.id}]}],
 body: `## [[title]]
{{if quoteRef}}
Quotation reference: [[quoteRef]]
{{end}}
## What you need
{{text need}}
## What we recommend
{{text solution}}
## What you will receive
{{list deliverables}}
## What is not included
{{list excluded}}
## Price
{{table prices}}
**Total: [[total]]**
## Payment schedule
{{table payments}}
## Estimated timeline
{{table timeline}}
The timeline starts once we have the signed agreement, the deposit and the information we need from you.
## Validity
This proposal is valid until [[valid]]. After that date we may need to confirm the price and timeline again.
## Acceptance
By signing below, [[client]] accepts this proposal. The work is governed by the Service Agreement and the Statement of Work that follow.
{{sign client}}`},

{id: 'agreement', m: 2, stage: 4, scope: 'client', rule: 'Core', name: 'Service Agreement', icon: 'scale', sign: 'both', legal: 1, commercial: 1,
 about: 'The broader relationship: payment, confidentiality, intellectual property, liability and termination. One per client, covering every project.',
 tip: 'This agreement transfers copyright to the client. South African law requires a signed written transfer, so BEMO should sign it by hand or with an advanced electronic signature. A typed name may not be enough. Confirm this with your attorney.',
 groups: [
  {g: 'The client', f: [
   {k: 'cReg', l: 'Client registration number', d: x => (x.c.billing || {}).regNo || x.prev('intake').regNo},
   {k: 'cAddr', l: 'Client address', t: 'area', req: 1, d: x => (x.c.billing || {}).address || x.prev('intake').address || x.c.location},
   {k: 'cSign', l: 'Who signs for the client', req: 1, d: x => x.c.contact},
   {k: 'cNotice', l: 'Client email for notices', req: 1, d: x => x.c.email}]},
  {g: 'Terms', f: [
   {k: 'start', l: 'Start date', t: 'date', req: 1, d: () => TODAY},
   {k: 'payDays', l: 'Days to pay an invoice', req: 1, d: '7'},
   {k: 'fixDays', l: 'Days of free fixes after handover', req: 1, d: '30'},
   {k: 'notice', l: 'Notice period to end the agreement', req: 1, d: '30 days'},
   {k: 'court', l: 'Law and courts', req: 1, d: 'the Republic of South Africa'},
   {k: 'allowPortfolio', l: 'May we show the finished work in our portfolio?', t: 'select', o: ['Yes', 'No'], d: 'Yes'}]}],
 body: `This agreement is between **[[company]]** ([[company.reg]]) of [[company.address]] ("BEMO", "we") and **[[client]]**{{if cReg}} (registration number [[cReg]]){{end}} of [[cAddr]] ("the Client", "you"). It starts on [[start]].
## 1. How this agreement works
1.1 This agreement sets the terms for all work we do for you.
1.2 Each project is described in a Statement of Work ("SOW") signed by both of us. The SOW says what we will deliver, what is excluded, the milestones and how you approve the work. The price is in the proposal you accepted.
1.3 If a SOW and this agreement differ, this agreement applies, unless the SOW says clearly which clause it changes.
## 2. Our responsibilities
2.1 We will do the work with reasonable skill and care, and deliver what the SOW describes.
2.2 We will tell you early if something could delay the work or change the price.
2.3 We may use subcontractors. We stay responsible for their work.
## 3. Your responsibilities
3.1 You will give us the information, content, access, decisions and approvals we need on the dates agreed.
3.2 You confirm that you have the right to use everything you give us, including text, images, data and software.
3.3 If something we need from you is late, the delivery dates move by at least the same amount of time.
## 4. Price and payment
4.1 You will pay the amounts and deposit set out in the accepted proposal. Work starts once the deposit has cleared.
4.2 Invoices are payable within [[payDays]] days of the invoice date.
4.3 If an invoice is overdue, we may pause work after giving you written notice, and may charge interest at the maximum rate the law allows.
4.4 Fees charged by other companies, such as hosting, domains, licences and messaging, are for your account unless the proposal says they are included.
4.5 Deposits pay for work already done and time reserved. If you cancel, we refund only the part of the deposit that is more than the value of the work done up to that date.
## 5. Changes
5.1 Any change to the agreed scope must be confirmed in writing, with its effect on price and time, before we start it.
## 6. Approval of work
6.1 When we ask you to review work, you have the number of days given in the SOW to approve it or tell us in writing what does not match the SOW.
6.2 If we hear nothing in that time, we will send one written reminder. If there is still no answer five working days after the reminder, the work is treated as approved.
6.3 For [[fixDays]] days after handover we fix, free of charge, anything that does not work as the SOW describes. This does not cover changes you ask for, or problems caused by other people's changes or other companies' services.
## 7. Ownership
7.1 Once you have paid in full for a project, we transfer to you the ownership of the final work made specially for you under that SOW. Until then it remains ours.
7.2 We keep ownership of our existing tools, templates, code libraries and know-how. Where these form part of your work, you may use them in it permanently and at no extra cost.
7.3 Software and services from other companies, including open-source software, remain subject to their own licences.
7.4 You keep ownership of everything you give us.
{{if allowPortfolio}}
7.5 We may name you as a client and show the finished public work in our portfolio, unless you ask us in writing not to.
{{end}}
## 8. Confidentiality
8.1 Each of us will keep the other's confidential information private, use it only for our work together, and share it only with people who need it and are bound to protect it.
8.2 This does not apply to information that is already public, was already known, or must be disclosed by law.
8.3 This duty continues for five years after this agreement ends. For personal information and trade secrets it continues for as long as the law protects them.
## 9. Personal information
9.1 Both of us will follow the data protection laws that apply to us, including the Protection of Personal Information Act 4 of 2013 ("POPIA") and, where it applies, the GDPR or UK GDPR.
9.2 If we process personal information for you, we will also sign a Data Processing Agreement before that processing starts.
## 10. AI and other companies' services
10.1 Some solutions use AI or services run by other companies. AI can make mistakes. You must check important results before you rely on them.
10.2 We do not control other companies' services, and are not responsible when they change their prices, features or availability. We will help you find a solution, which may be extra work under clause 5.
## 11. Our liability
!! Please read this clause carefully. It limits what you can claim from us.
11.1 **Our total liability for any claim connected to a project is limited to the amount you paid us for that project in the 12 months before the claim arose.**
11.2 **Neither of us is liable to the other for lost profit, lost business, or indirect or consequential loss.**
11.3 These limits do not apply to fraud, wilful misconduct or gross negligence, to your duty to pay us, or to anything the law does not allow us to limit.
## 12. Ending the agreement
12.1 Either of us may end this agreement, or a SOW, by giving written notice of [[notice]].
12.2 Either of us may end it immediately if the other seriously breaks it and does not fix the problem within 10 working days of written notice.
12.3 When it ends, you pay for work done up to that date. We hand over the work you have paid for, and return or delete your information and access, unless the law requires us to keep it.
12.4 Clauses 4, 7, 8, 9, 11 and 13 continue after this agreement ends.
## 13. Disputes
13.1 We will first try to resolve any dispute through a discussion between senior people on both sides, within 10 working days.
13.2 If that fails, either of us may propose mediation before going to court. This does not stop either of us from seeking urgent relief.
13.3 This agreement is governed by the law of [[court]], and its courts have jurisdiction.
## 14. General
14.1 Neither of us is responsible for delays caused by events outside our reasonable control, such as power or internet failures, natural disasters or government action. The affected side must tell the other promptly.
14.2 Neither of us may transfer this agreement to someone else without the other's written permission.
14.3 This agreement and its SOWs are the whole agreement between us. Changes are valid only in writing and signed by both of us.
14.4 If one clause cannot be enforced, the rest still applies.
14.5 Formal notices go by email to [[company.email]] for BEMO and [[cNotice]] for the Client.
{{sign}}`},

{id: 'sow', m: 2, stage: 4, scope: 'project', rule: 'Core', name: 'Statement of Work (SOW)', icon: 'list-checks', sign: 'both', legal: 1,
 about: 'The specific project scope, deliverables, exclusions, milestones and acceptance criteria.',
 groups: [
  {g: 'Scope', f: [
   {k: 'title', l: 'Project name', req: 1, d: x => x.p.name || x.prev('proposal').title || x.q.title},
   {k: 'goal', l: 'Purpose of the project', t: 'area', req: 1, d: x => x.prev('discovery').outcome || x.prev('proposal').solution || x.p.description},
   {k: 'deliverables', l: 'Deliverables and how each is accepted', t: 'table', req: 1, cols: ['Deliverable', 'It is accepted when'], w: [42, 58], d: x => String(x.prev('proposal').deliverables || bullets(x.q.scope) || '').split('\n').filter(Boolean).map(d => [d, ''])},
   {k: 'excluded', l: 'Not included', t: 'list', req: 1, d: x => x.prev('proposal').excluded},
   {k: 'assume', l: 'Assumptions', t: 'list', d: 'The client supplies all text, images and logins on the dates below.\nOne person at the client gives all approvals.'}]},
  {g: 'Plan', f: [
   {k: 'milestones', l: 'Milestones', t: 'table', req: 1, cols: ['Milestone', 'Date', 'Responsible'], w: [50, 25, 25], d: x => (x.p.milestones || []).map(m => [m.name, fmtD(m.date), 'BEMO'])},
   {k: 'needs', l: 'What we need from the client', t: 'table', req: 1, cols: ['Item', 'Needed by'], w: [70, 30], d: [['Deposit paid', ''], ['Logo, text and images', ''], ['Access to the systems listed in the access form', '']]},
   {k: 'rounds', l: 'Rounds of changes included', req: 1, d: '2'},
   {k: 'review', l: 'Working days to review work', req: 1, d: '5'},
   {k: 'ours', l: 'Project lead at BEMO', req: 1, d: x => uname(x.p.pm) || x.u.name},
   {k: 'theirs', l: 'Client approver', req: 1, d: x => x.p.clientContact || x.prev('intake').decider || x.c.contact},
   {k: 'ref', l: 'Accepted proposal number', req: 1, d: x => x.prevId('proposal') || x.q.id, h: 'The price and payment dates are in that document'}]}],
 body: `This Statement of Work describes one project for **[[client]]**. It forms part of the Service Agreement between the Client and [[company]].
## 1. Project
**[[title]]**
{{text goal}}
## 2. Deliverables and acceptance
{{table deliverables}}
## 3. Not included
{{list excluded}}
## 4. Assumptions
{{list assume}}
## 5. Milestones
{{table milestones}}
## 6. What we need from you
{{table needs}}
If any of these is late, the dates above move by at least the same time.
## 7. Changes and approval
7.1 The price includes [[rounds]] rounds of changes to the agreed deliverables. More rounds, or anything new, is quoted and approved in writing before we start it.
7.2 You have [[review]] working days to review each deliverable. Clause 6 of the Service Agreement explains what happens after that.
## 8. People
BEMO project lead: [[ours]]
Client approver: [[theirs]]
## 9. Price
The price and payment schedule are in proposal [[ref]], which the Client has accepted.
{{sign}}`},

/* ============================== 03 LEGAL & COMPLIANCE ============================== */
{id: 'nda', m: 3, stage: 2, scope: 'client', rule: 'Conditional', name: 'Non-Disclosure Agreement (NDA)', icon: 'lock', sign: 'both', legal: 1, when: 'nda', whenText: 'Only if confidential information is shared before the Service Agreement is signed.',
 about: 'Protects confidential business information and discussions, in both directions.',
 groups: [{g: 'Details', f: [
   {k: 'cAddr', l: 'Client address', t: 'area', req: 1, d: x => (x.c.billing || {}).address || x.prev('intake').address || x.c.location},
   {k: 'cSign', l: 'Who signs for the client', req: 1, d: x => x.c.contact},
   {k: 'purpose', l: 'Why information is being shared', t: 'area', req: 1, d: 'To discuss and plan a possible project between the parties.'},
   {k: 'start', l: 'Start date', t: 'date', req: 1, d: () => TODAY},
   {k: 'years', l: 'How many years it lasts', req: 1, d: '3'},
   {k: 'court', l: 'Law and courts', req: 1, d: 'the Republic of South Africa'}]}],
 body: `This agreement is between **[[company]]** of [[company.address]] and **[[client]]** of [[cAddr]]. It starts on [[start]] and protects both sides equally.
## 1. Purpose
{{text purpose}}
## 2. What is confidential
2.1 "Confidential information" means any business, technical, financial, customer or personal information that one side shares with the other, in any form, that is marked confidential or that a reasonable person would treat as confidential.
2.2 It does not include information that is or becomes public without a breach of this agreement, was already lawfully known to the receiver, was received lawfully from someone else, or was developed independently.
## 3. What each side promises
3.1 To use the information only for the purpose above.
3.2 To protect it with at least the same care used for its own confidential information, and never less than reasonable care.
3.3 To share it only with employees, contractors and advisers who need it and who must also keep it confidential.
3.4 To tell the other side promptly if the information is lost, or seen by someone who should not have seen it.
## 4. Disclosure required by law
If the law requires one side to disclose information, it will tell the other side first where that is allowed, and disclose only what is required.
## 5. Returning information
When asked in writing, the receiver will return or securely delete the information within 10 working days. It may keep one copy if the law requires it, and that copy stays confidential.
## 6. No other rights
Sharing information does not transfer ownership, grant a licence, or oblige either side to enter into another agreement.
## 7. How long it lasts
This agreement lasts [[years]] years from the start date. The duty to protect personal information and trade secrets continues for as long as the law protects them.
## 8. General
8.1 A breach may cause harm that money cannot repair, so either side may ask a court for an urgent order.
8.2 This agreement is governed by the law of [[court]], and its courts have jurisdiction.
8.3 Changes are valid only in writing and signed by both sides.
{{sign}}`},

{id: 'dpa', m: 3, stage: 4, scope: 'project', rule: 'Conditional', name: 'Data Processing Agreement (DPA)', icon: 'database', sign: 'both', legal: 1, when: 'personal', whenText: 'Needed when we handle personal information on the client’s behalf.',
 about: 'Responsibilities when BEMO processes personal information for a client.',
 tip: 'For clients in the EU or UK, the standard contractual clauses in section 8 must be completed and attached before personal information comes to South Africa. Ask your attorney for the right set.',
 groups: [
  {g: 'The processing', f: [
   {k: 'service', l: 'What we do with the information', t: 'area', req: 1, d: x => x.p.name ? 'Building, testing and supporting: ' + x.p.name : ''},
   {k: 'people', l: 'Whose information it is', t: 'list', req: 1, d: 'Customers of the Client\nEmployees of the Client'},
   {k: 'types', l: 'Types of information', t: 'list', req: 1, d: x => x.prev('discovery').personalWhat || 'Names\nEmail addresses and phone numbers'},
   {k: 'special', l: 'Special or sensitive information', req: 1, d: 'None', h: 'Health, religion, race, biometrics, criminal records or children’s information'},
   {k: 'subs', l: 'Other companies we use to process it', t: 'table', req: 1, cols: ['Company', 'What it does', 'Where'], w: [30, 45, 25], d: [['', '', '']]}]},
  {g: 'Terms', f: [
   {k: 'cSign', l: 'Who signs for the client', req: 1, d: x => x.c.contact},
   {k: 'privacyMail', l: 'Client contact for privacy matters', req: 1, d: x => x.c.email},
   {k: 'breach', l: 'We report a breach within', req: 1, d: '24 hours'},
   {k: 'deleteDays', l: 'Days to delete information at the end', req: 1, d: '30'}]}],
 body: `This agreement is between **[[client]]** ("the Client") and **[[company]]** ("BEMO"). It applies whenever BEMO processes personal information for the Client, and forms part of the Service Agreement.
## 1. Roles
1.1 The Client decides why and how the personal information is used. It is the responsible party under POPIA, and the controller under the GDPR and UK GDPR.
1.2 BEMO processes the information only for the Client. It is the operator under POPIA, and the processor under the GDPR and UK GDPR.
## 2. The processing
{{text service}}
**Whose information**
{{list people}}
**Types of information**
{{list types}}
**Special or sensitive information:** [[special]]
The processing lasts for as long as BEMO provides the service.
## 3. What BEMO promises
3.1 To process the information only on the Client's written instructions, including this agreement, unless the law requires otherwise. We will tell the Client if we believe an instruction breaks the law.
3.2 To keep the information confidential, and make sure everyone who works with it is bound to do the same.
3.3 To help the Client answer requests from people about their information, and to pass on any request we receive without delay.
3.4 To give the Client reasonable help with security, breach reporting, impact assessments and questions from regulators.
3.5 To give the Client the information it reasonably needs to check that we follow this agreement, and to allow an audit on reasonable notice.
## 4. Security
BEMO keeps reasonable technical and organisational safeguards, including:
- Access only for people who need it, with individual accounts.
- Two-step sign-in on the services we use, where the service offers it.
- Encrypted connections when information is sent.
- Removing access when a person or project no longer needs it.
- Using test data instead of real personal information where practical.
## 5. Breaches
5.1 If we have reason to believe that someone has accessed or obtained the information without permission, we will tell the Client without delay, and no later than [[breach]] after we become aware of it.
5.2 We will explain what happened, what information is affected and what we are doing about it, and will help the Client notify regulators and affected people.
5.3 Notices go to [[privacyMail]].
## 6. Other companies we use
{{table subs}}
6.1 The Client agrees to the companies listed above. We will give the Client at least 14 days' notice before adding or replacing one, so that the Client can object on reasonable grounds.
6.2 We will have a written agreement with each of them that gives the information the same protection, and we stay responsible for what they do with it.
## 7. The Client's responsibilities
The Client confirms that it may lawfully collect the information and share it with us, and that it has told people what the law requires.
## 8. Sending information to other countries
8.1 We will send the information to another country only where the law allows it, with protection similar to POPIA.
8.2 Where the GDPR or UK GDPR applies and information comes to South Africa, the European Commission's standard contractual clauses, with the UK Addendum for UK information, must be completed and attached. They apply ahead of this agreement.
## 9. When the work ends
Within [[deleteDays]] days after the work ends, we will return or securely delete the information, as the Client chooses, and confirm this in writing. We may keep what the law requires us to keep.
## 10. General
This agreement lasts for as long as we hold the Client's personal information. If it differs from the Service Agreement on personal information, this agreement applies.
{{sign}}`},

{id: 'privacy', m: 3, stage: 0, scope: 'company', rule: 'Company-wide', name: 'Privacy Notice', icon: 'eye', legal: 1, end: 'issued',
 about: 'How BEMO-SOLUTIONS collects and uses personal information. One notice for the whole company.',
 tip: 'Keep this in step with the privacy policy on your website. Both must say the same thing.',
 groups: [{g: 'Details', f: [
   {k: 'officer', l: 'Information Officer', req: 1, d: x => x.C.infoOfficer},
   {k: 'mail', l: 'Privacy contact email', req: 1, d: x => x.C.email},
   {k: 'keepLead', l: 'How long we keep enquiries', req: 1, d: '24 months after our last contact'},
   {k: 'keepClient', l: 'How long we keep client records', req: 1, d: 'five years after our work together ends'},
   {k: 'from', l: 'Applies from', t: 'date', req: 1, d: () => TODAY}]}],
 body: `This notice explains how [[company]] uses personal information. It applies from [[from]].
## 1. Who we are
[[company]] ([[company.reg]]), [[company.address]], is responsible for the information described here.
Information Officer: [[officer]]
Email: [[mail]]
## 2. What we collect
- Contact details: your name, job title, company, email address and phone number.
- What you tell us about your business and your project.
- Messages, meeting notes, proposals, agreements and approvals.
- Billing details and payment records. We do not store card numbers.
- Public business contact details, when we look for companies that our services could help.
We get this information from you, from your company, from your website and from public business sources.
## 3. Why we use it
- To answer enquiries, prepare proposals and deliver our work.
- To send invoices and keep the records the law requires.
- To contact businesses about services that may be relevant to them. You can ask us to stop at any time.
- To keep our systems safe and improve our service.
We use it because it is needed for an agreement with you, because the law requires it, because we have a legitimate business interest, or because you gave consent.
## 4. Who we share it with
We share information only with service providers who help us run our business, such as email, hosting, database and accounting providers, with professional advisers, and where the law requires it. They may use it only for that purpose. We never sell personal information.
## 5. Other countries
Some of our service providers keep information outside South Africa. We use providers that must protect it to a standard similar to POPIA.
## 6. How long we keep it
- Enquiries that do not become clients: [[keepLead]].
- Client records: [[keepClient]], or longer if the law requires it.
After that we delete the information or remove anything that identifies you.
## 7. How we protect it
We limit access to people who need it, use individual accounts with two-step sign-in where available, and use encrypted connections. If a breach affects your information, we will tell you and the Information Regulator as the law requires.
## 8. Your rights
You may ask to see, correct or delete your information, object to how we use it, or withdraw your consent. Email [[mail]]. We may need to confirm who you are first.
You may also complain to the Information Regulator of South Africa. If you are in the European Union or the United Kingdom, you may complain to your local data protection authority.`},

{id: 'access', m: 3, stage: 5, scope: 'project', rule: 'Conditional', name: 'System Access & Authorisation Form', icon: 'key-round', sign: 'client', when: 'access', whenText: 'Needed when we must sign in to the client’s accounts or systems.',
 about: 'Written permission to access specified accounts, platforms and infrastructure.',
 tip: 'Never write a password in this form or anywhere in the CRM. When the form is signed, each system is added to the client’s access register automatically.',
 groups: [{g: 'Access', f: [
   {k: 'systems', l: 'Systems we may access', t: 'table', req: 1, cols: ['System', 'Account or address', 'Level of access'], w: [32, 36, 32], d: x => { const a = String(x.prev('discovery').accessWhat || '').split('\n').filter(Boolean); return a.length ? a.map(s => [s, '', '']) : [['', '', '']]; }},
   {k: 'purpose', l: 'Why we need access', t: 'area', req: 1, d: x => x.p.name ? 'To build, test and launch: ' + x.p.name : ''},
   {k: 'team', l: 'People at BEMO who will have access', t: 'list', req: 1, d: x => bullets([...new Set([x.p.pm, x.p.tech].concat(x.p.team || []).filter(Boolean))].map(uname)) || x.u.name},
   {k: 'from', l: 'Access starts', t: 'date', req: 1, d: x => x.p.start || TODAY},
   {k: 'to', l: 'Access ends', t: 'date', req: 1, d: x => x.p.target ? addDays(x.p.target, 30) : addDays(TODAY, 90)},
   {k: 'cSign', l: 'Who gives permission', req: 1, d: x => x.c.contact}]}],
 body: `**[[client]]** gives [[company]] permission to access the systems below, for the purpose and period described in this form.
!! Please do not write passwords on this form. Invite us as a user wherever the system allows it, or share the password through a password manager.
## 1. Systems
{{table systems}}
## 2. Purpose
{{text purpose}}
## 3. Who will have access
{{list team}}
## 4. Period
From [[from]] to [[to]]. You can withdraw this permission at any time by telling us in writing.
## 5. What we promise
- We use the access only for the purpose above.
- We do not share it with anyone who is not listed here without your permission.
- We do not change settings or data that are not part of the project without asking you.
- We tell you without delay if we think an account has been misused.
- We ask you to remove our access when the work is finished, and delete any login details we hold.
## 6. What we ask of you
- Give us only the level of access we need.
- Keep your own administrator account and a recent backup.
- Remove our access, or change the passwords, when the period ends.
## Authorisation
I confirm that I have the authority to give this permission.
{{sign client}}`},

/* ============================== 04 TECHNICAL DOCUMENTATION ============================== */
{id: 'spec', m: 4, stage: 5, scope: 'project', rule: 'Core', name: 'Technical Requirements & Discovery Specification', icon: 'file-code-2', internal: 1, adapts: 1, when: 'tech', whenText: 'For every project where something is built.',
 about: 'Detailed functional requirements, workflows, integrations and dependencies. Internal.',
 groups: [
  {g: 'Overview', f: [
   {k: 'summary', l: 'What we are building, in two or three sentences', t: 'area', req: 1, d: x => x.prev('sow').goal || x.prev('proposal').solution || x.p.description},
   {k: 'users', l: 'Who uses it', t: 'area', req: 1, d: x => x.prev('discovery').sUsers || x.prev('discovery').wAudience || x.prev('discovery').iUsers},
   {k: 'reqs', l: 'Requirements', t: 'table', req: 1, cols: ['No.', 'The solution must', 'Priority'], w: [12, 66, 22], d: x => ((x.prev('sow').deliverables || []).map((r, i) => ['R' + (i + 1), r[0], 'Must have']))}]},
  {g: 'Website', s: WEB, f: [
   {k: 'sitemap', l: 'Sitemap', t: 'list', d: x => x.prev('discovery').wPages},
   {k: 'pages', l: 'Page requirements', t: 'table', cols: ['Page', 'Purpose and content', 'Main action'], w: [22, 50, 28], d: x => String(x.prev('discovery').wPages || '').split('\n').filter(Boolean).map(p => [p, '', ''])},
   {k: 'design', l: 'Design and functionality', t: 'area', d: x => [x.prev('discovery').wBrand, x.prev('discovery').wFunctions].filter(Boolean).join('\n')},
   {k: 'hosting', l: 'Hosting and domain', t: 'area', d: x => x.prev('discovery').wDomain},
   {k: 'webInt', l: 'Third-party integrations', t: 'list'},
   {k: 'assets', l: 'Content and assets, and who supplies them', t: 'area', d: x => x.prev('discovery').wContent}]},
  {g: 'Automation', s: AUT, f: [
   {k: 'flowNow', l: 'Existing workflow', t: 'area', d: x => x.prev('discovery').aFlow},
   {k: 'flowNew', l: 'Proposed automated workflow', t: 'area', d: x => x.prev('discovery').aResult},
   {k: 'trigger', l: 'Trigger events', t: 'list'},
   {k: 'apps', l: 'Applications and how each connects', t: 'table', cols: ['Application', 'Used for', 'API and sign-in method'], w: [28, 36, 36], d: x => String(x.prev('discovery').aTools || '').split('\n').filter(Boolean).map(a => [a, '', ''])},
   {k: 'dataMove', l: 'Data movement', t: 'table', cols: ['From', 'To', 'What is sent'], w: [28, 28, 44]},
   {k: 'errors', l: 'Error handling: what happens, and who is told', t: 'area'},
   {k: 'human', l: 'Human approval points', t: 'list', d: x => x.prev('discovery').aHuman}]},
  {g: 'AI', s: AI, f: [
   {k: 'useCase', l: 'Use case and expected result', t: 'area', d: x => x.prev('discovery').iUse},
   {k: 'aiData', l: 'Data sources, quality and permission to use them', t: 'area', d: x => [x.prev('discovery').iData, x.prev('discovery').iQuality].filter(Boolean).join('\n')},
   {k: 'model', l: 'Model or service, and expected monthly cost', t: 'area'},
   {k: 'guard', l: 'Limits: what the AI must never do, and when a person takes over', t: 'area', d: x => x.prev('discovery').iRisk},
   {k: 'aiTest', l: 'How we measure whether the answers are good enough', t: 'area'}]},
  {g: 'Custom software', s: SW, f: [
   {k: 'features', l: 'Features', t: 'table', cols: ['Feature', 'What it does', 'Phase'], w: [28, 54, 18], d: x => String(x.prev('discovery').sFeatures || '').split('\n').filter(Boolean).map(f => [f, '', '1'])},
   {k: 'roles', l: 'User types and permissions', t: 'table', cols: ['User type', 'May see', 'May change'], w: [26, 37, 37]},
   {k: 'swFlow', l: 'Main workflow', t: 'area', d: x => x.prev('discovery').sFlow},
   {k: 'records', l: 'Information stored', t: 'area'},
   {k: 'swInt', l: 'Integrations', t: 'list', d: x => x.prev('discovery').sConnect}]},
  {g: 'Risks and dependencies', f: [
   {k: 'limits', l: 'Limitations and dependencies', t: 'list', req: 1},
   {k: 'personalInfo', l: 'Personal information involved, and how it is protected', t: 'area', req: 1, d: x => x.prev('discovery').personal === 'No' ? 'None' : x.prev('discovery').personalWhat},
   {k: 'open', l: 'Open questions', t: 'table', cols: ['Question', 'Who answers', 'By when'], w: [56, 24, 20]}]}],
 body: `## 1. Overview
{{text summary}}
**Who uses it**
{{text users}}
## 2. Requirements
{{table reqs}}
{{if website}}
## Website
**Sitemap**
{{list sitemap}}
**Page requirements**
{{table pages}}
**Design and functionality**
{{text design}}
**Hosting and domain**
{{text hosting}}
**Third-party integrations**
{{list webInt}}
**Content and assets**
{{text assets}}
{{end}}
{{if automation}}
## Automation
**Existing workflow**
{{text flowNow}}
**Proposed automated workflow**
{{text flowNew}}
**Trigger events**
{{list trigger}}
**Applications and integrations**
{{table apps}}
**Data movement**
{{table dataMove}}
**Error handling**
{{text errors}}
**Human approval points**
{{list human}}
{{end}}
{{if ai}}
## AI
**Use case**
{{text useCase}}
**Data**
{{text aiData}}
**Model and cost**
{{text model}}
**Limits and human takeover**
{{text guard}}
**Measuring quality**
{{text aiTest}}
{{end}}
{{if software}}
## Custom software
**Features**
{{table features}}
**User types and permissions**
{{table roles}}
**Main workflow**
{{text swFlow}}
**Information stored**
{{text records}}
**Integrations**
{{list swInt}}
{{end}}
## Limitations and dependencies
{{list limits}}
## Personal information
{{text personalInfo}}
{{if open}}
## Open questions
{{table open}}
{{end}}`},

{id: 'arch', m: 4, stage: 5, scope: 'project', rule: 'Conditional', name: 'Solution Architecture & Implementation Plan', icon: 'network', internal: 1, when: 'complex', whenText: 'For projects that connect several systems or have more than one stage.',
 about: 'System architecture, technology choices, integrations and implementation approach. Internal.',
 groups: [
  {g: 'Architecture', f: [
   {k: 'overview', l: 'How the system fits together', t: 'area', req: 1, d: x => x.prev('spec').summary},
   {k: 'parts', l: 'Components', t: 'table', req: 1, cols: ['Component', 'What it does', 'Technology'], w: [26, 44, 30]},
   {k: 'why', l: 'Technology choices', t: 'table', cols: ['We chose', 'Instead of', 'Because'], w: [25, 25, 50]},
   {k: 'links', l: 'Connections between systems', t: 'table', cols: ['From', 'To', 'Method and sign-in'], w: [28, 28, 44], d: x => (x.prev('spec').apps || []).map(r => [r[0], '', r[2]])},
   {k: 'env', l: 'Where it runs', t: 'table', req: 1, cols: ['Environment', 'Address or location', 'Who has access'], w: [24, 46, 30], d: [['Test', '', ''], ['Live', '', '']]},
   {k: 'security', l: 'Security and backups', t: 'area', req: 1, h: 'Where secrets are kept, who can deploy, how to restore. Never write the secrets themselves.'}]},
  {g: 'Implementation', f: [
   {k: 'steps', l: 'Build steps', t: 'table', req: 1, cols: ['Step', 'Responsible', 'Target date'], w: [54, 24, 22], d: x => (x.p.workstreams || []).map(w => [w.name, uname(w.owner), fmtD(w.due)])},
   {k: 'launch', l: 'Launch plan', t: 'area', req: 1},
   {k: 'undo', l: 'How we undo the launch if it fails', t: 'area', req: 1},
   {k: 'risks', l: 'Risks', t: 'table', cols: ['Risk', 'How we reduce it'], w: [45, 55]},
   {k: 'running', l: 'Monthly running costs', t: 'table', cols: ['Service', 'Cost', 'Paid by'], w: [45, 27, 28]}]}],
 body: `## 1. Architecture
{{text overview}}
**Components**
{{table parts}}
{{if why}}
**Technology choices**
{{table why}}
{{end}}
{{if links}}
**Connections between systems**
{{table links}}
{{end}}
**Where it runs**
{{table env}}
**Security and backups**
{{text security}}
## 2. Implementation
{{table steps}}
**Launch plan**
{{text launch}}
**If the launch fails**
{{text undo}}
{{if risks}}
## 3. Risks
{{table risks}}
{{end}}
{{if running}}
## 4. Monthly running costs
{{table running}}
{{end}}`},

{id: 'testing', m: 4, stage: 6, scope: 'project', rule: 'Core', name: 'Testing & Acceptance Checklist', icon: 'list-todo', internal: 1, adapts: 1, when: 'tech', whenText: 'For every project where something is built.',
 about: 'Expected functionality, test results, defects and approval criteria. Internal.',
 groups: [{g: 'Testing', f: [
   {k: 'tester', l: 'Tested by', req: 1, d: x => x.u.name, h: 'Someone other than the person who built it, where possible'},
   {k: 'date', l: 'Date tested', t: 'date', req: 1},
   {k: 'where', l: 'Version or address tested', req: 1},
   {k: 'agreed', l: 'Agreed deliverables', t: 'table', req: 1, cols: ['What must work', 'Expected result', 'Result'], w: [38, 42, 20], sel: {2: ['Pass', 'Fail', 'Not tested']}, d: x => (x.prev('sow').deliverables || []).map(r => [r[0], r[1], ''])},
   {k: 'checks', l: 'Standard checks', t: 'table', req: 1, cols: ['Check', 'Result'], w: [78, 22], sel: {1: ['Pass', 'Fail', 'Does not apply']}, d: x => {
     const s = x.services, a = ['Names, prices, contact details and spelling are correct', 'Test data and test accounts are removed', 'Only the right people have access', 'A backup exists and we know how to restore it'];
     if(s.includes('website')) a.push('Works on phone, tablet and computer', 'Works in Chrome, Safari, Edge and Firefox', 'Every link, button and form works, and forms reach the right inbox', 'Pages load quickly and the site is secure (https)', 'Page titles, descriptions and the privacy policy are in place');
     if(s.includes('automation')) a.push('Runs correctly from trigger to final step with real examples', 'Missing or wrong information is handled', 'The right person is told when it fails', 'Running it twice does not create duplicates', 'Human approval steps cannot be skipped');
     if(s.includes('ai')) a.push('Answers checked against a set of known questions', 'It says so when it does not know', 'It hands over to a person when it should', 'It does not reveal private information');
     if(s.includes('software')) a.push('Each user type sees and changes only what it should', 'Information is saved correctly and survives a restart', 'Wrong input gives a clear message', 'It stays usable with the expected number of users');
     return a.map(t => [t, '']); }},
   {k: 'defects', l: 'Defects found', t: 'table', cols: ['Problem', 'How serious', 'Status'], w: [54, 22, 24], sel: {1: ['High', 'Medium', 'Low'], 2: ['Open', 'Fixed', 'Accepted as is']}},
   {k: 'verdict', l: 'Decision', t: 'select', req: 1, o: ['Ready for the client', 'Not ready yet']}]}],
 body: `Tested by: [[tester]]
Date: [[date]]
Version or address: [[where]]
## 1. Agreed deliverables
{{table agreed}}
## 2. Standard checks
{{table checks}}
## 3. Defects
{{table defects}}
## 4. When it may go to the client
- Every agreed deliverable has passed.
- No high or medium defect is still open.
- Any low defect that stays open is listed in the acceptance form.
**Decision: [[verdict]]**`},

/* ============================== 05 DELIVERY & HANDOVER ============================== */
{id: 'acceptance', m: 5, stage: 6, scope: 'project', rule: 'Core', name: 'Project Completion & Client Acceptance Form', icon: 'badge-check', sign: 'client',
 about: 'Completed deliverables, outstanding issues and client approval.',
 groups: [{g: 'Delivery', f: [
   {k: 'title', l: 'Project name', req: 1, d: x => x.p.name || x.prev('sow').title},
   {k: 'sowRef', l: 'SOW number', d: x => x.prevId('sow')},
   {k: 'date', l: 'Date delivered', t: 'date', req: 1, d: x => x.p.completed || TODAY},
   {k: 'done', l: 'Completed deliverables', t: 'table', req: 1, cols: ['Deliverable', 'Status'], w: [72, 28], sel: {1: ['Delivered', 'Partly delivered', 'Not delivered']}, d: x => (x.prev('sow').deliverables || []).map(r => [r[0], 'Delivered'])},
   {k: 'open', l: 'Outstanding items', t: 'table', cols: ['Item', 'Who fixes it', 'By when'], w: [54, 24, 22], d: x => (x.prev('testing').defects || []).filter(r => r[2] !== 'Fixed' && r[0]).map(r => [r[0], 'BEMO', ''])},
   {k: 'fixDays', l: 'Days of free fixes', req: 1, d: x => x.prev('agreement').fixDays || '30'},
   {k: 'cSign', l: 'Who approves for the client', req: 1, d: x => x.prev('sow').theirs || x.c.contact}]}],
 body: `Project: **[[title]]**
{{if sowRef}}
Statement of Work: [[sowRef]]
{{end}}
Delivered on: [[date]]
## 1. What was delivered
{{table done}}
## 2. Outstanding items
{{if open}}
{{table open}}
{{end}}
{{if !open}}
None.
{{end}}
## 3. Acceptance
By signing, [[client]] confirms that:
- It has reviewed the deliverables above, and they match the Statement of Work, apart from the outstanding items listed.
- Any remaining balance is now due.
- BEMO will fix, free of charge, anything that does not work as agreed and is reported within [[fixDays]] days of delivery.
New requests, and support after that period, are quoted separately or covered by a Maintenance & Support Agreement.
{{sign client}}`},

{id: 'handover', m: 5, stage: 6, scope: 'project', rule: 'Core', name: 'System Handover & User Guide', icon: 'book-open', when: 'tech', whenText: 'For every project where something is built.', end: 'issued',
 about: 'System operation, access transfer, instructions, dependencies and relevant documentation.',
 tip: 'Never write passwords in this guide. Share them through a password manager.',
 groups: [{g: 'Guide', f: [
   {k: 'title', l: 'System name', req: 1, d: x => x.p.name},
   {k: 'what', l: 'What it does', t: 'area', req: 1, d: x => x.prev('spec').summary || x.prev('sow').goal},
   {k: 'links', l: 'Where to find it', t: 'table', req: 1, cols: ['What', 'Address'], w: [34, 66], d: [['Live system', ''], ['Sign-in page', '']]},
   {k: 'how', l: 'How to do the main tasks', t: 'table', req: 1, cols: ['To do this', 'Follow these steps'], w: [30, 70], d: [['', ''], ['', ''], ['', '']]},
   {k: 'trouble', l: 'If something goes wrong', t: 'table', cols: ['Problem', 'What to do'], w: [38, 62], d: [['', '']]},
   {k: 'accounts', l: 'Accounts and who owns them', t: 'table', req: 1, cols: ['Account or service', 'Owner', 'Cost and renewal date'], w: [36, 28, 36], d: x => (x.prev('access').systems || []).map(r => [r[0], x.c.name, ''])},
   {k: 'deps', l: 'What the system depends on', t: 'list', d: x => x.prev('spec').limits},
   {k: 'care', l: 'Regular care', t: 'list', d: 'Keep software licences and the domain name paid.\nRemove people who leave the company.\nTell us before another supplier changes the system.'},
   {k: 'help', l: 'Who to contact for help', t: 'area', req: 1, d: x => x.u.name + '\n' + (x.u.email || x.C.email || '')}]}],
 body: `## [[title]]
{{text what}}
## 1. Where to find it
{{table links}}
## 2. How to use it
{{table how}}
{{if trouble}}
## 3. If something goes wrong
{{table trouble}}
{{end}}
## 4. Accounts and ownership
{{table accounts}}
!! Passwords are never written in this guide. Change any password we used during the project.
## 5. What it depends on
{{list deps}}
## 6. Looking after it
{{list care}}
## 7. Getting help
{{text help}}`},

{id: 'support', m: 5, stage: 6, scope: 'project', rule: 'Conditional', name: 'Maintenance & Support Agreement', icon: 'life-buoy', sign: 'both', legal: 1, commercial: 1, when: 'support', whenText: 'Only when the client buys ongoing support.',
 about: 'Ongoing maintenance, support responsibilities, response targets and service arrangements.',
 groups: [{g: 'The service', f: [
   {k: 'systems', l: 'Systems covered', t: 'list', req: 1, d: x => x.p.name},
   {k: 'included', l: 'What is included each month', t: 'list', req: 1, d: 'Checking that the system is running.\nSoftware and security updates.\nFixing faults.\nSmall changes, within the hours below.'},
   {k: 'hours', l: 'Support hours included per month', req: 1, d: '4'},
   {k: 'extra', l: 'Rate for extra hours', req: 1},
   {k: 'fee', l: 'Monthly fee', req: 1, d: x => { const r = (DB.retainers || []).find(r => r.clientId === x.c.id); return r ? fmtR(r.monthly, true) : ''; }},
   {k: 'targets', l: 'Response targets', t: 'table', req: 1, cols: ['Problem', 'We respond within', 'We aim to fix it within'], w: [44, 26, 30], d: [['Urgent: the system is down', '4 working hours', '1 working day'], ['Important: a main feature fails', '1 working day', '3 working days'], ['Minor: a small fault or question', '2 working days', 'The next planned update']]},
   {k: 'time', l: 'Support hours', req: 1, d: 'Monday to Friday, 08:00 to 17:00 South African time, except South African public holidays'},
   {k: 'contact', l: 'How to ask for support', req: 1, d: x => x.C.email},
   {k: 'start', l: 'Start date', t: 'date', req: 1, d: () => TODAY},
   {k: 'notice', l: 'Notice period to cancel', req: 1, d: '30 days'},
   {k: 'cSign', l: 'Who signs for the client', req: 1, d: x => x.c.contact}]}],
 body: `This agreement is between **[[company]]** ("BEMO") and **[[client]]** ("the Client"). It starts on [[start]]. The Service Agreement between us also applies to this work.
## 1. What is covered
{{list systems}}
## 2. What is included
{{list included}}
2.1 The fee includes [[hours]] hours of support a month. Unused hours do not carry over to the next month.
2.2 We ask for approval before doing more hours. Extra hours cost [[extra]] per hour.
## 3. What is not included
- New features, new pages and redesigns.
- Problems caused by changes that someone else made.
- Faults in other companies' services, although we will help you report them.
- Training beyond short questions.
- Fees charged by other companies, such as hosting and licences.
## 4. Response targets
{{table targets}}
These are targets during support hours, not guarantees. Support hours: [[time]].
## 5. How to ask for support
Contact [[contact]]. Tell us what happened, when, and what you expected. A screenshot helps.
## 6. Fee and payment
6.1 The fee is [[fee]] a month, payable in advance.
6.2 We may change the fee once a year, with at least 30 days' written notice.
6.3 If a payment is more than 14 days late, we may pause support after giving written notice.
## 7. What the Client does
- Keeps our access working while this agreement lasts.
- Tells us before anyone else changes the system.
- Names one person who may ask for work and approve extra hours.
## 8. Ending this agreement
Either side may end this agreement with written notice of [[notice]]. On the last day we return or delete access and information, as the Service Agreement requires.
{{sign}}`}
];
})();
