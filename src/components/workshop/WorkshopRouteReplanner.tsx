import { useCallback, useEffect, useState } from 'react';
import { calculateHaversineDistance, type GeoCoordinates } from '../../lib/geospatialProximity';
import { supabase } from '../../lib/supabaseClient';
import './workshop-visit-editor.css';

type Stop={visit_id:string;job_id:string;client:string;code:string;arrival_at:string;minutes:number;
  lat:number|null;lng:number|null;travel_minutes:number|null};
type Route={id:string;name:string;updated_at:string;destination:{name?:string;travel_minutes?:number}|null;stops:Stop[]};
type Origin=GeoCoordinates & {at:string;accuracy?:number};
export function WorkshopRouteReplanner({refreshKey,picked,onPick,onConsumed,onChanged}:{
  refreshKey:unknown;picked:GeoCoordinates|null;onPick:()=>void;onConsumed:()=>void;onChanged:()=>void|Promise<void>
}) {
  const [routes,setRoutes]=useState<Route[]>([]);
  const [current,setCurrent]=useState<Route|null>(null);
  const [origin,setOrigin]=useState<Origin|null>(null);
  const [order,setOrder]=useState<string[]>([]);
  const [alternatives,setAlternatives]=useState<{name:string;ids:string[];km:number|null;compatible:boolean}[]>([]);
  const [times,setTimes]=useState<Record<string,string>>({});
  const [returnTime,setReturnTime]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const load=useCallback(async()=>{
    if(!supabase)return;
    const {data,error}=await supabase.rpc('workshop_replan_inbox');
    if(error)throw error;
    setRoutes((data || []) as Route[]);
  },[]);
  useEffect(()=>{void load().catch(()=>{});},[load,refreshKey]);
  function propose(point:Origin,route:Route) {
    setOrigin(point);setMessage('');
    const remaining=[...route.stops];const next:string[]=[];let p:GeoCoordinates=point;
    while(remaining.length) {
      const sorted=[...remaining].sort((a,b)=>{
        const distance=(s:Stop)=>s.lat!==null && s.lng!==null ? calculateHaversineDistance(p,{lat:s.lat,lng:s.lng}) : Infinity;
        return distance(a)-distance(b) || a.arrival_at.localeCompare(b.arrival_at);
      });
      const s=sorted[0];next.push(s.visit_id);remaining.splice(remaining.indexOf(s),1);
      if(s.lat!==null && s.lng!==null)p={lat:s.lat,lng:s.lng};
    }
    const chronological=[...route.stops].sort((a,b)=>a.arrival_at.localeCompare(b.arrival_at));
    const nearest=next.map(id=>route.stops.find(s=>s.visit_id===id)!);
    function distance(stops:Stop[]) {
      let total=0;let prev:GeoCoordinates=point;
      for(const s of stops) {
        if(s.lat===null || s.lng===null)return null;
        const next={lat:s.lat,lng:s.lng};total+=calculateHaversineDistance(prev,next);prev=next;
      }
      return total/1000;
    }
    const choices=[{name:'Cercanía',stops:nearest},{name:'Orden de citas',stops:chronological}].map(c=>({
      name:c.name,ids:c.stops.map(s=>s.visit_id),km:distance(c.stops),
      compatible:c.stops.every((s,i)=>!i || s.arrival_at>=c.stops[i-1].arrival_at)
    }));
    choices.sort((a,b)=>Number(b.compatible)-Number(a.compatible) || (a.km ?? Infinity)-(b.km ?? Infinity));
    setAlternatives(choices);setOrder(choices[0].ids);setTimes({});setReturnTime('');
    setMessage('Orden propuesto. Confirma los tiempos reales de traslado antes de reanudar.');
  }
  useEffect(()=>{
    if(picked && current){propose({...picked,at:new Date().toISOString()},current);onConsumed();}
  // A map pick is consumed only when its coordinates change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[picked]);
  function locate() {
    if(!current || !navigator.geolocation){setMessage('Marca el origen en el mapa.');return;}
    setBusy(true);setMessage('');
    navigator.geolocation.getCurrentPosition(p=>{
      propose({lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy,at:new Date().toISOString()},current);
      setBusy(false);
    },()=>{setBusy(false);setMessage('No se pudo obtener la ubicación. Marca el origen en el mapa.');},
      {enableHighAccuracy:true,maximumAge:0,timeout:12000});
  }
  function select(route:Route) {setCurrent(route);setOrigin(null);setOrder([]);setAlternatives([]);setTimes({});setReturnTime('');setMessage('');}
  function move(i:number,d:number) {
    const j=i+d;if(j<0||j>=order.length)return;
    const next=[...order];[next[i],next[j]]=[next[j],next[i]];setOrder(next);setTimes({});
  }
  async function resume() {
    if(!supabase || !current || !origin)return;
    setBusy(true);setMessage('');
    try {
      const {error}=await supabase.rpc('resume_workshop_route_checked',{p_origin_at:origin.at,p_route:current.id,p_expected:current.updated_at,
        p_stops:order.map(id=>({visit_id:id,travel_minutes:Number(times[id])})),
        p_return_minutes:current.destination ? Number(returnTime) : null});
      if(error)throw error;
      setCurrent(null);setOrigin(null);setOrder([]);setAlternatives([]);setTimes({});await load();await onChanged();setMessage('Ruta reanudada. El equipo y la asesora recibieron el aviso.');
    } catch(e){setMessage((e as Error).message || 'No se pudo reanudar.');}
    finally{setBusy(false);}
  }
  if(!routes.length && !message)return null;
  const ready=Boolean(origin && order.length && order.every(id=>times[id]!==undefined && times[id]!=='' &&
    Number.isInteger(Number(times[id])) && Number(times[id])>=0 && Number(times[id])<=10080) &&
    (!current?.destination || (returnTime!=='' && Number.isInteger(Number(returnTime)) && Number(returnTime)>=0 && Number(returnTime)<=10080)));
  return <section className="visit-inner" aria-label="Salidas pendientes de instrucciones">
    <h3>Salidas pendientes de instrucciones</h3>
    {message && <p role="status">{message}</p>}
    {routes.map(r=><button key={r.id} disabled={busy} onClick={()=>select(r)}>{r.name} · Revisar</button>)}
    {current && <>
      <h4>{current.name}</h4>
      <button disabled={busy} onClick={locate}>Consultar mi ubicación una vez</button>
      <button disabled={busy} onClick={()=>{setOrigin(null);setOrder([]);onPick();}}>Marcar origen en el mapa</button>
      {origin && <p>Origen temporal · {new Date(origin.at).toLocaleTimeString('es-EC',{timeZone:'America/Guayaquil'})}
        {origin.accuracy!==undefined && ' · Precisión '+Math.round(origin.accuracy)+' m'}
        {origin.accuracy!==undefined && origin.accuracy>200 && ' · Precisión baja. Considera marcar el punto.'}</p>}
      {alternatives.length>0 && <fieldset><legend>Comparar alternativas</legend>
        {alternatives.map(a=><button key={a.name} disabled={!a.compatible} onClick={()=>{setOrder(a.ids);setTimes({});}}>
          {a.name} · {a.km===null?'Distancia pendiente':a.km.toFixed(1)+' km en línea recta'} {!a.compatible && '· Revisa las citas'}
        </button>)}
      </fieldset>}
      {order.length>0 && <ol>{order.map((id,i)=>{
        const s=current.stops.find(x=>x.visit_id===id)!;
        return <li key={id} className="visit-entry"><b>{s.client || 'Cliente pendiente'} · {s.code}</b>
          <span>{new Date(s.arrival_at).toLocaleString('es-EC',{timeZone:'America/Guayaquil'})} · {s.minutes} min</span>
          <label>Traslado verificado (min)<input type="number" min="0" max="10080" value={times[id] ?? ''}
            onChange={e=>setTimes({...times,[id]:e.target.value})}/></label>
          <button disabled={!i} onClick={()=>move(i,-1)}>Subir</button>
          <button disabled={i===order.length-1} onClick={()=>move(i,1)}>Bajar</button>
        </li>;
      })}</ol>}
      {current.destination && origin && <label>Traslado al destino final (min)<input type="number" min="0" max="10080"
        value={returnTime} onChange={e=>setReturnTime(e.target.value)}/></label>}
      <button disabled={!ready || busy} onClick={()=>void resume()}>Validar y reanudar</button>
      <button disabled={busy} onClick={()=>{setCurrent(null);setOrigin(null);setOrder([]);setAlternatives([]);setMessage('');}}>Cerrar revisión</button>
    </>}
  </section>;
}
