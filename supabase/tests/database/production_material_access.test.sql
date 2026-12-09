begin;
select plan(27);

select ok(
  not has_function_privilege('anon','public.consume_production_job_material(uuid,uuid,uuid,numeric,text,text,uuid,uuid)','EXECUTE'),
  'anon cannot execute production material consumption'
);
select ok(
  not has_function_privilege('anon','public.record_production_job_scrap(uuid,uuid,uuid,numeric,text,text,uuid,uuid)','EXECUTE'),
  'anon cannot record production scrap'
);
select ok(
  has_function_privilege('authenticated','public.consume_production_job_material(uuid,uuid,uuid,numeric,text,text,uuid,uuid)','EXECUTE'),
  'authenticated can execute production material consumption'
);
select ok(
  has_function_privilege('authenticated','public.record_production_job_scrap(uuid,uuid,uuid,numeric,text,text,uuid,uuid)','EXECUTE'),
  'authenticated can record production scrap'
);

insert into auth.users (id,email,raw_user_meta_data) values
  ('a2000000-0000-4000-8000-000000000001','production.fixture-admin@example.invalid','{"full_name":"Synthetic fixture admin"}'),
  ('a2000000-0000-4000-8000-000000000002','production.coordinator@example.invalid','{"full_name":"Synthetic production coordinator"}'),
  ('a2000000-0000-4000-8000-000000000003','production.worker@example.invalid','{"full_name":"Synthetic production worker"}'),
  ('a2000000-0000-4000-8000-000000000004','production.outsider@example.invalid','{"full_name":"Synthetic production outsider"}');

insert into public.organization_memberships (organization_id,user_id,branch_id,role,profile_id)
select o.id,u.user_id,b.id,u.role,p.id
from public.organizations o
join public.branches b on b.organization_id=o.id and b.code='VIS'
join (values
  ('a2000000-0000-4000-8000-000000000001'::uuid,'admin'::text,'admin'::text),
  ('a2000000-0000-4000-8000-000000000002'::uuid,'production'::text,'coordinador_taller'::text),
  ('a2000000-0000-4000-8000-000000000003'::uuid,'production'::text,'personal_taller'::text)
) as u(user_id,role,profile_key) on true
join public.access_profiles p on p.organization_id=o.id and p.profile_key=u.profile_key
where o.slug='visual-corp';

-- Keep synthetic authorization cases independent of the wall-clock time when
-- `has_visualcorp_access` checks the configured work schedule.
insert into public.team_work_exceptions (
  organization_id,work_date,user_id,kind,opens_at,closes_at,note,updated_by
)
select o.id,(now() at time zone 'America/Guayaquil')::date,u.id,'open',
  time '00:00',time '23:59:59.999999','Synthetic production permission test',
  'a2000000-0000-4000-8000-000000000001'
from public.organizations o
cross join (values
  ('a2000000-0000-4000-8000-000000000001'::uuid),
  ('a2000000-0000-4000-8000-000000000002'::uuid),
  ('a2000000-0000-4000-8000-000000000003'::uuid),
  ('a2000000-0000-4000-8000-000000000004'::uuid)
) as u(id)
where o.slug='visual-corp';

select set_config('request.jwt.claim.sub','a2000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a2000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

insert into public.inventory_items (id,organization_id,area_id,sku,name,base_unit,created_by,custom_fields)
select 'b2000000-0000-4000-8000-000000000001',o.id,a.id,'PHASE2-PRODUCTION-QA','Synthetic production material','unidad','a2000000-0000-4000-8000-000000000001',jsonb_build_object('initial_branch_id',b.id::text)
from public.organizations o join public.areas a on a.organization_id=o.id and a.code='TAL' join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';
insert into public.inventory_variants (id,organization_id,item_id,sku,label)
values ('b2000000-0000-4000-8000-000000000002',(select id from public.organizations where slug='visual-corp'),
  'b2000000-0000-4000-8000-000000000001','PHASE2-PRODUCTION-QA-V1','Synthetic test variant');
insert into public.inventory_locations (id,organization_id,branch_id,code,name,location_type,active,is_system,created_by)
select 'b2000000-0000-4000-8000-000000000003',o.id,b.id,'PHASE2-QA','Synthetic production test location','production',true,false,
  'a2000000-0000-4000-8000-000000000001'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';
insert into public.inventory_stock (organization_id,variant_id,branch_id,location_code,quantity,reserved_quantity)
select o.id,'b2000000-0000-4000-8000-000000000002',b.id,'PHASE2-QA',10,0
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';

insert into public.sales (id,organization_id,branch_id,status,subtotal,total,created_by)
select 'c2000000-0000-4000-8000-000000000001',o.id,b.id,'confirmed',2,2,'a2000000-0000-4000-8000-000000000001'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';
insert into public.sale_lines (id,organization_id,sale_id,variant_id,sku_snapshot,description_snapshot,quantity,fulfilled_quantity,backordered_quantity,unit_price,line_total)
values ('c2000000-0000-4000-8000-000000000002',(select id from public.organizations where slug='visual-corp'),
  'c2000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000002','PHASE2-PRODUCTION-QA-V1',
  'Synthetic production test line',2,0,2,1,2);
insert into public.production_jobs (id,organization_id,branch_id,sale_id,sale_line_id,advisor_id,workflow_code,title,created_by)
select 'c2000000-0000-4000-8000-000000000003',o.id,b.id,'c2000000-0000-4000-8000-000000000001',
  'c2000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000001','none',
  'Synthetic production material test job','a2000000-0000-4000-8000-000000000001'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';
insert into public.production_job_steps (id,organization_id,job_id,step_key,step_order,area_id,title,status,assigned_to)
select 'c2000000-0000-4000-8000-000000000004',o.id,'c2000000-0000-4000-8000-000000000003',
  'phase2_material_test',1,a.id,'Synthetic material test stage','ready','a2000000-0000-4000-8000-000000000003'
from public.organizations o join public.areas a on a.organization_id=o.id and a.code='TAL'
where o.slug='visual-corp';

select set_config(
  'test.production.before_counts',
  (select jsonb_build_object(
    'stock',(select quantity from public.inventory_stock where organization_id=(select id from public.organizations where slug='visual-corp') and variant_id='b2000000-0000-4000-8000-000000000002' and location_code='PHASE2-QA'),
    'movements',(select count(*) from public.inventory_movements where reference_id='c2000000-0000-4000-8000-000000000003'),
    'usage',(select count(*) from public.production_job_material_usage where job_id='c2000000-0000-4000-8000-000000000003'),
    'events',(select count(*) from public.production_job_events where job_id='c2000000-0000-4000-8000-000000000003'),
    'snapshots',(select count(*) from public.inventory_movement_cost_snapshots where reference_id='c2000000-0000-4000-8000-000000000003')
  )::text),
  true
);

set local role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a2000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select ok(app_private.has_visualcorp_access((select id from public.organizations where slug='visual-corp'),'workshop','edit',(select id from public.branches where code='VIS')),'coordinator has workshop.edit in the test branch');
reset role;
select ok(app_private.can_work_production_area((select id from public.organizations where slug='visual-corp'),(select id from public.branches where code='VIS'),'TAL','a2000000-0000-4000-8000-000000000002'),'coordinator can work the synthetic TAL stage');
select ok(app_private.can_coordinate_production((select id from public.organizations where slug='visual-corp'),(select id from public.branches where code='VIS'),auth.uid()),'coordinator permission allows acting on an assigned production stage');
set local role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a2000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select set_config(
  'test.production.usage_id',
  public.consume_production_job_material(
    'c2000000-0000-4000-8000-000000000003','c2000000-0000-4000-8000-000000000004',
    'b2000000-0000-4000-8000-000000000002',2,'PHASE2-QA','Synthetic authorized consumption',
    'd2000000-0000-4000-8000-000000000001',null::uuid
  )::text,
  true
);
reset role;

select ok(current_setting('test.production.usage_id') <> '','authorized coordinator receives a material usage ID');
select is(
  (select count(*)::integer from public.production_job_material_usage
   where id=current_setting('test.production.usage_id')::uuid and job_id='c2000000-0000-4000-8000-000000000003'
     and step_id='c2000000-0000-4000-8000-000000000004' and created_by='a2000000-0000-4000-8000-000000000002'
     and kind='consumption' and quantity=2),
  1,
  'authorized material usage records the responsible job, step, actor, and quantity'
);
select is(
  (select count(*)::integer from public.inventory_movements
   where reference_id='c2000000-0000-4000-8000-000000000003' and reference_type='production_job'
     and variant_id='b2000000-0000-4000-8000-000000000002' and quantity_delta=-2
     and created_by='a2000000-0000-4000-8000-000000000002'),
  1,
  'authorized consumption creates one linked stock movement'
);
select is(
  (select quantity from public.inventory_stock where organization_id=(select id from public.organizations where slug='visual-corp')
    and variant_id='b2000000-0000-4000-8000-000000000002' and location_code='PHASE2-QA'),
  8::numeric,
  'authorized consumption atomically reduces available stock from 10 to 8'
);
select is(
  (select count(*)::integer from public.production_job_events
   where job_id='c2000000-0000-4000-8000-000000000003' and step_id='c2000000-0000-4000-8000-000000000004'
     and event_type='material_consumed' and created_by='a2000000-0000-4000-8000-000000000002'),
  1,
  'authorized consumption appends one actor-attributed production event'
);
select is(
  (select count(*)::integer from public.inventory_movement_cost_snapshots
   where reference_id='c2000000-0000-4000-8000-000000000003' and reference_type='production_job'
     and quantity_snapshot=2),
  1,
  'authorized consumption records one linked cost snapshot'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a2000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select set_config(
  'test.production.replay_usage_id',
  public.consume_production_job_material(
    'c2000000-0000-4000-8000-000000000003','c2000000-0000-4000-8000-000000000004',
    'b2000000-0000-4000-8000-000000000002',2,'PHASE2-QA','Synthetic authorized consumption',
    'd2000000-0000-4000-8000-000000000001',null::uuid
  )::text,
  true
);
reset role;
select is(current_setting('test.production.replay_usage_id'),current_setting('test.production.usage_id'),'replaying an identical idempotency key returns the original usage');
select is(
  (select jsonb_build_object(
    'stock',(select quantity from public.inventory_stock where organization_id=(select id from public.organizations where slug='visual-corp') and variant_id='b2000000-0000-4000-8000-000000000002' and location_code='PHASE2-QA'),
    'movements',(select count(*) from public.inventory_movements where reference_id='c2000000-0000-4000-8000-000000000003'),
    'usage',(select count(*) from public.production_job_material_usage where job_id='c2000000-0000-4000-8000-000000000003'),
    'events',(select count(*) from public.production_job_events where job_id='c2000000-0000-4000-8000-000000000003'),
    'snapshots',(select count(*) from public.inventory_movement_cost_snapshots where reference_id='c2000000-0000-4000-8000-000000000003')
  )),
  jsonb_build_object('stock',8,'movements',1,'usage',1,'events',1,'snapshots',1),
  'idempotent retry creates no duplicate movement, usage, event, snapshot, or stock decrement'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"a2000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select ok(app_private.has_visualcorp_access((select id from public.organizations where slug='visual-corp'),'workshop','edit',(select id from public.branches where code='VIS')),'assigned production worker has workshop.edit');
reset role;
select ok(app_private.can_work_production_area((select id from public.organizations where slug='visual-corp'),(select id from public.branches where code='VIS'),'TAL','a2000000-0000-4000-8000-000000000003'),'assigned production worker is authorized for the TAL stage');
set local role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"a2000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select ok(not app_private.has_visualcorp_access((select id from public.organizations where slug='visual-corp'),'inventory','edit',(select id from public.branches where code='VIS')),'assigned production worker has no general inventory.edit grant');
select set_config(
  'test.production.worker_usage_id',
  public.consume_production_job_material(
    'c2000000-0000-4000-8000-000000000003','c2000000-0000-4000-8000-000000000004',
    'b2000000-0000-4000-8000-000000000002',1,'PHASE2-QA','Synthetic worker consumption',
    'd2000000-0000-4000-8000-000000000002',null::uuid
  )::text,
  true
);
reset role;
select ok(current_setting('test.production.worker_usage_id') <> '','assigned production worker receives a material usage ID');
select is(
  (select count(*)::integer from public.production_job_material_usage
   where id=current_setting('test.production.worker_usage_id')::uuid and job_id='c2000000-0000-4000-8000-000000000003'
     and step_id='c2000000-0000-4000-8000-000000000004' and created_by='a2000000-0000-4000-8000-000000000003'
     and kind='consumption' and quantity=1),
  1,
  'assigned production worker usage records its actor, step, and quantity'
);
select is(
  (select count(*)::integer from public.inventory_movements
   where reference_id='c2000000-0000-4000-8000-000000000003' and reference_type='production_job'
     and variant_id='b2000000-0000-4000-8000-000000000002' and quantity_delta=-1
     and created_by='a2000000-0000-4000-8000-000000000003'),
  1,
  'assigned production worker creates one linked consumption movement'
);
select is(
  (select quantity from public.inventory_stock where organization_id=(select id from public.organizations where slug='visual-corp')
    and variant_id='b2000000-0000-4000-8000-000000000002' and location_code='PHASE2-QA'),
  7::numeric,
  'assigned production worker reduces the remaining stock from 8 to 7'
);
select is(
  (select count(*)::integer from public.production_job_events
   where job_id='c2000000-0000-4000-8000-000000000003' and step_id='c2000000-0000-4000-8000-000000000004'
     and event_type='material_consumed' and created_by='a2000000-0000-4000-8000-000000000003'),
  1,
  'assigned production worker appends one actor-attributed consumption event'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"a2000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select set_config(
  'test.production.worker_replay_usage_id',
  public.consume_production_job_material(
    'c2000000-0000-4000-8000-000000000003','c2000000-0000-4000-8000-000000000004',
    'b2000000-0000-4000-8000-000000000002',1,'PHASE2-QA','Synthetic worker consumption',
    'd2000000-0000-4000-8000-000000000002',null::uuid
  )::text,
  true
);
reset role;
select is(current_setting('test.production.worker_replay_usage_id'),current_setting('test.production.worker_usage_id'),'worker retry returns its original material usage');
select is(
  (select jsonb_build_object(
    'stock',(select quantity from public.inventory_stock where organization_id=(select id from public.organizations where slug='visual-corp') and variant_id='b2000000-0000-4000-8000-000000000002' and location_code='PHASE2-QA'),
    'movements',(select count(*) from public.inventory_movements where reference_id='c2000000-0000-4000-8000-000000000003'),
    'usage',(select count(*) from public.production_job_material_usage where job_id='c2000000-0000-4000-8000-000000000003'),
    'events',(select count(*) from public.production_job_events where job_id='c2000000-0000-4000-8000-000000000003'),
    'snapshots',(select count(*) from public.inventory_movement_cost_snapshots where reference_id='c2000000-0000-4000-8000-000000000003')
  )),
  jsonb_build_object('stock',7,'movements',2,'usage',2,'events',2,'snapshots',2),
  'worker idempotent retry creates no duplicate movement, usage, event, snapshot, or stock decrement'
);

select set_config(
  'test.production.after_success_counts',
  (select jsonb_build_object(
    'stock',(select quantity from public.inventory_stock where organization_id=(select id from public.organizations where slug='visual-corp') and variant_id='b2000000-0000-4000-8000-000000000002' and location_code='PHASE2-QA'),
    'movements',(select count(*) from public.inventory_movements where reference_id='c2000000-0000-4000-8000-000000000003'),
    'usage',(select count(*) from public.production_job_material_usage where job_id='c2000000-0000-4000-8000-000000000003'),
    'events',(select count(*) from public.production_job_events where job_id='c2000000-0000-4000-8000-000000000003'),
    'snapshots',(select count(*) from public.inventory_movement_cost_snapshots where reference_id='c2000000-0000-4000-8000-000000000003')
  )::text),
  true
);

set local role authenticated;
select set_config('request.jwt.claim.sub','a2000000-0000-4000-8000-000000000004',true);
select set_config('request.jwt.claims','{"sub":"a2000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select throws_ok(
  $$select public.consume_production_job_material('c2000000-0000-4000-8000-000000000003','c2000000-0000-4000-8000-000000000004','b2000000-0000-4000-8000-000000000002',1,'PHASE2-QA','Synthetic outsider attempt','d2000000-0000-4000-8000-000000000003',null::uuid)$$,
  '42501',
  'Solo el responsable autorizado puede registrar material de esta etapa.',
  'outsider without workshop access cannot consume production material'
);
reset role;
select is(
  (select jsonb_build_object(
    'stock',(select quantity from public.inventory_stock where organization_id=(select id from public.organizations where slug='visual-corp') and variant_id='b2000000-0000-4000-8000-000000000002' and location_code='PHASE2-QA'),
    'movements',(select count(*) from public.inventory_movements where reference_id='c2000000-0000-4000-8000-000000000003'),
    'usage',(select count(*) from public.production_job_material_usage where job_id='c2000000-0000-4000-8000-000000000003'),
    'events',(select count(*) from public.production_job_events where job_id='c2000000-0000-4000-8000-000000000003'),
    'snapshots',(select count(*) from public.inventory_movement_cost_snapshots where reference_id='c2000000-0000-4000-8000-000000000003')
  )),
  current_setting('test.production.after_success_counts')::jsonb,
  'denied outsider attempt leaves stock, movements, usage, events, and snapshots unchanged'
);

select * from finish();
rollback;
