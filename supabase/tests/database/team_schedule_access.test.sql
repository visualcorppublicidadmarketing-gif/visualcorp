begin;
select plan(25);

select ok(
  not has_function_privilege('anon','public.list_team_schedule_members()','EXECUTE'),
  'anon cannot execute the team schedule member RPC'
);
select ok(
  not has_function_privilege('anon','public.save_team_area_rotation(uuid,text,text,smallint,date,time,time,uuid[],text,boolean)','EXECUTE'),
  'anon cannot execute the team schedule write RPC'
);
select ok(
  has_function_privilege('authenticated','public.list_team_schedule_members()','EXECUTE'),
  'authenticated can execute the team schedule member RPC'
);
select ok(
  has_function_privilege('authenticated','public.save_team_area_rotation(uuid,text,text,smallint,date,time,time,uuid[],text,boolean)','EXECUTE'),
  'authenticated can execute the team schedule write RPC'
);

insert into auth.users (id,email,raw_user_meta_data) values
  ('a1000000-0000-4000-8000-000000000001','schedule.editor@example.invalid','{"full_name":"Synthetic schedule editor"}'),
  ('a1000000-0000-4000-8000-000000000002','schedule.viewer@example.invalid','{"full_name":"Synthetic schedule viewer"}'),
  ('a1000000-0000-4000-8000-000000000003','schedule.outsider@example.invalid','{"full_name":"Synthetic schedule outsider"}'),
  ('a1000000-0000-4000-8000-000000000004','schedule.tenant@example.invalid','{"full_name":"Synthetic tenant admin"}');

insert into public.organizations (id,slug,name)
values ('b1000000-0000-4000-8000-000000000001','phase2-schedule-tenant','Synthetic schedule test tenant');

insert into public.access_profiles (id,organization_id,profile_key,name,base_role,is_system) values
  ('c1000000-0000-4000-8000-000000000001',(select id from public.organizations where slug='visual-corp'),'phase2_schedule_editor','Synthetic schedule editor','advisor',false),
  ('c1000000-0000-4000-8000-000000000002',(select id from public.organizations where slug='visual-corp'),'phase2_schedule_viewer','Synthetic schedule viewer','advisor',false),
  ('c1000000-0000-4000-8000-000000000003','b1000000-0000-4000-8000-000000000001','phase2_tenant_admin','Synthetic tenant admin','admin',false);

insert into public.access_profile_permissions (profile_id,module_key,action_key,enabled) values
  ('c1000000-0000-4000-8000-000000000001','team_schedule','edit',true),
  ('c1000000-0000-4000-8000-000000000002','team_schedule','view',true);

insert into public.organization_memberships (organization_id,user_id,role,profile_id) values
  ((select id from public.organizations where slug='visual-corp'),'a1000000-0000-4000-8000-000000000001','advisor','c1000000-0000-4000-8000-000000000001'),
  ((select id from public.organizations where slug='visual-corp'),'a1000000-0000-4000-8000-000000000002','advisor','c1000000-0000-4000-8000-000000000002'),
  ('b1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000004','admin','c1000000-0000-4000-8000-000000000003');

-- Synthetic permission assertions must not depend on the current wall-clock
-- schedule. Open a full-day test window for each membership fixture.
insert into public.team_work_exceptions (
  organization_id,work_date,user_id,kind,opens_at,closes_at,note,updated_by
)
select o.id,(now() at time zone 'America/Guayaquil')::date,u.id,'open',
  time '00:00',time '23:59:59.999999','Synthetic team schedule permission test',u.id
from (values
  ('a1000000-0000-4000-8000-000000000001'::uuid,'visual-corp'::text),
  ('a1000000-0000-4000-8000-000000000002'::uuid,'visual-corp'::text),
  ('a1000000-0000-4000-8000-000000000004'::uuid,'phase2-schedule-tenant'::text)
) as u(id,org_slug)
join public.organizations o on o.slug=u.org_slug;

-- A real row in a second organization proves that RLS hides it from the
-- Visual Corp viewer. The test transaction rolls this fixture back.
insert into public.team_area_rotations (
  id,organization_id,area_name,task_name,weekday,starts_on,starts_at,ends_at,active,note
) values (
  'd1000000-0000-4000-8000-000000000001','b1000000-0000-4000-8000-000000000001',
  'Tenant area','Tenant task',1,date '2026-12-01',time '09:00',time '10:00',true,'Synthetic tenant fixture'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select ok(app_private.can_manage_team_schedule((select id from public.organizations where slug='visual-corp')),'synthetic editor has team_schedule.edit');
select set_config(
  'test.schedule.rotation_id',
  public.save_team_area_rotation(
    null::uuid,'Synthetic QA area','Synthetic QA task',1::smallint,date '2026-12-01',time '09:00',time '10:00',
    array['a1000000-0000-4000-8000-000000000001']::uuid[],'Synthetic transaction fixture',true
  )::text,
  true
);
reset role;

select ok(current_setting('test.schedule.rotation_id') <> '','editor receives the ID of the saved rotation');
select is(
  (select count(*)::integer from public.team_area_rotations
   where organization_id=(select id from public.organizations where slug='visual-corp')
     and area_name='Synthetic QA area'),
  1,
  'editor creates exactly one rotation in Visual Corp'
);
select is(
  (select count(*)::integer from public.team_area_rotation_members
   where rotation_id=current_setting('test.schedule.rotation_id')::uuid
     and user_id='a1000000-0000-4000-8000-000000000001' and position=1),
  1,
  'editor assigns only the active synthetic Visual Corp member'
);
select is(
  (select count(*)::integer from public.team_schedule_audit
   where organization_id=(select id from public.organizations where slug='visual-corp')
     and entity_id=current_setting('test.schedule.rotation_id')
     and actor_user_id='a1000000-0000-4000-8000-000000000001'),
  2,
  'rotation and member writes create actor-attributed audit events'
);

select set_config(
  'test.schedule.before_counts',
  (select jsonb_build_object(
    'rotations',(select count(*) from public.team_area_rotations where organization_id=(select id from public.organizations where slug='visual-corp')),
    'members',(select count(*) from public.team_area_rotation_members where organization_id=(select id from public.organizations where slug='visual-corp')),
    'audit',(select count(*) from public.team_schedule_audit where organization_id=(select id from public.organizations where slug='visual-corp'))
  )::text),
  true
);

set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select ok(app_private.can_view_team_schedule((select id from public.organizations where slug='visual-corp')),'synthetic viewer has team_schedule.view');
select ok(not app_private.can_manage_team_schedule((select id from public.organizations where slug='visual-corp')),'synthetic viewer has no team_schedule.edit');
select is((select count(*)::integer from public.list_team_schedule_members()),2,'viewer can list only active members of Visual Corp');
select ok(exists(select 1 from public.list_team_schedule_members() where user_id='a1000000-0000-4000-8000-000000000002'),'viewer can see its own active membership');
select ok(not exists(select 1 from public.list_team_schedule_members() where user_id='a1000000-0000-4000-8000-000000000004'),'member listing does not disclose a different tenant');
select is((select count(*)::integer from public.team_area_rotations),1,'RLS hides the synthetic rotation belonging to another tenant');
select throws_ok(
  $$select public.save_team_area_rotation(null::uuid,'Denied QA area','Denied QA task',1::smallint,date '2026-12-01',time '09:00',time '10:00',array['a1000000-0000-4000-8000-000000000002']::uuid[],'Viewer must not write',true)$$,
  '42501',
  'No tienes permiso para gestionar horarios.',
  'viewer cannot create or replace a rotation'
);
reset role;
select is(
  (select jsonb_build_object(
    'rotations',(select count(*) from public.team_area_rotations where organization_id=(select id from public.organizations where slug='visual-corp')),
    'members',(select count(*) from public.team_area_rotation_members where organization_id=(select id from public.organizations where slug='visual-corp')),
    'audit',(select count(*) from public.team_schedule_audit where organization_id=(select id from public.organizations where slug='visual-corp'))
  )),
  current_setting('test.schedule.before_counts')::jsonb,
  'denied viewer write leaves rotations, members, and audit unchanged'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"a1000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select throws_ok('select * from public.list_team_schedule_members()','42501','No tienes permiso para consultar el equipo.','outsider cannot list schedule members');
select throws_ok(
  $$select public.save_team_area_rotation(null::uuid,'Denied QA area','Denied QA task',1::smallint,date '2026-12-01',time '09:00',time '10:00',array['a1000000-0000-4000-8000-000000000003']::uuid[],'Outsider must not write',true)$$,
  '42501',
  'No tienes permiso para gestionar horarios.',
  'outsider cannot create a rotation'
);
reset role;
select is(
  (select jsonb_build_object(
    'rotations',(select count(*) from public.team_area_rotations where organization_id=(select id from public.organizations where slug='visual-corp')),
    'members',(select count(*) from public.team_area_rotation_members where organization_id=(select id from public.organizations where slug='visual-corp')),
    'audit',(select count(*) from public.team_schedule_audit where organization_id=(select id from public.organizations where slug='visual-corp'))
  )),
  current_setting('test.schedule.before_counts')::jsonb,
  'denied outsider read/write attempts leave schedule data and audit unchanged'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000004',true);
select set_config('request.jwt.claims','{"sub":"a1000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select throws_ok('select * from public.list_team_schedule_members()','42501','No tienes permiso para consultar el equipo.','tenant admin cannot list Visual Corp members');
select throws_ok(
  $$select public.save_team_area_rotation(null::uuid,'Denied QA area','Denied QA task',1::smallint,date '2026-12-01',time '09:00',time '10:00',array['a1000000-0000-4000-8000-000000000004']::uuid[],'Tenant admin must not write',true)$$,
  '42501',
  'No tienes permiso para gestionar horarios.',
  'tenant admin cannot write Visual Corp schedule'
);
reset role;
select is(
  (select jsonb_build_object(
    'rotations',(select count(*) from public.team_area_rotations where organization_id=(select id from public.organizations where slug='visual-corp')),
    'members',(select count(*) from public.team_area_rotation_members where organization_id=(select id from public.organizations where slug='visual-corp')),
    'audit',(select count(*) from public.team_schedule_audit where organization_id=(select id from public.organizations where slug='visual-corp'))
  )),
  current_setting('test.schedule.before_counts')::jsonb,
  'denied different-tenant read/write attempts leave Visual Corp data and audit unchanged'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select throws_ok(
  $$select public.save_team_area_rotation(null::uuid,'Denied QA area','Denied QA task',1::smallint,date '2026-12-01',time '09:00',time '10:00',array['a1000000-0000-4000-8000-000000000004']::uuid[],'Cross-tenant member must not be assigned',true)$$,
  'P0001',
  'Selecciona entre 1 y 30 integrantes activos, sin repetir.',
  'editor cannot assign a member from another organization'
);
reset role;
select is(
  (select jsonb_build_object(
    'rotations',(select count(*) from public.team_area_rotations where organization_id=(select id from public.organizations where slug='visual-corp')),
    'members',(select count(*) from public.team_area_rotation_members where organization_id=(select id from public.organizations where slug='visual-corp')),
    'audit',(select count(*) from public.team_schedule_audit where organization_id=(select id from public.organizations where slug='visual-corp'))
  )),
  current_setting('test.schedule.before_counts')::jsonb,
  'cross-tenant member rejection leaves all schedule records and audit unchanged'
);

select * from finish();
rollback;
