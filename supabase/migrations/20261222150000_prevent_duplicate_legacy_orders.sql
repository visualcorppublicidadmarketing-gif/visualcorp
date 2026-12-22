-- Preserve internal work and historical orders while preventing a second flow
-- from being created against a sale that already has production jobs.
create function app_private.guard_legacy_production_order() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.sale_id is null then return new; end if;
  if tg_op='UPDATE' and old.sale_id is not distinct from new.sale_id then return new; end if;
  perform 1 from public.sales s where s.id=new.sale_id and s.organization_id=new.organization_id for update;
  if exists(select 1 from public.production_jobs j where j.sale_id=new.sale_id and j.organization_id=new.organization_id) then
    raise exception 'Esta venta ya dispone de trabajos de producción. Abre su ficha desde Coordinación.' using errcode='23505';
  end if;
  return new;
end $$;
revoke all on function app_private.guard_legacy_production_order() from public,anon,authenticated;
create trigger guard_legacy_production_order before insert or update of sale_id on public.production_orders
for each row execute function app_private.guard_legacy_production_order();
