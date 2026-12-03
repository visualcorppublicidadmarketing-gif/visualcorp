import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [org, branch, otherBranch, advisor, otherAdvisor, designer, otherDesigner, admin, job, otherJob,
  sale, otherSale, area, step, otherStep, group, otherGroup, advisorProfile, designerProfile, adminProfile,
  intakeArea, intakeStep, otherIntakeStep] = Array.from({length: 23}, (_, index) => uid(index + 1));
const groupAdvisor = uid(24);
const sql = path => readFileSync(new URL('../supabase/migrations/' + path, import.meta.url), 'utf8');

test('design admission, branch/group access, revisions, notifications and revocation', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create schema auth; create schema storage; create schema app_private;
      create role anon; create role authenticated;
      grant usage on schema auth,storage,app_private to authenticated;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
      create table auth.users(id uuid primary key);
      create table public.branches(id uuid primary key, organization_id uuid, unique(id,organization_id));
      create table public.access_profiles(id uuid primary key, organization_id uuid, profile_key text, active boolean);
      create table public.organization_memberships(organization_id uuid, branch_id uuid, user_id uuid,
        active boolean, profile_id uuid, role text);
      create table public.profiles(user_id uuid primary key, full_name text);
      create table public.sales(id uuid primary key, organization_id uuid, total numeric, client_brief_html text, asset_sync_status text);
      create table public.sale_payments(sale_id uuid, organization_id uuid, amount numeric);
      create table public.areas(id uuid primary key, code text);
      create table public.production_job_lots(id uuid primary key,job_id uuid,unit text,quantity numeric,status text);
      create table public.production_orders(id uuid,organization_id uuid,branch_id uuid,due_at timestamptz,
        created_at timestamptz,order_code text,title text,next_step text,priority text,status text,assigned_to uuid,area_id uuid);
      create table public.production_jobs(id uuid primary key, organization_id uuid, branch_id uuid,
        advisor_id uuid, sale_id uuid, status text, artwork_review_status text, approval_required boolean,
        artwork_revision integer default 0, artwork_reviewed_by uuid, artwork_reviewed_at timestamptz,
        fulfillment_status text not null default 'not_ready', fulfillment_due_at timestamptz, fulfillment_note text default '',
        fulfillment_by uuid, fulfillment_at timestamptz, quality_checked_by uuid, quality_checked_at timestamptz,
        updated_at timestamptz default now());
      create function app_private.test_quality_queue() returns trigger language plpgsql as $$ begin
        if new.status='completed' and old.status is distinct from new.status and new.fulfillment_status='not_ready' then
          update public.production_jobs set fulfillment_status='quality_check' where id=new.id;
        end if;
        return new;
      end $$;
      create trigger test_quality_queue after update of status on public.production_jobs
      for each row execute function app_private.test_quality_queue();
      create table public.production_job_steps(id uuid primary key, job_id uuid, organization_id uuid, area_id uuid,
        status text, step_order integer, step_key text default 'design', handoff_status text default 'not_required', assigned_to uuid, received_by uuid,
        started_at timestamptz, completed_at timestamptz, received_at timestamptz, updated_at timestamptz);
      create table public.production_job_events(id bigint generated always as identity primary key, organization_id uuid,
        job_id uuid, step_id uuid, event_type text, details jsonb, created_by uuid, created_at timestamptz default now());
      create table public.production_notifications(id bigint generated always as identity primary key,
        organization_id uuid, branch_id uuid, job_id uuid, step_id uuid, event_id bigint, recipient_user_id uuid,
        notification_type text check (notification_type in ('step_ready')), title text, message text);
      create table public.commercial_document_assets(organization_id uuid, document_kind text, document_id uuid, storage_path text);
      create table storage.objects(bucket_id text, name text);
      alter table storage.objects enable row level security;
      alter table public.commercial_document_assets enable row level security;
      alter table public.production_jobs enable row level security;
      alter table public.production_job_steps enable row level security;
      alter table public.production_job_events enable row level security;
      alter table public.production_notifications enable row level security;
      create function app_private.production_job_material_blocked(uuid) returns boolean language sql as $$ select false $$;
      create function app_private.production_step_gate_reasons(uuid,text) returns jsonb language sql as $$ select '[]'::jsonb $$;
      create function app_private.production_step_gate_open(uuid) returns boolean language sql as $$ select true $$;
      create function app_private.refresh_production_job_readiness(uuid) returns void language plpgsql as $$ begin return; end $$;
      create function public.get_my_visualcorp_access() returns jsonb language sql as $$
        select jsonb_build_object('organization_id','${org}','roles','[]'::jsonb) $$;
      create function app_private.has_visualcorp_access(p_org uuid,p_module text,p_action text,p_branch uuid default null)
      returns boolean language sql stable security definer as $$
        select exists(select 1 from public.organization_memberships m join public.access_profiles p on p.id=m.profile_id
          where m.organization_id=p_org and m.user_id=auth.uid() and m.active and p.active
            and (m.branch_id=p_branch or p_branch is null)
            and (m.role='admin' or (m.role='advisor' and p_module='sales')
              or (m.role='production' and p_module='workshop'))) $$;
      create function app_private.can_coordinate_production(p_org uuid,p_branch uuid,p_user uuid)
      returns boolean language sql stable security definer as $$
        select p_user=auth.uid() and exists(select 1 from public.organization_memberships
          where organization_id=p_org and branch_id=p_branch and user_id=p_user and active and role='admin') $$;
      create function app_private.can_work_production_area(p_org uuid,p_branch uuid,p_area text,p_user uuid)
      returns boolean language sql stable security definer as $$
        select exists(select 1 from public.organization_memberships m join public.access_profiles p on p.id=m.profile_id
          where m.organization_id=p_org and m.branch_id=p_branch and m.user_id=p_user and m.active and p.active
            and p.profile_key='disenador_grafico' and p_area='DIS') $$;
      create policy production_artwork_read on storage.objects for select to authenticated using (
        bucket_id='production-artwork' and exists(select 1 from public.production_jobs j
          where j.id=split_part(name,'/',2)::uuid and j.organization_id=split_part(name,'/',1)::uuid
            and app_private.has_visualcorp_access(j.organization_id,'workshop','view',j.branch_id)));
      create policy production_artwork_upload on storage.objects for insert to authenticated
        with check (bucket_id='production-artwork');
      create policy production_jobs_read on public.production_jobs for select to authenticated using
        ((advisor_id=auth.uid() and app_private.has_visualcorp_access(organization_id,'sales','view',branch_id))
        or app_private.has_visualcorp_access(organization_id,'workshop','view',branch_id));
      create policy production_steps_read on public.production_job_steps for select to authenticated
        using (exists(select 1 from public.production_jobs j where j.id=job_id));
      create policy production_events_read on public.production_job_events for select to authenticated
        using (exists(select 1 from public.production_jobs j where j.id=job_id));
      create policy production_notifications_read_own on public.production_notifications for select to authenticated
        using (recipient_user_id=auth.uid());
      grant select on public.production_jobs,public.production_job_steps,public.areas,public.production_job_events,
        public.production_notifications,public.commercial_document_assets,storage.objects to authenticated;
      grant insert on storage.objects to authenticated;
      insert into auth.users values ('${advisor}'),('${otherAdvisor}'),('${groupAdvisor}'),('${designer}'),('${otherDesigner}'),('${admin}');
      insert into public.branches values ('${branch}','${org}'),('${otherBranch}','${org}');
      insert into public.areas values ('${area}','DIS'),('${intakeArea}','ASE');
      insert into public.access_profiles values ('${advisorProfile}','${org}','asesoras',true),
        ('${designerProfile}','${org}','disenador_grafico',true),('${adminProfile}','${org}','admin',true);
      insert into public.organization_memberships values
        ('${org}','${branch}','${advisor}',true,'${advisorProfile}','advisor'),
        ('${org}','${branch}','${otherAdvisor}',true,'${advisorProfile}','advisor'),
        ('${org}','${branch}','${groupAdvisor}',true,'${advisorProfile}','advisor'),
        ('${org}','${branch}','${designer}',true,'${designerProfile}','production'),
        ('${org}','${branch}','${otherDesigner}',true,'${designerProfile}','production'),
        ('${org}','${branch}','${admin}',true,'${adminProfile}','admin');
      insert into public.profiles values ('${designer}','Diseñador 1');
      insert into public.sales values ('${sale}','${org}',100,'<p>Brief</p>','synced'),
        ('${otherSale}','${org}',100,'<p>Otro brief</p>','not_applicable');
    `);
    const previousWorkflow = sql('20261029160342_production_job_workflows.sql');
    await db.exec(previousWorkflow.slice(previousWorkflow.indexOf('create or replace function app_private.review_production_artwork'),
      previousWorkflow.indexOf('revoke all on function app_private.review_production_artwork')));
    const migration = sql('20261203180000_design_workgroups.sql');
    try {
      await db.exec(migration);
    } catch (error) {
      if (!error.position) throw error;
      throw new Error(error.message + ' cerca de ' + migration.slice(Number(error.position) - 55, Number(error.position) + 70));
    }

    async function as(user, query) {
      await db.exec(`set role authenticated; select set_config('test.user','${user}',false)`);
      try { return (await db.query(query)).rows; }
      finally { await db.exec("reset role; select set_config('test.user','',false)"); }
    }
    await db.exec(`
      insert into public.production_jobs(id,organization_id,branch_id,advisor_id,sale_id,status,artwork_review_status,approval_required)
        values ('${job}','${org}','${branch}','${advisor}','${sale}','open','not_required',false),
          ('${otherJob}','${org}','${branch}','${otherAdvisor}','${otherSale}','open','not_required',false);
      insert into public.sale_payments values ('${sale}','${org}',10);
      insert into public.production_job_steps(id,job_id,organization_id,area_id,status,step_order) values
        ('${intakeStep}','${job}','${org}','${intakeArea}','completed',1),('${step}','${job}','${org}','${area}','ready',2),
        ('${otherIntakeStep}','${otherJob}','${org}','${intakeArea}','completed',1),('${otherStep}','${otherJob}','${org}','${area}','ready',2);
    `);
    await db.exec(`insert into storage.objects values ('production-artwork','${org}/${job}/design.png'),
      ('production-artwork','${org}/${otherJob}/design.png');
      insert into public.production_notifications(organization_id,branch_id,job_id,step_id,recipient_user_id,notification_type,title,message)
      values('${org}','${branch}','${job}','${step}','${groupAdvisor}','step_assigned','Etapa asignada','Revisa la etapa ASE')`);
    assert.deepEqual((await as(designer,'select id from public.production_jobs order by id')).map(row=>row.id),[job,otherJob].sort());
    assert.deepEqual(await as(designer,'select id from public.design_queue_jobs'),[]);
    assert.deepEqual((await as(designer,`select name from storage.objects where bucket_id='production-artwork' order by name`)).map(row=>row.name),
      [`${org}/${job}/design.png`,`${org}/${otherJob}/design.png`].sort());
    assert.equal((await as(designer,`select public.production_coordination_metadata('${org}',array['${job}','${otherJob}']::uuid[]) as value`))[0].value.length,2);
    assert.deepEqual(await as(groupAdvisor,"select notification_type from public.production_notifications"),[{notification_type:'step_assigned'}]);
    await as(admin, `insert into public.design_workgroups(id,organization_id,branch_id,name) values
      ('${group}','${org}','${branch}','Grupo 1'),('${otherGroup}','${org}','${branch}','Grupo 2')`);
    await assert.rejects(as(admin, `insert into public.design_workgroups(organization_id,branch_id,name)
      values ('${org}','${otherBranch}','Grupo fuera de alcance')`), /row-level security/);
    await as(admin, `insert into public.design_workgroup_members values
      ('${group}','${advisor}','advisor'),('${group}','${groupAdvisor}','advisor'),('${group}','${designer}','designer'),
      ('${otherGroup}','${otherAdvisor}','advisor'),('${otherGroup}','${otherDesigner}','designer')`);
    await assert.rejects(as(admin,`insert into public.design_workgroup_members values ('${otherGroup}','${advisor}','advisor')`), /design_advisor_routing_idx/);
    await assert.rejects(as(designer,`insert into public.design_workgroup_members values ('${otherGroup}','${designer}','designer')`), /row-level security/);
    assert.deepEqual(await as(designer,'select id from public.design_queue_jobs'), [{id:job}]);
    assert.deepEqual((await as(designer,`select name from storage.objects where bucket_id='production-artwork' order by name`)).map(row=>row.name),
      [`${org}/${job}/design.png`,`${org}/${otherJob}/design.png`].sort());
    assert.deepEqual(await as(groupAdvisor,'select id from public.production_jobs'), [{id:job}]);
    assert.deepEqual(await as(groupAdvisor,`select name from storage.objects where bucket_id='production-artwork'`),
      [{name:`${org}/${job}/design.png`}]);
    await as(designer,`insert into storage.objects values
      ('production-artwork','${org}/${job}/${designer}-new.png')`);
    await assert.rejects(as(otherDesigner,`insert into storage.objects values
      ('production-artwork','${org}/${job}/${otherDesigner}-new.png')`), /row-level security/);
    assert.deepEqual(await as(otherDesigner,'select id from public.design_queue_jobs'), []);
    assert.equal((await db.query(`select app_private.production_step_gate_open('${otherStep}') as enabled`)).rows[0].enabled,false);
    await db.exec(`insert into public.sale_payments values ('${otherSale}','${org}',5)`);
    assert.deepEqual(await as(otherDesigner,'select id from public.design_queue_jobs'), [{id:otherJob}]);
    assert.deepEqual((await as(designer,`select public.production_coordination_metadata('${org}',array['${job}','${otherJob}']::uuid[]) as value`))[0].value.map(row=>row.id),[job]);
    assert.deepEqual((await as(otherDesigner,`select public.production_coordination_metadata('${org}',array['${job}','${otherJob}']::uuid[]) as value`))[0].value.map(row=>row.id),[otherJob]);
    assert.equal((await as(admin,'select id from public.design_queue_jobs')).length,2);
    assert.deepEqual(await as(designer,'select id from public.production_jobs'), [{id:job}]);
    const access = (await as(designer,'select public.get_my_visualcorp_access() as access'))[0].access;
    assert.deepEqual(access.design_groups,[{id:group,name:'Grupo 1',branch_id:branch,role:'designer'}]);
    await assert.rejects(as(otherDesigner,`select public.design_workflow_action('${job}',0,1)`), /acceso/);
    await as(designer,`select public.design_workflow_action('${job}',0,null,'Falta el logotipo')`);
    assert.equal((await as(advisor,'select message from public.production_notifications'))[0].message,'Falta el logotipo');
    assert.equal((await as(otherAdvisor,'select message from public.production_notifications')).length,0);
    for (const [actor, revision, status] of [[designer,0,1],[designer,1,2]]) {
      assert.deepEqual((await as(actor,`select public.design_workflow_action('${job}',${revision},${status}) as result`))[0].result,
        {status,revision:revision+1});
    }
    assert.equal((await as(designer,`select status from public.production_jobs where id='${job}'`))[0].status,'completed');
    assert.equal((await as(designer,`select fulfillment_status from public.production_jobs where id='${job}'`))[0].fulfillment_status,'quality_check');
    await db.exec(`insert into public.production_job_lots(id,job_id,status) values ('${uid(25)}','${job}','delivered')`);
    await assert.rejects(as(designer,`select public.design_workflow_action('${job}',2,null,'',true)`), /control de calidad o entrega/);
    await db.exec(`delete from public.production_job_lots where job_id='${job}'`);
    assert.deepEqual((await as(designer,`select public.design_workflow_action('${job}',2,null,'',true) as result`))[0].result,
      {status:1,revision:3});
    assert.equal((await as(designer,`select status from public.production_jobs where id='${job}'`))[0].status,'open');
    assert.equal((await as(designer,`select fulfillment_status from public.production_jobs where id='${job}'`))[0].fulfillment_status,'not_ready');
    assert.deepEqual((await as(designer,`select status from public.production_job_steps where id='${step}'`))[0].status,'in_progress');
    assert.deepEqual((await as(designer,`select public.design_workflow_action('${job}',3,2) as result`))[0].result,
      {status:2,revision:4});
    assert.equal((await as(designer,`select status from public.production_jobs where id='${job}'`))[0].status,'completed');
    for (const [actor, revision, status] of [[advisor,4,3],[advisor,5,4]]) {
      assert.deepEqual((await as(actor,`select public.design_workflow_action('${job}',${revision},${status}) as result`))[0].result,
        {status,revision:revision+1});
    }
    assert.equal((await as(advisor,`select public.design_workflow_action('${job}',6,null,'',true) as result`))[0].result.status,3);
    await assert.rejects(as(advisor,`select public.design_workflow_action('${job}',6,4)`), /estado cambió/);
    assert.equal((await as(advisor,"select * from public.production_job_events where event_type='design_status_changed'")).length,7);
    assert.equal((await as(designer,`select public.design_sale_brief('${job}') as brief`))[0].brief.brief_html,'<p>Brief</p>');
    assert.deepEqual(await as(otherDesigner,`select name from storage.objects where bucket_id='production-artwork'`),
      [{name:`${org}/${otherJob}/design.png`}]);
    assert.deepEqual(await as(groupAdvisor,`select name from storage.objects where bucket_id='production-artwork' order by name`),
      [{name:`${org}/${job}/${designer}-new.png`},{name:`${org}/${job}/design.png`}]);
    assert.equal((await as(otherDesigner,`select public.design_sale_brief('${job}') as brief`))[0].brief,null);
    await db.exec(`update public.production_jobs set approval_required=true,artwork_review_status='awaiting_review',
      artwork_revision=1 where id='${otherJob}';
      update public.production_job_steps set status='completed' where id='${otherStep}';
      insert into public.production_job_events(organization_id,job_id,step_id,event_type,details,created_by)
      values('${org}','${otherJob}','${otherStep}','artwork_submitted','{}','${otherDesigner}')`);
    assert.deepEqual((await as(otherAdvisor,`select public.design_workflow_action('${otherJob}',1,3) as result`))[0].result,
      {status:3,revision:2});
    assert.deepEqual((await as(otherAdvisor,`select public.design_workflow_action('${otherJob}',2,null,'',true) as result`))[0].result,
      {status:2,revision:3});
    assert.equal((await as(otherAdvisor,`select artwork_review_status from public.production_jobs where id='${otherJob}'`))[0].artwork_review_status,
      'awaiting_review');
    await db.exec(`delete from public.sale_payments where sale_id='${sale}'`);
    await assert.rejects(as(advisor,`select public.design_workflow_action('${job}',7,4)`), /abono vigente/);
    await db.exec(`insert into public.sale_payments values ('${sale}','${org}',10)`);
    assert.equal((await as(advisor,`select design_revision from public.production_jobs where id='${job}'`))[0].design_revision,7);
    await as(admin,`delete from public.design_workgroup_members where user_id='${designer}'`);
    assert.deepEqual(await as(designer,'select id from public.production_jobs'),[]);
    assert.deepEqual(await as(designer,'select id from public.design_queue_jobs'),[]);
    assert.deepEqual(await as(designer,`select name from storage.objects where bucket_id='production-artwork'`),[]);
    await assert.rejects(as(designer,`select public.design_workflow_action('${job}',7,4)`), /acceso/);
  } finally {
    await db.close();
  }
});
