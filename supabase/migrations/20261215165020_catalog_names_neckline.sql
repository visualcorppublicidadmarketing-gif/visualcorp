-- Improve discoverability without changing SKU, prices, scale data or inventory links.
do $$
declare v_org uuid; v_owner uuid; v_count integer;
begin
  select id into strict v_org from public.organizations where slug='visual-corp';
  select user_id into v_owner from public.organization_memberships where organization_id=v_org and role='owner' and active order by created_at limit 1;
  if v_owner is null then raise exception 'No active owner'; end if;
  perform set_config('request.jwt.claim.sub',v_owner::text,true);
  if not app_private.has_visualcorp_access(v_org,'catalog_admin','edit',null) then raise exception 'Catalog edit permission required'; end if;

  update public.catalog_products set
    name=case sku when 'SV083' then 'Camiseta DTF A3 full color' when 'SV093' then 'Camiseta DTF A4 full color' when 'PF009' then 'Camiseta de algodón DTF A3 · S a XL' end,
    description=case sku when 'SV083' then 'Camiseta personalizada con estampado DTF en formato A3 y a todo color. Elige talla, cantidad y tipo de cuello.' when 'SV093' then 'Camiseta personalizada con estampado DTF en formato A4 y a todo color. Elige talla, cantidad y tipo de cuello.' else description end,
    custom_options=coalesce(custom_options,'{}'::jsonb) || jsonb_build_object('neckline_options',jsonb_build_array('Cuello redondo','Cuello V'),'search_tags',jsonb_build_array('camisa','camiseta','DTF','full color','cuello redondo','cuello V',case when sku='SV093' then 'A4' else 'A3' end)),
    updated_at=now()
  where organization_id=v_org and is_published
    and (sku,name) in (('SV083','Camiseta DTF A3 Colores'),('SV093','Camiseta DTF A4 Colores'),('PF009','Camiseta Algodón DTF A3 (S-XL)'))
    and not (coalesce(custom_options,'{}'::jsonb) ?| array['neckline_options','search_tags']);
  get diagnostics v_count = row_count;
  if v_count<>3 then raise exception 'Review DTF products: expected 3, found %',v_count; end if;

  update public.catalog_products set
    name=case subcategory when 'Boutique Manija Baja Densidad' then 'Boutique manija baja densidad · ' when 'Campana Camisetas' then 'Camiseta campaña · ' when 'Campana Lonas' then 'Lona campaña · ' when 'Campana Promo' then 'Promoción campaña · ' when 'Radiografia Alta Densidad' then 'Radiografía alta densidad · ' end || name,
    description=case when nullif(trim(coalesce(description,'')),'') is null then subcategory || ' · referencia ' || name || '. Consulta detalles y disponibilidad.' else description end,
    custom_options=coalesce(custom_options,'{}'::jsonb) || jsonb_build_object('search_tags',jsonb_build_array(subcategory,name)), updated_at=now()
  where organization_id=v_org and is_published and name ~ '^[0-9]'
    and subcategory in ('Boutique Manija Baja Densidad','Campana Camisetas','Campana Lonas','Campana Promo','Radiografia Alta Densidad');
  get diagnostics v_count=row_count;
  if v_count<>31 then raise exception 'Review numeric catalog records: expected 31, found %',v_count; end if;
end $$;
