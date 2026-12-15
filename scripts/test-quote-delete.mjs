import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const db=new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; create schema app_private;
create function auth.uid() returns uuid language sql as $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;
create function app_private.has_visualcorp_access(uuid,text,text,uuid) returns boolean language sql as $$ select coalesce(current_setting('test.allowed',true),'false')='true' $$;
create table public.admin_deletion_audits (organization_id uuid,entity_type text constraint admin_deletion_audits_entity_type_check check(entity_type in ('sale','cash_session','cash_register','cash_movement','test_batch')),entity_id uuid,entity_code text,reason text,restore_inventory boolean,snapshot jsonb,created_by uuid);
create table public.central_quotes (id uuid primary key,organization_id uuid,quote_code text,parent_quote_id uuid references public.central_quotes(id));
create table public.central_quote_events (quote_id uuid, organization_id uuid);
create table public.sales (central_quote_id uuid references public.central_quotes(id));
create table public.commercial_document_assets (document_kind text,document_id uuid);
create table public.parked_pos_orders (payload jsonb);
create table public.commercial_history_exclusions (organization_id uuid,document_kind text,document_id uuid);`);
await db.exec(readFileSync('supabase/migrations/20261215150053_delete_commercial_quote.sql','utf8'));
const id='00000000-0000-0000-0000-000000000010',org='00000000-0000-0000-0000-000000000020';
await db.query('insert into public.central_quotes (id,organization_id,quote_code) values ($1,$2,$3)',[id,org,'COT-TEST']);
let denied=false;try{await db.query('select public.delete_commercial_quote($1,$2)',[id,'Prueba']);}catch(e){denied=e.message.includes('sin permiso');} if(!denied)throw Error('No bloqueó usuario sin permiso');
await db.exec("set test.allowed = 'true'");
await db.query('insert into public.sales values ($1)',[id]);
let blocked=false;try{await db.query('select public.delete_commercial_quote($1,$2)',[id,'Prueba']);}catch(e){blocked=e.message.includes('vinculada');} if(!blocked)throw Error('No bloqueó cotización vinculada');
await db.query('delete from public.sales where central_quote_id=$1',[id]);
for (const [sql,args] of [
 ['insert into public.commercial_document_assets values ($1,$2)',['quote',id]],
 ['insert into public.parked_pos_orders values ($1)',[JSON.stringify({form:{quoteId:id}})]],
 ['insert into public.central_quotes (id,organization_id,quote_code,parent_quote_id) values ($1,$2,$3,$4)',['00000000-0000-0000-0000-000000000030',org,'HIJA',id]],
]) {
 await db.query(sql,args); let rejected=false;
 try{await db.query('select public.delete_commercial_quote($1,$2)',[id,'Prueba']);}catch(e){rejected=e.message.includes('vinculada');}
 if(!rejected)throw Error('No bloqueó referencia: '+sql);
 await db.exec('delete from public.commercial_document_assets; delete from public.parked_pos_orders; delete from public.central_quotes where parent_quote_id is not null;');
}
await db.query('select public.delete_commercial_quote($1,$2)',[id,'Prueba']);
const rows=await db.query('select (select count(*) from public.central_quotes)::int as quotes,(select count(*) from public.admin_deletion_audits)::int as audits');
if(rows.rows[0].quotes!==0||rows.rows[0].audits!==1)throw Error(JSON.stringify(rows.rows));
console.log('Permiso, vínculos y eliminación auditada: correctos'); await db.close();


