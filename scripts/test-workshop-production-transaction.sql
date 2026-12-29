-- Ejecutar con acceso de base de datos en un entorno autorizado. Simula un propietario activo.
-- Todas las escrituras de prueba se revierten mediante la excepción controlada.
do $$
declare actor uuid; org uuid; br public.branches%rowtype; cust uuid; result jsonb; sale uuid; job public.production_jobs%rowtype; line public.sale_lines%rowtype; f public.sale_fulfillment_details%rowtype; v uuid; stamp timestamptz; r uuid; intake uuid; support uuid; source text; support_start timestamptz;
begin
  select id into org from public.organizations where slug='visual-corp';
  select b.* into br from public.branches b join public.sales s on s.branch_id=b.id where s.organization_id=org order by s.created_at desc limit 1;
  select s.customer_id into cust from public.sales s where s.organization_id=org and s.customer_id is not null order by s.created_at desc limit 1;
  select user_id into actor from public.organization_memberships where organization_id=org and role='owner' and active
    and (branch_id is null or branch_id=br.id) limit 1;
  if actor is null or br.id is null then raise exception 'Sin contexto de prueba.'; end if;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  begin
    result:=public.confirm_pos_sale_with_assets('workshop-check-'||gen_random_uuid()::text,br.code,cust,
      '{"requires_invoice":false}',0,'Prueba transaccional de Cartelera',false,
      '[{"line_key":"test-1","sku":"LIBRE","description":"Prueba instalación","quantity":2,"unit_price":10}]',
      '[{"method":"transfer","amount":20,"reference":"Prueba transaccional"}]','{"installation_required":true,"installation_address":"Ubicación de prueba","installation_latitude":-2.13,"installation_longitude":-79.59,"installation_estimated_at":"2037-01-01T15:00:00Z"}',
      '[{"line_index":0,"workflow_code":"installation_only","specifications":{"piece_quantity":2,"installation_required":true,"width_cm":100,"height_cm":100,"installation_window":{"mode":"window","start":"2037-01-01T15:00:00Z","end":"2037-01-01T16:00:00Z"}}}]',
      '<p>Prueba</p>',null,'[]');
    sale:=(result->>'sale_id')::uuid;
    select * into job from public.production_jobs where sale_id=sale;
    select * into line from public.sale_lines where sale_id=sale;
    select * into f from public.sale_fulfillment_details where sale_id=sale;
    if job.id is null or line.id is null or job.sale_line_id<>line.id or job.advisor_id<>actor
      or job.specifications->>'piece_quantity'<>'2' or f.installation_latitude<>-2.13
      or not exists(select 1 from public.sale_payments where sale_id=sale and method='transfer' and amount=20)
      or f.installation_longitude<>-79.59 or not f.installation_required
      or not exists(select 1 from public.production_job_steps where job_id=job.id and step_key='install') then
      raise exception 'Falló integridad de venta, trabajo o ubicación.'; end if;
    select area into source from public.workshop_support_people(job.id) where user_id=actor limit 1;
    if source is null then raise exception 'Sin personal elegible.'; end if;
    select t into support_start from generate_series('2037-02-01 14:00Z'::timestamptz,'2037-02-14 18:00Z'::timestamptz,interval '1 hour') t
      where public.workshop_person_availability(org,actor,t,t+interval '30 minutes') in ('available','unknown') limit 1;
    if support_start is null then raise exception 'Sin horario de prueba.'; end if;
    select id into intake from public.production_job_steps where job_id=job.id and step_key='intake';
    support:=public.request_workshop_support(intake,actor,source,support_start,support_start+interval '30 minutes','Prueba');
    perform public.resolve_workshop_support(support,'approve','Sede de prueba',0);
    if not exists(select 1 from public.list_workshop_support() where id=support and status='confirmed') then raise exception 'Apoyo no confirmado.'; end if;
    perform public.resolve_workshop_support(support,'cancel','',0);
    select id into intake from public.production_job_steps where job_id=job.id and step_key='intake';
    if intake is not null then
      update public.production_job_steps set status='completed' where id=intake;
      perform app_private.refresh_production_job_readiness(job.id);
    end if;
    v:=public.manage_workshop_visit(job.id,null,null,'schedule',2,'2037-01-01 15:00Z',array[actor],'Prueba transaccional',false,60);
    select updated_at into stamp from public.workshop_visits where id=v;
    perform public.manage_workshop_visit(job.id,v,stamp,'validate',null,null,'{}','',false,60);
    select updated_at into stamp from public.workshop_visits where id=v;
    perform public.manage_workshop_visit(job.id,v,stamp,'authorize',null,null,'{}','',false,60);
    r:=public.save_workshop_route(null,null,'Prueba transaccional','{"lat":-2.13,"lng":-79.59}',null,'2037-01-01 14:00Z',
      jsonb_build_array(jsonb_build_object('visit_id',v,'travel_minutes',10)),'balanced',true);
    select updated_at into stamp from public.workshop_routes where id=r;
    perform public.ack_workshop_route(r,stamp);
    perform public.ack_workshop_route(r,stamp);
    if not exists(select 1 from public.my_workshop_route_inbox() where id=r and acknowledged) then raise exception 'Acuse no visible.'; end if;
    perform public.workshop_route_action(r,stamp,'start',null,'');
    select updated_at into stamp from public.workshop_visits where id=v;
    perform public.manage_workshop_visit(job.id,v,stamp,'start',null,null,'{}','',false,60);
    select updated_at into stamp from public.workshop_visits where id=v;
    perform public.manage_workshop_visit(job.id,v,stamp,'complete',null,null,'{}','',false,60);
    select updated_at into stamp from public.workshop_routes where id=r;
    perform public.workshop_route_action(r,stamp,'complete',null,'');
    if not exists(select 1 from public.production_job_steps where job_id=job.id and step_key='install' and status='completed') then
      raise exception 'La instalación no se completó.'; end if;
    raise exception using errcode='P7777',message='venta revertida';
  exception when sqlstate 'P7777' then null;
  end;
end $$;
