alter table public.workshop_visits
  add column agreement_review_required boolean not null default false,
  add column agreement_reviewed_by uuid references auth.users(id),
  add column agreement_reviewed_at timestamptz;
create function public.check_workshop_visit_agreement() returns trigger
language plpgsql security definer set search_path='' as $$
declare w jsonb; lo timestamptz; hi timestamptz; finish timestamptz; outside boolean:=false;
begin
  if tg_op='INSERT' or new.arrival_at is distinct from old.arrival_at
    or new.estimated_minutes is distinct from old.estimated_minutes then
    select specifications->'installation_window' into w from public.production_jobs where id=new.job_id;
    if jsonb_typeof(w)='object' and new.arrival_at is not null then
      lo:=nullif(w->>'start','')::timestamptz;
      hi:=nullif(w->>'end','')::timestamptz;
      finish:=nullif(w->>'finish_by','')::timestamptz;
      outside:=(lo is not null and new.arrival_at<lo)
        or (lo is not null and coalesce(w->>'mode','fixed')='fixed' and new.arrival_at<>lo)
        or (hi is not null and new.arrival_at>hi)
        or (finish is not null and new.arrival_at+make_interval(mins=>new.estimated_minutes)>finish);
    end if;
    new.agreement_review_required:=coalesce(outside,false);
    new.agreement_reviewed_by:=null; new.agreement_reviewed_at:=null;
  end if;
  if new.status='authorized' and new.agreement_review_required and new.agreement_reviewed_by is null then
    raise exception 'El cambio está fuera del acuerdo. Solicita el visto bueno de asesoría responsable o coordinación.' using errcode='42501';
  end if;
  return new;
end $$;
revoke all on function public.check_workshop_visit_agreement() from public,anon,authenticated;
create trigger workshop_visit_agreement before insert or update on public.workshop_visits
for each row execute function public.check_workshop_visit_agreement();
create function public.review_workshop_visit(p_visit uuid,p_expected timestamptz,p_approve boolean,p_client_accepted boolean,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare v public.workshop_visits%rowtype; j public.production_jobs%rowtype; actor uuid:=auth.uid(); ev bigint;
begin
  select * into v from public.workshop_visits where id=p_visit for update;
  if not found then raise exception 'Visita no encontrada.'; end if;
  select * into j from public.production_jobs where id=v.job_id;
  if actor is null or not (app_private.can_coordinate_production(j.organization_id,j.branch_id,actor)
    or (j.advisor_id=actor and app_private.has_visualcorp_access(j.organization_id,'sales','edit',j.branch_id))) then
    raise exception 'Solo la asesora responsable o coordinación puede revisar el cambio.' using errcode='42501'; end if;
  if v.updated_at is distinct from p_expected or v.status<>'draft' or not v.agreement_review_required then
    raise exception 'La propuesta cambió. Recarga antes de revisar.' using errcode='40001'; end if;
  if length(coalesce(p_note,''))>1000 then raise exception 'Nota demasiado larga.'; end if;
  if p_approve then
    update public.workshop_visits set agreement_reviewed_by=actor,agreement_reviewed_at=clock_timestamp(),
      client_accepted=coalesce(p_client_accepted,false),updated_at=clock_timestamp() where id=v.id;
  else
    update public.workshop_visits set arrival_at=null,client_accepted=false,personnel_validated=false,
      equipment_validated=false,access_validated=false,validated_by=null,authorized_by=null,updated_at=clock_timestamp()
      where id=v.id;
  end if;
  insert into public.production_job_events(organization_id,job_id,event_type,details,created_by)
  values(j.organization_id,j.id,case when p_approve then 'workshop_change_approved' else 'workshop_change_rejected' end,
    jsonb_build_object('visit_id',v.id,'arrival_at',v.arrival_at,'client_accepted',coalesce(p_client_accepted,false),'note',left(coalesce(p_note,''),1000)),actor)
    returning id into ev;
  if j.advisor_id is not null and j.advisor_id<>actor then
    insert into public.production_notifications(organization_id,branch_id,job_id,event_id,recipient_user_id,notification_type,title,message)
    values(j.organization_id,j.branch_id,j.id,ev,j.advisor_id,'fulfillment_changed','Cambio de visita revisado',
      case when p_approve then 'El cambio fue autorizado. Comunica la actualización al cliente.' else 'La propuesta fue rechazada. Programa una nueva fecha.' end);
  end if;
end $$;
revoke all on function public.review_workshop_visit(uuid,timestamptz,boolean,boolean,text) from public,anon;
grant execute on function public.review_workshop_visit(uuid,timestamptz,boolean,boolean,text) to authenticated;
