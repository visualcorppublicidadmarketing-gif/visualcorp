begin;

-- Account privacy is independent of commercial attribution and cash audit.
create function app_private.directory_visible(p_user uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select p_user is null or p_user=auth.uid() or app_private.controls_directory()
    or not exists (select from app_private.hidden_directory_accounts h where h.user_id=p_user);
$$;

create function app_private.directory_person_visible(p_person uuid, p_email text default null)
returns boolean language sql stable security definer set search_path='' as $$
  select not exists (
    select from app_private.hidden_directory_accounts h
    join auth.users u on u.id=h.user_id
    where h.user_id is distinct from auth.uid()
      and not app_private.controls_directory()
      and (lower(trim(u.email))=lower(nullif(trim(p_email),''))
        or exists (select from public.personnel_account_links l
          where l.user_id=h.user_id and l.personnel_id=p_person))
  );
$$;
revoke all on function app_private.directory_visible(uuid),app_private.directory_person_visible(uuid,text) from public,anon;
grant execute on function app_private.directory_visible(uuid),app_private.directory_person_visible(uuid,text) to authenticated;

-- Combine with existing permissions, never extend access.
create policy directory_profiles on public.profiles as restrictive for select to authenticated
  using (app_private.directory_visible(user_id));
create policy directory_memberships on public.organization_memberships as restrictive for select to authenticated
  using (app_private.directory_visible(user_id));
create policy directory_personnel on public.personnel_records as restrictive for select to authenticated
  using (app_private.directory_person_visible(id,email));
create policy directory_links on public.personnel_account_links as restrictive for select to authenticated
  using (app_private.directory_visible(user_id));
create policy directory_requests on public.organization_access_requests as restrictive for select to authenticated
  using (app_private.directory_visible(user_id) and app_private.directory_person_visible(null,email));
create policy directory_invitations on public.organization_access_invitations as restrictive for select to authenticated
  using (app_private.directory_person_visible(null,invited_email));

-- Security-definer functions bypass RLS. Patch only identity sources in these
-- specific RPCs, keeping current grants, argument lists, scope and joins intact.
do $$
declare
  f record;
  original text;
  revised text;
  roster boolean;
begin
  for f in
    select p.oid,p.proname from pg_proc p
    where p.pronamespace in ('public'::regnamespace,'app_private'::regnamespace)
      and p.prosecdef and p.proname in (
        'list_visualcorp_cash_register_advisors','list_team_schedule_members',
        'list_production_step_assignees','list_marketing_assignees','list_inventory_count_assignees',
        'list_visualcorp_personnel_google_accounts','list_visualcorp_google_accounts_for_team',
        'list_visualcorp_personnel_accounts_with_avatars','list_visualcorp_customer_google_avatars',
        'list_finance_personnel_options','list_personnel_attendance_audit',
        'get_cash_monitor_session_detail','get_pos_recent_orders_for_bridge',
        'get_visualcorp_crm_inbox','get_visualcorp_request_detail',
        'list_production_coordination_jobs','production_coordination_metadata'
      )
  loop
    original := pg_get_functiondef(f.oid);
    revised := original;
    roster := f.proname in ('list_visualcorp_cash_register_advisors','list_team_schedule_members',
      'list_production_step_assignees','list_marketing_assignees','list_inventory_count_assignees','get_visualcorp_crm_inbox');
    if roster then
      revised := regexp_replace(revised,'\mfrom\s+public\.organization_memberships\M',
        'from (select vc_member.* from public.organization_memberships vc_member where app_private.directory_visible(vc_member.user_id))','gi');
    end if;
    revised := regexp_replace(revised,'\mfrom\s+auth\.users\M',
      'from (select vc_account.* from auth.users vc_account where app_private.directory_visible(vc_account.id))','gi');
    revised := regexp_replace(revised,'\m(from|join)\s+public\.profiles\M',
      '\1 (select vc_profile.* from public.profiles vc_profile where app_private.directory_visible(vc_profile.user_id))','gi');
    revised := regexp_replace(revised,'\m(from|join)\s+public\.personnel_records\M',
      '\1 (select vc_person.* from public.personnel_records vc_person where app_private.directory_person_visible(vc_person.id,vc_person.email))','gi');
    if f.proname='list_personnel_attendance_audit' then
      revised := replace(revised,'a.personnel_id=p_personnel_id','a.personnel_id=p_personnel_id and app_private.directory_person_visible(a.personnel_id)');
    end if;
    if revised=original or (roster and position('vc_member.*' in revised)=0) then
      raise exception 'Revisar origen del directorio en %',f.proname;
    end if;
    execute revised;
  end loop;
end $$;

-- Hide associated employment records without affecting the financial ledger.
create policy directory_employment_periods on public.personnel_employment_periods as restrictive for select to authenticated
  using (app_private.directory_person_visible(personnel_id));
create policy directory_personnel_events on public.personnel_events as restrictive for select to authenticated
  using (app_private.directory_person_visible(personnel_id));
create policy directory_personnel_attendance on public.personnel_attendance as restrictive for select to authenticated
  using (app_private.directory_person_visible(personnel_id));
create policy directory_personnel_patterns on public.personnel_shift_patterns as restrictive for select to authenticated
  using (app_private.directory_person_visible(personnel_id));
create policy directory_personnel_audit on public.personnel_attendance_audit as restrictive for select to authenticated
  using (app_private.directory_person_visible(personnel_id));
create policy directory_personnel_compensation_history on public.personnel_compensation_history as restrictive for select to authenticated
  using (app_private.directory_person_visible(personnel_id));
create policy directory_employment_compensation on public.personnel_employment_compensation as restrictive for select to authenticated
  using (exists (select 1 from public.personnel_employment_periods e where e.id=period_id));


-- Text snapshots in operational logs are retained for auditing, but the
-- interface reads a redacted projection using the caller's existing RLS.
create function app_private.directory_display_label(p_label text)
returns text language sql stable security definer set search_path='' as $$
  select case when p_label is null then null when exists (
    select from app_private.hidden_directory_accounts h
    join auth.users u on u.id=h.user_id
    left join public.profiles p on p.user_id=h.user_id
    cross join lateral unnest(array[u.email,p.email,p.full_name,
      u.raw_user_meta_data->>'full_name',u.raw_user_meta_data->>'name']) a(label)
    where not app_private.directory_visible(h.user_id)
      and coalesce(length(trim(a.label)),0)>3
      and position(lower(trim(a.label)) in lower(p_label))>0
  ) then null else p_label end;
$$;
revoke all on function app_private.directory_display_label(text) from public,anon;
grant execute on function app_private.directory_display_label(text) to authenticated;

do $$
declare spec record; columns_sql text;
begin
  for spec in select * from (values
    ('fleet_art_queue','advisor_name'),('fleet_art_notifications','advisor_name'),
    ('inventory_active_rolls','operator_name'),('inventory_roll_logs','operator_name'),
    ('inventory_active_inks','operator_name'),('inventory_ink_logs','operator_name'),
    ('marketing_reviews','actor_name')
  ) v(table_name,label_column)
  loop
    select string_agg(case when a.attname=spec.label_column
      then format('app_private.directory_display_label(t.%I::text) as %I',a.attname,a.attname)
      else format('t.%I',a.attname) end, ', ' order by a.attnum)
    into columns_sql
    from pg_attribute a where a.attrelid=format('public.%I',spec.table_name)::regclass
      and a.attnum>0 and not a.attisdropped;
    execute format('create view public.%I with (security_invoker=true) as select %s from public.%I t',
      'directory_'||spec.table_name,columns_sql,spec.table_name);
    execute format('revoke all on public.%I from public,anon,authenticated','directory_'||spec.table_name);
    execute format('grant select on public.%I to authenticated','directory_'||spec.table_name);
  end loop;
end $$;

-- The controller can manage a hidden Google account even if it has no
-- memberships. Other callers still see only the original scoped roster.
do $$
declare original text; revised text;
begin
 select pg_get_functiondef('app_private.list_visualcorp_team_accounts_with_avatars()'::regprocedure) into original;
 revised := replace(original,
   'and exists (select 1 from public.organization_memberships scoped where scoped.organization_id = v_org and scoped.user_id = u.id)',
   'and (exists (select 1 from public.organization_memberships scoped where scoped.organization_id = v_org and scoped.user_id = u.id) or (app_private.controls_directory() and exists (select 1 from app_private.hidden_directory_accounts h where h.user_id=u.id)))');
 if revised=original then raise exception 'Revisar listado Google del titular'; end if;
 execute revised;
end $$;

notify pgrst,'reload schema';
commit;
