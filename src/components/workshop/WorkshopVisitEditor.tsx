import { WorkshopMaterialReadiness } from './WorkshopMaterialReadiness';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import type { WorkshopScheduleJob, WorkshopVisit } from './workshopTypes';
import './workshop-visit-editor.css';

type Person = { id: string; name: string };
const labels = { draft: 'Pendiente de validación', authorized: 'Salida autorizada', active: 'En curso', completed: 'Instalada', cancelled: 'Cancelada' };
export function visitLocalTime(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Guayaquil', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'}).format(date);
  return parts.replace(' ', 'T');
}
function toInstant(value: string) {
  if (!value) return null;
  const date = new Date(value + '-05:00');
  if (!Number.isFinite(date.getTime())) throw new Error('Fecha inválida.');
  return date.toISOString();
}

export function WorkshopVisitEditor({ job, onClose, onChanged }: {
  job: WorkshopScheduleJob; onClose: () => void; onChanged: () => void | Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [visits, setVisits] = useState<WorkshopVisit[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [total, setTotal] = useState(0);
  const [editing, setEditing] = useState<WorkshopVisit | null>(null);
  const [form, setForm] = useState({quantity: 1, arrival:'', minutes:60, height:'', users:[] as string[], note:'', accepted:false});
  const [checks, setChecks] = useState([false,false,false]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cancelId, setCancelId] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!supabase) throw new Error('No hay conexión con el sistema.');
    const [v, o] = await Promise.all([
      supabase.from('workshop_visits').select('*').eq('job_id',job.id).order('arrival_at', {ascending:true, nullsFirst:false}),
      supabase.rpc('workshop_visit_options',{p_job:job.id})
    ]);
    if (v.error) throw v.error;
    if (o.error) throw o.error;
    const options = o.data as {quantity:number; people:Person[]};
    setVisits((v.data || []) as WorkshopVisit[]);
    setPeople((options.people || []).sort((a,b) => a.name.localeCompare(b.name,'es')));
    setTotal(Number(options.quantity || 0));
  }, [job.id]);
  useEffect(() => {
    dialog.current?.showModal();
    void load().catch(e => setError(e.message || 'No se pudieron cargar las visitas.')).finally(() => setLoading(false));
  }, [load]);
  const used = visits.filter(v => v.status !== 'cancelled' && v.id !== editing?.id).reduce((n,v) => n + Number(v.quantity),0);
  function edit(v: WorkshopVisit | null) {
    setEditing(v); setError(''); setChecks([false,false,false]); setCancelId(null);
    setForm(v ? {quantity:Number(v.quantity), arrival:visitLocalTime(v.arrival_at), minutes:v.estimated_minutes, height:String(v.site_height_m || ''), users:v.assigned_users, note:v.note, accepted:false}
      : {quantity:Math.max(1,total-visits.filter(x => x.status !== 'cancelled').reduce((n,x) => n+Number(x.quantity),0)), arrival:visitLocalTime(job.installationAt || null), minutes:60, height:'', users:[], note:'', accepted:false});
  }
  const [showForm, setShowForm] = useState(false);
  async function act(action: string, v: WorkshopVisit | null) {
    if (!supabase) return;
    setBusy(true); setError('');
    try {
      const {error: failure} = action === 'schedule' ? await supabase.rpc('save_workshop_visit_details',{
        p_job:job.id,p_visit:v?.id || null,p_expected:v?.updated_at || null,p_quantity:form.quantity,
        p_arrival:toInstant(form.arrival),p_users:form.users,p_note:form.note,p_accepted:form.accepted,
        p_minutes:form.minutes,p_height:form.height ? Number(form.height) : null
      }) : await supabase.rpc('manage_workshop_visit', {
        p_job:job.id, p_visit:v?.id || null, p_expected:v?.updated_at || null, p_action:action,
        p_quantity:action === 'schedule' ? form.quantity : null,
        p_arrival:action === 'schedule' ? toInstant(form.arrival) : null,
        p_users:action === 'schedule' ? form.users : [],
        p_note:action === 'schedule' ? form.note : '',
        p_accepted:action === 'schedule' && form.accepted,
        p_minutes:action === 'schedule' ? form.minutes : 60
      });
      if (failure) throw failure;
      setShowForm(false); setCancelId(null); setChecks([false,false,false]);
      await load(); await onChanged();
    } catch (e) { setError((e as Error).message || 'No se pudo guardar la visita.'); }
    finally { setBusy(false); }
  }
  const [pieceCount,setPieceCount] = useState('');
  const [hint,setHint] = useState<{samples:number;minutes:number}|null>(null);
  useEffect(() => {
    setHint(null);
    if (!showForm || !supabase || !Number(form.height) || !form.quantity) return;
    let active=true;
    const timer=setTimeout(() => {
      void supabase!.rpc('workshop_duration_hint',{p_job:job.id,p_height:Number(form.height),p_quantity:form.quantity})
        .then(({data}) => {if(active) setHint(data as {samples:number;minutes:number}|null);});
    },350);
    return () => {active=false;clearTimeout(timer);};
  },[showForm,form.height,form.quantity,job.id]);
  async function recordPieces() {
    if(!supabase) return;
    setBusy(true);setError('');
    try {
      const {error:e}=await supabase.rpc('record_workshop_piece_count',{p_job:job.id,p_quantity:Number(pieceCount)});
      if(e) throw e;
      await load();await onChanged();
    } catch(e) {setError((e as Error).message || 'No se pudo guardar la cantidad.');}
    finally {setBusy(false);}
  }
  async function review(v: WorkshopVisit, approve:boolean, accepted:boolean) {
    if (!supabase) return;
    setBusy(true);setError('');
    try {
      const {error:e}=await supabase.rpc('review_workshop_visit',{p_visit:v.id,p_expected:v.updated_at,
        p_approve:approve,p_client_accepted:accepted,p_note:''});
      if(e) throw e;
      setCancelId(null);await load();await onChanged();
    } catch(e) {setError((e as Error).message || 'No se pudo revisar el cambio.');}
    finally {setBusy(false);}
  }
  return <dialog ref={dialog} className="visit-dialog" onCancel={onClose} onClick={e => {if(e.target === e.currentTarget) onClose();}}>
    <div className="visit-inner">
      <header><div><small>Cartelera · {job.code}</small><h2>Visitas de instalación</h2><p>{job.clientName} · {job.title}</p></div>
        <button type="button" onClick={onClose} aria-label="Cerrar">✕</button></header>
      {error && <p role="alert" className="visit-error">{error}</p>}
      {loading ? <p>Cargando visitas…</p> : <>
        {!total && <fieldset><legend>Confirmar piezas físicas</legend>
          <p>Esta orden no registra la cantidad de piezas. La cantidad cobrada puede representar metros cuadrados.</p>
          <label>Piezas verificadas<input type="number" min="1" step="1" value={pieceCount} onChange={e=>setPieceCount(e.target.value)}/></label>
          <button disabled={busy || !Number.isSafeInteger(Number(pieceCount)) || Number(pieceCount)<1} onClick={()=>void recordPieces()}>Registrar piezas</button>
        </fieldset>}
        <p>{total} unidades · {visits.filter(v => v.status !== 'cancelled').reduce((n,v) => n+Number(v.quantity),0)} reservadas o instaladas</p>
        {visits.filter(v => v.status !== 'cancelled').map(v => <article className="visit-entry" key={v.id}>
          <b>{labels[v.status]} · {v.quantity} unidades</b>
          <span>{visitLocalTime(v.arrival_at).replace('T',' ') || 'Sin fecha'} · {v.estimated_minutes} min</span>
          <span>{v.assigned_users.map(id => people.find(p => p.id === id)?.name || 'Personal').join(', ') || 'Sin personal asignado'}</span>
          {v.client_accepted && <span>Cliente aceptó</span>}
          {v.agreement_review_required && <span>{v.agreement_reviewed_by ? 'Cambio autorizado internamente' : 'Fuera del acuerdo · requiere visto bueno'}</span>}
          {v.status === 'authorized' && !v.client_accepted && <span>Salida autorizada · Cliente pendiente</span>}
          <div className="visit-actions">
            {['draft','authorized'].includes(v.status) && <button disabled={busy} onClick={() => {edit(v);setShowForm(true);}}>Editar</button>}
            {v.status === 'draft' && <>
              {!v.personnel_validated && <button disabled={busy} onClick={() => {setChecks([false,false,false]);setCancelId('validate:'+v.id);}}>Validar en Taller</button>}
              {v.personnel_validated && <button disabled={busy} onClick={() => void act('authorize',v)}>Autorizar salida</button>}
            </>}
            {v.status === 'authorized' && <button disabled={busy} onClick={() => void act('start',v)}>Iniciar salida</button>}
            {v.status === 'active' && <button disabled={busy} onClick={() => void act('complete',v)}>Completar visita</button>}
            {['draft','authorized'].includes(v.status) && <button disabled={busy} onClick={() => setCancelId(v.id)}>Cancelar</button>}
          </div>
          {v.status === 'draft' && v.agreement_review_required && !v.agreement_reviewed_by && <fieldset>
            <legend>Revisión del cambio</legend>
            <label><input type="checkbox" checked={checks[0]} onChange={e=>setChecks([e.target.checked,false,false])}/> El cliente aceptó el cambio</label>
            <button disabled={busy} onClick={()=>void review(v,true,checks[0])}>Dar visto bueno interno</button>
            <button disabled={busy} onClick={()=>void review(v,false,false)}>Rechazar propuesta</button>
          </fieldset>}
          {cancelId === 'validate:'+v.id && <fieldset><legend>Validación de Taller</legend>
            {['Personal disponible','Equipo preparado','Acceso verificado'].map((label,i) => <label key={label}><input type="checkbox" checked={checks[i]} onChange={e => setChecks(checks.map((x,j) => j===i ? e.target.checked : x))}/> {label}</label>)}
            <button disabled={busy || checks.some(x => !x)} onClick={() => void act('validate',v)}>Confirmar validación</button>
          </fieldset>}
          {cancelId === v.id && <div><p>¿Cancelar esta visita y liberar sus unidades?</p><button disabled={busy} onClick={() => void act('cancel',v)}>Confirmar cancelación</button> <button onClick={() => setCancelId(null)}>Volver</button></div>}
        </article>)}
        <WorkshopMaterialReadiness jobId={job.id} total={total} onChanged={onChanged}/>
        {!showForm && <button disabled={busy || total <= used} onClick={() => {edit(null);setShowForm(true);}}>+ Planificar visita</button>}
        {showForm && <form onSubmit={e => {e.preventDefault();void act('schedule',editing);}}>
          <h3>{editing ? 'Modificar visita' : 'Nueva visita'}</h3>
          <div className="visit-fields">
            <label>Unidades físicas<input type="number" min="1" max={total-used} step="1" required value={form.quantity} onChange={e => setForm({...form,quantity:Number(e.target.value)})}/></label>
            <label>Llegada (Ecuador)<input type="datetime-local" required value={form.arrival} onChange={e => setForm({...form,arrival:e.target.value})}/></label>
            <label>Altura de instalación (m)<input type="number" min="0.01" max="1000" step="0.01" value={form.height} onChange={e=>setForm({...form,height:e.target.value})}/></label>
            <label>Duración estimada (min)<input type="number" min="1" max="10080" required value={form.minutes} onChange={e => setForm({...form,minutes:Number(e.target.value)})}/></label>
          </div>
          {hint && <p>Historial similar · {hint.samples} visita(s) · {hint.minutes} min <button type="button" onClick={()=>setForm({...form,minutes:hint.minutes})}>Usar estimación</button></p>}
          <fieldset><legend>Personal</legend><div className="visit-people">{people.map(p => <label key={p.id}><input type="checkbox" checked={form.users.includes(p.id)} onChange={e => setForm({...form,users:e.target.checked ? [...form.users,p.id] : form.users.filter(id => id !== p.id)})}/> {p.name}</label>)}</div></fieldset>
          <label>Motivo o notas<textarea maxLength={1000} value={form.note} onChange={e => setForm({...form,note:e.target.value})}/></label>
          <label><input type="checkbox" checked={form.accepted} onChange={e => setForm({...form,accepted:e.target.checked})}/> Cliente aceptó (solo asesoría responsable o coordinación)</label>
          <div className="visit-actions"><button disabled={busy} type="submit">Guardar visita</button><button type="button" onClick={() => setShowForm(false)}>Volver</button></div>
        </form>}
      </>}
    </div>
  </dialog>;
}
