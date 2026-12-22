-- CRM scope: historical intake belongs to Visual Corp; branch stays unassigned.
alter table public.public_requests add column if not exists organization_id uuid references public.organizations(id), add column if not exists branch_id uuid;
update public.public_requests set organization_id=(select id from public.organizations where slug='visual-corp') where organization_id is null;
alter table public.public_requests alter column organization_id set not null;
alter table public.public_requests add constraint public_requests_branch_org_fk foreign key (branch_id, organization_id) references public.branches(id, organization_id);
create or replace function app_private.crm_intake_org() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.organization_id is null then select id into new.organization_id from public.organizations where slug='visual-corp'; end if;
  if new.organization_id is distinct from (select id from public.organizations where slug='visual-corp') then raise exception 'Organización inválida' using errcode='42501'; end if;
  return new;
end $$;
create trigger crm_intake_org before insert on public.public_requests for each row execute function app_private.crm_intake_org();
create or replace function app_private.crm_request_access(p_org uuid,p_branch uuid,p_action text) returns boolean language sql stable security definer set search_path='' as $$
 select p_org=(select id from public.organizations where slug='visual-corp') and app_private.has_visualcorp_access(p_org,'crm',p_action,p_branch)
$$;
revoke all on function app_private.crm_request_access(uuid,uuid,text) from public,anon;
grant execute on function app_private.crm_request_access(uuid,uuid,text) to authenticated;
create or replace function app_private.crm_assignee_eligible(p_org uuid,p_branch uuid,p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.organization_memberships m
    join public.access_profiles p on p.id=coalesce(m.profile_id,(select legacy.id from public.access_profiles legacy where legacy.organization_id=m.organization_id and legacy.profile_key=m.role limit 1)) and p.organization_id=m.organization_id and p.active
    where m.organization_id=p_org and m.user_id=p_user and m.active and (p_branch is null or m.branch_id is null or m.branch_id=p_branch)
      and (m.role='owner' or exists(select 1 from public.access_profile_permissions perm where perm.profile_id=p.id and perm.module_key='crm' and perm.action_key in ('view','edit') and perm.enabled)))
$$;
revoke all on function app_private.crm_assignee_eligible(uuid,uuid,uuid) from public,anon;
grant execute on function app_private.crm_assignee_eligible(uuid,uuid,uuid) to authenticated;
drop policy if exists public_requests_staff_read on public.public_requests;
create policy public_requests_staff_read on public.public_requests for select to authenticated using (app_private.crm_request_access(organization_id,branch_id,'view'));


drop function if exists public.get_visualcorp_crm_inbox(text,text,text,text,text,date,date,text,integer,integer);
create or replace function public.get_visualcorp_crm_inbox(
  p_view text default 'all', p_search text default '', p_stage text default 'all',
  p_source text default 'all', p_assignee text default 'all', p_from date default null,
  p_to date default null, p_period text default '30d', p_page integer default 1,
  p_page_size integer default 25, p_branch text default 'all'
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid; v_total bigint; v_new bigint; v_unassigned bigint; v_overdue bigint;
  v_today bigint; v_won bigint; v_received bigint; v_period_start timestamptz;
  v_today_start timestamptz; v_today_end timestamptz; v_items jsonb;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para consultar el CRM.' using errcode='42501'; end if;
  select id into v_org from public.organizations where slug='visual-corp' limit 1;
  if not app_private.has_visualcorp_access(v_org,'crm','view') then raise exception 'No tienes permiso para consultar el CRM.' using errcode='42501'; end if;
  if p_view not in ('mine','unassigned','overdue','all','today') or p_stage not in ('all','new','contacted','quoted','won','lost','closed') then raise exception 'Filtro inválido.' using errcode='22023'; end if;
  v_today_start := date_trunc('day', now() at time zone 'America/Guayaquil') at time zone 'America/Guayaquil';
  v_today_end := v_today_start + interval '1 day';
  v_period_start := case p_period when '7d' then now()-interval '7 days' when '90d' then now()-interval '90 days' when 'all' then '-infinity'::timestamptz else now()-interval '30 days' end;
  select count(*) filter (where status='new'), count(*) filter (where assigned_to is null and status not in ('won','lost','closed')),
    count(*) filter (where follow_up_at < v_today_start and status not in ('won','lost','closed')),
    count(*) filter (where follow_up_at >= v_today_start and follow_up_at < v_today_end and status not in ('won','lost','closed'))
  into v_new,v_unassigned,v_overdue,v_today from public.public_requests where app_private.crm_request_access(organization_id,branch_id,'view');
  select count(*), count(*) filter (where status='won') into v_received,v_won from public.public_requests where app_private.crm_request_access(organization_id,branch_id,'view') and created_at >= v_period_start;
  select count(*) into v_total from public.public_requests r
    where app_private.crm_request_access(r.organization_id,r.branch_id,'view') and (p_stage='all' or r.status=p_stage)
      and (p_branch='all' or (p_branch='unassigned' and r.branch_id is null) or r.branch_id::text=p_branch)
      and (p_source='all' or r.source=p_source or (p_source='Cotizador público' and r.request_type='quote' and r.source='Sitio web'))
      and (p_assignee='all' or (p_assignee='unassigned' and r.assigned_to is null) or r.assigned_to::text=p_assignee)
      and (p_from is null or r.created_at >= (p_from::timestamp at time zone 'America/Guayaquil'))
      and (p_to is null or r.created_at < ((p_to+1)::timestamp at time zone 'America/Guayaquil'))
      and (nullif(trim(p_search),'') is null or concat_ws(' ',r.name,r.company,r.phone,r.email,r.service,r.message) ilike '%'||trim(p_search)||'%')
      and (p_view='all' or (p_view='mine' and r.assigned_to=auth.uid() and r.status not in ('won','lost','closed')) or (p_view='unassigned' and r.assigned_to is null and r.status not in ('won','lost','closed')) or (p_view='overdue' and r.follow_up_at < v_today_start and r.status not in ('won','lost','closed')) or (p_view='today' and r.follow_up_at >= v_today_start and r.follow_up_at < v_today_end and r.status not in ('won','lost','closed')));
  select coalesce(jsonb_agg(to_jsonb(page_row) order by page_row.priority,
    case when page_row.priority=0 then page_row.sort_at end asc nulls last,
    case when page_row.priority>0 then page_row.sort_at end desc nulls last,page_row.id desc), '[]'::jsonb) into v_items
  from (
    select r.id,r.request_type,r.name,r.company,r.phone,r.email,r.service,r.message,r.quote_data,r.status,r.source,
      r.branch_id,r.assigned_to,r.follow_up_at,r.follow_up_action,r.lost_reason,r.customer_id,r.created_at,r.updated_at,
      coalesce(nullif(p.full_name,''),p.email,'') as assigned_name,
      case when r.follow_up_at < v_today_start and r.status not in ('won','lost','closed') then 0 when r.status='new' then 1 else 2 end as priority,
      coalesce(r.follow_up_at,r.created_at) as sort_at
    from public.public_requests r left join public.profiles p on p.user_id=r.assigned_to
    where app_private.crm_request_access(r.organization_id,r.branch_id,'view') and (p_stage='all' or r.status=p_stage)
      and (p_branch='all' or (p_branch='unassigned' and r.branch_id is null) or r.branch_id::text=p_branch)
      and (p_source='all' or r.source=p_source or (p_source='Cotizador público' and r.request_type='quote' and r.source='Sitio web'))
      and (p_assignee='all' or (p_assignee='unassigned' and r.assigned_to is null) or r.assigned_to::text=p_assignee)
      and (p_from is null or r.created_at >= (p_from::timestamp at time zone 'America/Guayaquil'))
      and (p_to is null or r.created_at < ((p_to+1)::timestamp at time zone 'America/Guayaquil'))
      and (nullif(trim(p_search),'') is null or concat_ws(' ',r.name,r.company,r.phone,r.email,r.service,r.message) ilike '%'||trim(p_search)||'%')
      and (p_view='all' or (p_view='mine' and r.assigned_to=auth.uid() and r.status not in ('won','lost','closed')) or (p_view='unassigned' and r.assigned_to is null and r.status not in ('won','lost','closed')) or (p_view='overdue' and r.follow_up_at < v_today_start and r.status not in ('won','lost','closed')) or (p_view='today' and r.follow_up_at >= v_today_start and r.follow_up_at < v_today_end and r.status not in ('won','lost','closed')))
    order by case when r.follow_up_at < v_today_start and r.status not in ('won','lost','closed') then 0 when r.status='new' then 1 else 2 end,
      case when r.follow_up_at < v_today_start and r.status not in ('won','lost','closed') then coalesce(r.follow_up_at,r.created_at) end asc nulls last,
      case when not (r.follow_up_at < v_today_start and r.status not in ('won','lost','closed')) then coalesce(r.follow_up_at,r.created_at) end desc nulls last,r.id desc
    limit least(greatest(p_page_size,1),100) offset (greatest(p_page,1)-1)*least(greatest(p_page_size,1),100)
  ) page_row;
  return jsonb_build_object('items',v_items,'total',v_total,'page',greatest(p_page,1),'page_size',least(greatest(p_page_size,1),100),
    'metrics',jsonb_build_object('new',v_new,'unassigned',v_unassigned,'overdue',v_overdue,'today',v_today,'won',v_won,'received',v_received),
    'branches',(select coalesce(jsonb_agg(jsonb_build_object('id',br.id,'name',br.name) order by br.name),'[]'::jsonb) from public.branches br where br.organization_id=v_org and br.active and app_private.crm_request_access(v_org,br.id,'view')),
    'assignees',(select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(pr.full_name,''),pr.email,'Equipo')) order by coalesce(nullif(pr.full_name,''),pr.email)), '[]'::jsonb)
      from (select distinct user_id from public.organization_memberships where organization_id=v_org and active and app_private.crm_assignee_eligible(v_org,branch_id,user_id) and (branch_id is null or app_private.crm_request_access(v_org,branch_id,'view'))) m left join public.profiles pr on pr.user_id=m.user_id));
end $$;

create or replace function public.update_visualcorp_request(
  p_request_id uuid,p_status text default null,p_update_assignment boolean default false,p_assigned_to uuid default null,
  p_update_follow_up boolean default false,p_follow_up_at timestamptz default null,p_note text default '',p_lost_reason text default '',p_follow_up_action text default ''
) returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_old public.public_requests%rowtype; v_new public.public_requests%rowtype;
begin
  select id into v_org from public.organizations where slug='visual-corp' limit 1;
  if not app_private.has_visualcorp_access(v_org,'crm','edit') then raise exception 'No tienes permiso para actualizar el CRM.' using errcode='42501'; end if;
  if p_status is not null and p_status not in ('new','contacted','quoted','won','lost','closed') then raise exception 'Etapa inválida.' using errcode='22023'; end if;
  if p_status='won' then raise exception 'Ganado se registra al confirmar una venta.' using errcode='22023'; end if;
  if length(coalesce(p_note,''))>2000 or length(coalesce(p_lost_reason,''))>500 or length(coalesce(p_follow_up_action,''))>180 then raise exception 'El texto supera el límite permitido.' using errcode='22023'; end if;
  if p_update_follow_up and ((p_follow_up_at is null and length(trim(coalesce(p_follow_up_action,'')))>0) or (p_follow_up_at is not null and length(trim(coalesce(p_follow_up_action,'')))=0)) then raise exception 'Completa la próxima acción y su fecha, o retira ambas.' using errcode='22023'; end if;
  select * into v_old from public.public_requests where id=p_request_id and app_private.crm_request_access(organization_id,branch_id,'edit') for update;
  if not found then raise exception 'No se encontró la solicitud.' using errcode='P0002'; end if;
  if p_update_assignment and p_assigned_to is not null and not app_private.crm_assignee_eligible(v_org,v_old.branch_id,p_assigned_to) then raise exception 'La persona asignada no pertenece al equipo activo.' using errcode='22023'; end if;
  if p_status='lost' and length(trim(coalesce(p_lost_reason,'')))=0 and length(trim(v_old.lost_reason))=0 then raise exception 'Indica el motivo de pérdida.' using errcode='22023'; end if;
  update public.public_requests set status=coalesce(p_status,status),
    assigned_to=case when p_update_assignment then p_assigned_to else assigned_to end,
    follow_up_at=case when p_update_follow_up then p_follow_up_at else follow_up_at end,
    follow_up_action=case when p_update_follow_up then left(trim(coalesce(p_follow_up_action,'')),180) else follow_up_action end,
    lost_reason=case when p_status='lost' then left(trim(coalesce(p_lost_reason,v_old.lost_reason)),500) when p_status is not null and p_status<>'lost' then '' else lost_reason end,
    updated_at=now() where id=p_request_id returning * into v_new;
  if v_old.status is distinct from v_new.status then insert into public.public_request_activity(request_id,actor_id,kind,details) values(p_request_id,auth.uid(),'stage',jsonb_build_object('from',v_old.status,'to',v_new.status,'reason',v_new.lost_reason)); end if;
  if v_old.assigned_to is distinct from v_new.assigned_to then insert into public.public_request_activity(request_id,actor_id,kind,details) values(p_request_id,auth.uid(),'assignment',jsonb_build_object('from',v_old.assigned_to,'to',v_new.assigned_to,'from_name',(select coalesce(nullif(full_name,''),email,'Sin asignar') from public.profiles where user_id=v_old.assigned_to),'to_name',(select coalesce(nullif(full_name,''),email,'Sin asignar') from public.profiles where user_id=v_new.assigned_to))); end if;
  if v_old.follow_up_at is distinct from v_new.follow_up_at or v_old.follow_up_action is distinct from v_new.follow_up_action then insert into public.public_request_activity(request_id,actor_id,kind,details) values(p_request_id,auth.uid(),'follow_up',jsonb_build_object('at',v_new.follow_up_at,'action',v_new.follow_up_action)); end if;
  if length(trim(coalesce(p_note,'')))>0 then insert into public.public_request_activity(request_id,actor_id,kind,details) values(p_request_id,auth.uid(),'note',jsonb_build_object('text',trim(p_note))); end if;
end $$;

create or replace function public.link_visualcorp_request_customer(p_request_id uuid,p_customer_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_customer uuid; v_old_status text;
begin
  select id into v_org from public.organizations where slug='visual-corp' limit 1;
  if not app_private.has_visualcorp_access(v_org,'crm','edit') then raise exception 'No tienes permiso para vincular clientes.' using errcode='42501'; end if;
  select id into v_customer from public.customers where id=p_customer_id and organization_id=v_org;
  if v_customer is null then raise exception 'Cliente no encontrado en el directorio.' using errcode='P0002'; end if;
  select status into v_old_status from public.public_requests where id=p_request_id and app_private.crm_request_access(organization_id,branch_id,'edit') for update;
  if not found then raise exception 'No se encontró la solicitud.' using errcode='P0002'; end if;
  update public.public_requests set customer_id=v_customer,updated_at=now() where id=p_request_id;
  insert into public.public_request_activity(request_id,actor_id,kind,details) values(p_request_id,auth.uid(),'customer',jsonb_build_object('customer_id',v_customer,'customer_name',(select full_name from public.customers where id=v_customer)));
  return v_customer;
end $$;

create or replace function public.convert_visualcorp_request_to_customer(p_request_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_user uuid:=auth.uid(); v_req public.public_requests%rowtype; v_customer uuid;
begin
  select id into v_org from public.organizations where slug='visual-corp' limit 1;
  if not app_private.has_visualcorp_access(v_org,'crm','edit') then raise exception 'No tienes permiso para convertir solicitudes.' using errcode='42501'; end if;
  select * into v_req from public.public_requests where id=p_request_id and app_private.crm_request_access(organization_id,branch_id,'edit') for update;
  if not found then raise exception 'No se encontró la solicitud.' using errcode='P0002'; end if;
  if v_req.customer_id is not null then return v_req.customer_id; end if;
  if (select count(*) from public.customers c where c.organization_id=v_org and ((length(regexp_replace(coalesce(v_req.phone,''),'\D','','g'))>=8 and regexp_replace(coalesce(c.phone,''),'\D','','g')=regexp_replace(coalesce(v_req.phone,''),'\D','','g')) or (length(trim(coalesce(v_req.email,'')))>3 and lower(trim(c.email))=lower(trim(v_req.email))))) > 1 then
    raise exception 'Hay varias coincidencias. Selecciona explícitamente el cliente correcto.' using errcode='22023';
  end if;
  select c.id into v_customer from public.customers c where c.organization_id=v_org and (
    (length(regexp_replace(coalesce(v_req.phone,''),'\D','','g'))>=8 and regexp_replace(coalesce(c.phone,''),'\D','','g')=regexp_replace(coalesce(v_req.phone,''),'\D','','g')) or
    (length(trim(coalesce(v_req.email,'')))>3 and lower(trim(c.email))=lower(trim(v_req.email)))) order by c.created_at limit 1;
  if v_customer is null then
    insert into public.customers(organization_id,full_name,phone,email,notes,preferences,tags,created_by)
    values(v_org,v_req.name,v_req.phone,v_req.email,concat_ws(E'\n',nullif(v_req.service,''),nullif(v_req.message,'')),jsonb_build_object('interests',coalesce(v_req.service,''),'source',v_req.source),array['solicitud CRM'],v_user) returning id into v_customer;
  end if;
  update public.public_requests set customer_id=v_customer,updated_at=now() where id=p_request_id;
  insert into public.public_request_activity(request_id,actor_id,kind,details) values(p_request_id,v_user,'customer',jsonb_build_object('customer_id',v_customer,'customer_name',(select full_name from public.customers where id=v_customer),'created_or_matched',true));
  return v_customer;
end $$;

create or replace function public.log_visualcorp_request_contact(p_request_id uuid,p_method text,p_note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select id into v_org from public.organizations where slug='visual-corp' limit 1;
  if not app_private.has_visualcorp_access(v_org,'crm','edit') then raise exception 'No tienes permiso para registrar contacto.' using errcode='42501'; end if;
  if p_method not in ('WhatsApp','Teléfono','Correo','Presencial') or length(coalesce(p_note,''))>1000 then raise exception 'Datos de contacto inválidos.' using errcode='22023'; end if;
  if not exists(select 1 from public.public_requests where id=p_request_id and app_private.crm_request_access(organization_id,branch_id,'edit')) then raise exception 'No se encontró la solicitud.' using errcode='P0002'; end if;
  insert into public.public_request_activity(request_id,actor_id,kind,details) values(p_request_id,auth.uid(),'contact',jsonb_build_object('method',p_method,'note',trim(coalesce(p_note,''))));
end $$;

create or replace function public.get_visualcorp_request_detail(p_request_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid; v_result jsonb;
begin
  select id into v_org from public.organizations where slug='visual-corp' limit 1;
  if not app_private.has_visualcorp_access(v_org,'crm','view') then raise exception 'No tienes permiso para consultar el CRM.' using errcode='42501'; end if;
  select to_jsonb(r)||jsonb_build_object('assigned_name',coalesce(nullif(p.full_name,''),p.email,''),
    'activity',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'kind',a.kind,'details',a.details,'created_at',a.created_at,'actor',coalesce(nullif(ap.full_name,''),ap.email,'Equipo')) order by a.created_at desc),'[]'::jsonb) from public.public_request_activity a left join public.profiles ap on ap.user_id=a.actor_id where a.request_id=r.id),
    'quotes',(select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'quote_code',q.quote_code,'status',q.status,'created_at',q.created_at) order by q.created_at desc),'[]'::jsonb) from public.central_quotes q where q.public_request_id=r.id),
    'matches',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.full_name,'phone',c.phone,'email',c.email) order by c.full_name),'[]'::jsonb) from public.customers c where c.organization_id=v_org and ((length(regexp_replace(coalesce(r.phone,''),'\D','','g'))>=8 and regexp_replace(coalesce(c.phone,''),'\D','','g')=regexp_replace(coalesce(r.phone,''),'\D','','g')) or (length(trim(coalesce(r.email,'')))>3 and lower(trim(c.email))=lower(trim(r.email)))) limit 10))
  into v_result from public.public_requests r left join public.profiles p on p.user_id=r.assigned_to where r.id=p_request_id and app_private.crm_request_access(r.organization_id,r.branch_id,'view');
  if v_result is null then raise exception 'No se encontró la solicitud.' using errcode='P0002'; end if;
  return v_result;
end $$;

revoke all on function public.get_visualcorp_crm_inbox(text,text,text,text,text,date,date,text,integer,integer,text) from public,anon;
grant execute on function public.get_visualcorp_crm_inbox(text,text,text,text,text,date,date,text,integer,integer,text) to authenticated;

-- Assigning a branch is an explicit, audited operation. Existing assignee must be eligible.
create or replace function public.assign_visualcorp_request_branch(p_request_id uuid,p_branch_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_request public.public_requests%rowtype;
begin
  select * into v_request from public.public_requests where id=p_request_id
    and app_private.crm_request_access(organization_id,branch_id,'edit') for update;
  if not found then raise exception 'Solicitud no encontrada o sin permiso.' using errcode='42501'; end if;
  if p_branch_id is not null and (not exists(select 1 from public.branches where id=p_branch_id and organization_id=v_request.organization_id)
     or not app_private.crm_request_access(v_request.organization_id,p_branch_id,'edit')) then
    raise exception 'Sucursal no disponible.' using errcode='42501';
  end if;
  if v_request.assigned_to is not null and p_branch_id is not null and not app_private.crm_assignee_eligible(v_request.organization_id,p_branch_id,v_request.assigned_to) then raise exception 'La persona asignada no pertenece a la sucursal. Retira la asignación primero.' using errcode='22023'; end if;
  update public.public_requests set branch_id=p_branch_id,updated_at=now() where id=p_request_id;
  if v_request.branch_id is distinct from p_branch_id then
    insert into public.public_request_activity(request_id,actor_id,kind,details)
    values(p_request_id,auth.uid(),'assignment',jsonb_build_object('field','branch_id','from',v_request.branch_id,'to',p_branch_id));
  end if;
end $$;
revoke all on function public.assign_visualcorp_request_branch(uuid,uuid) from public,anon;
grant execute on function public.assign_visualcorp_request_branch(uuid,uuid) to authenticated;

-- Permissive legacy policies OR together; a restrictive policy enforces the scope on every read.
create policy crm_scope_select on public.public_requests as restrictive for select to authenticated
  using (app_private.crm_request_access(organization_id,branch_id,'view'));
create policy crm_scope_update on public.public_requests as restrictive for update to authenticated
  using (app_private.crm_request_access(organization_id,branch_id,'edit'))
  with check (app_private.crm_request_access(organization_id,branch_id,'edit'));
create policy crm_scope_delete on public.public_requests as restrictive for delete to authenticated
  using (false);

-- Linking a quote must not reveal or mutate a request outside the user's CRM scope.
create or replace function app_private.sync_quote_request_traceability()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_customer uuid;
begin
  if new.public_request_id is not null then
    select customer_id into v_customer from public.public_requests
      where id=new.public_request_id and organization_id=new.organization_id
        and (app_private.has_visualcorp_access(organization_id,'quotes','view',branch_id) or (new.status='converted' and exists (select 1 from public.sales sale where sale.central_quote_id=new.id and sale.organization_id=new.organization_id and sale.status='confirmed' and sale.branch_id=public_requests.branch_id and app_private.has_visualcorp_access(sale.organization_id,'sales','view',sale.branch_id)))) for update;
    if not found then raise exception 'Solicitud no encontrada o sin permiso.' using errcode='42501'; end if;
    if new.customer_id is null then new.customer_id:=v_customer; end if;
    if new.customer_id is not null and not exists(select 1 from public.customers where id=new.customer_id and organization_id=new.organization_id) then
      raise exception 'Cliente de solicitud no pertenece a la organización.' using errcode='42501'; end if;
    update public.public_requests set customer_id=coalesce(new.customer_id,customer_id),
      status=case when new.status='converted' then 'won' when status in ('new','contacted','quoted') then 'quoted' else status end,updated_at=now()
      where id=new.public_request_id;
  end if;
  return new;
end $$;

create or replace function public.get_visualcorp_operations_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_org uuid;
  v_today_start timestamptz;
  v_month_start timestamptz;
  v_sales_total numeric(14,2);
  v_sales_count bigint;
  v_open_leads bigint;
  v_quotes bigint;
  v_items bigint;
  v_low_stock bigint;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para ver el resumen.' using errcode='42501'; end if;
  select id into v_org from public.organizations where slug = 'visual-corp' limit 1;
  if v_org is null or not app_private.has_visualcorp_access(v_org,'dashboard','view') then
    raise exception 'Tu perfil no permite ver el panel de operaciones.' using errcode='42501';
  end if;
  v_today_start := (now() at time zone 'America/Guayaquil')::date at time zone 'America/Guayaquil';
  v_month_start := date_trunc('month', now() at time zone 'America/Guayaquil') at time zone 'America/Guayaquil';

  if app_private.has_visualcorp_access(v_org,'sales','view') then
    select coalesce(sum(s.total),0), count(*) into v_sales_total,v_sales_count
    from public.sales s where s.organization_id=v_org and s.status='confirmed' and s.created_at>=v_today_start
      and app_private.has_visualcorp_access(v_org,'sales','view',s.branch_id);
  end if;
  if app_private.has_visualcorp_access(v_org,'crm','view') then
    select count(*) into v_open_leads from public.public_requests r
    where app_private.crm_request_access(r.organization_id,r.branch_id,'view') and r.status not in ('won','lost','closed');
  end if;
  if app_private.has_visualcorp_access(v_org,'quotes','view') then
    select count(*) into v_quotes from public.central_quotes q
    where q.organization_id=v_org and q.created_at>=v_month_start;
  end if;
  if app_private.has_visualcorp_access(v_org,'inventory','view') then
    select count(*) into v_items from public.inventory_items i
    where i.organization_id=v_org and i.active;
    select count(*) into v_low_stock from (
      select i.id
      from public.inventory_items i
      join public.inventory_variants v on v.item_id=i.id and v.organization_id=i.organization_id and v.active
      left join public.inventory_stock s on s.variant_id=v.id and s.organization_id=v.organization_id
        and app_private.has_visualcorp_access(v_org,'inventory','view',s.branch_id)
      where i.organization_id=v_org and i.active
      group by i.id,i.minimum_quantity
      having coalesce(sum(s.quantity),0)<=i.minimum_quantity
    ) low;
  end if;
  return jsonb_build_object(
    'sales_today_total',v_sales_total,'sales_today_count',v_sales_count,
    'open_leads',v_open_leads,'quotes_this_month',v_quotes,
    'inventory_items',v_items,'inventory_low_stock',v_low_stock,
    'as_of',now()
  );
end;
$$;

-- Public intake remains available to signed-in visitors but cannot choose a branch.
create policy crm_scope_insert on public.public_requests as restrictive for insert to authenticated
  with check (branch_id is null and organization_id=(select id from public.organizations where slug='visual-corp')
    and ((status='new' and assigned_to is null and created_by is null) or app_private.crm_request_access(organization_id,null,'edit')));
create or replace function app_private.crm_quote_scope(p_request uuid,p_org uuid,p_action text) returns boolean
language sql stable security definer set search_path='' as $$
  select p_request is null or exists(select 1 from public.public_requests r where r.id=p_request and r.organization_id=p_org and app_private.has_visualcorp_access(r.organization_id,'quotes',p_action,r.branch_id))
$$;
revoke all on function app_private.crm_quote_scope(uuid,uuid,text) from public,anon;
grant execute on function app_private.crm_quote_scope(uuid,uuid,text) to authenticated;
create policy crm_quote_scope_select on public.central_quotes as restrictive for select to authenticated
  using (app_private.crm_quote_scope(public_request_id,organization_id,'view'));
create policy crm_quote_scope_update on public.central_quotes as restrictive for update to authenticated
  using (app_private.crm_quote_scope(public_request_id,organization_id,'edit'))
  with check (app_private.crm_quote_scope(public_request_id,organization_id,'edit'));
