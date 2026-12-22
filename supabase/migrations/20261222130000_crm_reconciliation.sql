-- Customer identity is independent from a confirmed sale. Existing historical states are retained.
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
  select * into v_old from public.public_requests where id=p_request_id for update;
  if not found then raise exception 'No se encontró la solicitud.' using errcode='P0002'; end if;
  if p_update_assignment and p_assigned_to is not null and not exists(select 1 from public.organization_memberships where organization_id=v_org and user_id=p_assigned_to and active) then raise exception 'La persona asignada no pertenece al equipo activo.' using errcode='22023'; end if;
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
  select status into v_old_status from public.public_requests where id=p_request_id for update;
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
  select * into v_req from public.public_requests where id=p_request_id for update;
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

-- Realtime delivers only records permitted by existing CRM RLS.
do $$ begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime') and not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='public_requests') then
    alter publication supabase_realtime add table public.public_requests;
  end if;
end $$;

-- Direct updates bypass the audited RPC and could mark a request won without a sale.
drop policy if exists public_requests_staff_update on public.public_requests;
-- Quote conversion updates the request in a nested trigger; record that transition once.
create or replace function app_private.audit_request_sale_conversion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 and new.status = 'won' and old.status is distinct from new.status and auth.uid() is not null then
    insert into public.public_request_activity(request_id,actor_id,kind,details)
    values(new.id,auth.uid(),'stage',jsonb_build_object('from',old.status,'to',new.status,'source','confirmed_sale'));
  end if;
  return new;
end $$;
drop trigger if exists audit_request_sale_conversion on public.public_requests;
create trigger audit_request_sale_conversion after update of status on public.public_requests
for each row execute function app_private.audit_request_sale_conversion();

-- A direct quote status update cannot manufacture a CRM conversion.
create or replace function app_private.guard_quote_conversion_sale() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status <> 'converted' then return new; end if;
  if tg_op='UPDATE' and old.status='converted' then return new; end if;
  if not exists(select 1 from public.sales s where s.organization_id=new.organization_id and s.central_quote_id=new.id and s.status='confirmed') then
    raise exception 'La cotización solo puede convertirse mediante una venta confirmada.' using errcode='22023';
  end if;
  return new;
end $$;
revoke all on function app_private.guard_quote_conversion_sale() from public,anon,authenticated;
create trigger guard_quote_conversion_sale before insert or update of status on public.central_quotes
for each row execute function app_private.guard_quote_conversion_sale();
-- Remove table and column-level direct UPDATE grants, including grants inherited from PUBLIC.
revoke update on public.public_requests from public, anon, authenticated;
do $$
declare col record;
begin
  for col in select attname from pg_attribute where attrelid='public.public_requests'::regclass and attnum > 0 and not attisdropped loop
    execute format('revoke update (%I) on public.public_requests from public, anon, authenticated', col.attname);
  end loop;
end $$;
