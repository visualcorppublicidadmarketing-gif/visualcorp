import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import './workshop-visit-editor.css';

type Support={id:string;person:string;source_area:string;starts_at:string;ends_at:string;
  origin:{address?:string;source?:string}|null;status:string;note:string;can_approve:boolean};
export function WorkshopSupportPanel({refreshKey}:{refreshKey:unknown}) {
  const [rows,setRows]=useState<Support[]>([]);
  const [drafts,setDrafts]=useState<Record<string,{origin:string;travel:number}>>({});
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState('');
  const load=useCallback(async()=>{
    if(!supabase)return;
    const {data,error}=await supabase.rpc('list_workshop_support');
    if(error)throw error;
    setRows((data || []) as Support[]);
  },[]);
  useEffect(()=>{void load().catch(()=>setRows([]));},[load,refreshKey]);
  async function resolve(row:Support,action:'approve'|'cancel') {
    if(!supabase)return;
    const form=drafts[row.id] || {origin:'',travel:0};
    setBusy(row.id);setMessage('');
    try {
      const {error}=await supabase.rpc('resolve_workshop_support',{p_id:row.id,p_action:action,
        p_origin_note:form.origin,p_travel:form.travel});
      if(error)throw error;
      await load();setMessage('Reserva actualizada.');
    } catch(e){setMessage((e as Error).message || 'No se pudo actualizar la reserva.');}
    finally{setBusy('');}
  }
  if(!rows.length && !message)return null;
  return <section className="visit-inner" aria-label="Refuerzos entre áreas">
    <h3>Refuerzos entre áreas</h3>
    {message && <p role="status">{message}</p>}
    {rows.map(row=><div className="visit-entry" key={row.id}>
      <b>{row.person} · {row.source_area} · {row.status==='pending'?'Pendiente':row.status==='confirmed'?'Confirmado':'Cancelado'}</b>
      <span>{new Intl.DateTimeFormat('es-EC',{timeZone:'America/Guayaquil',dateStyle:'short',timeStyle:'short'}).format(new Date(row.starts_at))} · {row.note}</span>
      {row.origin?.address && <span>Última tarea · {row.origin.address}</span>}
      {row.can_approve && row.status==='pending' && <>
        <label>Origen verificado o sede<input value={drafts[row.id]?.origin || ''} placeholder={row.origin?.address || 'Indicar origen'}
          onChange={e=>setDrafts({...drafts,[row.id]:{origin:e.target.value,travel:drafts[row.id]?.travel || 0}})}/></label>
        <label>Traslado (min)<input type="number" min="0" max="1440" value={drafts[row.id]?.travel ?? 0}
          onChange={e=>setDrafts({...drafts,[row.id]:{origin:drafts[row.id]?.origin || '',travel:Number(e.target.value)}})}/></label>
        <button disabled={busy===row.id || (!row.origin && !drafts[row.id]?.origin.trim())} onClick={()=>void resolve(row,'approve')}>Confirmar refuerzo</button>
      </>}
      {row.can_approve && row.status!=='cancelled' && <button disabled={busy===row.id} onClick={()=>void resolve(row,'cancel')}>Cancelar reserva</button>}
    </div>)}
  </section>;
}
