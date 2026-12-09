begin;
select plan(37);

select ok(
  not exists (
    select 1 from information_schema.role_table_grants
    where table_schema='public' and grantee='anon'
      and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER')
  ),
  'anon has no table-level write or schema-change privileges'
);
select ok(
  not exists (
    select 1 from information_schema.role_table_grants
    where table_schema='public' and grantee='authenticated'
      and privilege_type in ('TRUNCATE','REFERENCES','TRIGGER')
  ),
  'authenticated cannot bypass RLS with truncate or create table dependencies/triggers'
);
select ok(not has_table_privilege('anon','public.site_articles','TRUNCATE'), 'anon cannot truncate site articles');
select ok(not has_table_privilege('authenticated','public.site_articles','TRUNCATE'), 'authenticated cannot truncate site articles');
select ok(not has_table_privilege('anon','public.catalog_products','SELECT'), 'anon lacks table-wide catalog product reads');
select ok(not has_column_privilege('anon','public.catalog_products','margin_type','SELECT'), 'anonymous catalog access cannot read margin type');
select ok(not has_column_privilege('anon','public.catalog_products','margin_value','SELECT'), 'anonymous catalog access cannot read margin value');
select ok(not has_column_privilege('anon','public.website_product_overrides','updated_by','SELECT'), 'anonymous catalog access cannot read editor attribution');
select is(
  (select array_agg(column_name::text order by column_name::text)
   from information_schema.column_privileges
   where table_schema='public' and table_name='public_requests'
     and grantee='anon' and privilege_type='INSERT'),
  array['company','email','message','name','phone','quote_data','request_type','service']::text[],
  'anonymous request creation is restricted to public form fields'
);
select ok(has_table_privilege('anon','public.site_articles','SELECT'), 'published articles remain publicly readable');

create table public.admin_access_acl_probe (id integer);
select ok(not has_table_privilege('anon','public.admin_access_acl_probe','SELECT'), 'future public tables default to no anon access');
select ok(not has_table_privilege('authenticated','public.admin_access_acl_probe','SELECT'), 'future public tables default to no authenticated access');
select ok(not has_table_privilege('anon','public.admin_access_acl_probe','TRUNCATE'), 'future tables do not grant anon truncate');
create function public.admin_access_acl_probe_fn() returns integer language sql as $$ select 1 $$;
select ok(not has_function_privilege('anon','public.admin_access_acl_probe_fn()','EXECUTE'), 'future public functions default to no anon execution');
select ok(not has_function_privilege('authenticated','public.admin_access_acl_probe_fn()','EXECUTE'), 'future public functions default to no authenticated execution');
create sequence public.admin_access_acl_probe_seq;
select ok(not has_sequence_privilege('anon','public.admin_access_acl_probe_seq','USAGE'), 'future public sequences default to no anon usage');
select ok(not has_sequence_privilege('authenticated','public.admin_access_acl_probe_seq','USAGE'), 'future public sequences default to no authenticated usage');
drop table public.admin_access_acl_probe;
drop function public.admin_access_acl_probe_fn();
drop sequence public.admin_access_acl_probe_seq;

insert into auth.users (id,email,raw_user_meta_data) values
  ('11111111-1111-4111-8111-111111111111','admin.phase2@example.invalid','{"full_name":"Synthetic admin"}'),
  ('22222222-2222-4222-8222-222222222222','viewer.phase2@example.invalid','{"full_name":"Synthetic viewer"}'),
  ('33333333-3333-4333-8333-333333333333','website.phase2@example.invalid','{"full_name":"Synthetic website editor"}'),
  ('44444444-4444-4444-8444-444444444444','outsider.phase2@example.invalid','{"full_name":"Synthetic outsider"}'),
  ('55555555-5555-4555-8555-555555555555','tenant.phase2@example.invalid','{"full_name":"Synthetic tenant admin"}');

insert into public.organizations (id,slug,name)
values ('66666666-6666-4666-8666-666666666666','admin-test-tenant','Synthetic test tenant');
insert into public.access_profiles (id,organization_id,profile_key,name,base_role,is_system)
values ('77777777-7777-4777-8777-777777777777','66666666-6666-4666-8666-666666666666','admin','Synthetic tenant admin','admin',true);
insert into public.access_profile_permissions (profile_id,module_key,action_key,enabled) values
  ('77777777-7777-4777-8777-777777777777','team','view',true),
  ('77777777-7777-4777-8777-777777777777','team','manage_suggestions',true),
  ('77777777-7777-4777-8777-777777777777','website','view',true),
  ('77777777-7777-4777-8777-777777777777','website','edit',true),
  ('77777777-7777-4777-8777-777777777777','website','publish_content',true);

insert into public.organization_memberships (organization_id,user_id,role,profile_id)
select o.id,'11111111-1111-4111-8111-111111111111','admin',p.id
from public.organizations o join public.access_profiles p on p.organization_id=o.id and p.profile_key='admin'
where o.slug='visual-corp';
insert into public.organization_memberships (organization_id,user_id,role,profile_id)
select o.id,'22222222-2222-4222-8222-222222222222','advisor',p.id
from public.organizations o join public.access_profiles p on p.organization_id=o.id and p.profile_key='asesoras'
where o.slug='visual-corp';
insert into public.organization_memberships (organization_id,user_id,role,profile_id)
select o.id,'33333333-3333-4333-8333-333333333333','website_admin',p.id
from public.organizations o join public.access_profiles p on p.organization_id=o.id and p.profile_key='website_admin'
where o.slug='visual-corp';
insert into public.organization_memberships (organization_id,user_id,role,profile_id)
values ('66666666-6666-4666-8666-666666666666','55555555-5555-4555-8555-555555555555','admin','77777777-7777-4777-8777-777777777777');

-- Keep permission assertions independent of the real work schedule. The
-- authorization helper uses the transaction's current timestamp, so these
-- user-specific exceptions cover that exact Guayaquil calendar day.
insert into public.team_work_exceptions (organization_id,work_date,user_id,kind,opens_at,closes_at,note)
select o.id,(now() at time zone 'America/Guayaquil')::date,actors.user_id,'open',time '00:00',time '24:00',
  'Synthetic all-day access test window'
from (values
  ('visual-corp','11111111-1111-4111-8111-111111111111'::uuid),
  ('visual-corp','22222222-2222-4222-8222-222222222222'::uuid),
  ('visual-corp','33333333-3333-4333-8333-333333333333'::uuid),
  ('admin-test-tenant','55555555-5555-4555-8555-555555555555'::uuid)
) as actors(org_slug,user_id)
join public.organizations o on o.slug=actors.org_slug;

insert into public.admin_suggestions (id,organization_id,title,description,category,status,created_by) values
  ('88888888-8888-4888-8888-888888888888',(select id from public.organizations where slug='visual-corp'),'Synthetic admin suggestion','Synthetic fixture for isolated RLS checks.','other','new','11111111-1111-4111-8111-111111111111'),
  ('99999999-9999-4999-8999-999999999999','66666666-6666-4666-8666-666666666666','Synthetic tenant suggestion','Synthetic fixture for isolated tenant checks.','other','new','55555555-5555-4555-8555-555555555555');
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{"role":"anon"}',true);
do $$
begin
  insert into public.public_requests (request_type,name,phone,email,service,message,quote_data,company)
  values ('contact','Synthetic contact','000-TEST','synthetic@example.invalid','Test','Synthetic request','{}','Synthetic company');
end;
$$;
reset role;
select is((select count(*)::integer from public.public_requests where email='synthetic@example.invalid' and status='new'),1,'anon can submit a new public request using only allowed fields');

set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
insert into public.site_articles (id,organization_id,title,slug,is_published,created_by) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',(select id from public.organizations where slug='visual-corp'),'Published fixture','admin-test-published',true,null),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',(select id from public.organizations where slug='visual-corp'),'Draft fixture','admin-test-draft',false,null);
select set_config('test.admin.auth_uid',coalesce(auth.uid()::text,'NULL'),true);
select set_config('test.admin.website_edit',app_private.has_visualcorp_access((select id from public.organizations where slug='visual-corp'),'website','edit')::text,true);
select set_config('test.admin.suggestion_count',(select count(*)::text from public.admin_suggestions),true);
do $$
declare
  v_count integer := 0;
  v_denied boolean := false;
begin
  begin
    update public.site_articles set title='Updated by synthetic admin' where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    get diagnostics v_count = row_count;
  exception when insufficient_privilege then
    v_denied := true;
  end;
  perform set_config('test.admin.article_update_count',v_count::text,true);
  perform set_config('test.admin.article_update_denied',v_denied::text,true);
end;
$$;
with changed as (
  update public.admin_suggestions set status='reviewing'
  where id='88888888-8888-4888-8888-888888888888' returning id
)
select set_config('test.admin.suggestion_update_count',(select count(*)::text from changed),true);
with created as (
  insert into public.admin_suggestions (organization_id,title,description,category)
  values ((select id from public.organizations where slug='visual-corp'),'Synthetic allowed suggestion','Fixture inserted by authorized synthetic admin.','other')
  returning id
)
select set_config('test.admin.suggestion_insert_count',(select count(*)::text from created),true);
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{"role":"anon"}',true);
select set_config('test.anon.article_count',(select count(*)::text from public.site_articles),true);
select set_config('test.anon.public_catalog_count',(select count(*)::text from public.public_catalog_products),true);
select set_config('test.anon.public_quote_catalog_count',(select count(*)::text from public.public_quote_catalog_products),true);
reset role;
select is(current_setting('test.admin.auth_uid'),'11111111-1111-4111-8111-111111111111','JWT subject maps to the synthetic authenticated user');
select is(current_setting('test.admin.website_edit'),'true','admin profile has effective website.edit access');
select is(current_setting('test.admin.suggestion_count'),'1','admin sees only suggestions in its organization');
select is(current_setting('test.admin.article_update_count'),'1','admin with website.edit can update a CMS article');
select is(current_setting('test.admin.article_update_denied'),'false','admin CMS update is not rejected by the write guard');
select is(current_setting('test.anon.article_count'),'1','anon reads only published article rows');
select ok(current_setting('test.anon.public_catalog_count') ~ '^[0-9]+$','anon can query the filtered storefront catalog view');
select ok(current_setting('test.anon.public_quote_catalog_count') ~ '^[0-9]+$','anon can query the filtered public quote catalog view');
select is(current_setting('test.admin.suggestion_update_count'),'1','admin with team.manage_suggestions can update a suggestion');
select is(current_setting('test.admin.suggestion_insert_count'),'1','admin with team.view can submit a suggestion');

set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}',true);
select set_config('test.viewer.suggestion_count',(select count(*)::text from public.admin_suggestions),true);
with changed as (
  update public.admin_suggestions set status='completed'
  where id='88888888-8888-4888-8888-888888888888' returning id
)
select set_config('test.viewer.suggestion_update_count',(select count(*)::text from changed),true);
do $$
declare
  v_denied boolean := false;
begin
  begin
    insert into public.admin_suggestions (organization_id,title,description,category)
    values ((select id from public.organizations where slug='visual-corp'),'Synthetic denied suggestion','Fixture should be rejected by server-side permissions.','other');
  exception when insufficient_privilege then
    v_denied := true;
  end;
  perform set_config('test.viewer.suggestion_insert_denied',v_denied::text,true);
end;
$$;
reset role;
select is(current_setting('test.viewer.suggestion_count'),'0','advisor profile without team.view cannot read suggestions');
select is(current_setting('test.viewer.suggestion_update_count'),'0','advisor profile cannot update a suggestion');
select is(current_setting('test.viewer.suggestion_insert_denied'),'true','advisor profile without team.view cannot submit a suggestion');

set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
select set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}',true);
do $$
declare
  v_count integer := 0;
  v_denied boolean := false;
begin
  begin
    update public.site_articles set title='Updated by synthetic website admin' where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    get diagnostics v_count = row_count;
  exception when insufficient_privilege then
    v_denied := true;
  end;
  perform set_config('test.website.published_update_count',v_count::text,true);
  perform set_config('test.website.published_update_denied',v_denied::text,true);
end;
$$;
reset role;
select is(current_setting('test.website.published_update_count'),'1','website_admin can edit published CMS content');
select is(current_setting('test.website.published_update_denied'),'false','website_admin CMS update is not rejected by the write guard');

set local role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
select set_config('request.jwt.claims','{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}',true);
select set_config('test.tenant.suggestion_count',(select count(*)::text from public.admin_suggestions),true);
with changed as (
  update public.site_articles set title='Should not change across tenants'
  where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' returning id
)
select set_config('test.tenant.cross_org_article_update_count',(select count(*)::text from changed),true);
reset role;
select is(current_setting('test.tenant.suggestion_count'),'1','tenant admin sees only its own organization suggestions');
select is(current_setting('test.tenant.cross_org_article_update_count'),'0','tenant admin cannot update another organization CMS content');

set local role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
select set_config('request.jwt.claims','{"sub":"44444444-4444-4444-8444-444444444444","role":"authenticated"}',true);
select set_config('test.outsider.permission_result',(public.get_my_visualcorp_access()->'roles')::text,true);
select set_config('test.outsider.suggestion_count',(select count(*)::text from public.admin_suggestions),true);
reset role;
select is(current_setting('test.outsider.permission_result'),'[]','user without membership receives no access profiles');
select is(current_setting('test.outsider.suggestion_count'),'0','user without membership cannot read suggestions');

select * from finish();
rollback;
