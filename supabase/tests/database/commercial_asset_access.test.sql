begin;
select plan(24);

select ok(not has_function_privilege('anon','public.register_commercial_asset_intent(text,uuid,jsonb)','EXECUTE'),
  'anon cannot register commercial asset intentions');
select ok(not has_function_privilege('anon','public.get_commercial_asset_sync(text,uuid)','EXECUTE'),
  'anon cannot read commercial asset sync state');
select ok(has_function_privilege('authenticated','public.register_commercial_asset_intent(text,uuid,jsonb)','EXECUTE'),
  'authenticated can call the permission-checked manifest RPC');
select ok(has_function_privilege('authenticated','public.get_commercial_asset_sync(text,uuid)','EXECUTE'),
  'authenticated can call the permission-checked sync RPC');
select ok(not has_function_privilege('authenticated','app_private.commercial_document_access(text,uuid,text)','EXECUTE'),
  'authenticated cannot call the private document authorization helper');

insert into auth.users (id,email,raw_user_meta_data) values
  ('a5000000-0000-4000-8000-000000000001','asset-admin@example.invalid','{"full_name":"Synthetic asset admin"}'),
  ('a5000000-0000-4000-8000-000000000002','asset-viewer@example.invalid','{"full_name":"Synthetic asset viewer"}'),
  ('a5000000-0000-4000-8000-000000000003','asset-tenant@example.invalid','{"full_name":"Synthetic other tenant"}');

insert into public.organizations (id,slug,name)
values ('e5000000-0000-4000-8000-000000000001','phase2-asset-tenant','Synthetic commercial asset tenant');

insert into public.access_profiles (id,organization_id,profile_key,name,base_role,is_system)
values
  ('f5000000-0000-4000-8000-000000000001',(select id from public.organizations where slug='visual-corp'),'phase2_asset_viewer','Synthetic quote viewer','admin',false),
  ('f5000000-0000-4000-8000-000000000002','e5000000-0000-4000-8000-000000000001','phase2_asset_viewer','Synthetic quote viewer','admin',false);
insert into public.access_profile_permissions (profile_id,module_key,action_key,enabled) values
  ('f5000000-0000-4000-8000-000000000001','quotes','view',true),
  ('f5000000-0000-4000-8000-000000000002','quotes','view',true);

-- Admin memberships bypass the schedule-window gate; their synthetic profiles
-- still grant only quotes.view, so the test is deterministic at any run time.
insert into public.organization_memberships (organization_id,user_id,role,profile_id)
select o.id,'a5000000-0000-4000-8000-000000000001','admin',p.id
from public.organizations o join public.access_profiles p on p.organization_id=o.id and p.profile_key='admin'
where o.slug='visual-corp';
insert into public.organization_memberships (organization_id,user_id,role,profile_id) values
  ((select id from public.organizations where slug='visual-corp'),'a5000000-0000-4000-8000-000000000002','admin','f5000000-0000-4000-8000-000000000001'),
  ('e5000000-0000-4000-8000-000000000001','a5000000-0000-4000-8000-000000000003','admin','f5000000-0000-4000-8000-000000000002');

select set_config('request.jwt.claim.sub','a5000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
insert into public.central_quotes (id,organization_id,quote_code,created_by,items)
values ('b5000000-0000-4000-8000-000000000001',(select id from public.organizations where slug='visual-corp'),
  'PHASE2-ASSET-QUOTE','a5000000-0000-4000-8000-000000000001','[]'::jsonb);
insert into public.central_quotes (id,organization_id,quote_code,created_by,items)
values ('b5000000-0000-4000-8000-000000000002',(select id from public.organizations where slug='visual-corp'),
  'PHASE2-ASSET-QUOTE-2','a5000000-0000-4000-8000-000000000001','[]'::jsonb);
select ok(app_private.has_visualcorp_access((select id from public.organizations where slug='visual-corp'),'quotes','edit'),
  'synthetic admin has quotes.edit');

set local role authenticated;
select set_config('request.jwt.claim.sub','a5000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select public.register_commercial_asset_intent('quote','b5000000-0000-4000-8000-000000000001',
  '[{"asset_client_id":"brief-image","kind":"image","title":"Brief","description":"Synthetic file intent","file_size":1024,"mime_type":"image/png"},{"asset_client_id":"reference-link","kind":"link","title":"Reference","description":"Synthetic link intent","url":"https://example.invalid/reference"}]'::jsonb);
select public.register_commercial_asset_intent('quote','b5000000-0000-4000-8000-000000000002',
  '[{"asset_client_id":"second-document","kind":"link","title":"Second document","url":"https://example.invalid/second"}]'::jsonb);
select set_config('test.asset.admin_sync',public.get_commercial_asset_sync('quote','b5000000-0000-4000-8000-000000000001')::text,true);
reset role;

select is((select jsonb_array_length(expected_asset_manifest)::integer from public.central_quotes where id='b5000000-0000-4000-8000-000000000001'),2,
  'authorized editor stores exactly the declared manifest rows');
select is((select expected_assets_count::integer from public.central_quotes where id='b5000000-0000-4000-8000-000000000001'),2,
  'manifest refresh stores the declared attachment count');
select is((select asset_sync_status from public.central_quotes where id='b5000000-0000-4000-8000-000000000001'),'pending_upload',
  'unuploaded manifest rows are marked pending_upload');
select is((current_setting('test.asset.admin_sync')::jsonb->>'status'),'pending_upload',
  'authorized editor reads the pending sync status');
select is(jsonb_array_length(current_setting('test.asset.admin_sync')::jsonb->'manifest')::integer,2,
  'sync RPC returns the authorized document manifest');
select is(jsonb_array_length(current_setting('test.asset.admin_sync')::jsonb->'uploaded_ids')::integer,0,
  'sync RPC reports no uploads before any asset is finalized');

set local role authenticated;
select set_config('request.jwt.claim.sub','a5000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select public.register_commercial_asset_intent('quote','b5000000-0000-4000-8000-000000000001',
  '[{"asset_client_id":"brief-image","kind":"image","title":"Brief","description":"Synthetic file intent","file_size":1024,"mime_type":"image/png"},{"asset_client_id":"reference-link","kind":"link","title":"Reference","description":"Synthetic link intent","url":"https://example.invalid/reference"}]'::jsonb);
reset role;
select is((select jsonb_array_length(expected_asset_manifest)::integer from public.central_quotes where id='b5000000-0000-4000-8000-000000000001'),2,
  'identical manifest retry is idempotent');

set local role authenticated;
select set_config('request.jwt.claim.sub','a5000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select throws_ok(
  $$select public.register_commercial_asset_intent('quote','b5000000-0000-4000-8000-000000000001','[{"asset_client_id":"brief-image","kind":"image","title":"Replaced","description":"Changed identity payload","file_size":1024,"mime_type":"image/png"}]'::jsonb)$$,
  '22023','El adjunto cambió; conserva el original o usa una nueva identidad.',
  'same client identity cannot silently replace an immutable manifest entry'
);
reset role;
select is((select item->>'title' from public.central_quotes q,
  lateral jsonb_array_elements(q.expected_asset_manifest) as assets(item)
  where q.id='b5000000-0000-4000-8000-000000000001' and item->>'asset_client_id'='brief-image'),'Brief',
  'rejected manifest replacement leaves the original title unchanged');

set local role authenticated;
select set_config('request.jwt.claim.sub','a5000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a5000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select ok(app_private.has_visualcorp_access((select id from public.organizations where slug='visual-corp'),'quotes','view'),
  'synthetic viewer has quotes.view');
select ok(not app_private.has_visualcorp_access((select id from public.organizations where slug='visual-corp'),'quotes','edit'),
  'synthetic viewer has no quotes.edit');
select set_config('test.asset.viewer_sync',public.get_commercial_asset_sync('quote','b5000000-0000-4000-8000-000000000001')::text,true);
select set_config('test.asset.viewer_second_sync',public.get_commercial_asset_sync('quote','b5000000-0000-4000-8000-000000000002')::text,true);
select throws_ok(
  $$select public.register_commercial_asset_intent('quote','b5000000-0000-4000-8000-000000000001','[{"asset_client_id":"viewer-write","kind":"link","title":"Denied","url":"https://example.invalid"}]'::jsonb)$$,
  '42501','Documento no encontrado o sin permiso.','viewer can read but cannot register an asset intention'
);
reset role;
select is(jsonb_array_length(current_setting('test.asset.viewer_sync')::jsonb->'manifest')::integer,2,
  'view-only profile reads only its allowed document sync data');
select ok((current_setting('test.asset.viewer_sync')::jsonb->'manifest') @> '[{"asset_client_id":"brief-image"}]'::jsonb
  and not ((current_setting('test.asset.viewer_sync')::jsonb->'manifest') @> '[{"asset_client_id":"second-document"}]'::jsonb)
  and (current_setting('test.asset.viewer_second_sync')::jsonb->'manifest') @> '[{"asset_client_id":"second-document"}]'::jsonb
  and not ((current_setting('test.asset.viewer_second_sync')::jsonb->'manifest') @> '[{"asset_client_id":"brief-image"}]'::jsonb),
  'same-organization quote reads return only the requested document manifest');
select is((select jsonb_array_length(expected_asset_manifest)::integer from public.central_quotes where id='b5000000-0000-4000-8000-000000000001'),2,
  'view-only write rejection leaves the manifest unchanged');

set local role authenticated;
select set_config('request.jwt.claim.sub','a5000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"a5000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select ok(app_private.has_visualcorp_access('e5000000-0000-4000-8000-000000000001','quotes','view'),
  'other-tenant user can read quotes in their own organization');
select throws_ok(
  $$select public.get_commercial_asset_sync('quote','b5000000-0000-4000-8000-000000000001')$$,
  '42501','Documento no encontrado o sin permiso.','another tenant cannot read the Visual Corp quote manifest'
);
reset role;

select is((select jsonb_array_length(expected_asset_manifest)::integer from public.central_quotes where id='b5000000-0000-4000-8000-000000000001'),2,
  'cross-tenant read rejection leaves the source manifest unchanged');

select * from finish();
rollback;
