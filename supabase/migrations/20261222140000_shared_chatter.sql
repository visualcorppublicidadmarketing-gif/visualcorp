-- Shared, record-scoped operational notes and activities.
create table public.operational_chatter (
  organization_id uuid not null references public.organizations(id),
  record_type text not null check (record_type in ('customer','job','quote','sale','inventory')),
  record_id uuid not null,
  entry_id uuid not null,
  kind text not null check (kind in ('event','activity')),
  payload jsonb not null check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=16000),
  actor_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  completed_by uuid,
  removed_at timestamptz,
  primary key (organization_id,record_type,record_id,entry_id)
);
alter table public.operational_chatter enable row level security;

create function app_private.chatter_access(p_org uuid,p_type text,p_id uuid,p_action text)
returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or p_action not in ('view','edit') then return false; end if;
  case p_type
    when 'customer' then return exists(select 1 from public.customers c where c.id=p_id and c.organization_id=p_org and app_private.has_visualcorp_access(p_org,'crm',p_action));
    when 'quote' then return exists(select 1 from public.central_quotes q where q.id=p_id and q.organization_id=p_org and app_private.has_visualcorp_access(p_org,'quotes',p_action));
    when 'sale' then return exists(select 1 from public.sales s where s.id=p_id and s.organization_id=p_org and app_private.has_visualcorp_access(p_org,'sales',p_action,s.branch_id));
    when 'inventory' then return (exists(select 1 from public.inventory_items i where i.id=p_id and i.organization_id=p_org) or exists(select 1 from public.inventory_variants v where v.id=p_id and v.organization_id=p_org)) and app_private.has_visualcorp_access(p_org,'inventory',p_action);
    when 'job' then return exists(select 1 from public.production_jobs j where j.id=p_id and j.organization_id=p_org and (
      (j.advisor_id=auth.uid() and app_private.has_visualcorp_access(p_org,'sales',p_action,j.branch_id)) or
      (app_private.has_visualcorp_access(p_org,'workshop',p_action,j.branch_id) and app_private.design_workshop_job_access(p_org,j.branch_id,j.design_group_id,j.design_entered_at))))
      or exists(select 1 from public.production_orders o where o.id=p_id and o.organization_id=p_org and app_private.has_visualcorp_access(p_org,'workshop',p_action,o.branch_id));
    else return false;
  end case;
end $$;
revoke all on function app_private.chatter_access(uuid,text,uuid,text) from public,anon;
grant execute on function app_private.chatter_access(uuid,text,uuid,text) to authenticated;
create policy chatter_read on public.operational_chatter for select to authenticated using (app_private.chatter_access(organization_id,record_type,record_id,'view'));
revoke all on public.operational_chatter from anon,authenticated;
grant select on public.operational_chatter to authenticated;

create function public.change_operational_chatter(p_org uuid,p_type text,p_id uuid,p_events jsonb default '[]',p_activities jsonb default '[]',p_complete uuid default null,p_remove uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare e jsonb; v_actor uuid:=auth.uid(); v_name text;
begin
  if not app_private.chatter_access(p_org,p_type,p_id,'edit') then raise exception 'Sin permiso para editar el historial.' using errcode='42501'; end if;
  if jsonb_typeof(p_events)<>'array' or jsonb_typeof(p_activities)<>'array' or jsonb_array_length(p_events)>2 or jsonb_array_length(p_activities)>1 then raise exception 'Actividad inválida.'; end if;
  select coalesce(nullif(full_name,''),email,'Equipo') into v_name from public.profiles where user_id=v_actor;
  v_name:=coalesce(v_name,'Equipo');
  if p_complete is not null then
    update public.operational_chatter set completed_at=now(),completed_by=v_actor where organization_id=p_org and record_type=p_type and record_id=p_id and entry_id=p_complete and kind='activity' and completed_at is null and removed_at is null;
    if not found then raise exception 'La actividad ya se completó o no está disponible.'; end if;
  end if;
  if p_remove is not null then
    update public.operational_chatter set removed_at=now() where organization_id=p_org and record_type=p_type and record_id=p_id and entry_id=p_remove and kind='event' and actor_id=v_actor and payload->>'type'='note' and removed_at is null;
    if not found then raise exception 'Solo puedes retirar tus propias notas.' using errcode='42501'; end if;
  end if;
  for e in select value from jsonb_array_elements(p_events) loop
    if e->>'type' not in ('note','activity','activity_done','whatsapp','call') or length(trim(coalesce(e->>'content','')))=0 then raise exception 'Evento inválido.'; end if;
    insert into public.operational_chatter(organization_id,record_type,record_id,entry_id,kind,payload,actor_id)
      values(p_org,p_type,p_id,(e->>'id')::uuid,'event',e||jsonb_build_object('author',v_name,'createdAt',now(),'recordType',p_type,'recordId',p_id,'isDemo',false,'isSystem',false),v_actor)
      on conflict do nothing;
  end loop;
  for e in select value from jsonb_array_elements(p_activities) loop
    if length(trim(coalesce(e->>'title','')))=0 or nullif(e->>'dueDate','') is null then raise exception 'Actividad incompleta.'; end if;
    perform (e->>'dueDate')::date;
    insert into public.operational_chatter(organization_id,record_type,record_id,entry_id,kind,payload,actor_id)
      values(p_org,p_type,p_id,(e->>'id')::uuid,'activity',e||jsonb_build_object('assignedBy',v_name,'createdAt',now(),'recordType',p_type,'recordId',p_id,'status','pending'),v_actor)
      on conflict do nothing;
  end loop;
end $$;
revoke all on function public.change_operational_chatter(uuid,text,uuid,jsonb,jsonb,uuid,uuid) from public,anon;
grant execute on function public.change_operational_chatter(uuid,text,uuid,jsonb,jsonb,uuid,uuid) to authenticated;
do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.operational_chatter;
  end if;
end $$;
