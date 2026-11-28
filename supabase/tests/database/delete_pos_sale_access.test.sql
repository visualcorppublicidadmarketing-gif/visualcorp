begin;
select plan(9);

select ok(not has_function_privilege('anon','public.delete_pos_sale(uuid,text,boolean,boolean)','EXECUTE'),
  'anon cannot execute the administrative sale deletion RPC');
select ok(has_function_privilege('authenticated','public.delete_pos_sale(uuid,text,boolean,boolean)','EXECUTE'),
  'authenticated can call the administrative sale deletion RPC');
select ok(not has_function_privilege('authenticated','app_private.perform_delete_pos_sale(uuid,text,boolean,boolean,uuid)','EXECUTE'),
  'authenticated cannot call the private deletion implementation directly');

insert into auth.users (id,email,raw_user_meta_data) values
  ('a1000000-0000-4000-8000-000000000001','delete-admin@example.invalid','{"full_name":"Synthetic deletion admin"}'),
  ('a2000000-0000-4000-8000-000000000002','delete-viewer@example.invalid','{"full_name":"Synthetic deletion viewer"}');

insert into public.organization_memberships (organization_id,user_id,role,profile_id)
select o.id,'a1000000-0000-4000-8000-000000000001','admin',p.id
from public.organizations o join public.access_profiles p
  on p.organization_id=o.id and p.profile_key='admin'
where o.slug='visual-corp';
insert into public.organization_memberships (organization_id,user_id,role,profile_id)
select o.id,'a2000000-0000-4000-8000-000000000002','advisor',p.id
from public.organizations o join public.access_profiles p
  on p.organization_id=o.id and p.profile_key='asesoras'
where o.slug='visual-corp';

-- Minimal sale rows intentionally have no lines, payments, returns, production
-- orders, linked quote, inventory movements or cash session. The outer rollback
-- keeps both the allowed deletion and its audit row local to this test.
set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
insert into public.sales (id,organization_id,branch_id,status,created_by,sale_code)
select 'a3000000-0000-4000-8000-000000000003',o.id,b.id,'draft',
  'a1000000-0000-4000-8000-000000000001','TEST-DELETE-ALLOW'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';

select set_config('test.delete_pos_sale.allowed_result',
  public.delete_pos_sale('a3000000-0000-4000-8000-000000000003','Synthetic pgTAP test',false,true)::text,true);
reset role;

select is((current_setting('test.delete_pos_sale.allowed_result')::jsonb->>'deleted'),'true',
  'authorized admin receives a successful deletion result');
select is((select count(*)::integer from public.sales where id='a3000000-0000-4000-8000-000000000003'),0,
  'authorized admin deletes the synthetic sale');
select is((select count(*)::integer from public.admin_deletion_audits
  where entity_type='sale' and entity_id='a3000000-0000-4000-8000-000000000003'
    and is_test_cleanup and created_by='a1000000-0000-4000-8000-000000000001'),1,
  'successful deletion writes one test-marked audit record');

set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
insert into public.sales (id,organization_id,branch_id,status,created_by,sale_code)
select 'a4000000-0000-4000-8000-000000000004',o.id,b.id,'draft',
  'a1000000-0000-4000-8000-000000000001','TEST-DELETE-DENY'
from public.organizations o join public.branches b on b.organization_id=o.id and b.code='VIS'
where o.slug='visual-corp';

select set_config('request.jwt.claim.sub','a2000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a2000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select throws_ok(
  $$select public.delete_pos_sale('a4000000-0000-4000-8000-000000000004','Synthetic denied test',false,true)$$,
  '42501',
  'Solo propietario, administrador o encargado de local autorizado puede eliminar ventas.',
  'advisor without sales.delete_records is denied'
);
reset role;

select is((select count(*)::integer from public.sales where id='a4000000-0000-4000-8000-000000000004'),1,
  'denied deletion leaves the synthetic sale unchanged');
select is((select count(*)::integer from public.admin_deletion_audits
  where entity_type='sale' and entity_id='a4000000-0000-4000-8000-000000000004'),0,
  'denied deletion creates no audit record');

select * from finish();
rollback;
