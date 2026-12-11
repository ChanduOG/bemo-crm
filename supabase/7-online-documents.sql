-- =====================================================================
--  BEMO Operations OS: CLIENTS FILL IN AND SIGN DOCUMENTS ONLINE
--  Run AFTER 1-setup.sql and 4-bemo-autopilot.sql.
--  Supabase > SQL Editor > New query > paste this whole file > Run.
--  Safe to run more than once. Costs nothing.
--
--  How it works
--   1. The CRM makes a private link to one version of one document.
--      Only the link's SHA-256 fingerprint is kept in cds_online.
--   2. The client opens it on www.bemosolutions.co.za/sign.html.
--   3. Questionnaires: answers save as they type, then they press Send.
--      Contracts: they read it, enter a 6-digit code sent to their email,
--      and sign. The exact text they saw is fingerprinted too.
--   4. The result lands in the CRM and you get an email.
--
--  cds_online has no policies, so nobody can read or change it from the
--  app or the website. It is the evidence copy of every signature.
-- =====================================================================

create table if not exists public.cds_online (
  id           bigserial primary key,
  token_hash   text not null unique,
  doc_id       text not null,
  doc_v        int  not null,
  client_ref   text,
  kind         text not null check (kind in ('form', 'sign')),
  both_sign    boolean not null default false,
  title        text not null,
  to_email     text not null,
  to_name      text,
  payload      jsonb not null,               -- exactly what the client is shown
  doc_hash     text not null,                -- SHA-256 of that
  status       text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  answers      jsonb not null default '{}',
  result       jsonb,
  opened_at    timestamptz,
  code_hash    text, code_exp timestamptz, code_tries int not null default 0, code_sent int not null default 0,
  created_by   text,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  completed_at timestamptz
);
create index if not exists cds_online_doc_idx on public.cds_online (doc_id);
alter table public.cds_online enable row level security;
revoke all on public.cds_online from anon, authenticated;

-- ---------- helpers ----------
create or replace function public.cds_sha(t text) returns text language sql immutable as $$
  select encode(sha256(convert_to(coalesce(t, ''), 'UTF8')), 'hex')
$$;

create or replace function public.cds_header(p text) returns text language plpgsql stable as $$
begin return left(coalesce(nullif(current_setting('request.headers', true), '')::json ->> p, ''), 300);
exception when others then return ''; end $$;

create or replace function public.cds_button(p_url text, p_label text) returns text language sql immutable as $$
  select '<p style="margin:22px 0"><a href="' || public.bemo_esc(p_url) || '" style="display:inline-block;background:#20C7D9;color:#0B1220;font-weight:bold;text-decoration:none;padding:13px 22px;border-radius:10px">' || public.bemo_esc(p_label) || '</a></p>'
$$;

-- A signed-in team member who may work with client documents
create or replace function public.cds_team() returns text
language plpgsql stable security definer set search_path = public as $$
declare em text := lower(coalesce(auth.jwt()->>'email', ''));
begin
  if not public.is_team_member() then raise exception 'not allowed'; end if;
  if exists (select 1 from public.records where collection = 'users' and lower(data->>'email') = em and data->>'sysRole' = 'Read-only') then raise exception 'not allowed'; end if;
  return em;
end $$;

-- =====================================================================
-- TEAM: called by the CRM when signed in
-- =====================================================================
-- Make a link (any earlier open link to the same document stops working), and email it if asked
create or replace function public.cds_online_create(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare who text := public.cds_team(); cfg public.bemo_config; tok text; i bigint; url text; o bigint; st text := 'not_sent';
        em text := lower(trim(coalesce(p->>'email', ''))); d int := least(greatest(coalesce((p->>'days')::int, 14), 1), 60);
begin
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'error', 'Enter a valid email address'); end if;
  if coalesce(p->>'doc', '') = '' or coalesce(p->>'title', '') = '' or jsonb_typeof(p->'payload') is distinct from 'object' then return jsonb_build_object('ok', false, 'error', 'The document is incomplete'); end if;
  if length((p->'payload')::text) > 900000 then return jsonb_build_object('ok', false, 'error', 'This document is too large to send online'); end if;
  select * into cfg from public.bemo_config where id = 1;
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.cds_online set status = 'cancelled' where doc_id = p->>'doc' and status = 'open';
  insert into public.cds_online (token_hash, doc_id, doc_v, client_ref, kind, both_sign, title, to_email, to_name, payload, doc_hash, answers, created_by, expires_at)
  values (public.cds_sha(tok), p->>'doc', (p->>'v')::int, p->>'client', p->>'kind', coalesce((p->>'both')::boolean, false), left(p->>'title', 200), em, left(p->>'name', 120),
          p->'payload', public.cds_sha((p->'payload')::text), coalesce(p->'answers', '{}'), who, now() + make_interval(days => d)) returning id into i;
  url := rtrim(cfg.site_url, '/') || '/sign.html#' || tok;
  if coalesce(p->>'message', '') <> '' then
    o := public.bemo_enqueue('document', p->>'doc', em, p->>'name', coalesce(nullif(p->>'subject', ''), p->>'title'),
      public.bemo_wrap(p->>'title', '<p>' || replace(public.bemo_esc(left(p->>'message', 4000)), E'\n', '<br>') || '</p>'
        || public.cds_button(url, case when p->>'kind' = 'form' then 'Answer the questions' else 'Read and sign' end)
        || '<p style="font-size:13px;color:#677089">This link is only for you and works until ' || to_char((now() + make_interval(days => d)) at time zone 'Africa/Johannesburg', 'FMDD Month YYYY') || '. Please do not forward it.</p>'),
      (p->>'message') || E'\n\n' || url, who);
    select status into st from public.bemo_outbox where id = o;
  end if;
  return jsonb_build_object('ok', true, 'id', i, 'url', url, 'email', st, 'expires', now() + make_interval(days => d));
end $$;

create or replace function public.cds_online_cancel(p_doc text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public.cds_team();
  update public.cds_online set status = 'cancelled' where doc_id = p_doc and status = 'open';
  get diagnostics n = row_count; return n;
end $$;

create or replace function public.cds_online_status(p_doc text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.cds_team();
  return (select jsonb_build_object('id', id, 'status', case when status = 'open' and expires_at < now() then 'expired' else status end, 'opened', opened_at, 'expires', expires_at,
            'answered', (select count(*) from jsonb_each_text(answers) a where a.value <> ''))
          from public.cds_online where doc_id = p_doc order by id desc limit 1);
end $$;

-- BEMO signs last: complete the client's copy and tell them
create or replace function public.cds_online_countersign(p_id bigint, p_ours jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare who text := public.cds_team(); r public.cds_online; mine jsonb; url text;
begin
  select * into r from public.cds_online where id = p_id for update;
  if r.id is null or r.status <> 'done' or not r.both_sign then return jsonb_build_object('ok', false, 'error', 'The client has not signed this yet'); end if;
  if r.result ? 'ours' then return jsonb_build_object('ok', true, 'ours', r.result->'ours'); end if;
  if length(trim(coalesce(p_ours->>'name', ''))) < 2 then return jsonb_build_object('ok', false, 'error', 'Enter the name of the person signing'); end if;
  if length(coalesce(p_ours->>'path', '')) > 60000 or coalesce(p_ours->>'path', '') !~ '^[ML0-9 .]*$' then return jsonb_build_object('ok', false, 'error', 'Please draw the signature again'); end if;
  mine := jsonb_build_object('name', left(trim(p_ours->>'name'), 120), 'title', left(coalesce(p_ours->>'title', ''), 120), 'path', coalesce(p_ours->>'path', ''), 'at', now(), 'by', who);
  update public.cds_online set result = result || jsonb_build_object('ours', mine) where id = r.id;
  -- tell the client, if the CRM passed the link along (only its fingerprint is stored here)
  if public.cds_sha(p_ours->>'token') = r.token_hash then
    select rtrim(site_url, '/') || '/sign.html#' || (p_ours->>'token') into url from public.bemo_config where id = 1;
    perform public.bemo_enqueue('document-copy', r.doc_id, r.to_email, r.result->>'name', 'Signed by both sides: ' || r.title,
      public.bemo_wrap(r.title, '<p>Hi ' || public.bemo_esc(split_part(r.result->>'name', ' ', 1)) || ',</p><p>We have signed too, so this document is complete. Please save a copy as a PDF for your records.</p>' || public.cds_button(url, 'Open the signed copy')),
      'We have signed ' || r.title || E' too, so it is complete.\n\nYour copy: ' || url, who);
  end if;
  return jsonb_build_object('ok', true, 'ours', mine);
end $$;

-- =====================================================================
-- CLIENT: called by sign.html. Everything needs the secret link.
-- =====================================================================
create or replace function public.cds_online_open(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.cds_online; st text;
begin
  if p_token is null or length(p_token) <> 64 then return jsonb_build_object('status', 'invalid'); end if;
  if not public.bemo_hit('cdsopen', 240) then return jsonb_build_object('status', 'busy'); end if;
  select * into r from public.cds_online where token_hash = public.cds_sha(p_token);
  if r.id is null then return jsonb_build_object('status', 'invalid'); end if;
  st := case when r.status = 'open' and r.expires_at < now() then 'expired' when r.status = 'done' and r.completed_at < now() - interval '90 days' then 'expired' else r.status end;
  if st not in ('open', 'done') then return jsonb_build_object('status', st, 'title', r.title); end if;
  if r.opened_at is null then update public.cds_online set opened_at = now() where id = r.id; end if;
  return jsonb_build_object('status', st, 'kind', r.kind, 'both', r.both_sign, 'title', r.title, 'doc', r.doc_id, 'v', r.doc_v, 'name', r.to_name, 'hash', r.doc_hash, 'expires', r.expires_at,
    'email', regexp_replace(r.to_email, '^(.).*(@.*)$', '\1•••\2'), 'payload', r.payload, 'answers', r.answers,
    'result', case when r.result is null then null else (r.result - 'ua') || jsonb_build_object('ours', (r.result->'ours') - 'by') end);
end $$;

-- keep only answers to questions that were asked, at a sensible length
create or replace function public.cds_clean(p_payload jsonb, p_answers jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(f->>'k', left(p_answers->>(f->>'k'), 6000)), '{}')
  from jsonb_array_elements(coalesce(p_payload->'groups', '[]')) g, jsonb_array_elements(g->'f') f
  where jsonb_typeof(p_answers) = 'object' and jsonb_typeof(p_answers->(f->>'k')) = 'string'
$$;

create or replace function public.cds_online_save(p_token text, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.cds_online;
begin
  select * into r from public.cds_online where token_hash = public.cds_sha(p_token) for update;
  if r.id is null or r.kind <> 'form' or r.status <> 'open' or r.expires_at < now() then return jsonb_build_object('ok', false, 'error', 'closed'); end if;
  if not public.bemo_hit('cdssave:' || r.id, 40) then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  update public.cds_online set answers = r.answers || public.cds_clean(r.payload, p_answers) where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

-- Email a 6-digit code to the address the document was sent to
create or replace function public.cds_online_code(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.cds_online; c text; o bigint; st text;
begin
  select * into r from public.cds_online where token_hash = public.cds_sha(p_token) for update;
  if r.id is null or r.kind <> 'sign' or r.status <> 'open' or r.expires_at < now() then return jsonb_build_object('ok', false, 'error', 'This link can no longer be used.'); end if;
  if r.code_sent >= 10 then return jsonb_build_object('ok', false, 'error', 'Too many codes were sent. Please reply to our email and we will send a new link.'); end if;
  if not public.bemo_hit('cdscode:' || r.id, 2) then return jsonb_build_object('ok', false, 'error', 'Please wait a minute before asking for another code.'); end if;
  -- six digits from the database's secure random source
  c := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 1000000)::text, 6, '0');
  update public.cds_online set code_hash = public.cds_sha(r.id || ':' || c), code_exp = now() + interval '15 minutes', code_tries = 0, code_sent = code_sent + 1 where id = r.id;
  o := public.bemo_enqueue('document-code', r.doc_id, r.to_email, r.to_name, 'Your signing code is ' || c,
    public.bemo_wrap('Signing code', '<p>Use this code to sign <b>' || public.bemo_esc(r.title) || '</b>:</p><p style="font-size:30px;font-weight:bold;letter-spacing:6px;margin:14px 0">' || c || '</p><p>It works for 15 minutes. If you did not ask for it, ignore this email and do not share the code.</p>'),
    'Use this code to sign ' || r.title || ': ' || c || E'\n\nIt works for 15 minutes. If you did not ask for it, ignore this email and do not share the code.', null);
  select status into st from public.bemo_outbox where id = o;
  delete from public.bemo_outbox where id = o;   -- never keep a signing code
  if st <> 'sent' then return jsonb_build_object('ok', false, 'error', 'We could not send the code. Please reply to our email so we can help.'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Send the answers, or sign
create or replace function public.cds_online_submit(p_token text, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.cds_online; cfg public.bemo_config; res jsonb; a jsonb; nm text := left(trim(coalesce(p->>'name', '')), 120); pth text := coalesce(p->>'path', '');
        url text; co text; say text; k text;
begin
  select * into r from public.cds_online where token_hash = public.cds_sha(p_token) for update;
  if r.id is null or r.status = 'cancelled' or (r.status = 'open' and r.expires_at < now()) then return jsonb_build_object('ok', false, 'error', 'This link can no longer be used. Please reply to our email for a new one.'); end if;
  if r.status = 'done' then return jsonb_build_object('ok', true, 'already', true); end if;
  if not public.bemo_hit('cdssubmit:' || r.id, 10) then return jsonb_build_object('ok', false, 'error', 'Please wait a minute and try again.'); end if;
  if length(nm) < 2 then return jsonb_build_object('ok', false, 'error', 'Please enter your full name.'); end if;
  if p->>'agree' is distinct from 'true' then return jsonb_build_object('ok', false, 'error', 'Please tick the box to confirm.'); end if;
  if p->>'hash' is distinct from r.doc_hash then return jsonb_build_object('ok', false, 'error', 'This document has changed. Please reload the page.'); end if;

  if r.kind = 'sign' then
    if pth = '' and coalesce(p->>'typed', '') <> 'true' then return jsonb_build_object('ok', false, 'error', 'Please sign in the box.'); end if;
    if length(pth) > 60000 or pth !~ '^[ML0-9 .]*$' then return jsonb_build_object('ok', false, 'error', 'Please clear the box and sign again.'); end if;
    if r.code_hash is null or r.code_exp < now() then return jsonb_build_object('ok', false, 'error', 'That code has expired. Ask for a new one.', 'code', true); end if;
    if r.code_tries >= 5 then return jsonb_build_object('ok', false, 'error', 'Too many wrong codes. Ask for a new one.', 'code', true); end if;
    if public.cds_sha(r.id || ':' || regexp_replace(coalesce(p->>'code', ''), '\D', '', 'g')) <> r.code_hash then
      update public.cds_online set code_tries = code_tries + 1 where id = r.id;
      return jsonb_build_object('ok', false, 'error', 'That code is not right. Check the email and try again.', 'code', true);
    end if;
  end if;

  a := r.answers || public.cds_clean(r.payload, p->'answers');
  res := jsonb_build_object('name', nm, 'title', left(trim(coalesce(p->>'title', '')), 120), 'path', pth, 'at', now(), 'email', r.to_email, 'verified', r.kind = 'sign', 'hash', r.doc_hash,
    'ip', coalesce(nullif(public.cds_header('cf-connecting-ip'), ''), trim(split_part(public.cds_header('x-forwarded-for'), ',', 1))), 'ua', public.cds_header('user-agent'));
  update public.cds_online set status = 'done', result = res, answers = case when r.kind = 'form' then a else '{}' end, completed_at = now(), code_hash = null where id = r.id;

  -- hand it to the CRM
  k := 'ON-' || r.id;
  insert into public.records (collection, key, ord, data, client_id) values ('cdsOnline', k, extract(epoch from now()),
    jsonb_build_object('id', k, 'link', r.id, 'doc', r.doc_id, 'v', r.doc_v, 'kind', r.kind, 'result', res, 'answers', case when r.kind = 'form' then a else '{}' end, 'applied', false), 'website');
  select * into cfg from public.bemo_config where id = 1;
  co := coalesce((select data->>'name' from public.records where collection = 'clients' and key = r.client_ref), r.to_name, r.to_email);
  say := nm || case when r.kind = 'form' then ' answered ' else ' signed ' end || r.title || ' (' || r.doc_id || ')';
  insert into public.records (collection, key, ord, data, client_id) values ('notifications', 'N-' || k, -extract(epoch from now()),
    jsonb_build_object('id', 'N-' || k, 'type', 'review', 'text', left(co || ': ' || say, 400), 'at', to_char(now() at time zone 'Africa/Johannesburg', 'YYYY-MM-DD"T"HH24:MI'), 'read', false, 'link', 'cds-' || r.doc_id, 'for', null), 'website')
  on conflict do nothing;
  perform public.bemo_enqueue('document-alert', r.doc_id, cfg.owner_email, null, left(co, 100) || ': ' || case when r.kind = 'form' then 'answers received' else 'document signed' end,
    public.bemo_wrap(case when r.kind = 'form' then 'Answers received' else 'Document signed' end, '<p><b>' || public.bemo_esc(co) || '</b></p><p>' || public.bemo_esc(say) || '.</p>'
      || case when r.both_sign then '<p>It now needs your signature. Open it in the CRM and choose <b>Sign for BEMO</b>.</p>' else '<p>It is in the CRM.</p>' end), null, r.to_email);

  -- and give the signer their copy
  if r.kind = 'sign' then
    url := rtrim(cfg.site_url, '/') || '/sign.html#' || p_token;
    perform public.bemo_enqueue('document-copy', r.doc_id, r.to_email, nm, 'Your signed copy: ' || r.title,
      public.bemo_wrap(r.title, '<p>Hi ' || public.bemo_esc(split_part(nm, ' ', 1)) || ',</p><p>Thank you for signing. '
        || case when r.both_sign then 'We will now sign it too, and the same link will then show both signatures.' else 'Your signed copy is ready.' end || ' Please save a copy as a PDF for your records.</p>'
        || public.cds_button(url, 'Open my signed copy') || '<p style="font-size:13px;color:#677089">The link works for 90 days.</p>'),
      'Thank you for signing ' || r.title || E'.\n\nYour copy: ' || url || E'\n\nThe link works for 90 days. Please save it as a PDF.', cfg.owner_email);
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- who may call what ----------
revoke all on function public.cds_sha(text), public.cds_header(text), public.cds_button(text, text), public.cds_clean(jsonb, jsonb), public.cds_team() from public, anon, authenticated;
revoke all on function public.cds_online_create(jsonb), public.cds_online_cancel(text), public.cds_online_status(text), public.cds_online_countersign(bigint, jsonb) from public, anon;
grant execute on function public.cds_online_create(jsonb), public.cds_online_cancel(text), public.cds_online_status(text), public.cds_online_countersign(bigint, jsonb) to authenticated;
revoke all on function public.cds_online_open(text), public.cds_online_save(text, jsonb), public.cds_online_code(text), public.cds_online_submit(text, jsonb) from public;
grant execute on function public.cds_online_open(text), public.cds_online_save(text, jsonb), public.cds_online_code(text), public.cds_online_submit(text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
select 'Online documents are ready' as result;
