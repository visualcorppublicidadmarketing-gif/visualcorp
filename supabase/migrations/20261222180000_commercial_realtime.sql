-- Enable the existing quote subscription used by the shared commercial views.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='central_quotes'
  ) then
    alter publication supabase_realtime add table public.central_quotes;
  end if;
end $$;
