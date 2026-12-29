-- Prueba autorizada con identidad de propietario. Todas las escrituras se revierten.
do $$
declare actor uuid; org uuid; br public.branches%rowtype; cust uuid; result jsonb; sale uuid; job public.production_jobs%rowtype; line public.sale_lines%rowtype; f public.sale_fulfillment_details%rowtype; v uuid; stamp timestamptz; r uuid; intake uuid; support uuid; source text; support_start timestamptz; v2 uuid;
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

    select id into intake from public.production_job_steps where job_id=job.id and step_key='intake';
    if intake is not null then update public.production_job_steps set status='completed' where id=intake;
      perform app_private.refresh_production_job_readiness(job.id); end if;
    v:=public.manage_workshop_visit(job.id,null,null,'schedule',1,'2037-01-01 15:00Z',array[actor],'Prueba transaccional',false,15);
    select updated_at into stamp from public.workshop_visits where id=v;
    perform public.manage_workshop_visit(job.id,v,stamp,'validate',null,null,'{}','',false,15);
    select updated_at into stamp from public.workshop_visits where id=v;
    perform public.manage_workshop_visit(job.id,v,stamp,'authorize',null,null,'{}','',false,15);
    v2:=public.manage_workshop_visit(job.id,null,null,'schedule',1,'2037-01-01 15:45Z',array[actor],'Prueba transaccional',false,15);
    select updated_at into stamp from public.workshop_visits where id=v2;
    perform public.manage_workshop_visit(job.id,v2,stamp,'validate',null,null,'{}','',false,15);
    select updated_at into stamp from public.workshop_visits where id=v2;
    perform public.manage_workshop_visit(job.id,v2,stamp,'authorize',null,null,'{}','',false,15);
    r:=public.save_workshop_route(null,null,'Prueba transaccional','{"lat":-2.13,"lng":-79.59}',null,'2037-01-01 14:00Z',
      jsonb_build_array(jsonb_build_object('visit_id',v,'travel_minutes',10),jsonb_build_object('visit_id',v2,'travel_minutes',10)),'balanced',true);
    select updated_at into stamp from public.workshop_routes where id=r;
    perform public.set_workshop_route_leader(r,stamp,actor);
    select updated_at into stamp from public.workshop_routes where id=r;
    perform public.workshop_route_action(r,stamp,'start',null,'');
    select updated_at into stamp from public.workshop_routes where id=r;
    perform public.workshop_route_action(r,stamp,'cancel_stop',v,'Prueba');
    perform public.workshop_route_action(r,stamp,'cancel_stop',v,'Prueba');
    if not exists(select 1 from public.workshop_replan_inbox() where id=r) then raise exception 'Ruta sin aviso.'; end if;
    select updated_at into stamp from public.workshop_routes where id=r;
    begin
      perform public.resume_workshop_route_checked(r,stamp,jsonb_build_array(jsonb_build_object('visit_id',v2,'travel_minutes',10)),null,now()-interval '1 hour');
      raise exception using errcode='P7778',message='Se aceptó ubicación vencida.';
    exception when sqlstate 'P0001' then null; end;
    perform public.resume_workshop_route_checked(r,stamp,jsonb_build_array(jsonb_build_object('visit_id',v2,'travel_minutes',10)),null,now());
    if not exists(select 1 from public.workshop_routes where id=r and status='active') then raise exception 'Ruta sin reanudar.'; end if;
    raise exception using errcode='P7777',message='venta revertida';
  exception when sqlstate 'P7777' then null;
  end;
end $$;
