begin;
select plan(13);

select ok(
  not has_function_privilege(
    'anon',
    'public.update_inventory_roll_remaining(uuid,numeric,numeric,text,text,text)',
    'EXECUTE'
  ),
  'anonymous users cannot execute the roll adjustment RPC'
);

-- Synthetic identities and an isolated second tenant. The default Visual Corp
-- branch VIS and its MAIN location are created by the local migrations.
insert into auth.users (id,email,raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000000','roll-fixture-admin@example.invalid','{"full_name":"Synthetic fixture admin"}'),
  ('10101010-1010-4101-8101-101010101001','roll-editor@example.invalid','{"full_name":"Synthetic roll editor"}'),
  ('20202020-2020-4202-8202-202020202002','roll-reader@example.invalid','{"full_name":"Synthetic roll reader"}'),
  ('30303030-3030-4303-8303-303030303003','roll-other-branch@example.invalid','{"full_name":"Synthetic other branch editor"}'),
  ('40404040-4040-4404-8404-404040404004','roll-other-tenant@example.invalid','{"full_name":"Synthetic other tenant editor"}');

insert into public.organizations (id,slug,name)
values ('50505050-5050-4505-8505-505050505005','roll-access-test-tenant','Synthetic roll access test tenant');

-- Use the seeded synthetic Visual Corp admin profile for branch fixture setup;
-- branches are guarded by dashboard.edit.
insert into public.organization_memberships (organization_id,user_id,role,profile_id)
select o.id,'00000000-0000-4000-8000-000000000000','admin',p.id
from public.organizations o join public.access_profiles p on p.organization_id=o.id and p.profile_key='admin'
where o.slug='visual-corp';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000000',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000000","role":"authenticated"}',true);
insert into public.branches (id,organization_id,code,name)
select '60606060-6060-4606-8606-606060606006',id,'ROLL-A2','Synthetic branch A2'
from public.organizations where slug='visual-corp';
reset role;

insert into public.access_profiles (id,organization_id,profile_key,name,base_role,is_system)
select '70707070-7070-4707-8707-707070707007',id,'roll_editor_test','Synthetic roll editor','warehouse',false
from public.organizations where slug='visual-corp';
insert into public.access_profiles (id,organization_id,profile_key,name,base_role,is_system)
select '80808080-8080-4808-8808-808080808008',id,'roll_reader_test','Synthetic roll reader','warehouse',false
from public.organizations where slug='visual-corp';
insert into public.access_profiles (id,organization_id,profile_key,name,base_role,is_system)
values ('90909090-9090-4909-8909-909090909009','50505050-5050-4505-8505-505050505005','roll_tenant_editor_test','Synthetic tenant editor','warehouse',false);

insert into public.access_profile_permissions (profile_id,module_key,action_key,enabled) values
  ('70707070-7070-4707-8707-707070707007','inventory','edit',true),
  ('80808080-8080-4808-8808-808080808008','inventory','view',true),
  ('90909090-9090-4909-8909-909090909009','inventory','edit',true);

insert into public.organization_memberships (organization_id,user_id,branch_id,role,profile_id)
select o.id,'10101010-1010-4101-8101-101010101001',b.id,'warehouse','70707070-7070-4707-8707-707070707007'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';
insert into public.organization_memberships (organization_id,user_id,branch_id,role,profile_id)
select o.id,'20202020-2020-4202-8202-202020202002',b.id,'warehouse','80808080-8080-4808-8808-808080808008'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';
insert into public.organization_memberships (organization_id,user_id,branch_id,role,profile_id)
select o.id,'30303030-3030-4303-8303-303030303003',b.id,'warehouse','70707070-7070-4707-8707-707070707007'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='ROLL-A2'
where o.slug='visual-corp';
insert into public.organization_memberships (organization_id,user_id,role,profile_id)
values ('50505050-5050-4505-8505-505050505005','40404040-4040-4404-8404-404040404004','warehouse','90909090-9090-4909-8909-909090909009');

-- The access helper enforces Guayaquil work hours; make all synthetic actors
-- deterministic for this rollbackable test, including negative-scope actors.
insert into public.team_work_exceptions (
  organization_id,work_date,user_id,kind,opens_at,closes_at,note,updated_by
)
select o.id,(now() at time zone 'America/Guayaquil')::date,actors.id,'open',
  time '00:00',time '23:59:59.999999','Synthetic inventory roll access test',
  '00000000-0000-4000-8000-000000000000'
from public.organizations o
cross join (values
  ('00000000-0000-4000-8000-000000000000'::uuid),
  ('10101010-1010-4101-8101-101010101001'::uuid),
  ('20202020-2020-4202-8202-202020202002'::uuid),
  ('30303030-3030-4303-8303-303030303003'::uuid),
  ('40404040-4040-4404-8404-404040404004'::uuid)
) as actors(id)
where o.slug='visual-corp';

select set_config('test.roll_access.org_a',(select id::text from public.organizations where slug='visual-corp'),true);
select set_config('test.roll_access.branch_a1',(select id::text from public.branches where organization_id=current_setting('test.roll_access.org_a')::uuid and code='VIS'),true);

-- Build the fixture through the real receipt RPC so the physical roll, stock,
-- inventory movement, and audit log begin in a consistent state.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000000',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000000","role":"authenticated"}',true);
insert into public.inventory_items (id,organization_id,sku,name,base_unit,custom_fields,created_by)
values (
  'a0a0a0a0-a0a0-40a0-80a0-a0a0a0a0a001',
  current_setting('test.roll_access.org_a')::uuid,
  'TEST-ROLL-ACCESS-01','Synthetic roll access test material','metro lineal',
  jsonb_build_object('inventory_model','roll','material_family','vinil','initial_branch_id',current_setting('test.roll_access.branch_a1')),
  '00000000-0000-4000-8000-000000000000'
);
insert into public.inventory_variants (id,organization_id,item_id,sku,label,attributes)
values (
  'b0b0b0b0-b0b0-40b0-80b0-b0b0b0b0b002',
  current_setting('test.roll_access.org_a')::uuid,
  'a0a0a0a0-a0a0-40a0-80a0-a0a0a0a0a001',
  'TEST-ROLL-ACCESS-01-V1','100 cm','{"width_cm":100}'::jsonb
);
select set_config('request.jwt.claim.sub','10101010-1010-4101-8101-101010101001',true);
select set_config('request.jwt.claims','{"sub":"10101010-1010-4101-8101-101010101001","role":"authenticated"}',true);
select set_config(
  'test.roll_access.roll_id',
  public.receive_inventory_roll(
    'b0b0b0b0-b0b0-40b0-80b0-b0b0b0b0b002',
    current_setting('test.roll_access.branch_a1')::uuid,
    'MAIN','SYNTHETIC-ROLL-001',40,100,20,null,
    'Synthetic tester','Fixture for isolated permission test','TEST-ROLL-ACCESS'
  )->>'roll_id',
  true
);
reset role;

-- A same-branch viewer has no edit permission. The RPC raises P0001 before
-- writing; assert the roll, aggregate stock, movement count, and log count.
set local role authenticated;
select set_config('request.jwt.claim.sub','20202020-2020-4202-8202-202020202002',true);
select set_config('request.jwt.claims','{"sub":"20202020-2020-4202-8202-202020202002","role":"authenticated"}',true);
do $$
declare v_state text; v_message text;
begin
  begin
    perform public.update_inventory_roll_remaining(current_setting('test.roll_access.roll_id')::uuid,18,null,'Synthetic denied adjustment','Synthetic tester','TEST-ROLL-ACCESS');
    v_state := 'NO_ERROR';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  perform set_config('test.roll_access.reader_state',coalesce(v_state,''),true);
  perform set_config('test.roll_access.reader_message',coalesce(v_message,''),true);
end;
$$;
reset role;
select is(current_setting('test.roll_access.reader_state'),'P0001','same-branch viewer cannot adjust a roll');
select is(
  (select jsonb_build_array(r.remaining_m,s.quantity,
    (select count(*) from public.inventory_movements m where m.reference_type='inventory_roll' and m.reference_id=r.id),
    (select count(*) from public.inventory_roll_logs l where l.roll_id=r.id))
   from public.inventory_active_rolls r
   join public.inventory_stock s on s.organization_id=r.organization_id and s.variant_id=r.variant_id and s.branch_id=r.branch_id and s.location_code=r.location_code
   where r.id=current_setting('test.roll_access.roll_id')::uuid),
  '[20,20,1,1]'::jsonb,
  'viewer rejection leaves the roll, stock, movements, and audit log unchanged'
);

-- An editor scoped to A2 cannot adjust an A1 roll.
set local role authenticated;
select set_config('request.jwt.claim.sub','30303030-3030-4303-8303-303030303003',true);
select set_config('request.jwt.claims','{"sub":"30303030-3030-4303-8303-303030303003","role":"authenticated"}',true);
do $$
declare v_state text; v_message text;
begin
  begin
    perform public.update_inventory_roll_remaining(current_setting('test.roll_access.roll_id')::uuid,18,null,'Synthetic denied adjustment','Synthetic tester','TEST-ROLL-ACCESS');
    v_state := 'NO_ERROR';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  perform set_config('test.roll_access.branch_state',coalesce(v_state,''),true);
  perform set_config('test.roll_access.branch_message',coalesce(v_message,''),true);
end;
$$;
reset role;
select is(current_setting('test.roll_access.branch_state'),'P0001','editor scoped to another branch cannot adjust the roll');
select is(
  (select jsonb_build_array(r.remaining_m,s.quantity,
    (select count(*) from public.inventory_movements m where m.reference_type='inventory_roll' and m.reference_id=r.id),
    (select count(*) from public.inventory_roll_logs l where l.roll_id=r.id))
   from public.inventory_active_rolls r
   join public.inventory_stock s on s.organization_id=r.organization_id and s.variant_id=r.variant_id and s.branch_id=r.branch_id and s.location_code=r.location_code
   where r.id=current_setting('test.roll_access.roll_id')::uuid),
  '[20,20,1,1]'::jsonb,
  'wrong-branch rejection leaves the roll, stock, movements, and audit log unchanged'
);

-- A tenant administrator with the same module permission cannot cross into
-- Visual Corp's organization.
set local role authenticated;
select set_config('request.jwt.claim.sub','40404040-4040-4404-8404-404040404004',true);
select set_config('request.jwt.claims','{"sub":"40404040-4040-4404-8404-404040404004","role":"authenticated"}',true);
do $$
declare v_state text; v_message text;
begin
  begin
    perform public.update_inventory_roll_remaining(current_setting('test.roll_access.roll_id')::uuid,18,null,'Synthetic denied adjustment','Synthetic tester','TEST-ROLL-ACCESS');
    v_state := 'NO_ERROR';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  perform set_config('test.roll_access.tenant_state',coalesce(v_state,''),true);
  perform set_config('test.roll_access.tenant_message',coalesce(v_message,''),true);
end;
$$;
reset role;
select is(current_setting('test.roll_access.tenant_state'),'P0001','tenant editor cannot adjust another organization roll');
select is(
  (select jsonb_build_array(r.remaining_m,s.quantity,
    (select count(*) from public.inventory_movements m where m.reference_type='inventory_roll' and m.reference_id=r.id),
    (select count(*) from public.inventory_roll_logs l where l.roll_id=r.id))
   from public.inventory_active_rolls r
   join public.inventory_stock s on s.organization_id=r.organization_id and s.variant_id=r.variant_id and s.branch_id=r.branch_id and s.location_code=r.location_code
   where r.id=current_setting('test.roll_access.roll_id')::uuid),
  '[20,20,1,1]'::jsonb,
  'cross-tenant rejection leaves the roll, stock, movements, and audit log unchanged'
);

-- The editor assigned to branch A1 may update the remaining meters; the RPC
-- reconciles stock and emits one adjustment movement plus one measurement log.
set local role authenticated;
select set_config('request.jwt.claim.sub','10101010-1010-4101-8101-101010101001',true);
select set_config('request.jwt.claims','{"sub":"10101010-1010-4101-8101-101010101001","role":"authenticated"}',true);
select set_config(
  'test.roll_access.update_result',
  public.update_inventory_roll_remaining(current_setting('test.roll_access.roll_id')::uuid,18,null,'Synthetic permitted adjustment','Synthetic tester','TEST-ROLL-ACCESS')::text,
  true
);
reset role;
select is((current_setting('test.roll_access.update_result')::jsonb->>'success'),'true','authorized editor can update the roll');
select is((current_setting('test.roll_access.update_result')::jsonb->>'remaining_m'),'18.000','authorized adjustment returns the new meter balance');
select is((select remaining_m from public.inventory_active_rolls where id=current_setting('test.roll_access.roll_id')::uuid),18::numeric,'authorized adjustment updates the physical roll');
select is((select quantity from public.inventory_stock where organization_id=current_setting('test.roll_access.org_a')::uuid and variant_id='b0b0b0b0-b0b0-40b0-80b0-b0b0b0b0b002' and branch_id=current_setting('test.roll_access.branch_a1')::uuid and location_code='MAIN'),18::numeric,'authorized adjustment reconciles aggregate stock');
select is((select count(*)::integer from public.inventory_movements where reference_type='inventory_roll' and reference_id=current_setting('test.roll_access.roll_id')::uuid),2,'authorized adjustment records one stock movement');
select is((select count(*)::integer from public.inventory_roll_logs where roll_id=current_setting('test.roll_access.roll_id')::uuid),2,'authorized adjustment records one measurement audit entry');

select * from finish();
rollback;
