-- =====================================================================
--  BEMO Operations OS: TEAM EMAIL FROM THE CRM (removes the last n8n need)
--  Run AFTER 4-bemo-autopilot.sql (it uses its Brevo outbox and Vault key).
--  Supabase > SQL Editor > New query > paste this whole file > Run.
--  Safe to run more than once.
--
--  What it adds:
--   - Signed-in team members can send email from the CRM (client emails,
--     quotes, invoices, replies, lead proposals). It goes out through the
--     same Brevo account as the website alerts, from your verified sender,
--     with the team member's name and their own address as Reply-To, so
--     replies land in their own mailbox.
--   - Nobody on the do-not-contact list can be emailed.
--   - At most 120 emails a minute from the whole team (stops accidents).
-- =====================================================================

alter table public.bemo_outbox add column if not exists from_name text;

-- Same as before, but uses the team member's name when one is given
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
      'sender', jsonb_build_object('name', coalesce(nullif(o.from_name, ''), cfg.sender_name), 'email', cfg.sender_email),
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

create or replace function public.bemo_team_send(p_kind text, p_ref text, p_to text, p_to_name text, p_subject text, p_html text, p_text text, p_from_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare i bigint; supp boolean; me text; addr text := lower(trim(coalesce(p_to, '')));
begin
  if not public.is_team_member() then raise exception 'not allowed'; end if;
  if p_kind not in ('client', 'reply', 'quote', 'invoice', 'proposal', 'enquiry-reply', 'test') then raise exception 'kind not allowed'; end if;
  if addr !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid address'; end if;
  if coalesce(p_subject, '') = '' or (coalesce(p_html, '') = '' and coalesce(p_text, '') = '') then raise exception 'empty email'; end if;
  select exists(select 1 from public.records where collection = 'laSuppression' and data->>'value' = 'email:' || addr) into supp;
  if supp then return jsonb_build_object('status', 'suppressed'); end if;
  if not public.bemo_hit('team-send', 120) then raise exception 'rate_limited'; end if;
  me := lower(coalesce(auth.jwt()->>'email', ''));
  insert into public.bemo_outbox (kind, ref, to_email, to_name, subject, html, body_text, reply_to, from_name)
  values (p_kind, p_ref, addr, p_to_name, left(p_subject, 250), p_html, p_text, nullif(me, ''), left(nullif(trim(p_from_name), ''), 120)) returning id into i;
  perform public.bemo_dispatch(i);
  return jsonb_build_object('status', (select status from public.bemo_outbox where id = i), 'id', i, 'error', (select error from public.bemo_outbox where id = i));
end $$;
revoke all on function public.bemo_team_send(text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.bemo_team_send(text, text, text, text, text, text, text, text) to authenticated;
