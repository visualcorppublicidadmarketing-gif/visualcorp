import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import type { WorkshopScheduleJob } from './workshopTypes';
import { visitLocalTime } from './WorkshopVisitEditor';
import './workshop-visit-editor.css';

export function WorkshopTaskEditor({job,stepId,day,onClose,onChanged,onReviewStep}:{
  job:WorkshopScheduleJob;stepId:string;day?:string;onClose:()=>void;onChanged:()=>void|Promise<void>;onReviewStep:(step:string,start:string)=>void
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [step,setStep]=useState<{id:string;title:string;updated_at:string;assigned_to:string|null;estimated_minutes:number}|null>(null);
  const [people,setPeople]=useState<{id:string;name:string}[]>([]);
  const [form,setForm]=useState({start:'',minutes:60,user:'',fixed:false,note:''});
  const [preview,setPreview]=useState<string[]|null>(null);
  const [impact,setImpact]=useState<{step_id:string;title:string;suggested_start:string;fixed:boolean}[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [supportPeople,setSupportPeople]=useState<{user_id:string;name:string;area:string}[]|null>(null);
  const [supportPerson,setSupportPerson]=useState('');
  const [supportNote,setSupportNote]=useState('');
  async function loadSupport() {
    if(!supabase)return;
    const {data,error}=await supabase.rpc('workshop_support_people',{p_job:job.id});
    if(error){setError(error.message);return;}
    setSupportPeople((data || []) as {user_id:string;name:string;area:string}[]);
  }
  async function requestSupport() {
    if(!supabase || !step || !form.start || !supportPerson || !supportPeople)return;
    const person=supportPeople.find(p=>p.user_id+'|'+p.area===supportPerson);
    if(!person)return;
    setBusy(true);setError('');
    try {
      const start=new Date(form.start+'-05:00');
      const end=new Date(start.getTime()+form.minutes*60000);
      const {error}=await supabase.rpc('request_workshop_support',{p_step:step.id,p_user:person.user_id,p_area:person.area,
        p_start:start.toISOString(),p_end:end.toISOString(),p_note:supportNote});
      if(error)throw error;
      setSupportPeople(null);setSupportPerson('');setSupportNote('');await onChanged();setError('Solicitud de refuerzo enviada para aprobación.');
    } catch(e){setError((e as Error).message || 'No se pudo solicitar el refuerzo.');}
    finally{setBusy(false);}
  }
  useEffect(()=>{
    dialog.current?.showModal();let active=true;
    if(!supabase) {setError('Sin conexión.');return;}
    void Promise.all([
      supabase.from('production_job_steps').select('id,title,updated_at,assigned_to,estimated_minutes').eq('id',stepId).eq('job_id',job.id).single(),
      supabase.from('workshop_task_blocks').select('*').eq('step_id',stepId).maybeSingle(),
      supabase.rpc('workshop_visit_options',{p_job:job.id})
    ]).then(([s,b,o])=>{
      if(!active)return;
      if(s.error || b.error || o.error) {setError(s.error?.message || b.error?.message || o.error?.message || 'No se pudo cargar.');return;}
      const row=s.data;setStep(row);setPeople((o.data as {people:{id:string;name:string}[]}).people || []);
      const previous=visitLocalTime(b.data?.starts_at || null);
      const start=day ? (day.includes('T') ? day : day+'T'+(previous.split('T')[1] || '08:00')) : previous || visitLocalTime(job.installationAt || null);
      setForm({start,minutes:b.data ? Math.round((Date.parse(b.data.ends_at)-Date.parse(b.data.starts_at))/60000) : row.estimated_minutes || 60,
        user:b.data?.user_id || row.assigned_to || '',fixed:b.data?.fixed || false,note:''});
    }).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[job.id,job.installationAt,stepId,day]);
  function change(p:Partial<typeof form>) {setForm({...form,...p});setPreview(null);setImpact([]);}
  async function submit(apply:boolean) {
    if(!supabase || !step || !form.start)return;
    setBusy(true);setError('');
    try {
      const date=new Date(form.start+'-05:00');
      const {data,error:e}=await supabase.rpc('schedule_workshop_task',{p_step:step.id,p_expected:step.updated_at,
        p_start:date.toISOString(),p_minutes:form.minutes,p_user:form.user || null,p_fixed:form.fixed,p_note:form.note,p_apply:apply});
      if(e)throw e;
      if(apply){await onChanged();onClose();}
      else {
        setPreview((data as {conflicts:string[]}).conflicts);
        const result=await supabase.rpc('workshop_task_impact',{p_step:step.id,p_start:date.toISOString(),p_minutes:form.minutes});
        if(result.error)throw result.error;
        setImpact((result.data || []) as typeof impact);
      }
    } catch(e){setError((e as Error).message || 'No se pudo programar.');}
    finally{setBusy(false);}
  }
  return <dialog ref={dialog} className="visit-dialog" onCancel={onClose}>
    <div className="visit-inner">
      <header><div><small>{job.code} · Agenda</small><h2>Programar etapa</h2><p>{step?.title || 'Cargando etapa…'}</p></div><button onClick={onClose} aria-label="Cerrar">✕</button></header>
      {error && <p role="alert" className="visit-error">{error}</p>}
      {step && <form onSubmit={e=>{e.preventDefault();void submit(false);}}>
        <label>Inicio (Ecuador)<input type="datetime-local" required value={form.start} onChange={e=>change({start:e.target.value})}/></label>
        <label>Duración (min)<input type="number" min="1" max="10080" required value={form.minutes} onChange={e=>change({minutes:Number(e.target.value)})}/></label>
        <label>Responsable<select value={form.user} onChange={e=>change({user:e.target.value})}><option value="">Sin asignar</option>
          {people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label><input type="checkbox" checked={form.fixed} onChange={e=>change({fixed:e.target.checked})}/> Fijar horario</label>
        <label>Motivo del cambio<textarea value={form.note} maxLength={1000} onChange={e=>change({note:e.target.value})}/></label>
        {preview && <div role="status">{preview.length ? preview.map(c=><p key={c}>⚠ {c}</p>) : 'Sin conflictos detectados en la agenda registrada.'}</div>}
        {preview && impact.length>0 && <section aria-label="Impacto en etapas dependientes">
          <h3>Etapas que requieren revisión</h3>
          {impact.map(item=><div key={item.step_id} className="visit-entry">
            <span>{item.title} · {item.suggested_start ? visitLocalTime(item.suggested_start).replace('T',' ') : 'Sin horario'} {item.fixed && '· Horario fijo'}</span>
            {!item.fixed && <button type="button" onClick={()=>onReviewStep(item.step_id,visitLocalTime(item.suggested_start))}>Revisar horario</button>}
          </div>)}
        </section>}
        <div className="visit-actions"><button disabled={busy} type="submit">Revisar impacto</button>
          <button disabled={busy || !preview || preview.length>0} type="button" onClick={()=>void submit(true)}>Guardar horario</button></div>
      </form>}
      {step && <section>
        <button type="button" onClick={()=>supportPeople ? setSupportPeople(null) : void loadSupport()}>Solicitar refuerzo de otra área</button>
        {supportPeople && <div className="visit-entry">
          <label>Personal y área<select value={supportPerson} onChange={e=>setSupportPerson(e.target.value)}>
            <option value="">Seleccionar</option>{supportPeople.map(p=><option key={p.user_id+'|'+p.area} value={p.user_id+'|'+p.area}>{p.name} · {p.area}</option>)}
          </select></label>
          <label>Motivo<input value={supportNote} maxLength={1000} onChange={e=>setSupportNote(e.target.value)}/></label>
          <p>Se solicitará el horario indicado arriba. Coordinación o el área de origen debe aprobarlo.</p>
          <button disabled={busy || !supportPerson || !form.start} onClick={()=>void requestSupport()}>Enviar solicitud</button>
        </div>}
      </section>}
    </div>
  </dialog>;
}
