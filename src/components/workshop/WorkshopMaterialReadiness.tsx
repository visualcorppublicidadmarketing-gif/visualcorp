import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { visitLocalTime } from './WorkshopVisitEditor';

type Step = {id:string;title:string;step_key:string;status:string;areas:{name:string}|null};
type Ready = {step_id:string;ready_quantity:number;expected_ready_at:string|null;note:string};
export function WorkshopMaterialReadiness({jobId,total,onChanged}: {jobId:string;total:number;onChanged:()=>void|Promise<void>}) {
  const [steps,setSteps]=useState<Step[]>([]);
  const [rows,setRows]=useState<Record<string,{quantity:number;expected:string;note:string}>>({});
  const [error,setError]=useState('');
  const [busy,setBusy]=useState('');
  const load=useCallback(async()=>{
    if(!supabase)return;
    const [s,r]=await Promise.all([
      supabase.from('production_job_steps').select('id,title,step_key,status,areas(name)').eq('job_id',jobId).order('step_order'),
      supabase.from('workshop_material_readiness').select('*').eq('job_id',jobId)
    ]);
    if(s.error || r.error)throw s.error || r.error;
    const relevant=(s.data as unknown as Step[]).filter(x=>!['intake','review','site_visit','install'].includes(x.step_key) && x.status!=='cancelled');
    setSteps(relevant);
    const values:Record<string,{quantity:number;expected:string;note:string}>={};
    for(const step of relevant) {
      const row=(r.data as Ready[]).find(x=>x.step_id===step.id);
      values[step.id]={quantity:row?.ready_quantity || 0,expected:visitLocalTime(row?.expected_ready_at || null),note:row?.note || ''};
    }
    setRows(values);
  },[jobId]);
  useEffect(()=>{void load().catch(e=>setError(e.message || 'No se pudo consultar el material.'));},[load]);
  function patch(id:string,p:Partial<(typeof rows)[string]>) {setRows(old=>({...old,[id]:{...old[id],...p}}));}
  async function save(id:string) {
    if(!supabase)return;setBusy(id);setError('');
    try {
      const row=rows[id];
      const {error:e}=await supabase.rpc('set_workshop_material_ready',{p_step:id,p_quantity:row.quantity,
        p_expected:row.expected ? new Date(row.expected+'-05:00').toISOString() : null,p_note:row.note});
      if(e)throw e;await load();await onChanged();
    } catch(e){setError((e as Error).message || 'No se pudo guardar.');} finally{setBusy('');}
  }
  if(!steps.length && !error)return null;
  return <details><summary>Preparación por área · {steps.length} etapas</summary>
    {error && <p role="alert" className="visit-error">{error}</p>}
    {steps.map(step=><fieldset key={step.id}><legend>{step.title} · {step.status==='completed'?'Completa':'Pendiente'}</legend>
      <label>Piezas listas de {total || 'por confirmar'}<input type="number" min="0" max={total || 0} value={rows[step.id]?.quantity ?? 0}
        onChange={e=>patch(step.id,{quantity:Number(e.target.value)})}/></label>
      <label>Previsión de preparación<input type="datetime-local" value={rows[step.id]?.expected || ''} onChange={e=>patch(step.id,{expected:e.target.value})}/></label>
      <label>Nota<input value={rows[step.id]?.note || ''} maxLength={1000} onChange={e=>patch(step.id,{note:e.target.value})}/></label>
      <button disabled={Boolean(busy) || !total} onClick={()=>void save(step.id)}>Guardar preparación</button>
    </fieldset>)}
  </details>;
}
