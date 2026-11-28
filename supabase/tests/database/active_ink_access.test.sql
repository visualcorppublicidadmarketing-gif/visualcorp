begin;
select plan(22);

select ok(
  not has_function_privilege('anon','public.record_ink_daily_percent(uuid,numeric,text,text)','EXECUTE'),
  'anon cannot execute the ink measurement RPC'
);
select ok(
  not has_table_privilege('anon','public.inventory_active_inks','SELECT'),
  'anon cannot directly read machine ink records'
);
select ok(
  has_function_privilege('authenticated','public.record_ink_daily_percent(uuid,numeric,text,text)','EXECUTE'),
  'authenticated can execute the inventory ink RPC'
);
select ok(
  has_table_privilege('authenticated','public.inventory_ink_logs','INSERT'),
  'authenticated has direct INSERT privilege on ink logs, so row policy must enforce branch scope'
);

insert into auth.users (id,email,raw_user_meta_data) values
  ('a5100000-0000-4000-8000-000000000001','ink-test-admin@example.invalid','{"full_name":"Synthetic ink admin"}'),
  ('a5200000-0000-4000-8000-000000000002','ink-test-editor@example.invalid','{"full_name":"Synthetic ink editor"}'),
  ('a5300000-0000-4000-8000-000000000003','ink-test-viewer@example.invalid','{"full_name":"Synthetic ink viewer"}'),
  ('a5400000-0000-4000-8000-000000000004','ink-test-branch-editor@example.invalid','{"full_name":"Synthetic other branch editor"}');

insert into public.organization_memberships (organization_id,user_id,role,profile_id)
select o.id,'a5100000-0000-4000-8000-000000000001','admin',p.id
from public.organizations o join public.access_profiles p
  on p.organization_id=o.id and p.profile_key='admin'
where o.slug='visual-corp';

insert into public.access_profiles (id,organization_id,profile_key,name,base_role,is_system)
select 'a5500000-0000-4000-8000-000000000005',id,'ink_test_editor','Synthetic ink editor','warehouse',false
from public.organizations where slug='visual-corp';
insert into public.access_profiles (id,organization_id,profile_key,name,base_role,is_system)
select 'a5600000-0000-4000-8000-000000000006',id,'ink_test_viewer','Synthetic ink viewer','warehouse',false
from public.organizations where slug='visual-corp';
insert into public.access_profile_permissions (profile_id,module_key,action_key,enabled) values
  ('a5500000-0000-4000-8000-000000000005','inventory','view',true),
  ('a5500000-0000-4000-8000-000000000005','inventory','edit',true),
  ('a5600000-0000-4000-8000-000000000006','inventory','view',true);

set local role authenticated;
select set_config('request.jwt.claim.sub','a5100000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a5100000-0000-4000-8000-000000000001","role":"authenticated"}',true);
insert into public.branches (id,organization_id,code,name)
select 'a5700000-0000-4000-8000-000000000007',id,'INK-A2','Synthetic ink branch A2'
from public.organizations where slug='visual-corp';
reset role;

insert into public.organization_memberships (organization_id,user_id,branch_id,role,profile_id)
select o.id,'a5200000-0000-4000-8000-000000000002',b.id,'warehouse','a5500000-0000-4000-8000-000000000005'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';
insert into public.organization_memberships (organization_id,user_id,branch_id,role,profile_id)
select o.id,'a5300000-0000-4000-8000-000000000003',b.id,'warehouse','a5600000-0000-4000-8000-000000000006'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';
insert into public.organization_memberships (organization_id,user_id,branch_id,role,profile_id)
select o.id,'a5400000-0000-4000-8000-000000000004',b.id,'warehouse','a5500000-0000-4000-8000-000000000005'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='INK-A2'
where o.slug='visual-corp';

-- The production access helper also enforces working hours. Keep this synthetic
-- authorization test deterministic at any local run time by opening the test
-- window for its three non-admin actors for today's Guayaquil date.
insert into public.team_work_exceptions (
  organization_id,work_date,user_id,kind,opens_at,closes_at,note,updated_by
)
select o.id,(now() at time zone 'America/Guayaquil')::date,u.id,'open',
  time '00:00',time '23:59:59.999999','Synthetic active-ink access test',
  'a5100000-0000-4000-8000-000000000001'
from public.organizations o
cross join (values
  ('a5200000-0000-4000-8000-000000000002'::uuid),
  ('a5300000-0000-4000-8000-000000000003'::uuid),
  ('a5400000-0000-4000-8000-000000000004'::uuid)
) as u(id)
where o.slug='visual-corp';

-- Create both ink records and seed logs under the synthetic admin so RLS does
-- not depend on a service key. The fixture is rolled back at the end.
set local role authenticated;
select set_config('request.jwt.claim.sub','a5100000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a5100000-0000-4000-8000-000000000001","role":"authenticated"}',true);
insert into public.inventory_active_inks (
  id,organization_id,branch_id,machine_name,color_code,color_name,color_hex,
  ink_type,tank_capacity_ml,remaining_percent,status,notes
)
select 'a5800000-0000-4000-8000-000000000008',o.id,b.id,'Synthetic ink monitor A1','C','Cyan','#00AEEF',
  'ecosolvente',1000,40,'en_uso','Synthetic branch A1 ink'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';
insert into public.inventory_active_inks (
  id,organization_id,branch_id,machine_name,color_code,color_name,color_hex,
  ink_type,tank_capacity_ml,remaining_percent,status,notes
)
select 'a5900000-0000-4000-8000-000000000009',o.id,b.id,'Synthetic ink monitor A2','M','Magenta','#EC008C',
  'ecosolvente',1000,70,'en_uso','Synthetic branch A2 ink'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='INK-A2'
where o.slug='visual-corp';
insert into public.inventory_ink_logs (organization_id,ink_id,color_code,previous_percent,new_percent,operator_name,notes,created_by)
select o.id,x.ink_id,x.color_code,x.previous_percent,x.new_percent,x.operator_name,x.notes,'a5100000-0000-4000-8000-000000000001'
from public.organizations o
cross join (values
  ('a5800000-0000-4000-8000-000000000008'::uuid,'C',50::numeric,40::numeric,'A1 synthetic operator','A1 private note'),
  ('a5900000-0000-4000-8000-000000000009'::uuid,'M',80::numeric,70::numeric,'A2 synthetic operator','A2 private note')
) as x(ink_id,color_code,previous_percent,new_percent,operator_name,notes)
where o.slug='visual-corp';
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','a5300000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"a5300000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select is(auth.uid()::text,'a5300000-0000-4000-8000-000000000003','viewer JWT maps to the synthetic user');
select is((select count(*)::text from public.organization_memberships where user_id=auth.uid()),'1','viewer sees its own branch membership');
select ok(app_private.has_visualcorp_access(
  (select id from public.organizations where slug='visual-corp'),'inventory','view',
  (select id from public.branches where code='VIS' and organization_id=(select id from public.organizations where slug='visual-corp'))
),'viewer profile has effective inventory.view access in A1');
select set_config('test.ink.viewer_visible_inks',(
  select count(*)::text from public.inventory_active_inks
  where id in ('a5800000-0000-4000-8000-000000000008','a5900000-0000-4000-8000-000000000009')
),true);
select set_config('test.ink.viewer_visible_logs',(
  select count(*)::text from public.inventory_ink_logs
  where ink_id in ('a5800000-0000-4000-8000-000000000008','a5900000-0000-4000-8000-000000000009')
),true);
reset role;
select is(current_setting('test.ink.viewer_visible_inks'),'1','viewer reads only ink rows in its branch');
select is(current_setting('test.ink.viewer_visible_logs'),'1','viewer cannot read measurement notes from another branch');

select set_config('test.ink.branch_b_before',(select jsonb_build_array(
  (select remaining_percent from public.inventory_active_inks where id='a5900000-0000-4000-8000-000000000009'),
  (select count(*) from public.inventory_ink_logs where ink_id='a5900000-0000-4000-8000-000000000009')
)::text),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','a5300000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"a5300000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select throws_ok(
  $$select public.record_ink_daily_percent('a5900000-0000-4000-8000-000000000009',30,'Synthetic viewer','Denied cross-branch update')$$,
  'P0001','No tienes permisos para actualizar tintas en esta sucursal.',
  'A1 viewer cannot update an A2 ink through the RPC'
);
reset role;
select is(current_setting('test.ink.branch_b_before'),(select jsonb_build_array(
  (select remaining_percent from public.inventory_active_inks where id='a5900000-0000-4000-8000-000000000009'),
  (select count(*) from public.inventory_ink_logs where ink_id='a5900000-0000-4000-8000-000000000009')
)::text),'denied RPC leaves the A2 ink and logs unchanged');

select set_config('test.ink.before',(select jsonb_build_array(
  (select remaining_percent from public.inventory_active_inks where id='a5800000-0000-4000-8000-000000000008'),
  (select count(*) from public.inventory_ink_logs where ink_id='a5800000-0000-4000-8000-000000000008')
)::text),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','a5300000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"a5300000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select throws_ok(
  $$select public.record_ink_daily_percent('a5800000-0000-4000-8000-000000000008',20,'Synthetic viewer','Denied')$$,
  'P0001','No tienes permisos para actualizar tintas en esta sucursal.',
  'same-branch viewer cannot update a measurement'
);
reset role;
select is(current_setting('test.ink.before'),(select jsonb_build_array(
  (select remaining_percent from public.inventory_active_inks where id='a5800000-0000-4000-8000-000000000008'),
  (select count(*) from public.inventory_ink_logs where ink_id='a5800000-0000-4000-8000-000000000008')
)::text),'viewer denial leaves ink level and log count unchanged');

set local role authenticated;
select set_config('request.jwt.claim.sub','a5400000-0000-4000-8000-000000000004',true);
select set_config('request.jwt.claims','{"sub":"a5400000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select throws_ok(
  $$select public.record_ink_daily_percent('a5800000-0000-4000-8000-000000000008',20,'Synthetic branch editor','Denied')$$,
  'P0001','No tienes permisos para actualizar tintas en esta sucursal.',
  'editor scoped to another branch cannot update the ink'
);
reset role;
select is(current_setting('test.ink.before'),(select jsonb_build_array(
  (select remaining_percent from public.inventory_active_inks where id='a5800000-0000-4000-8000-000000000008'),
  (select count(*) from public.inventory_ink_logs where ink_id='a5800000-0000-4000-8000-000000000008')
)::text),'wrong-branch denial leaves ink level and log count unchanged');

set local role authenticated;
select set_config('request.jwt.claim.sub','a5200000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a5200000-0000-4000-8000-000000000002","role":"authenticated"}',true);
do $$
begin
  begin
    insert into public.inventory_ink_logs (
      organization_id,ink_id,color_code,previous_percent,new_percent,operator_name,notes,created_by
    ) values (
      (select id from public.organizations where slug='visual-corp'),
      'a5900000-0000-4000-8000-000000000009','M',70,99,'Synthetic A1 editor','Cross-branch forged log',
      'a5200000-0000-4000-8000-000000000002'
    );
    perform set_config('test.ink.cross_branch_log_insert','ALLOWED',true);
  exception when insufficient_privilege then
    perform set_config('test.ink.cross_branch_log_insert','DENIED',true);
  end;
end;
$$;
reset role;
select is(current_setting('test.ink.cross_branch_log_insert'),'DENIED','A1 editor cannot insert an audit log for A2 ink');
select is((select count(*)::text from public.inventory_ink_logs where ink_id='a5900000-0000-4000-8000-000000000009'),'1','cross-branch audit insertion leaves A2 log count unchanged');

set local role authenticated;
select set_config('request.jwt.claim.sub','a5200000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a5200000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select ok(app_private.has_visualcorp_access(
  (select id from public.organizations where slug='visual-corp'),'inventory','edit',
  (select id from public.branches where code='VIS' and organization_id=(select id from public.organizations where slug='visual-corp'))
),'editor profile has effective inventory.edit access in A1');
select set_config('test.ink.allowed_result',public.record_ink_daily_percent(
  'a5800000-0000-4000-8000-000000000008',15,'Synthetic ink editor','Authorized test measurement'
)::text,true);
reset role;
select is((current_setting('test.ink.allowed_result')::jsonb->>'success'),'true','editor in the ink branch can record a measurement');
select is((select remaining_percent from public.inventory_active_inks where id='a5800000-0000-4000-8000-000000000008'),15::numeric,'authorized measurement updates remaining ink percent');
select is((select status from public.inventory_active_inks where id='a5800000-0000-4000-8000-000000000008'),'critico','authorized measurement updates the low-ink status');
select is((select count(*)::integer from public.inventory_ink_logs where ink_id='a5800000-0000-4000-8000-000000000008'),2,'authorized measurement appends one audit log');

select * from finish();
rollback;
