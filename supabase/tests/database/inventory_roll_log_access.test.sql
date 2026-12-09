begin;
select plan(8);

select ok(
  not has_table_privilege('anon','public.inventory_roll_logs','SELECT'),
  'anonymous users cannot read roll measurement logs'
);
select ok(
  has_table_privilege('authenticated','public.inventory_roll_logs','SELECT'),
  'authenticated users can read roll logs subject to row-level scope'
);
select ok(
  not has_table_privilege('authenticated','public.inventory_roll_logs','INSERT'),
  'authenticated users cannot insert roll logs directly; writes use authorized RPCs'
);

-- Synthetic users and branch A2; the standard Visual Corp branch VIS is A1.
insert into auth.users (id,email,raw_user_meta_data) values
  ('f1100000-0000-4000-8000-000000000001','roll-log-admin@example.invalid','{"full_name":"Synthetic roll log admin"}'),
  ('f1200000-0000-4000-8000-000000000002','roll-log-editor@example.invalid','{"full_name":"Synthetic roll log editor"}'),
  ('f1300000-0000-4000-8000-000000000003','roll-log-viewer@example.invalid','{"full_name":"Synthetic roll log viewer"}');

insert into public.organization_memberships (organization_id,user_id,role,profile_id)
select o.id,'f1100000-0000-4000-8000-000000000001','admin',p.id
from public.organizations o
join public.access_profiles p on p.organization_id=o.id and p.profile_key='admin'
where o.slug='visual-corp';

set local role authenticated;
select set_config('request.jwt.claim.sub','f1100000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"f1100000-0000-4000-8000-000000000001","role":"authenticated"}',true);
insert into public.branches (id,organization_id,code,name)
select 'f1400000-0000-4000-8000-000000000004',id,'ROLL-LOG-A2','Synthetic roll log branch A2'
from public.organizations where slug='visual-corp';
insert into public.inventory_locations (organization_id,branch_id,code,name,location_type,is_system,created_by)
select o.id,b.id,'ROLL-LOG-A2-MAIN','Synthetic A2 roll log location','storage',false,
  'f1100000-0000-4000-8000-000000000001'
from public.organizations o
join public.branches b on b.organization_id=o.id and b.code='ROLL-LOG-A2'
where o.slug='visual-corp';
reset role;

insert into public.access_profiles (id,organization_id,profile_key,name,base_role,is_system)
select 'f1500000-0000-4000-8000-000000000005',id,'roll_log_editor_test','Synthetic roll log editor','warehouse',false
from public.organizations where slug='visual-corp';
insert into public.access_profiles (id,organization_id,profile_key,name,base_role,is_system)
select 'f1600000-0000-4000-8000-000000000006',id,'roll_log_viewer_test','Synthetic roll log viewer','warehouse',false
from public.organizations where slug='visual-corp';
insert into public.access_profile_permissions (profile_id,module_key,action_key,enabled) values
  ('f1500000-0000-4000-8000-000000000005','inventory','view',true),
  ('f1500000-0000-4000-8000-000000000005','inventory','edit',true),
  ('f1600000-0000-4000-8000-000000000006','inventory','view',true);

insert into public.organization_memberships (organization_id,user_id,branch_id,role,profile_id)
select o.id,'f1200000-0000-4000-8000-000000000002',b.id,'warehouse','f1500000-0000-4000-8000-000000000005'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';
insert into public.organization_memberships (organization_id,user_id,branch_id,role,profile_id)
select o.id,'f1300000-0000-4000-8000-000000000003',b.id,'warehouse','f1600000-0000-4000-8000-000000000006'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';

-- has_visualcorp_access enforces work hours; open a deterministic synthetic
-- window for today's Guayaquil date so the test isolates branch RLS behavior.
insert into public.team_work_exceptions (
  organization_id,work_date,user_id,kind,opens_at,closes_at,note,updated_by
)
select o.id,(now() at time zone 'America/Guayaquil')::date,
  'f1300000-0000-4000-8000-000000000003','open',time '00:00',time '23:59:59.999999',
  'Synthetic roll-log access test','f1100000-0000-4000-8000-000000000001'
from public.organizations o
where o.slug='visual-corp';

select set_config('test.roll_log.org',(select id::text from public.organizations where slug='visual-corp'),true);
select set_config('test.roll_log.branch_a1',(select id::text from public.branches where organization_id=current_setting('test.roll_log.org')::uuid and code='VIS'),true);
select set_config('test.roll_log.branch_a2','f1400000-0000-4000-8000-000000000004',true);

-- A single synthetic SKU has a physical roll and audit entry in each branch.
insert into public.inventory_items (id,organization_id,sku,name,base_unit,custom_fields,created_by)
values (
  'f1700000-0000-4000-8000-000000000007',
  current_setting('test.roll_log.org')::uuid,
  'TEST-ROLL-LOG-SCOPE-01','Synthetic roll log scope material','metro lineal',
  '{"inventory_model":"roll","material_family":"vinil"}'::jsonb,
  'f1100000-0000-4000-8000-000000000001'
);
insert into public.inventory_variants (id,organization_id,item_id,sku,label,attributes)
values (
  'f1800000-0000-4000-8000-000000000008',
  current_setting('test.roll_log.org')::uuid,
  'f1700000-0000-4000-8000-000000000007',
  'TEST-ROLL-LOG-SCOPE-01-V1','100 cm','{"width_cm":100}'::jsonb
);

set local role authenticated;
select set_config('request.jwt.claim.sub','f1100000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"f1100000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select set_config('test.roll_log.roll_a1',public.receive_inventory_roll(
  'f1800000-0000-4000-8000-000000000008',current_setting('test.roll_log.branch_a1')::uuid,
  'MAIN','SYNTHETIC-ROLL-LOG-A1',40,100,20,null,'Synthetic operator A1','A1 only note','TEST-ROLL-LOG-A1'
)->>'roll_id',true);
select set_config('test.roll_log.roll_a2',public.receive_inventory_roll(
  'f1800000-0000-4000-8000-000000000008',current_setting('test.roll_log.branch_a2')::uuid,
  'ROLL-LOG-A2-MAIN','SYNTHETIC-ROLL-LOG-A2',40,100,20,null,'Synthetic operator A2','A2 private note','TEST-ROLL-LOG-A2'
)->>'roll_id',true);
reset role;

-- The viewer belongs only to A1. Parent rolls are branch-filtered correctly;
-- the expected one-row log assertion reproduces the org-wide policy leak.
set local role authenticated;
select set_config('request.jwt.claim.sub','f1300000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"f1300000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select set_config('test.roll_log.viewer_has_a1_access',app_private.has_visualcorp_access(
  current_setting('test.roll_log.org')::uuid,'inventory','view',current_setting('test.roll_log.branch_a1')::uuid
)::text,true);
select set_config('test.roll_log.viewer_roll_count',(
  select count(*)::text from public.inventory_active_rolls
  where id in (current_setting('test.roll_log.roll_a1')::uuid,current_setting('test.roll_log.roll_a2')::uuid)
),true);
select set_config('test.roll_log.viewer_log_count',(
  select count(*)::text from public.inventory_roll_logs
  where roll_id in (current_setting('test.roll_log.roll_a1')::uuid,current_setting('test.roll_log.roll_a2')::uuid)
),true);
reset role;
select is(current_setting('test.roll_log.viewer_has_a1_access'),'true','A1 viewer has inventory.view in its assigned branch');
select is(current_setting('test.roll_log.viewer_roll_count'),'1','A1 viewer sees only the physical roll in its branch');
select is(current_setting('test.roll_log.viewer_log_count'),'1','A1 viewer sees only its branch roll log, not A2 notes');

-- A direct cross-branch INSERT is rejected by the final table privilege revoke.
-- This assertion does not exercise the RLS INSERT policy; the leak under test is SELECT.
set local role authenticated;
select set_config('request.jwt.claim.sub','f1200000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"f1200000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select throws_ok(
  $$insert into public.inventory_roll_logs (organization_id,roll_id,previous_percent,new_percent,operator_name,notes,created_by)
    values (current_setting('test.roll_log.org')::uuid,current_setting('test.roll_log.roll_a2')::uuid,40,99,'Synthetic A1 editor','Cross-branch forged log','f1200000-0000-4000-8000-000000000002')$$,
  '42501','permission denied for table inventory_roll_logs',
  'authenticated cannot insert directly into roll logs (SQL privilege denial, not RLS)'
);
reset role;
select is((select count(*)::text from public.inventory_roll_logs where roll_id=current_setting('test.roll_log.roll_a2')::uuid),'1','denied cross-branch insert leaves the A2 audit log unchanged');

select * from finish();
rollback;
