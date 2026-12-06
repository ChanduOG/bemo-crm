-- =====================================================================
--  BEMO Operations OS: CRM UPGRADE (Outreach, Sales team, Growth pages)
--  Run AFTER 4-bemo-autopilot.sql. Supabase > SQL Editor > paste > Run.
--  Safe to run more than once.
--
--  1. bemo_outbox_list: lets signed-in team members see every email the
--     system sent (outreach, briefs, website replies) and whether Brevo
--     accepted it, on the CRM's Outreach page. Email bodies are not exposed.
--  2. bemo_admin_overview / bemo_admin_delete: let the autopilot (with its
--     private key) list record counts and clear out test or out-of-scope
--     records. Deleted records go to the recycle bin (records_trash) for
--     90 days. Team members, settings, the do-not-contact list and
--     commissions can never be deleted this way.
-- =====================================================================

-- 1. Email log for the CRM (team members only)
create or replace function public.bemo_outbox_list(p_days int default 30)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_team_member() then raise exception 'not allowed'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'ref', o.ref, 'to', o.to_email, 'toName', o.to_name, 'subject', o.subject,
            'status', case when o.status = 'sent' and r.status_code is not null and r.status_code >= 300 then 'rejected' else o.status end,
            'error', coalesce(o.error, case when r.status_code >= 300 then left(r.content::text, 200) end),
            'created', o.created_at, 'sentAt', o.sent_at, 'http', r.status_code) order by o.id desc), '[]')
          from public.bemo_outbox o left join net._http_response r on r.id = o.request_id
          where o.created_at > now() - make_interval(days => least(greatest(p_days, 1), 365)));
end $$;
revoke all on function public.bemo_outbox_list(int) from public, anon;
grant execute on function public.bemo_outbox_list(int) to authenticated;

-- 2a. What is in the CRM (counts and keys only)
create or replace function public.bemo_admin_overview(p_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.la_check(p_key);
  return (select coalesce(jsonb_object_agg(collection, x), '{}') from (
    select collection, jsonb_build_object('count', count(*), 'keys', (array_agg(key order by key))[1:400],
           'sample', (array_agg(left(coalesce(data->>'name', data->>'title', data->>'text', data->'company'->>'name', data->>'subject', data->>'from', ''), 80) order by key))[1:400]) x
    from public.records where collection <> '_settings' group by collection) t);
end $$;

-- 2b. Remove records (recycle bin keeps them 90 days)
create or replace function public.bemo_admin_delete(p_key text, p_collection text, p_keys text[])
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public.la_check(p_key);
  if p_collection in ('users', '_settings', 'laSuppression', 'commissions', 'formerUsers', 'audit') then
    raise exception 'collection % cannot be cleared this way', p_collection;
  end if;
  if coalesce(array_length(p_keys, 1), 0) > 1000 then raise exception 'at most 1000 at a time'; end if;
  delete from public.records where collection = p_collection and key = any(p_keys);
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.bemo_admin_overview(text) from public;
revoke all on function public.bemo_admin_delete(text, text, text[]) from public;
grant execute on function public.bemo_admin_overview(text), public.bemo_admin_delete(text, text, text[]) to anon, authenticated;
