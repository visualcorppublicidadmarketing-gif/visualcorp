do $$
begin
  -- Child SELECT is restricted through the visible parent job by production_steps_read.
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'production_job_steps') then
    alter publication supabase_realtime add table public.production_job_steps;
  end if;
end $$;

-- These routines only read data. STABLE keeps all batches on the calling
-- statement snapshot, preventing omissions when queue ordering changes mid-read.
alter function app_private.list_production_coordination_jobs(uuid,integer,integer) stable;
alter function public.list_production_coordination_jobs(uuid,integer,integer) stable;
alter function app_private.list_production_job_balance_flags(uuid,uuid[]) stable;
alter function public.list_production_job_balance_flags(uuid,uuid[]) stable;

-- Compatibility wrapper keeps the existing RPC and its per-record redaction intact.
-- Filtering occurs before the returned page is selected. The existing board RPC
-- is traversed in chunks, so very large queues should eventually use an indexed query.
create or replace function public.list_production_coordination_jobs_filtered(
  p_organization_id uuid, p_limit integer, p_offset integer, p_search text, p_area text, p_filter text
) returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  batch jsonb; item jsonb; stage jsonb; search_text text; item_area text;
  source_offset integer := 0; matched integer := 0; results jsonb := '[]'::jsonb;
  batch_size integer; ids uuid[]; flags jsonb; flag jsonb; job jsonb; ord jsonb;
  due_at timestamptz; late boolean; blocked boolean; attention boolean; quality boolean; delivery boolean; files boolean; balance boolean;
  balance_unavailable boolean := false; counts jsonb := '{"all":0,"attention":0,"blocked":0,"overdue":0,"files":0,"quality":0,"delivery":0,"balance":0}'::jsonb;
  key text; matches boolean;
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 or p_offset is null or p_offset < 0 then
    raise exception 'Paginación no válida.' using errcode = '22023';
  end if;
  loop
    batch := public.list_production_coordination_jobs(p_organization_id, 100, source_offset);
    batch_size := jsonb_array_length(batch->'items');
    select coalesce(array_agg((v->'job'->>'id')::uuid),array[]::uuid[]) into ids
      from jsonb_array_elements(batch->'items') v where v->>'source'='job';
    begin
      flags := public.list_production_job_balance_flags(p_organization_id, ids);
    exception when others then
      flags := '[]'::jsonb; balance_unavailable := true;
    end;
    for item in select value from jsonb_array_elements(batch->'items') loop
      stage := null; job := item->'job'; ord := item->'order';
      if item->>'source' = 'job' then
        select value into stage from jsonb_array_elements(coalesce(item->'steps','[]'::jsonb)) with ordinality as s(value,n)
          order by case when value->>'status' in ('in_progress','blocked','ready') then 0 when value->>'status' = 'waiting' then 1 else 2 end,
          case when value->>'status' in ('in_progress','blocked','ready','waiting') then n else -n end limit 1;
        item_area := coalesce(stage->>'area_code','ASE');
        search_text := concat_ws(' ',item->'job'->>'sale_code',item->'job'->>'customer_name',item->'job'->>'title',stage->>'title',stage->>'assigned_name');
      else
        item_area := item->'order'->>'area_code';
        search_text := concat_ws(' ',item->'order'->>'order_code',item->'order'->>'title',item->'order'->>'next_step',item->'order'->>'area_name');
      end if;
      if (coalesce(p_area,'all') = 'all' or item_area = p_area)
         and (coalesce(trim(p_search),'') = '' or position(lower(trim(p_search)) in lower(search_text)) > 0) then
        select value into flag from jsonb_array_elements(flags) where value->>'job_id'=job->>'id' limit 1;
        balance := coalesce((flag->>'balance_due')::boolean,false) and coalesce((job->>'can_open_detail')::boolean,true);
        if job is not null then item := jsonb_set(item,'{job,balance_due}',to_jsonb(balance)); end if;
        due_at := coalesce(nullif(stage->>'due_at','')::timestamptz,nullif(job->>'fulfillment_due_at','')::timestamptz,nullif(job->>'due_at','')::timestamptz,nullif(ord->>'due_at','')::timestamptz);
        late := due_at is not null and (due_at at time zone 'America/Guayaquil')::date < (now() at time zone 'America/Guayaquil')::date;
        blocked := coalesce(stage->>'status'='blocked',false) or coalesce((job->>'material_blocked')::boolean,false) or coalesce(ord->>'status'='blocked',false);
        attention := blocked or late or coalesce(stage->>'status'='ready' and stage->>'assigned_to' is null,false) or coalesce((job->>'approval_required')::boolean and job->>'artwork_review_status' <> 'approved',false) or coalesce(ord->>'status'='queued' and not (ord->>'assigned')::boolean,false);
        quality := coalesce(job->>'fulfillment_status'='quality_check',false) or coalesce((job->'lot_summary'->>'quality_check')::numeric > 0,false) or coalesce(ord->>'status'='quality_review',false);
        delivery := coalesce(job->>'fulfillment_status' in ('ready_for_delivery','scheduled'),false) or coalesce((job->'lot_summary'->>'ready_for_delivery')::numeric > 0,false) or coalesce((job->'lot_summary'->>'scheduled')::numeric > 0,false) or coalesce(ord->>'status'='ready',false);
        files := coalesce((nullif(trim(job->>'artwork_reference'),'') is not null and job->>'artwork_reference' not like 'http%') or job->>'artwork_review_status' in ('awaiting_art','changes_requested','awaiting_review'),false) ;
        foreach key in array array['all','attention','blocked','overdue','files','quality','delivery','balance'] loop
          matches := case key when 'all' then true when 'attention' then attention when 'blocked' then blocked when 'overdue' then late when 'files' then files when 'quality' then quality when 'delivery' then delivery when 'balance' then balance end;
          if matches then counts := jsonb_set(counts,array[key],to_jsonb((counts->>key)::integer+1)); end if;
          if key = coalesce(p_filter,'all') and matches then
            if matched >= p_offset and matched < p_offset + p_limit then results := results || jsonb_build_array(item); end if;
            matched := matched + 1;
          end if;
        end loop;
      end if;
    end loop;
    exit when batch_size < 100 or source_offset + batch_size >= coalesce((batch->>'total')::integer,0);
    source_offset := source_offset + batch_size;
  end loop;
  return jsonb_build_object('total', matched, 'items', results, 'counts',counts,'balance_unavailable',balance_unavailable);
end $$;
revoke all on function public.list_production_coordination_jobs_filtered(uuid,integer,integer,text,text,text) from public,anon;
grant execute on function public.list_production_coordination_jobs_filtered(uuid,integer,integer,text,text,text) to authenticated;
