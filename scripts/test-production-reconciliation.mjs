import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const db = new PGlite();
await db.exec(`create role anon; create role authenticated;
create function public.list_production_coordination_jobs(p uuid, lim integer, off integer) returns jsonb language sql stable as $$
 select jsonb_build_object('total', 102, 'items', coalesce(jsonb_agg(x.item order by x.n),'[]'::jsonb)) from (
 select n, jsonb_build_object('source','job','job',jsonb_build_object('id',('00000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,'title',case when n=102 then 'Target' when n=101 then 'Trabajo restringido' else 'Ordinary' end,'material_blocked',n=102),'steps','[]'::jsonb) item
 from generate_series(1,102) n order by n limit lim offset off) x $$;
create function public.list_production_job_balance_flags(p uuid, ids uuid[]) returns jsonb language sql stable as $$ select '[]'::jsonb $$;`);
const sql = await readFile('supabase/migrations/20261222120000_production_reconciliation.sql','utf8');
await db.exec(sql.slice(sql.indexOf('-- Compatibility wrapper')));
const call = async (search,filter) => (await db.query('select public.list_production_coordination_jobs_filtered($1,50,0,$2,$3,$4) result',['00000000-0000-0000-0000-000000000001',search,'all',filter])).rows[0].result;
let r = await call('Target','blocked'); assert.equal(r.total,1); assert.equal(r.items[0].job.title,'Target'); assert.equal(r.counts.blocked,1);
r = await call('Trabajo restringido','all'); assert.equal(r.total,1); assert.equal(r.items[0].job.title,'Trabajo restringido');
r = await call('secret customer','all'); assert.equal(r.total,0);
console.log('production coordination wrapper fixture passed'); await db.close();
