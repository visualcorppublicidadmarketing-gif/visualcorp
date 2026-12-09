begin;

create table public.design_workgroups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 100),
  active boolean not null default true,
  unique (organization_id, branch_id, name),
  unique (id, organization_id, branch_id),
  foreign key (branch_id, organization_id) references public.branches(id, organization_id)
);

create table public.design_workgroup_members (
  group_id uuid not null,
  user_id uuid not null references auth.users(id),
  member_role text not null check (member_role in ('advisor', 'designer')),
  organization_id uuid not null,
  branch_id uuid not null,
  primary key (group_id, user_id, member_role),
  foreign key (group_id,organization_id,branch_id)
    references public.design_workgroups(id,organization_id,branch_id)
);
create index design_workgroup_members_user_idx on public.design_workgroup_members(user_id);
create unique index design_advisor_routing_idx on public.design_workgroup_members(branch_id,user_id)
  where member_role='advisor';

alter table public.production_jobs
  add column design_group_id uuid,
  add column design_entered_at timestamptz,
  add column design_status smallint not null default 0 check (design_status between 0 and 4),
  add column design_revision integer not null default 0,
  add foreign key (design_group_id, organization_id, branch_id)
    references public.design_workgroups(id, organization_id, branch_id);
create index production_jobs_design_group_idx
  on public.production_jobs(design_group_id, design_entered_at desc) where design_group_id is not null;

create function app_private.design_group_roles(p_group uuid, p_user uuid)
returns text[] language sql stable security definer set search_path='' as $$
  select coalesce(array_agg(distinct gm.member_role), array[]::text[])
  from public.design_workgroup_members gm
  join public.design_workgroups g on g.id=gm.group_id and g.active
  join public.organization_memberships m on m.organization_id=g.organization_id
    and (m.branch_id is null or m.branch_id=g.branch_id) and m.user_id=gm.user_id and m.active
  join public.access_profiles p on p.id=m.profile_id and p.organization_id=m.organization_id and p.active
  where gm.group_id=p_group and gm.user_id=p_user and (
    (gm.member_role='advisor' and p.profile_key='asesoras') or
    (gm.member_role='designer' and p.profile_key='disenador_grafico')
  );
$$;
revoke all on function app_private.design_group_roles(uuid,uuid) from public,anon,authenticated;

create function app_private.design_group_access(p_group uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.design_workgroups g where g.id=p_group and (
    app_private.can_coordinate_production(g.organization_id,g.branch_id,(select auth.uid()))
    or exists(select 1 from unnest(app_private.design_group_roles(g.id,(select auth.uid()))) as r(role)
      where app_private.has_visualcorp_access(g.organization_id,
        case r.role when 'advisor' then 'sales' else 'workshop' end,'view',g.branch_id))
  ));
$$;
revoke all on function app_private.design_group_access(uuid) from public,anon;
grant execute on function app_private.design_group_access(uuid) to authenticated;

alter table public.design_workgroups enable row level security;
alter table public.design_workgroup_members enable row level security;
revoke all on public.design_workgroups,public.design_workgroup_members from public,anon,authenticated;
grant select,insert on public.design_workgroups to authenticated;
grant update (name,active) on public.design_workgroups to authenticated;
grant select,insert,delete on public.design_workgroup_members to authenticated;

create function app_private.manage_design_group(p_group uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.design_workgroups g where g.id=p_group
    and app_private.can_coordinate_production(g.organization_id,g.branch_id,(select auth.uid())));
$$;
revoke all on function app_private.manage_design_group(uuid) from public,anon;
grant execute on function app_private.manage_design_group(uuid) to authenticated;

create function app_private.manage_design_branch(p_org uuid,p_branch uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select app_private.can_coordinate_production(p_org,p_branch,(select auth.uid()));
$$;
revoke all on function app_private.manage_design_branch(uuid,uuid) from public,anon;
grant execute on function app_private.manage_design_branch(uuid,uuid) to authenticated;

create policy design_groups_read on public.design_workgroups for select to authenticated
using (app_private.design_group_access(id));
create policy design_groups_insert on public.design_workgroups for insert to authenticated
with check (app_private.manage_design_branch(organization_id,branch_id));
create policy design_groups_update on public.design_workgroups for update to authenticated
using (app_private.manage_design_branch(organization_id,branch_id))
with check (app_private.manage_design_branch(organization_id,branch_id));
create policy design_members_read on public.design_workgroup_members for select to authenticated
using (app_private.manage_design_group(group_id)
  or (user_id=(select auth.uid()) and app_private.design_group_access(group_id)));
create policy design_members_insert on public.design_workgroup_members for insert to authenticated
with check (app_private.manage_design_group(group_id));
create policy design_members_delete on public.design_workgroup_members for delete to authenticated
using (app_private.manage_design_group(group_id));

alter function public.get_my_visualcorp_access() rename to get_my_visualcorp_access_base;
alter function public.get_my_visualcorp_access_base() set schema app_private;
revoke all on function app_private.get_my_visualcorp_access_base() from public,anon,authenticated;
create function public.get_my_visualcorp_access()
returns jsonb language sql stable security definer set search_path='' as $$
  with access as (select app_private.get_my_visualcorp_access_base() as payload)
  select payload || jsonb_build_object('design_groups',coalesce((
    select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'branch_id',g.branch_id,'role',r.role)
                     order by g.name,r.role)
    from public.design_workgroups g
    cross join lateral unnest(app_private.design_group_roles(g.id,(select auth.uid()))) r(role)
    where g.organization_id::text=payload->>'organization_id'
      and app_private.has_visualcorp_access(g.organization_id,
        case r.role when 'advisor' then 'sales' else 'workshop' end,'view',g.branch_id)
  ),'[]'::jsonb)) from access;
$$;
revoke all on function public.get_my_visualcorp_access() from public,anon;
grant execute on function public.get_my_visualcorp_access() to authenticated;

create function app_private.design_has_payment(p_sale uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((select sum(amount)>0 from public.sale_payments where sale_id=p_sale),false);
$$;
revoke all on function app_private.design_has_payment(uuid) from public,anon,authenticated;

-- One routing group per advisor and branch. Designers may serve several groups.
create function app_private.check_design_advisor_routing()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_group public.design_workgroups%rowtype;
begin
  select * into v_group from public.design_workgroups where id=new.group_id;
  if not found or not v_group.active or not exists (
    select 1 from public.organization_memberships m
    join public.access_profiles p on p.id=m.profile_id and p.organization_id=m.organization_id and p.active
    where m.organization_id=v_group.organization_id and m.user_id=new.user_id and m.active
      and (m.branch_id is null or m.branch_id=v_group.branch_id)
      and p.profile_key=case new.member_role when 'advisor' then 'asesoras' else 'disenador_grafico' end
  ) then
    raise exception 'La persona necesita un perfil activo compatible con el grupo.' using errcode='23514';
  end if;
  new.organization_id:=v_group.organization_id;
  new.branch_id:=v_group.branch_id;
  return new;
end;
$$;
create trigger check_design_advisor_routing before insert on public.design_workgroup_members
for each row execute function app_private.check_design_advisor_routing();
revoke all on function app_private.check_design_advisor_routing() from public,anon,authenticated;

create function app_private.admit_design_job(p_job uuid)
returns void language plpgsql security definer set search_path='' as $$
declare j public.production_jobs%rowtype; v_group uuid;
begin
  select * into j from public.production_jobs where id=p_job for update;
  if not found or j.status<>'open' or j.design_entered_at is not null
     or not app_private.design_has_payment(j.sale_id)
     or not exists(select 1 from public.production_job_steps s join public.areas a on a.id=s.area_id
       where s.job_id=j.id and a.code='DIS') then return; end if;
  select g.id into v_group from public.design_workgroups g
  join public.design_workgroup_members m on m.group_id=g.id and m.user_id=j.advisor_id and m.member_role='advisor'
  where g.organization_id=j.organization_id and g.branch_id=j.branch_id
    and 'advisor'=any(app_private.design_group_roles(g.id,j.advisor_id));
  if v_group is null then return; end if;
  update public.production_jobs set design_group_id=v_group,design_entered_at=now(),updated_at=now(),
    design_status=case
      when artwork_review_status='approved' then 3
      when artwork_review_status='awaiting_review' then 2
      when exists(select 1 from public.production_job_steps s join public.areas a on a.id=s.area_id
        where s.job_id=j.id and a.code='DIS' and s.status='completed') then 2
      when exists(select 1 from public.production_job_steps s join public.areas a on a.id=s.area_id
        where s.job_id=j.id and a.code='DIS' and s.status='in_progress') then 1 else 0 end
  where id=j.id;
end;
$$;
revoke all on function app_private.admit_design_job(uuid) from public,anon,authenticated;

create function app_private.admit_design_after_step()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform app_private.admit_design_job(new.job_id);
  return new;
end;
$$;
-- POS can insert payment before it builds the production steps.
create trigger admit_design_after_step after insert on public.production_job_steps
for each row execute function app_private.admit_design_after_step();

create function app_private.admit_design_after_payment()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform app_private.admit_design_job(j.id) from public.production_jobs j
    where j.sale_id=new.sale_id and j.design_entered_at is null order by j.id;
  return new;
end;
$$;
create trigger admit_design_after_payment after insert or update on public.sale_payments
for each row execute function app_private.admit_design_after_payment();

create function app_private.admit_design_after_group_member()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.member_role='advisor' then
    perform app_private.admit_design_job(j.id)
    from public.production_jobs j join public.design_workgroups g
      on g.id=new.group_id and g.organization_id=j.organization_id and g.branch_id=j.branch_id
    where j.advisor_id=new.user_id and j.design_entered_at is null order by j.id;
  end if;
  return new;
end;
$$;
create trigger route_design_after_group_member after insert on public.design_workgroup_members
for each row execute function app_private.admit_design_after_group_member();
revoke all on function app_private.admit_design_after_step(),app_private.admit_design_after_payment(),
  app_private.admit_design_after_group_member() from public,anon,authenticated;

-- Keep existing dependency, checklist and material rules and add the Design deposit rule.
alter function app_private.production_step_gate_reasons(uuid,text)
  rename to production_step_gate_reasons_base;
create function app_private.production_step_gate_reasons(p_step uuid,p_phase text default 'before_start')
returns jsonb language sql stable security definer set search_path='' as $$
  select app_private.production_step_gate_reasons_base(p_step,p_phase) ||
    case when exists(select 1 from public.production_job_steps s
      join public.areas a on a.id=s.area_id join public.production_jobs j on j.id=s.job_id
      where s.id=p_step and a.code='DIS' and not app_private.design_has_payment(j.sale_id))
      then '[{"code":"design_deposit","message":"Registra el abono inicial para trabajar en Diseño."}]'::jsonb
      else '[]'::jsonb end;
$$;
revoke all on function app_private.production_step_gate_reasons(uuid,text) from public,anon,authenticated;
create or replace function app_private.production_step_gate_open(p_step uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select jsonb_array_length(app_private.production_step_gate_reasons(p_step,'before_start'))=0;
$$;

create function app_private.design_scoped_worker(p_org uuid,p_branch uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select app_private.can_work_production_area(p_org,p_branch,'DIS',(select auth.uid()))
    and not app_private.can_coordinate_production(p_org,p_branch,(select auth.uid()))
    and exists(select 1 from public.organization_memberships m join public.access_profiles p
      on p.id=m.profile_id and p.organization_id=m.organization_id and p.active
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.active
        and (m.branch_id is null or m.branch_id=p_branch) and p.profile_key='disenador_grafico');
$$;
revoke all on function app_private.design_scoped_worker(uuid,uuid) from public,anon;
grant execute on function app_private.design_scoped_worker(uuid,uuid) to authenticated;

create policy production_jobs_design_scope on public.production_jobs as restrictive for select to authenticated
using (not app_private.design_scoped_worker(organization_id,branch_id) or
  design_entered_at is null or app_private.design_group_access(design_group_id));

-- Useful to other operational areas through the existing policy. The dedicated queue
-- additionally requires coordination or live group membership, regardless of workshop access.
create policy production_jobs_design_group_read on public.production_jobs for select to authenticated
using (design_entered_at is not null and app_private.design_group_access(design_group_id));

create function public.design_queue_access(p_job uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.production_jobs j where j.id=p_job and (
    app_private.manage_design_branch(j.organization_id,j.branch_id) or
    (j.design_entered_at is not null and app_private.design_group_access(j.design_group_id))));
$$;
revoke all on function public.design_queue_access(uuid) from public,anon;
grant execute on function public.design_queue_access(uuid) to authenticated;
create view public.design_queue_jobs with (security_invoker=true) as
select j.*, g.name as design_group_name from public.production_jobs j
left join public.design_workgroups g on g.id=j.design_group_id
where public.design_queue_access(j.id) and exists (
  select 1 from public.production_job_steps s join public.areas a on a.id=s.area_id
  where s.job_id=j.id and a.code='DIS'
);
revoke all on public.design_queue_jobs from public,anon,authenticated;
grant select on public.design_queue_jobs to authenticated;

-- A designer's existing workshop profile never overrides group membership for a job.
create function app_private.design_workshop_job_access(p_org uuid,p_branch uuid,p_group uuid,p_entered_at timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
  select not app_private.design_scoped_worker(p_org,p_branch)
    or p_entered_at is null
    or ('designer'=any(app_private.design_group_roles(p_group,(select auth.uid())))
      and app_private.has_visualcorp_access(p_org,'workshop','view',p_branch));
$$;
revoke all on function app_private.design_workshop_job_access(uuid,uuid,uuid,timestamptz) from public,anon,authenticated;

create policy production_notifications_design_scope on public.production_notifications as restrictive for select to authenticated
using (production_notifications.notification_type<>'design_information_missing'
  or exists(select 1 from public.production_jobs j where j.id=production_notifications.job_id
    and app_private.design_group_access(j.design_group_id)));

do $publication$
begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime')
    and not exists (select 1 from pg_publication_tables
      where pubname='supabase_realtime' and schemaname='public' and tablename='production_jobs') then
    alter publication supabase_realtime add table public.production_jobs;
  end if;
end
$publication$;

create function app_private.guard_design_step_group()
returns trigger language plpgsql security definer set search_path='' as $$
declare j public.production_jobs%rowtype;
begin
  if (select auth.uid()) is null
    or not exists(select 1 from public.areas where id=old.area_id and code='DIS') then return new; end if;
  select * into j from public.production_jobs where id=old.job_id;
  if j.design_entered_at is null then return new; end if;
  if not app_private.design_workshop_job_access(j.organization_id,j.branch_id,j.design_group_id,j.design_entered_at) then
    raise exception 'No tienes acceso al grupo de Diseño de este trabajo.' using errcode='42501';
  end if;
  return new;
end;
$$;
create trigger design_step_group_guard before update on public.production_job_steps
for each row
when (old.assigned_to is distinct from new.assigned_to
   or old.received_by is distinct from new.received_by
   or (old.status is distinct from new.status
      and (old.status not in ('waiting','ready') or new.status not in ('waiting','ready'))))
execute function app_private.guard_design_step_group();
revoke all on function app_private.guard_design_step_group() from public,anon,authenticated;

create function app_private.design_artwork_read(p_name text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare parts text[]:=string_to_array(p_name,'/'); v_job public.production_jobs%rowtype;
begin
  if cardinality(parts)<3 then return false; end if;
  begin
    perform parts[1]::uuid;
    perform parts[2]::uuid;
  exception when invalid_text_representation then return false; end;
  select * into v_job from public.production_jobs j
  where j.id=parts[2]::uuid and j.organization_id=parts[1]::uuid;
  if not found then return false; end if;
  if app_private.design_scoped_worker(v_job.organization_id,v_job.branch_id) then
    if v_job.design_entered_at is null then return true; end if;
    return app_private.design_group_access(v_job.design_group_id);
  end if;
  return true;
end;
$$;
revoke all on function app_private.design_artwork_read(text) from public,anon;
grant execute on function app_private.design_artwork_read(text) to authenticated;
drop policy production_artwork_read on storage.objects;
create policy production_artwork_read on storage.objects for select to authenticated
using (bucket_id='production-artwork' and case
  when split_part(name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   and split_part(name,'/',2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then exists(select 1 from public.production_jobs j
    where j.id=split_part(name,'/',2)::uuid and j.organization_id=split_part(name,'/',1)::uuid
      and ((j.advisor_id=(select auth.uid())
          and app_private.has_visualcorp_access(j.organization_id,'sales','view',j.branch_id))
        or app_private.has_visualcorp_access(j.organization_id,'workshop','view',j.branch_id)
        or app_private.design_group_access(j.design_group_id)))
  else false end);
create policy production_artwork_design_group_scope on storage.objects as restrictive for all to authenticated
using (bucket_id<>'production-artwork' or app_private.design_artwork_read(name))
with check (bucket_id<>'production-artwork' or app_private.design_artwork_read(name));

create function app_private.design_commercial_read(p_org uuid,p_sale uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.production_jobs j where j.organization_id=p_org and j.sale_id=p_sale
    and j.design_entered_at is not null and app_private.design_group_access(j.design_group_id));
$$;
revoke all on function app_private.design_commercial_read(uuid,uuid) from public,anon;
grant execute on function app_private.design_commercial_read(uuid,uuid) to authenticated;

create policy design_commercial_attachments_read on public.commercial_document_assets for select to authenticated
using (document_kind='sale' and app_private.design_commercial_read(organization_id,document_id));
create policy design_commercial_attachment_storage_read on storage.objects for select to authenticated
using (bucket_id='commercial-document-assets' and exists (
  select 1 from public.commercial_document_assets a
  where a.storage_path=storage.objects.name and a.document_kind='sale'
    and app_private.design_commercial_read(a.organization_id,a.document_id)
));

create function public.design_sale_brief(p_job uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('sale_id',s.id,'brief_html',s.client_brief_html,
    'asset_sync_status',s.asset_sync_status)
  from public.production_jobs j join public.sales s on s.id=j.sale_id and s.organization_id=j.organization_id
  where j.id=p_job and j.design_entered_at is not null and app_private.design_group_access(j.design_group_id);
$$;
revoke all on function public.design_sale_brief(uuid) from public,anon;
grant execute on function public.design_sale_brief(uuid) to authenticated;


alter table public.production_notifications drop constraint production_notifications_notification_type_check;
alter table public.production_notifications add constraint production_notifications_notification_type_check
  check (notification_type in ('step_ready','step_assigned','step_blocked','rework_requested',
    'quality_ready','fulfillment_changed','design_information_missing'));

create function app_private.design_workflow_action(p_job uuid,p_revision integer,p_status integer,p_reason text,p_undo boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  j public.production_jobs%rowtype; s public.production_job_steps%rowtype;
  v_user uuid := (select auth.uid()); v_roles text[]; v_coordinate boolean;
  v_advisor boolean; v_designer boolean; v_target integer; v_event bigint;
  v_last public.production_job_events%rowtype;
  v_reason text := btrim(coalesce(p_reason,''));
begin
  select * into j from public.production_jobs where id=p_job for update;
  if not found or v_user is null or j.design_entered_at is null then
    raise exception 'El trabajo aún no está disponible en Diseño.' using errcode='42501';
  end if;
  v_roles:=app_private.design_group_roles(j.design_group_id,v_user);
  v_coordinate:=coalesce(app_private.can_coordinate_production(j.organization_id,j.branch_id,v_user),false);
  v_advisor:='advisor'=any(v_roles) and app_private.has_visualcorp_access(j.organization_id,'sales','edit',j.branch_id);
  v_designer:='designer'=any(v_roles) and app_private.has_visualcorp_access(j.organization_id,'workshop','edit',j.branch_id);
  if not (v_coordinate or v_advisor or v_designer) then
    raise exception 'Tu acceso a este grupo ya no está disponible.' using errcode='42501';
  end if;
  if j.status not in ('open','completed') or not app_private.design_has_payment(j.sale_id) then
    raise exception 'El trabajo necesita un abono vigente y una ruta activa.' using errcode='55000';
  end if;
  select st.* into s from public.production_job_steps st join public.areas a on a.id=st.area_id
    where st.job_id=j.id and a.code='DIS' and st.status<>'cancelled'
    order by st.step_order limit 1 for update of st;
  if not found then raise exception 'El trabajo no tiene etapa activa de Diseño.' using errcode='55000'; end if;
  if p_revision is distinct from j.design_revision then
    raise exception 'El estado cambió. Actualiza la ficha para continuar.' using errcode='40001';
  end if;

  if p_status is null and not p_undo then
    if not (v_designer or v_coordinate) or length(v_reason) not between 3 and 500 then
      raise exception 'Añade un motivo de 3 a 500 caracteres desde Diseño.' using errcode='22023';
    end if;
    if not ('advisor'=any(app_private.design_group_roles(j.design_group_id,j.advisor_id))) then
      raise exception 'El asesor responsable ya no pertenece al grupo.' using errcode='55000';
    end if;
    insert into public.production_job_events(organization_id,job_id,step_id,event_type,details,created_by)
    values(j.organization_id,j.id,s.id,'design_information_missing',jsonb_build_object('reason',v_reason,'actor_name',
      (select full_name from public.profiles where user_id=v_user)),v_user)
    returning id into v_event;
    insert into public.production_notifications(organization_id,branch_id,job_id,step_id,event_id,
      recipient_user_id,notification_type,title,message)
    values(j.organization_id,j.branch_id,j.id,s.id,v_event,j.advisor_id,
      'design_information_missing','Falta información',v_reason);
    return jsonb_build_object('status',j.design_status,'revision',j.design_revision);
  end if;

  v_target:=p_status;
  if p_undo then
    select * into v_last from public.production_job_events
    where job_id=j.id and event_type='design_status_changed' order by id desc limit 1;
    if not found or v_last.created_by<>v_user or (v_last.details->>'revision')::integer<>j.design_revision
       or coalesce((v_last.details->>'undo')::boolean,false) then
      raise exception 'Solo puedes deshacer tu último cambio vigente.' using errcode='55000';
    end if;
    v_target:=(v_last.details->>'from')::integer;
  end if;
  if v_target is null or v_target not between 0 and 4 then
    raise exception 'Estado de Diseño inválido.' using errcode='22023';
  end if;
  if v_target=j.design_status then
    if v_target=1 and v_designer and s.status='in_progress' and s.assigned_to is null then
      update public.production_job_steps set assigned_to=v_user,updated_at=now() where id=s.id;
      insert into public.production_job_events(organization_id,job_id,step_id,event_type,details,created_by)
      values(j.organization_id,j.id,s.id,'step_take',jsonb_build_object('assigned_to',v_user),v_user);
    end if;
    return jsonb_build_object('status',j.design_status,'revision',j.design_revision);
  end if;
  if not p_undo and v_target<>j.design_status+1 and not (v_target=0 and j.design_status=1) then
    raise exception 'Avanza al estado siguiente o devuelve un diseño en proceso a la cola.' using errcode='55000';
  end if;
  if not (v_coordinate or (greatest(v_target,j.design_status)<=2 and (v_designer or v_advisor))
      or (greatest(v_target,j.design_status)>=3 and v_advisor)) then
    raise exception 'Asesoría o coordinación confirma la aprobación y el envío.' using errcode='42501';
  end if;
  if v_target in (1,2) and v_target>j.design_status and s.status<>'completed'
     and not app_private.production_step_gate_open(s.id) then
    raise exception 'Completa los requisitos previos de Diseño.' using errcode='55000';
  end if;
  if v_target=1 and not p_undo and s.status not in ('ready','in_progress') then
    raise exception 'Recupera la etapa de Diseño antes de iniciarla.' using errcode='55000';
  end if;
  if v_target=1 and s.status='ready' then
    if s.assigned_to is not null and s.assigned_to<>v_user and not (v_coordinate or v_advisor) then
      raise exception 'La etapa ya tiene otra persona asignada.' using errcode='42501';
    end if;
    if s.handoff_status='pending' then
      update public.production_job_steps set handoff_status='accepted',received_at=now(),received_by=v_user
      where id=s.id;
    end if;
    update public.production_job_steps set status='in_progress',started_at=coalesce(started_at,now()),
      assigned_to=coalesce(assigned_to,case when v_designer then v_user end),updated_at=now() where id=s.id;
  elsif v_target=0 and s.status='in_progress' then
    update public.production_job_steps set status='ready',started_at=null,updated_at=now() where id=s.id;
    perform app_private.refresh_production_job_readiness(j.id);
  elsif v_target=2 and not p_undo and s.status<>'completed' then
    if j.approval_required then
      raise exception 'Entrega la versión del arte desde esta ficha para finalizar Diseño.' using errcode='55000';
    end if;
    if s.status not in ('ready','in_progress') then
      raise exception 'La etapa de Diseño todavía no se puede finalizar.' using errcode='55000';
    end if;
    if s.status='ready' and s.handoff_status='pending' then
      update public.production_job_steps set handoff_status='accepted',received_at=now(),received_by=v_user
      where id=s.id;
    end if;
    update public.production_job_steps set status='completed',completed_at=now(),updated_at=now() where id=s.id;
    perform app_private.refresh_production_job_readiness(j.id);
    if not exists(select 1 from public.production_job_steps st where st.job_id=j.id and st.status<>'completed') then
      update public.production_jobs set status='completed',updated_at=now() where id=j.id;
    end if;
  elsif p_undo and j.design_status=2 and s.status='completed' then
    if j.approval_required or exists(select 1 from public.production_job_steps st
      where st.job_id=j.id and st.step_order>s.step_order and st.status in ('in_progress','completed')) then
      raise exception 'Solicita una corrección de arte o coordina la reapertura de las etapas siguientes.' using errcode='55000';
    end if;
    if j.fulfillment_status not in ('not_ready','quality_check') or j.quality_checked_at is not null
      or exists(select 1 from public.production_job_lots l where l.job_id=j.id
        and l.status in ('quality_check','ready_for_delivery','scheduled','delivered','installed')) then
      raise exception 'Diseño ya avanzó a control de calidad o entrega; coordinación debe reabrir el trabajo.' using errcode='55000';
    end if;
    update public.production_job_steps set status='in_progress',completed_at=null,updated_at=now() where id=s.id;
    perform app_private.refresh_production_job_readiness(j.id);
    if j.status='completed' then
      update public.production_jobs set status='open',fulfillment_status='not_ready',fulfillment_due_at=null,
        fulfillment_note='',fulfillment_by=null,fulfillment_at=null,quality_checked_by=null,quality_checked_at=null,
        updated_at=now() where id=j.id;
    end if;
  end if;
  if v_target=3 and v_target>j.design_status and j.approval_required and j.artwork_review_status<>'approved' then
    if v_user=j.advisor_id or v_coordinate then
      perform app_private.review_production_artwork(j.id,j.artwork_revision,'approved','Aprobado desde el flujo de Diseño.');
      return jsonb_build_object('status',v_target,'revision',j.design_revision+1);
    else raise exception 'La aprobación del arte corresponde al asesor responsable.' using errcode='42501';
    end if;
  end if;
  if p_undo and j.design_status=3 and j.approval_required and j.artwork_review_status='approved' then
    if exists(select 1 from public.production_job_steps st
      where st.job_id=j.id and st.step_order>s.step_order and st.status in ('in_progress','completed')) then
      raise exception 'Producción ya comenzó. Coordinación debe revisar las etapas antes de revertir la aprobación.' using errcode='55000';
    end if;
    update public.production_jobs set artwork_review_status='awaiting_review',
      artwork_reviewed_by=null,artwork_reviewed_at=null where id=j.id;
    perform app_private.refresh_production_job_readiness(j.id);
  end if;
  update public.production_jobs set design_status=v_target,design_revision=design_revision+1,updated_at=now()
    where id=j.id;
  insert into public.production_job_events(organization_id,job_id,step_id,event_type,details,created_by)
  values(j.organization_id,j.id,s.id,'design_status_changed',jsonb_build_object(
    'from',j.design_status,'to',v_target,'revision',j.design_revision+1,'undo',p_undo,
    'reopened_job',p_undo and j.design_status=2 and j.status='completed',
    'prior_fulfillment_status',j.fulfillment_status,
    'actor_name',(select full_name from public.profiles where user_id=v_user)),v_user);
  return jsonb_build_object('status',v_target,'revision',j.design_revision+1);
end;
$$;
revoke all on function app_private.design_workflow_action(uuid,integer,integer,text,boolean) from public,anon,authenticated;
grant execute on function app_private.design_workflow_action(uuid,integer,integer,text,boolean) to authenticated;

create function public.design_workflow_action(p_job uuid,p_revision integer,p_status integer default null,
  p_reason text default '',p_undo boolean default false)
returns jsonb language sql security invoker set search_path='' as $$
  select app_private.design_workflow_action($1,$2,$3,$4,coalesce($5,false));
$$;
revoke all on function public.design_workflow_action(uuid,integer,integer,text,boolean) from public,anon;
grant execute on function public.design_workflow_action(uuid,integer,integer,text,boolean) to authenticated;

-- Keep the legacy artwork actions and the keyboard workflow on the same milestones.
create function app_private.sync_design_artwork_event()
returns trigger language plpgsql security definer set search_path='' as $$
declare j public.production_jobs%rowtype; v_target integer;
begin
  select * into j from public.production_jobs where id=new.job_id and design_entered_at is not null for update;
  if not found then return new; end if;
  v_target:=case new.event_type when 'artwork_submitted' then 2 when 'artwork_approved' then 3
    when 'artwork_changes_requested' then 1
    else case new.event_type when 'step_start' then 1 when 'step_complete' then 2 else j.design_status end end;
  if new.event_type in ('step_start','step_complete') and not exists (
    select 1 from public.production_job_steps s join public.areas a on a.id=s.area_id
    where s.id=new.step_id and a.code='DIS'
  ) then return new; end if;
  if j.design_status is distinct from v_target then
    update public.production_jobs set design_status=v_target,design_revision=design_revision+1,updated_at=now()
      where id=j.id;
    insert into public.production_job_events(organization_id,job_id,step_id,event_type,details,created_by)
    values(j.organization_id,j.id,new.step_id,'design_status_changed',jsonb_build_object(
      'from',j.design_status,'to',v_target,'revision',j.design_revision+1,'undo',false,
      'actor_name',(select full_name from public.profiles where user_id=new.created_by)),new.created_by);
  end if;
  return new;
end;
$$;
create trigger sync_design_artwork_event after insert on public.production_job_events for each row
when (new.event_type in ('artwork_submitted','artwork_approved','artwork_changes_requested','step_start','step_complete'))
execute function app_private.sync_design_artwork_event();
revoke all on function app_private.sync_design_artwork_event() from public,anon,authenticated;

create or replace function public.production_coordination_metadata(p_organization_id uuid,p_job_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null then raise exception 'Inicia sesión.' using errcode='42501'; end if;
  if coalesce(cardinality(p_job_ids),0)>1000 then raise exception 'Demasiados trabajos.' using errcode='22023'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',j.id,'material_blocked',app_private.production_job_material_blocked(j.id),
    'advisor_name',(select nullif(trim(p.full_name),'') from public.profiles p where p.user_id=j.advisor_id),
    'steps',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'assigned_name',p.full_name))
      from public.production_job_steps s left join public.profiles p on p.user_id=s.assigned_to
      where s.job_id=j.id and s.organization_id=j.organization_id),'[]'::jsonb)
  )) from public.production_jobs j
    where j.organization_id=p_organization_id and j.id=any(p_job_ids)
      and app_private.design_workshop_job_access(j.organization_id,j.branch_id,j.design_group_id,j.design_entered_at)
      and (app_private.has_visualcorp_access(j.organization_id,'workshop','view',j.branch_id)
        or (app_private.has_visualcorp_access(j.organization_id,'sales','view',j.branch_id)
          and (j.advisor_id=(select auth.uid()) or exists(select 1 from public.production_job_steps s
            where s.job_id=j.id and s.assigned_to=(select auth.uid())))))), '[]'::jsonb);
end;
$$;

create or replace function app_private.list_production_job_balance_flags(p_organization_id uuid,p_job_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=(select auth.uid()); v_result jsonb;
begin
  if v_user is null then raise exception 'Inicia sesión para consultar saldos de producción.' using errcode='42501'; end if;
  if p_job_ids is null or cardinality(p_job_ids)>100 then raise exception 'La lista de trabajos no es válida.' using errcode='22023'; end if;
  if not app_private.has_visualcorp_access(p_organization_id,'sales','view')
    and not app_private.has_visualcorp_access(p_organization_id,'workshop','view') then
    raise exception 'No tienes acceso a coordinación de trabajos.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('job_id',j.id,'balance_due',coalesce(s.total,0)>
    coalesce((select sum(sp.amount) from public.sale_payments sp where sp.organization_id=j.organization_id and sp.sale_id=j.sale_id),0)+0.009)),'[]'::jsonb)
  into v_result
  from public.production_jobs j
  left join public.sales s on s.id=j.sale_id and s.organization_id=j.organization_id
  where j.organization_id=p_organization_id and j.id=any(p_job_ids)
      and app_private.design_workshop_job_access(j.organization_id,j.branch_id,j.design_group_id,j.design_entered_at)
    and (app_private.has_visualcorp_access(j.organization_id,'sales','view',j.branch_id)
      or app_private.has_visualcorp_access(j.organization_id,'workshop','view',j.branch_id));
  return v_result;
end;
$$;

create or replace function app_private.review_production_artwork(
  p_job_id uuid,p_expected_revision integer,p_decision text,p_note text default ''
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_step public.production_job_steps%rowtype; v_job public.production_jobs%rowtype;
  v_user uuid:=(select auth.uid()); v_new_status text;
begin
  if v_user is null then raise exception 'Inicia sesión para revisar el arte.' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','changes_requested') then
    raise exception 'Decisión de revisión inválida.' using errcode='22023';
  end if;
  if length(coalesce(p_note,''))>1000 or (p_decision='changes_requested' and length(trim(coalesce(p_note,'')))<3) then
    raise exception 'Explica la corrección solicitada (máximo 1000 caracteres).' using errcode='22023';
  end if;
  select * into v_job from public.production_jobs where id=p_job_id for update;
  if not found or v_job.status<>'open' or not v_job.approval_required
     or v_job.artwork_review_status<>'awaiting_review' then
    raise exception 'No hay un arte entregado pendiente de revisión.' using errcode='55000';
  end if;
  select * into v_step from public.production_job_steps
    where job_id=p_job_id and step_key='design' for update;
  if not found or v_step.status<>'completed' then
    raise exception 'No hay un arte entregado pendiente de revisión.' using errcode='55000';
  end if;
  if p_expected_revision is distinct from v_job.artwork_revision then
    raise exception 'El arte cambió. Recarga la ficha antes de decidir.' using errcode='40001';
  end if;
  if not ((v_job.advisor_id=v_user and
           app_private.has_visualcorp_access(v_job.organization_id,'sales','edit',v_job.branch_id))
          or ('advisor'=any(app_private.design_group_roles(v_job.design_group_id,v_user))
              and app_private.has_visualcorp_access(v_job.organization_id,'sales','edit',v_job.branch_id))
          or app_private.can_coordinate_production(v_job.organization_id,v_job.branch_id,v_user)) then
    raise exception 'Solo Asesoría o coordinación pueden revisar este arte.' using errcode='42501';
  end if;
  if p_decision='changes_requested' and exists(
    select 1 from public.production_job_steps
    where job_id=v_job.id and step_key in ('print','laser','sublimation','workshop')
      and status in ('in_progress','completed')
  ) then
    raise exception 'Ya hay producción iniciada. Coordinación debe revisar las etapas antes de devolver el arte.' using errcode='55000';
  end if;
  v_new_status:=p_decision;
  update public.production_jobs set artwork_review_status=v_new_status,
    artwork_reviewed_by=v_user,artwork_reviewed_at=now(),updated_at=now() where id=v_job.id;
  if p_decision='changes_requested' then
    update public.production_job_steps set status='ready',completed_at=null,updated_at=now()
      where id=v_step.id;
  end if;
  perform app_private.refresh_production_job_readiness(v_job.id);
  insert into public.production_job_events(organization_id,job_id,step_id,event_type,details,created_by)
  values(v_job.organization_id,v_job.id,v_step.id,
    case when p_decision='approved' then 'artwork_approved' else 'artwork_changes_requested' end,
    jsonb_build_object('revision',v_job.artwork_revision,'note',left(coalesce(p_note,''),1000)),v_user);
  return jsonb_build_object('job_id',v_job.id,'revision',v_job.artwork_revision,'status',v_new_status);
end;
$$;
revoke all on function app_private.review_production_artwork(uuid,integer,text,text) from public,anon,authenticated;
grant execute on function app_private.review_production_artwork(uuid,integer,text,text) to authenticated;

create or replace function app_private.list_production_coordination_jobs(p_organization_id uuid,p_limit integer default 50,p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=(select auth.uid()); v_count bigint; v_items jsonb;
begin
  if v_user is null then raise exception 'Inicia sesión para consultar coordinación.' using errcode='42501'; end if;
  if p_limit is null or p_limit<1 or p_limit>100 or p_offset is null or p_offset<0 then raise exception 'Paginación no válida.' using errcode='22023'; end if;
  if not app_private.has_visualcorp_access(p_organization_id,'sales','view')
    and not app_private.has_visualcorp_access(p_organization_id,'workshop','view') then raise exception 'No tienes acceso a coordinación de trabajos.' using errcode='42501'; end if;
  with candidates as (
    select j.due_at sort_due,j.updated_at sort_updated,'job'::text source,
      jsonb_build_object('source','job','job',jsonb_build_object(
        'organization_id',j.organization_id,'branch_id',j.branch_id,'customer_name',j.customer_name,
        'advisor_id',j.advisor_id,'specifications',j.specifications,'material_blocked',app_private.production_job_material_blocked(j.id),
        'artwork_reference',j.artwork_reference,'created_at',j.created_at,'id',j.id,'sale_id',j.sale_id,'sale_code',j.sale_code,'title',j.title,'workflow_code',j.workflow_code,'status',j.status,
        'due_at',j.due_at,'updated_at',j.updated_at,'fulfillment_status',j.fulfillment_status,'fulfillment_due_at',j.fulfillment_due_at,
        'approval_required',j.approval_required,'artwork_review_status',j.artwork_review_status,
        'lot_summary',(select case when count(*)=0 then null else jsonb_build_object('unit',max(l.unit),'total',sum(l.quantity),
          'in_production',sum(l.quantity) filter(where l.status='in_production'),
          'quality_check',sum(l.quantity) filter(where l.status='quality_check'),
          'ready_for_delivery',sum(l.quantity) filter(where l.status='ready_for_delivery'),
          'scheduled',sum(l.quantity) filter(where l.status='scheduled'),
          'delivered',sum(l.quantity) filter(where l.status='delivered'),
          'installed',sum(l.quantity) filter(where l.status='installed')) end from public.production_job_lots l where l.job_id=j.id),
        'can_open_detail',app_private.has_visualcorp_access(j.organization_id,'workshop','view',j.branch_id)
          or j.advisor_id=v_user or exists(select 1 from public.production_job_steps s join public.areas a on a.id=s.area_id and a.organization_id=s.organization_id where s.job_id=j.id and a.code='ASE' and s.assigned_to=v_user)
      ),'steps',coalesce((select jsonb_agg(jsonb_build_object(
        'id',s.id,'job_id',s.job_id,'step_order',s.step_order,'title',s.title,'status',s.status,'due_at',s.due_at,
        'assigned_to',s.assigned_to,'assigned_name',(select nullif(trim(p.full_name),'') from public.profiles p where p.user_id=s.assigned_to),
        'notes',s.notes,'step_key',s.step_key,'created_at',s.created_at,'updated_at',s.updated_at,'assigned',s.assigned_to is not null,'handoff_status',s.handoff_status,'area_id',s.area_id,'area_code',a.code,'area_name',a.name,
        'readiness_reasons',s.readiness_reasons) order by s.step_order)
        from public.production_job_steps s join public.areas a on a.id=s.area_id and a.organization_id=s.organization_id where s.job_id=j.id),'[]'::jsonb)) payload
    from public.production_jobs j
    where j.organization_id=p_organization_id
      and app_private.design_workshop_job_access(j.organization_id,j.branch_id,j.design_group_id,j.design_entered_at)
      and (j.status not in ('completed','cancelled') or exists(select 1 from public.production_job_lots l where l.job_id=j.id and l.status in ('in_production','quality_check','ready_for_delivery','scheduled')))
      and (app_private.has_visualcorp_access(j.organization_id,'sales','view',j.branch_id)
        or app_private.has_visualcorp_access(j.organization_id,'workshop','view',j.branch_id))
    union all
    select o.due_at,o.created_at,'legacy'::text,
      jsonb_build_object('source','legacy','order',jsonb_build_object(
        'id',o.id,'order_code',o.order_code,'title',o.title,'next_step',o.next_step,'priority',o.priority,
        'due_at',o.due_at,'status',o.status,'assigned_to',o.assigned_to,
        'assigned_name',(select nullif(trim(p.full_name),'') from public.profiles p where p.user_id=o.assigned_to),'assigned',o.assigned_to is not null,
        'area_id',a.id,'area_code',a.code,'area_name',a.name,
        'can_open_detail',app_private.has_visualcorp_access(o.organization_id,'workshop','view',o.branch_id)))
    from public.production_orders o left join public.areas a on a.id=o.area_id and a.organization_id=o.organization_id
    where o.organization_id=p_organization_id
      and not app_private.design_scoped_worker(o.organization_id,o.branch_id) and o.status not in ('completed','cancelled')
      and (app_private.has_visualcorp_access(o.organization_id,'sales','view',o.branch_id)
        or app_private.has_visualcorp_access(o.organization_id,'workshop','view',o.branch_id))
  ) select count(*) into v_count from candidates;
  with candidates as (
    select j.due_at sort_due,j.updated_at sort_updated,'job'::text source,
      jsonb_build_object('source','job','job',jsonb_build_object(
        'organization_id',j.organization_id,'branch_id',j.branch_id,'customer_name',j.customer_name,
        'advisor_id',j.advisor_id,'specifications',j.specifications,'material_blocked',app_private.production_job_material_blocked(j.id),
        'artwork_reference',j.artwork_reference,'created_at',j.created_at,'id',j.id,'sale_id',j.sale_id,'sale_code',j.sale_code,'title',j.title,'workflow_code',j.workflow_code,'status',j.status,
        'due_at',j.due_at,'updated_at',j.updated_at,'fulfillment_status',j.fulfillment_status,'fulfillment_due_at',j.fulfillment_due_at,
        'approval_required',j.approval_required,'artwork_review_status',j.artwork_review_status,
        'lot_summary',(select case when count(*)=0 then null else jsonb_build_object('unit',max(l.unit),'total',sum(l.quantity),
          'in_production',sum(l.quantity) filter(where l.status='in_production'),
          'quality_check',sum(l.quantity) filter(where l.status='quality_check'),
          'ready_for_delivery',sum(l.quantity) filter(where l.status='ready_for_delivery'),
          'scheduled',sum(l.quantity) filter(where l.status='scheduled'),
          'delivered',sum(l.quantity) filter(where l.status='delivered'),
          'installed',sum(l.quantity) filter(where l.status='installed')) end from public.production_job_lots l where l.job_id=j.id),
        'can_open_detail',app_private.has_visualcorp_access(j.organization_id,'workshop','view',j.branch_id)
          or j.advisor_id=v_user or exists(select 1 from public.production_job_steps s join public.areas a on a.id=s.area_id and a.organization_id=s.organization_id where s.job_id=j.id and a.code='ASE' and s.assigned_to=v_user)
      ),'steps',coalesce((select jsonb_agg(jsonb_build_object(
        'id',s.id,'job_id',s.job_id,'step_order',s.step_order,'title',s.title,'status',s.status,'due_at',s.due_at,
        'assigned_to',s.assigned_to,'assigned_name',(select nullif(trim(p.full_name),'') from public.profiles p where p.user_id=s.assigned_to),
        'notes',s.notes,'step_key',s.step_key,'created_at',s.created_at,'updated_at',s.updated_at,'assigned',s.assigned_to is not null,'handoff_status',s.handoff_status,'area_id',s.area_id,'area_code',a.code,'area_name',a.name,
        'readiness_reasons',s.readiness_reasons) order by s.step_order)
        from public.production_job_steps s join public.areas a on a.id=s.area_id and a.organization_id=s.organization_id where s.job_id=j.id),'[]'::jsonb)) payload
    from public.production_jobs j
    where j.organization_id=p_organization_id
      and app_private.design_workshop_job_access(j.organization_id,j.branch_id,j.design_group_id,j.design_entered_at)
      and (j.status not in ('completed','cancelled') or exists(select 1 from public.production_job_lots l where l.job_id=j.id and l.status in ('in_production','quality_check','ready_for_delivery','scheduled')))
      and (app_private.has_visualcorp_access(j.organization_id,'sales','view',j.branch_id)
        or app_private.has_visualcorp_access(j.organization_id,'workshop','view',j.branch_id))
    union all
    select o.due_at,o.created_at,'legacy'::text,
      jsonb_build_object('source','legacy','order',jsonb_build_object(
        'id',o.id,'order_code',o.order_code,'title',o.title,'next_step',o.next_step,'priority',o.priority,
        'due_at',o.due_at,'status',o.status,'assigned_to',o.assigned_to,
        'assigned_name',(select nullif(trim(p.full_name),'') from public.profiles p where p.user_id=o.assigned_to),'assigned',o.assigned_to is not null,
        'area_id',a.id,'area_code',a.code,'area_name',a.name,
        'can_open_detail',app_private.has_visualcorp_access(o.organization_id,'workshop','view',o.branch_id)))
    from public.production_orders o left join public.areas a on a.id=o.area_id and a.organization_id=o.organization_id
    where o.organization_id=p_organization_id
      and not app_private.design_scoped_worker(o.organization_id,o.branch_id) and o.status not in ('completed','cancelled')
      and (app_private.has_visualcorp_access(o.organization_id,'sales','view',o.branch_id)
        or app_private.has_visualcorp_access(o.organization_id,'workshop','view',o.branch_id))
  ) select coalesce(jsonb_agg(
    case
      when source='job' and coalesce((payload->'job'->>'can_open_detail')::boolean,false)=false then
        jsonb_build_object('source','job','job',jsonb_build_object(
          'id',payload->'job'->'id','title','Trabajo restringido','status',payload->'job'->'status',
          'due_at',payload->'job'->'due_at','can_open_detail',false),'steps','[]'::jsonb)
      when source='legacy' and coalesce((payload->'order'->>'can_open_detail')::boolean,false)=false then
        jsonb_build_object('source','legacy','order',jsonb_build_object(
          'id',payload->'order'->'id','title','Orden restringida','status',payload->'order'->'status',
          'due_at',payload->'order'->'due_at','assigned',false,'can_open_detail',false))
      else payload
    end order by sort_due nulls last,sort_updated desc,source), '[]'::jsonb) into v_items
    from (select payload,sort_due,sort_updated,source from candidates order by sort_due nulls last,sort_updated desc,source limit p_limit offset p_offset) page;
  return jsonb_build_object('total',v_count,'items',v_items);
end;
$$;

create or replace function app_private.guard_production_job_step_check_update()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_step public.production_job_steps%rowtype; v_job public.production_jobs%rowtype;
  v_area text; v_user uuid:=(select auth.uid()); v_coordinator boolean;
begin
  if v_user is null then raise exception 'Inicia sesión para actualizar la lista.' using errcode='42501'; end if;
  select * into v_step from public.production_job_steps where id=new.step_id;
  select * into v_job from public.production_jobs where id=v_step.job_id;
  if not found or v_job.status<>'open' or v_step.status not in ('ready','in_progress') then
    raise exception 'La etapa no está activa.' using errcode='55000';
  end if;
  select code into v_area from public.areas where id=v_step.area_id and organization_id=v_job.organization_id;
  v_coordinator:=app_private.can_coordinate_production(v_job.organization_id,v_job.branch_id,v_user);
  if v_area='DIS' and not app_private.design_workshop_job_access(v_job.organization_id,v_job.branch_id,v_job.design_group_id,v_job.design_entered_at) then
    raise exception 'No tienes acceso al grupo de Diseño de este trabajo.' using errcode='42501';
  end if;
  if not v_coordinator and not app_private.can_work_production_area(v_job.organization_id,v_job.branch_id,v_area,v_user) then
    raise exception 'No tienes permiso para esta etapa.' using errcode='42501';
  end if;
  if v_step.handoff_status='pending' then raise exception 'Recibe formalmente la etapa antes de actualizar sus controles.' using errcode='55000'; end if;
  if not v_coordinator and (v_step.assigned_to is null or v_step.assigned_to<>v_user) then
    raise exception 'Toma o recibe la etapa antes de actualizar sus controles.' using errcode='42501';
  end if;
  return new;
end;
$$;

commit;
