-- =====================================================================
--  BEMO Operations OS: AUTOPILOT (replaces n8n, costs nothing)
--  Run AFTER 1-setup.sql and 3-lead-acquisition.sql.
--  Supabase > SQL Editor > New query > paste this whole file > Run.
--  Safe to run more than once.
--
--  What it adds:
--   1. Website forms save straight into the CRM (Intake Inbox), with
--      a thank-you email to the enquirer and an alert to you.
--   2. Free email sending through Brevo (300/day on the free plan),
--      straight from the database. The Brevo key is kept encrypted in
--      Supabase Vault, never in the website or on the PC.
--   3. A private key for the daily autopilot (lead finder, daily brief,
--      personalised outreach). Only its SHA-256 fingerprint is stored.
--   4. An opt-out link on your own website (unsubscribe.html).
--
--  AFTER RUNNING, do step 5 at the bottom (paste your Brevo key) once.
-- =====================================================================

create extension if not exists pg_net with schema extensions;

-- ---------- 3. autopilot key (fingerprint only; replaces the old n8n key) ----------
insert into public.la_secret (id, key_hash) values (1, 'bc4aa1f68f5a871b62650584a92a5e30b69a80ffd2b84e84727cb649d80101b8')
on conflict (id) do update set key_hash = excluded.key_hash, created_at = now();

-- ---------- private tables (no policies = invisible to the app and the public) ----------
create table if not exists public.bemo_config (
  id int primary key default 1 check (id = 1),
  owner_email  text not null,
  sender_email text not null,
  sender_name  text not null,
  site_url     text not null
);
alter table public.bemo_config enable row level security;
insert into public.bemo_config (id, owner_email, sender_email, sender_name, site_url)
values (1, 'emekamokotjo@bemosolutions.co.za', 'emekamokotjo@bemosolutions.co.za', 'Emeka at BEMO-SOLUTIONS', 'https://www.bemosolutions.co.za')
on conflict (id) do nothing;

create table if not exists public.bemo_outbox (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  kind        text not null,                 -- enquiry-thanks, enquiry-alert, brief, outreach, ...
  ref         text,                          -- CRM record it belongs to
  to_email    text not null,
  to_name     text,
  subject     text not null,
  html        text,
  body_text   text,
  reply_to    text,
  status      text not null default 'queued', -- queued | sent | no_key | failed
  request_id  bigint,
  error       text,
  sent_at     timestamptz
);
alter table public.bemo_outbox enable row level security;

create table if not exists public.bemo_rate (
  bucket text not null, minute timestamptz not null, hits int not null default 0,
  primary key (bucket, minute)
);
alter table public.bemo_rate enable row level security;

create sequence if not exists public.bemo_enq_seq start 50001;

-- ---------- helpers ----------
create or replace function public.bemo_esc(t text) returns text language sql immutable as $$
  select replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
$$;

create or replace function public.bemo_hit(p_bucket text, p_max int) returns boolean
language plpgsql security definer set search_path = public as $$
declare m timestamptz := date_trunc('minute', now()); n int;
begin
  insert into public.bemo_rate (bucket, minute, hits) values (p_bucket, m, 1)
  on conflict (bucket, minute) do update set hits = public.bemo_rate.hits + 1 returning hits into n;
  delete from public.bemo_rate where minute < now() - interval '2 hours';
  return n <= p_max;
end $$;
revoke all on function public.bemo_hit(text, int) from public, anon, authenticated;

-- Send one outbox email through Brevo (asynchronously, via pg_net)
create or replace function public.bemo_dispatch(p_id bigint) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare o public.bemo_outbox; cfg public.bemo_config; k text; rid bigint;
begin
  select * into o from public.bemo_outbox where id = p_id;
  if o.id is null or o.status = 'sent' then return; end if;
  select * into cfg from public.bemo_config where id = 1;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'brevo_api_key' limit 1;
  if k is null or k = '' then
    update public.bemo_outbox set status = 'no_key', error = 'Brevo API key not set (see step 5 of 4-bemo-autopilot.sql)' where id = p_id;
    return;
  end if;
  select net.http_post(
    url := 'https://api.brevo.com/v3/smtp/email',
    headers := jsonb_build_object('api-key', k, 'Content-Type', 'application/json', 'Accept', 'application/json'),
    body := jsonb_strip_nulls(jsonb_build_object(
      'sender', jsonb_build_object('name', cfg.sender_name, 'email', cfg.sender_email),
      'to', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('email', o.to_email, 'name', nullif(o.to_name, '')))),
      'replyTo', jsonb_build_object('email', coalesce(nullif(o.reply_to, ''), cfg.owner_email)),
      'subject', o.subject,
      'htmlContent', o.html,
      'textContent', o.body_text,
      'tags', jsonb_build_array('bemo-' || o.kind))),
    timeout_milliseconds := 10000) into rid;
  update public.bemo_outbox set status = 'sent', request_id = rid, sent_at = now() where id = p_id;
exception when others then
  update public.bemo_outbox set status = 'failed', error = sqlerrm where id = p_id;
end $$;
revoke all on function public.bemo_dispatch(bigint) from public, anon, authenticated;

create or replace function public.bemo_enqueue(p_kind text, p_ref text, p_to text, p_to_name text, p_subject text, p_html text, p_text text, p_reply_to text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare i bigint;
begin
  insert into public.bemo_outbox (kind, ref, to_email, to_name, subject, html, body_text, reply_to)
  values (p_kind, p_ref, lower(trim(p_to)), p_to_name, left(p_subject, 250), p_html, p_text, p_reply_to) returning id into i;
  perform public.bemo_dispatch(i);
  return i;
end $$;
revoke all on function public.bemo_enqueue(text, text, text, text, text, text, text, text) from public, anon, authenticated;

-- Simple branded email wrapper
create or replace function public.bemo_wrap(p_title text, p_inner text) returns text language sql immutable as $$
  select '<!doctype html><html><body style="margin:0;background:#F6F8FC;font-family:Arial,Helvetica,sans-serif;color:#1A2233">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F8FC;padding:24px 12px"><tr><td align="center">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#fff;border:1px solid #E6E9F2;border-radius:14px">'
    || '<tr><td style="background:#0B1220;border-radius:14px 14px 0 0;padding:18px 24px;color:#fff;font-size:16px;font-weight:bold">BEMO-SOLUTIONS <span style="color:#20C7D9;font-weight:normal">· ' || public.bemo_esc(p_title) || '</span></td></tr>'
    || '<tr><td style="padding:24px;font-size:15px;line-height:1.6">' || p_inner || '</td></tr>'
    || '<tr><td style="padding:14px 24px;border-top:1px solid #E6E9F2;font-size:12px;color:#677089">BEMO-SOLUTIONS · Intelligent solutions. Real business impact. · <a href="https://www.bemosolutions.co.za" style="color:#0A7F8E">bemosolutions.co.za</a></td></tr>'
    || '</table></td></tr></table></body></html>'
$$;

-- =====================================================================
-- 1. Website form intake (public, rate-limited). Called by the website.
-- =====================================================================
create or replace function public.bemo_web_intake(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  nm text := left(trim(coalesce(p->>'name', '')), 120);
  em text := lower(left(trim(coalesce(p->>'email', '')), 160));
  co text := left(trim(coalesce(p->>'company', '')), 160);
  ph text := left(trim(coalesce(p->>'phone', '')), 40);
  msg text := left(trim(coalesce(p->>'message', '')), 4000);
  ind text := left(coalesce(p->>'industry', ''), 80);
  ctry text := left(coalesce(p->>'country', ''), 80);
  src text := left(coalesce(p->>'source', 'website'), 60);
  is_partner boolean := coalesce(p->>'type', '') = 'sales-partner-application';
  ints text := coalesce((select string_agg(left(x, 60), ', ') from jsonb_array_elements_text(case when jsonb_typeof(p->'interests') = 'array' then p->'interests' when jsonb_typeof(p->'networks') = 'array' then p->'networks' else '[]'::jsonb end) x), '');
  k text; body text; cls text; first text; rows text; cfg public.bemo_config;
begin
  if coalesce(p->>'website', '') <> '' then return jsonb_build_object('ok', true); end if;  -- honeypot: bots
  if nm = '' or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'error', 'Name and a valid email are required'); end if;
  if not public.bemo_hit('intake', 30) or not public.bemo_hit('intake:' || em, 3) then
    return jsonb_build_object('ok', false, 'error', 'Too many requests. Please try again in a minute or email us.');
  end if;
  select * into cfg from public.bemo_config where id = 1;
  -- "EW-" (website) keeps these apart from enquiries the CRM numbers itself ("E-"), so the two can never clash
  k := 'EW-' || nextval('public.bemo_enq_seq');
  cls := case when is_partner then 'Partnership'
              when ints ~* 'ads|advert|marketing|seo|social' then 'Marketing'
              when ints ~* 'website|web' or msg ~* 'website|seo|landing' then 'Website'
              when ints ~* '\mai\M|assistant' or msg ~* '\mai\M|chatbot|assistant' then 'AI system'
              when msg ~* 'integrat|sync|api|crm' then 'System integration'
              else 'Automation' end;
  body := concat_ws(E'\n\n', coalesce(nullif(msg, ''), '(No message)'),
            case when ints <> '' then (case when is_partner then 'Networks: ' else 'Interested in: ' end) || ints end,
            case when ind <> '' then 'Industry: ' || ind end,
            case when ctry <> '' then 'Country: ' || ctry end,
            case when is_partner then concat_ws(' · ', 'Region: ' || nullif(p->>'province', ''), 'Experience: ' || nullif(p->>'experience', ''), 'Hours: ' || nullif(p->>'hours', ''), 'LinkedIn: ' || nullif(p->>'linkedin', '')) end,
            case when p->>'timeZone' is not null then 'Time zone: ' || (p->>'timeZone') end);
  insert into public.records (collection, key, ord, data, client_id)
  values ('enquiries', k, -extract(epoch from now()), jsonb_build_object(
    'id', k, 'channel', 'web', 'from', nm, 'company', coalesce(nullif(co, ''), nm), 'email', em, 'phone', ph, 'clientId', null,
    'received', to_char(now() at time zone 'Africa/Johannesburg', 'YYYY-MM-DD"T"HH24:MI'),
    'subject', case when is_partner then 'Website: sales partner application' else 'Website: free session request' || case when ctry <> '' and ctry <> 'South Africa' then ' (' || ctry || ')' else '' end end,
    'body', body, 'status', 'Unprocessed', 'assistant', null, 'read', false, 'leadId', 'WEB-' || k,
    'ai', jsonb_build_object('cls', cls, 'conf', 0.6, 'service', cls || ' engagement', 'req', jsonb_build_array(coalesce(nullif(left(msg, 200), ''), 'Clarify requirements on first call')),
                             'systems', '[]'::jsonb, 'urgency', case when msg ~* 'urgent|asap|immediately|this week' then 'High' else 'Medium' end,
                             'budget', 'Not stated', 'summary', cls || ' enquiry. ' || left(coalesce(nullif(msg, ''), ints), 140), 'match', 'new'),
    'tags', to_jsonb(array_remove(array[nullif(ind, ''), nullif(ctry, ''), case when is_partner then 'Partner application' end, src], null)),
    'source', src, 'page', left(coalesce(p->>'page', ''), 300), 'utm', coalesce(p->'utm', '{}'::jsonb)), 'website');

  insert into public.records (collection, key, ord, data, client_id)
  values ('notifications', 'N-W' || k, -extract(epoch from now()), jsonb_build_object('id', 'N-W' || k, 'type', 'enquiry',
          'text', left((case when is_partner then 'New partner application: ' else 'New website enquiry: ' end) || coalesce(nullif(co, ''), nm), 400),
          'at', to_char(now() at time zone 'Africa/Johannesburg', 'YYYY-MM-DD"T"HH24:MI'), 'read', false, 'link', 'inbox', 'for', null), 'website')
  on conflict do nothing;

  -- alert to you
  rows := '<table cellpadding="6" style="border-collapse:collapse;font-size:14px">'
    || '<tr><td style="color:#677089">Name</td><td><b>' || public.bemo_esc(nm) || '</b></td></tr>'
    || '<tr><td style="color:#677089">Company</td><td>' || public.bemo_esc(co) || '</td></tr>'
    || '<tr><td style="color:#677089">Email</td><td><a href="mailto:' || public.bemo_esc(em) || '">' || public.bemo_esc(em) || '</a></td></tr>'
    || '<tr><td style="color:#677089">Phone</td><td>' || public.bemo_esc(ph) || '</td></tr>'
    || '<tr><td style="color:#677089">Country</td><td>' || public.bemo_esc(ctry) || '</td></tr>'
    || '<tr><td style="color:#677089">Industry</td><td>' || public.bemo_esc(ind) || '</td></tr>'
    || '<tr><td style="color:#677089">Interested in</td><td>' || public.bemo_esc(ints) || '</td></tr></table>'
    || '<p style="margin-top:16px"><b>Message</b><br>' || replace(public.bemo_esc(coalesce(nullif(msg, ''), '(none)')), E'\n', '<br>') || '</p>'
    || '<p style="color:#677089;font-size:13px">Saved in the CRM Intake Inbox as ' || k || '. Reply to this email to answer them directly.</p>';
  perform public.bemo_enqueue('enquiry-alert', k, cfg.owner_email, null,
    (case when is_partner then 'Partner application: ' else 'New enquiry: ' end) || coalesce(nullif(co, ''), nm) || case when ctry <> '' then ' (' || ctry || ')' else '' end,
    public.bemo_wrap('New ' || case when is_partner then 'partner application' else 'enquiry' end, rows), null, em);

  -- thank-you to them
  first := split_part(nm, ' ', 1);
  perform public.bemo_enqueue('enquiry-thanks', k, em, nm,
    case when is_partner then 'Thanks for applying to partner with BEMO-SOLUTIONS' else 'Thanks ' || first || ', we''ve got your request' end,
    public.bemo_wrap(case when is_partner then 'Partner application' else 'Your free session' end,
      '<p>Hi ' || public.bemo_esc(first) || ',</p>'
      || case when is_partner
           then '<p>Thanks for applying to become a BEMO-SOLUTIONS sales partner. I read every application myself and will get back to you within a few business days.</p>'
           else '<p>Thanks for getting in touch' || case when co <> '' then ' on behalf of ' || public.bemo_esc(co) else '' end || '. I''ve received your request'
                || case when ints <> '' then ' about <b>' || public.bemo_esc(ints) || '</b>' else '' end
                || ' and I''ll reply within one business day with a few times for your free 30-minute session.</p>'
                || '<p>If it helps, reply to this email with anything you''d like us to look at before we speak, such as your website, the tools you use or the task that eats most of your week.</p>' end
      || '<p>Speak soon,<br><b>Emeka Mokotjo</b><br>BEMO-SOLUTIONS</p>'),
    null, cfg.owner_email);
  return jsonb_build_object('ok', true, 'id', k);
end $$;

-- =====================================================================
-- 2. Autopilot functions (need the private key)
-- =====================================================================
-- Read CRM collections for the daily brief and outreach
create or replace function public.bemo_read(p_key text, p_collections text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb := '{}'; c text;
begin
  perform public.la_check(p_key);
  foreach c in array p_collections loop
    if c not in ('clients','projects','quotes','invoices','tasks','events','discoveries','enquiries','acqLeads','reminders','retainers','users','conversations','laSuppression','commissions') then
      raise exception 'collection % not allowed', c;
    end if;
    r := r || jsonb_build_object(c, (select coalesce(jsonb_agg(
            case when c = 'users' then jsonb_build_object('id', data->'id', 'name', data->'name', 'email', data->'email', 'role', data->'role',
                                                          'sysRole', data->'sysRole', 'status', data->'status', 'commissionPct', data->'commissionPct') else data end
            order by ord), '[]') from (select data, ord from public.records where collection = c order by ord limit 5000) x));
  end loop;
  return r;
end $$;

-- Merge fields into an existing lead or enquiry (e.g. a personalised email draft, a sent log)
create or replace function public.bemo_patch(p_key text, p_collection text, p_id text, p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public.la_check(p_key);
  if p_collection not in ('acqLeads', 'enquiries') then raise exception 'collection not allowed'; end if;
  if p_patch ? 'id' or p_patch ? 'contacts' then raise exception 'these fields are managed by the CRM'; end if;
  -- the only status change allowed: an email YOU approved has been sent -> Contacted
  if p_patch ? 'review' and not (p_patch->'review'->>'status' = 'Contacted' and exists (
       select 1 from public.records where collection = p_collection and key = p_id and data->'review'->>'status' = 'Approved for contact')) then
    raise exception 'these fields are managed by the CRM';
  end if;
  update public.records set data = data || p_patch || jsonb_build_object('updatedAt', now()), updated_at = now(), client_id = 'bemo-autopilot'
   where collection = p_collection and key = p_id;
  get diagnostics n = row_count;
  return jsonb_build_object('updated', n);
end $$;

-- Put a phone call up for grabs in the Sales pool (commission partners claim it in Tasks),
-- link it to the lead, and tell every active Sales partner. One task per lead and reason.
create sequence if not exists public.bemo_task_seq start 1;
create or replace function public.bemo_call_task(p_key text, p_lead_id text, p_task jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k text; lead jsonb; reason text := coalesce(p_task->>'reason', 'call');
begin
  perform public.la_check(p_key);
  select data into lead from public.records where collection = 'acqLeads' and key = p_lead_id;
  if lead is null then return jsonb_build_object('status', 'no_lead'); end if;
  if lead->'callBatch'->>(reason) is not null then return jsonb_build_object('status', 'exists', 'id', lead->'callBatch'->>(reason)); end if;
  if coalesce(lead->'review'->>'status', 'New') in ('Unsuitable', 'Do not contact', 'Transferred', 'Meeting booked') then return jsonb_build_object('status', 'skipped'); end if;
  k := 'TC-' || nextval('public.bemo_task_seq');   -- "TC-" never clashes with tasks the CRM numbers itself ("T-")
  insert into public.records (collection, key, ord, data, client_id)
  values ('tasks', k, extract(epoch from now()), jsonb_build_object(
    'id', k, 'title', left(coalesce(p_task->>'title', 'Call ' || (lead->'company'->>'name')), 200), 'projectId', '', 'workstream', 'Sales calls',
    'assignee', null, 'pool', 'Sales', 'created', to_char(now() at time zone 'Africa/Johannesburg', 'YYYY-MM-DD"T"HH24:MI'), 'assignedBy', null, 'reviewer', null,
    'priority', coalesce(p_task->>'priority', 'Medium'), 'status', 'To do',
    'start', to_char(now() at time zone 'Africa/Johannesburg', 'YYYY-MM-DD'), 'due', coalesce(p_task->>'due', to_char(now() at time zone 'Africa/Johannesburg' + interval '1 day', 'YYYY-MM-DD')),
    'est', 0.25, 'description', left(coalesce(p_task->>'description', ''), 4000), 'leadId', p_lead_id, 'source', 'bemo-autopilot'), 'bemo-autopilot');
  update public.records set data = data || jsonb_build_object('callBatch', coalesce(data->'callBatch', '{}'::jsonb) || jsonb_build_object(reason, k), 'updatedAt', now()),
    updated_at = now(), client_id = 'bemo-autopilot'
   where collection = 'acqLeads' and key = p_lead_id;
  return jsonb_build_object('status', 'created', 'id', k);
end $$;

-- Tell every active Sales partner (CRM bell) that new calls are waiting
create or replace function public.bemo_notify_partners(p_key text, p_text text)
returns int language plpgsql security definer set search_path = public as $$
declare u record; n int := 0;
begin
  perform public.la_check(p_key);
  for u in select data->>'id' id from public.records where collection = 'users' and data->>'sysRole' = 'Sales' and coalesce(data->>'status', '') <> 'On leave' loop
    insert into public.records (collection, key, ord, data, client_id)
    values ('notifications', 'N-C' || to_char(clock_timestamp(), 'YYMMDDHH24MISS') || n, -extract(epoch from now()), jsonb_build_object('id', 'N-C' || to_char(clock_timestamp(), 'YYMMDDHH24MISS') || n,
            'type', 'pool', 'text', left(p_text, 400), 'at', to_char(now() at time zone 'Africa/Johannesburg', 'YYYY-MM-DD"T"HH24:MI'), 'read', false, 'link', 'tasks', 'for', u.id), 'bemo-autopilot')
    on conflict do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Send an email (daily brief, approved outreach, follow-up)
create or replace function public.bemo_send(p_key text, p_kind text, p_ref text, p_to text, p_to_name text, p_subject text, p_html text, p_text text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare i bigint; supp boolean;
begin
  perform public.la_check(p_key);
  if p_kind not in ('brief', 'outreach', 'follow-up', 'consent-request', 'test') then raise exception 'kind not allowed'; end if;
  -- never email anyone on the do-not-contact list
  select exists(select 1 from public.records where collection = 'laSuppression' and data->>'value' = 'email:' || lower(trim(p_to))) into supp;
  if supp and p_kind <> 'brief' then return jsonb_build_object('status', 'suppressed'); end if;
  if not public.bemo_hit('send', 60) then raise exception 'rate_limited'; end if;
  i := public.bemo_enqueue(p_kind, p_ref, p_to, p_to_name, p_subject, p_html, p_text, null);
  return jsonb_build_object('status', (select status from public.bemo_outbox where id = i), 'id', i);
end $$;

-- What happened to recent emails (Brevo's answer included)
create or replace function public.bemo_outbox_report(p_key text, p_hours int default 30)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public.la_check(p_key);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'ref', o.ref, 'to', o.to_email, 'subject', o.subject, 'status', o.status, 'error', o.error,
            'created', o.created_at, 'http', r.status_code, 'brevo', left(r.content::text, 300)) order by o.id desc), '[]')
          from public.bemo_outbox o left join net._http_response r on r.id = o.request_id
          where o.created_at > now() - make_interval(hours => p_hours));
end $$;

-- Re-send emails that were queued before the Brevo key was set
create or replace function public.bemo_retry(p_key text)
returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  perform public.la_check(p_key);
  for r in select id from public.bemo_outbox where status in ('no_key', 'failed') and created_at > now() - interval '3 days' order by id loop
    update public.bemo_outbox set status = 'queued', error = null where id = r.id;
    perform public.bemo_dispatch(r.id); n := n + 1;
  end loop;
  return n;
end $$;

-- =====================================================================
-- 4. Opt-out from the website (unsubscribe.html?t=TOKEN), no n8n needed
-- =====================================================================
create or replace function public.bemo_optout(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; c jsonb; v text; n int := 0;
begin
  if p_token is null or length(p_token) < 16 then return jsonb_build_object('status', 'invalid'); end if;
  if not public.bemo_hit('optout', 30) then return jsonb_build_object('status', 'busy'); end if;
  select key, data into r from public.records
   where collection = 'acqLeads' and exists (select 1 from jsonb_array_elements(coalesce(data->'contacts','[]')) x where x->>'optoutToken' = p_token) limit 1;
  if r.key is null then return jsonb_build_object('status', 'not_found'); end if;
  select x into c from jsonb_array_elements(r.data->'contacts') x where x->>'optoutToken' = p_token;
  for v in select unnest(array_remove(array[ case when c->>'email' is not null then 'email:' || lower(c->>'email') end ], null))
           union select 'phone:' || (p->>'e164') from jsonb_array_elements(coalesce(c->'phones','[]')) p where p->>'e164' is not null
  loop
    insert into public.records (collection, key, ord, data, client_id)
    values ('laSuppression', 'SUP-' || md5(v), extract(epoch from now()),
            jsonb_build_object('id', 'SUP-' || md5(v), 'value', v, 'reason', 'Opted out via link', 'at', now(), 'leadId', r.key), 'website')
    on conflict (collection, key) do nothing;
    n := n + 1;
  end loop;
  update public.records set data = jsonb_set(data, '{contacts}', (
      select jsonb_agg(case when x->>'optoutToken' = p_token then x || jsonb_build_object('optOut', true, 'permission', 'Opted out', 'optOutAt', now()) else x end)
        from jsonb_array_elements(data->'contacts') x)) || jsonb_build_object('updatedAt', now()), client_id = 'website'
   where collection = 'acqLeads' and key = r.key;
  insert into public.la_events (kind, status, lead_key, detail) values ('compliance', 'opted_out', r.key, jsonb_build_object('entries', n));
  return jsonb_build_object('status', 'opted_out');
end $$;

-- Point the CRM's opt-out link at the website page
insert into public.records (collection, key, ord, data, client_id)
values ('_settings', 'leadAcq', 0, jsonb_build_object('optOutUrl', 'https://www.bemosolutions.co.za/unsubscribe.html'), 'bemo-autopilot')
on conflict (collection, key) do update set data = public.records.data || jsonb_build_object('optOutUrl', 'https://www.bemosolutions.co.za/unsubscribe.html');

-- ---------- who may call what ----------
revoke all on function public.bemo_web_intake(jsonb) from public;
revoke all on function public.bemo_optout(text) from public;
revoke all on function public.bemo_read(text, text[]) from public;
revoke all on function public.bemo_patch(text, text, text, jsonb) from public;
revoke all on function public.bemo_send(text, text, text, text, text, text, text, text) from public;
revoke all on function public.bemo_outbox_report(text, int) from public;
revoke all on function public.bemo_retry(text) from public;
revoke all on function public.bemo_call_task(text, text, jsonb) from public;
revoke all on function public.bemo_notify_partners(text, text) from public;
grant execute on function public.bemo_web_intake(jsonb), public.bemo_optout(text) to anon, authenticated;
grant execute on function public.bemo_read(text, text[]), public.bemo_patch(text, text, text, jsonb),
  public.bemo_send(text, text, text, text, text, text, text, text), public.bemo_outbox_report(text, int), public.bemo_retry(text),
  public.bemo_call_task(text, text, jsonb), public.bemo_notify_partners(text, text) to anon, authenticated;

-- =====================================================================
-- 5. ONE-TIME: your free Brevo API key (brevo.com > SMTP & API > API Keys,
--    starts with xkeysib-). Already done? Leave this line as it is.
--    First time: remove the two dashes at the start of the line below,
--    paste your key between the quotes, select ONLY that line and click Run.
--    It does nothing if a key is already saved, so re-running is safe.
--    To change the key later: delete it in Supabase > Vault first.
--
-- select vault.create_secret('PASTE_YOUR_BREVO_KEY_HERE', 'brevo_api_key') where not exists (select 1 from vault.secrets where name = 'brevo_api_key');
-- =====================================================================
