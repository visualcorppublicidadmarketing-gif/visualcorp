import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import type { WorkshopSpecialPin } from '../../lib/workshopSpecialMapPins';
import { evaluateRoute, legKey, roadLeg, nearbyGroups, proposeOrders, routeStops, type RoutePriority, type RouteStop, type TravelTimes, type RoadTable } from '../../lib/workshopRoutePlanning';
import { visitLocalTime } from './WorkshopVisitEditor';
import type { WorkshopScheduleJob } from './workshopTypes';
import './workshop-visit-editor.css';

export type RoutePreviewPoint = {lat:number;lng:number;jobId?:string};
type SavedRoute = {id:string; name:string; origin:{lat:number;lng:number;name?:string}; destination:{lat:number;lng:number;name?:string;travel_minutes?:number}|null;
  departure_at:string; stops:{visit_id:string;travel_minutes?:number}[]; priority:RoutePriority; status:'draft'|'confirmed'|'active'|'awaiting'|'completed'; leader_id:string|null; updated_at:string};
const priorities: {value:RoutePriority;label:string}[] = [
  {value:'balanced',label:'Equilibrado'}, {value:'more_today',label:'Más instalaciones hoy'}, {value:'fewer_trips',label:'Menos viajes'}
];
export function WorkshopRoutePlanner({jobs,pins,onChanged,onPreview}: {jobs:WorkshopScheduleJob[];pins:readonly WorkshopSpecialPin[];onChanged:()=>void|Promise<void>;onPreview:(points:RoutePreviewPoint[])=>void}) {
  const candidates=useMemo(() => routeStops(jobs),[jobs]);
  const groups=useMemo(() => nearbyGroups(candidates),[candidates]);
  const [open,setOpen]=useState(false);
  const [saved,setSaved]=useState<SavedRoute[]>([]);
  const [current,setCurrent]=useState<SavedRoute|null>(null);
  const [name,setName]=useState('Nueva ruta');
  const [origin,setOrigin]=useState<string>(pins[0]?.key || '');
  const [customOrigin,setCustomOrigin]=useState({lat:'',lng:''});
  const [customDest,setCustomDest]=useState({lat:'',lng:''});
  const [road,setRoad]=useState<RoadTable|null>(null);
  const [roadStatus,setRoadStatus]=useState('');
  const [dest,setDest]=useState('last');
  const [departure,setDeparture]=useState('');
  const [priority,setPriority]=useState<RoutePriority>('balanced');
  const [ids,setIds]=useState<string[]>([]);
  const [times,setTimes]=useState<TravelTimes>({});
  const [fixed,setFixed]=useState<Set<string>>(new Set());
  const [options,setOptions]=useState<{name:string;stops:RouteStop[]}[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [cancelVisit,setCancelVisit]=useState('');
  const [cancelNote,setCancelNote]=useState('');
  const [leader,setLeader]=useState('');
  const load=useCallback(async () => {
    if(!supabase) return;
    const {data,error:e}=await supabase.from('workshop_routes').select('*').order('updated_at',{ascending:false}).limit(100);
    if(e) throw e;
    setSaved((data || []) as SavedRoute[]);
  },[]);
  useEffect(() => {if(open) void load().catch(e=>setError(e.message));},[open,load]);
  const allStops=useMemo(() => jobs.flatMap(job => Number.isFinite(job.lat) && Number.isFinite(job.lng)
    ? (job.visits || []).map(visit => ({visit,job,point:{lat:job.lat!,lng:job.lng!}})) : []),[jobs]);
  const selected=ids.map(id => allStops.find(c => c.visit.id===id)).filter((x):x is RouteStop => Boolean(x));
  function customPoint(p:{lat:string;lng:string},name:string) {
    const lat=Number(p.lat),lng=Number(p.lng);
    return p.lat.trim() && p.lng.trim() && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat)<=90 && Math.abs(lng)<=180
      ? {lat,lng,name} : undefined;
  }
  const start=origin==='custom' ? customPoint(customOrigin,'Origen manual') : pins.find(p => p.key===origin);
  const finish=dest==='last' ? null : dest==='custom' ? customPoint(customDest,'Destino manual') || null : pins.find(p => p.key===dest) || null;
  const instant=departure ? new Date(departure+'-05:00').toISOString() : '';
  const evaluation=start ? evaluateRoute(selected,start,finish,times,instant,road) : null;
  const previewKey=JSON.stringify(open && start && selected.length ? [
    {lat:start.lat,lng:start.lng},...selected.map(s=>({...s.point,jobId:s.job.id})),
    ...(finish ? [{lat:finish.lat,lng:finish.lng}] : [])
  ] : []);
  useEffect(()=>{onPreview(JSON.parse(previewKey) as RoutePreviewPoint[]);return ()=>onPreview([]);},[previewKey,onPreview]);

  function reset() {
    setCurrent(null);setName('Nueva ruta');setIds([]);setTimes({});setFixed(new Set());setOptions([]);setRoad(null);setRoadStatus('');setError('');
  }
  function restore(r:SavedRoute) {
    reset();setCurrent(r);setLeader(r.leader_id || '');setName(r.name);setDeparture(visitLocalTime(r.departure_at));setPriority(r.priority);
    const op=pins.find(p=>p.lat===r.origin.lat && p.lng===r.origin.lng);
    const dp=pins.find(p=>p.lat===r.destination?.lat && p.lng===r.destination?.lng);
    if(!op) setCustomOrigin({lat:String(r.origin.lat),lng:String(r.origin.lng)});
    if(r.destination && !dp) setCustomDest({lat:String(r.destination.lat),lng:String(r.destination.lng)});
    setOrigin(op?.key || 'custom');setDest(dp?.key || (r.destination ? 'custom' : 'last'));
    setIds(r.stops.map(s=>s.visit_id));
    const t:TravelTimes={};let prev='origin';
    for(const s of r.stops) {t[legKey(prev,s.visit_id)]=s.travel_minutes;prev=s.visit_id;}
    t[legKey(prev,'destination')]=r.destination?.travel_minutes;
    setTimes(t);setCancelVisit('');setCancelNote('');
  }
  function toggle(id:string) {
    setIds(old => old.includes(id) ? old.filter(x=>x!==id) : [...old,id]);clearRoad();
  }
  function move(i:number,delta:number) {
    const j=i+delta;if(j<0||j>=ids.length || fixed.has(ids[i]) || fixed.has(ids[j])) return;
    const next=[...ids];[next[i],next[j]]=[next[j],next[i]];setIds(next);setOptions([]);
  }
  function suggest() {
    if(!start || (dest!=='last' && !finish) || !departure || !selected.length) {setError('Elige origen, salida y visitas primero.');return;}
    setError('');setOptions(proposeOrders(selected,start,finish,times,instant,fixed,priority,road));
  }
  async function requestRoad() {
    if(!supabase || !start || !selected.length || selected.length>48) {setError('Selecciona entre 1 y 48 visitas y un origen válido.');return;}
    const points=[{key:'origin',lat:start.lat,lng:start.lng},...selected.map(s=>({key:s.visit.id,...s.point})),
      ...(finish ? [{key:'destination',lat:finish.lat,lng:finish.lng}] : [])];
    setBusy(true);setError('');setRoad(null);setRoadStatus('Consultando el motor local…');
    try {
      const {data:id,error:e}=await supabase.rpc('request_workshop_road_matrix',{p_visits:selected.map(s=>s.visit.id),p_points:points});
      if(e)throw e;
      for(let i=0;i<12;i++) {
        await new Promise(resolve=>setTimeout(resolve,2500));
        const r=await supabase.from('workshop_road_requests').select('status,result,error').eq('id',id).single();
        if(r.error)throw r.error;
        if(r.data.status==='failed')throw new Error(r.data.error || 'El motor local no encontró rutas.');
        if(r.data.status==='done') {setRoad(r.data.result as RoadTable);setRoadStatus('Tiempos y distancias por carretera calculados.');setOptions([]);return;}
      }
      setRoadStatus('El motor local aún no respondió. Puedes continuar con distancias aproximadas y tiempos manuales.');
    } catch(e) {setRoadStatus((e as Error).message || 'No se pudo consultar el motor local.');}
    finally {setBusy(false);}
  }
  function clearRoad() {setRoad(null);setRoadStatus('');setOptions([]);}
  function changeEndpoints() {clearRoad();setTimes({});}
  async function routeAction(action:'start'|'cancel_stop'|'complete') {
    if(!supabase || !current)return;
    setBusy(true);setError('');
    try {
      const {error:e}=await supabase.rpc('workshop_route_action',{p_route:current.id,p_expected:current.updated_at,
        p_action:action,p_visit:action==='cancel_stop'?cancelVisit:null,p_note:action==='cancel_stop'?cancelNote:''});
      if(e)throw e;reset();await load();await onChanged();
    } catch(e){setError((e as Error).message || 'No se pudo actualizar la salida.');} finally{setBusy(false);}
  }
  async function saveLeader() {
    if(!supabase || !current)return;
    setBusy(true);setError('');
    try {
      const {error}=await supabase.rpc('set_workshop_route_leader',{p_route:current.id,p_expected:current.updated_at,p_leader:leader || null});
      if(error)throw error;
      const result=await supabase.from('workshop_routes').select('*').eq('id',current.id).single();
      if(result.error)throw result.error;
      setCurrent(result.data as SavedRoute);await load();
    } catch(e){setError((e as Error).message || 'No se pudo asignar la jefatura.');}
    finally{setBusy(false);}
  }
  function recalculateHere() {
    if(!navigator.geolocation || !selected.length) {setError('Ubicación no disponible. Usa un origen manual.');return;}
    setBusy(true);setError('');
    navigator.geolocation.getCurrentPosition(position=>{
      const point={lat:position.coords.latitude,lng:position.coords.longitude};
      const proposal=proposeOrders(selected,point,finish,{},new Date().toISOString(),fixed,priority);
      setOptions(proposal);setRoadStatus('Propuestas aproximadas desde la ubicación puntual. La posición no se guarda. Revisa los tiempos antes de aplicar.');
      setBusy(false);
    },()=>{setBusy(false);setError('No se pudo leer la ubicación. Selecciona un origen manual.');},
    {enableHighAccuracy:true,timeout:12000,maximumAge:0});
  }
  async function save(confirm:boolean) {
    if(!supabase || !start || (dest!=='last' && !finish) || !departure || !selected.length) {setError('Completa origen, salida y visitas.');return;}
    if(selected.length!==ids.length) {setError('Hay visitas que ya no están disponibles. Revisa la ruta.');return;}
    if(confirm && (selected.some(s=>s.visit.status!=='authorized') || !evaluation || evaluation.unknown || evaluation.late || (finish && (times[legKey(ids[ids.length-1],'destination')] ?? roadLeg(road,ids[ids.length-1],'destination')?.minutes) === undefined))) {
      setError('Para confirmar, valida todas las visitas en Taller e indica traslados compatibles con las citas.');return;
    }
    setBusy(true);setError('');
    try {
      const {error:e}=await supabase.rpc('save_workshop_route',{
        p_id:current?.id || null,p_expected:current?.updated_at || null,p_name:name.trim(),
        p_origin:{lat:start.lat,lng:start.lng,name:start.name},
        p_destination:finish ? {lat:finish.lat,lng:finish.lng,name:finish.name,travel_minutes:times[legKey(ids[ids.length-1],'destination')] ?? roadLeg(road,ids[ids.length-1],'destination')?.minutes ?? null} : null,
        p_departure:instant,p_priority:priority,p_confirm:confirm,
        p_stops:(evaluation?.legs || []).map((leg,i)=>({visit_id:ids[i],travel_minutes:leg.minutes ?? null}))
      });
      if(e) throw e;
      reset();await load();await onChanged();
    } catch(e) {setError((e as Error).message || 'No se pudo guardar la ruta.');}
    finally {setBusy(false);}
  }
  return <section className="visit-inner route-planner">
    <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>{open ? 'Cerrar planificador de rutas' : 'Abrir planificador de rutas'}</button>
    {open && <>
      <p>Propone el orden por cercanía y horario. Calcula por carretera con el motor local o registra los minutos de traslado manualmente.</p>
      {error && <p role="alert" className="visit-error">{error}</p>}
      <div className="visit-fields">
        <label>Ruta<input value={name} maxLength={120} onChange={e=>setName(e.target.value)} disabled={Boolean(current && current.status!=='draft')}/></label>
        <label>Prioridad<select value={priority} onChange={e=>{setPriority(e.target.value as RoutePriority);setOptions([]);}}>
          {priorities.map(p=><option key={p.value} value={p.value}>{p.label}</option>)}</select></label>
        <label>Origen<select value={origin} onChange={e=>{setOrigin(e.target.value);changeEndpoints();}}>
          <option value="">Seleccionar sede</option>{pins.map(p=><option key={p.key} value={p.key}>{p.name}</option>)}<option value="custom">Otro punto</option></select></label>
        <label>Destino final<select value={dest} onChange={e=>{setDest(e.target.value);changeEndpoints();}}>
          <option value="last">Última instalación</option>{pins.map(p=><option key={p.key} value={p.key}>{p.name}</option>)}<option value="custom">Otro punto</option></select></label>
        {origin==='custom' && <><label>Latitud de origen<input value={customOrigin.lat} onChange={e=>{setCustomOrigin({...customOrigin,lat:e.target.value});changeEndpoints();}}/></label>
          <label>Longitud de origen<input value={customOrigin.lng} onChange={e=>{setCustomOrigin({...customOrigin,lng:e.target.value});changeEndpoints();}}/></label></>}
        {dest==='custom' && <><label>Latitud de destino<input value={customDest.lat} onChange={e=>{setCustomDest({...customDest,lat:e.target.value});changeEndpoints();}}/></label>
          <label>Longitud de destino<input value={customDest.lng} onChange={e=>{setCustomDest({...customDest,lng:e.target.value});changeEndpoints();}}/></label></>}
        <label>Salida (Ecuador)<input type="datetime-local" value={departure} onChange={e=>setDeparture(e.target.value)}/></label>
      </div>
      {groups.length>0 && <fieldset><legend>Instalaciones cercanas · mismo día</legend>
        {groups.map(g=><button key={g[0].visit.id} onClick={()=>{setIds(g.map(s=>s.visit.id));clearRoad();}}>Agrupar {g.length} · {g[0].job.clientName}</button>)}
      </fieldset>}
      <fieldset><legend>Seleccionar visitas</legend><div className="visit-people">
        {candidates.map(c=><label key={c.visit.id}><input type="checkbox" checked={ids.includes(c.visit.id)} onChange={()=>toggle(c.visit.id)}/>
          {' '}{c.job.clientName} · {c.job.code} · {visitLocalTime(c.visit.arrival_at).replace('T',' ')} · {c.visit.status==='authorized'?'Validada':'Pendiente'}</label>)}
        {!candidates.length && <p>No hay visitas con fecha y ubicación. Planifica primero una visita.</p>}
      </div></fieldset>
      {selected.length>0 && <>
        <ol>{selected.map((s,i)=>{
          const key=legKey(i ? selected[i-1].visit.id : 'origin',s.visit.id);
          return <li key={s.visit.id} className="visit-entry"><b>{s.job.clientName} · {s.job.code}</b>
            <span>{visitLocalTime(s.visit.arrival_at).replace('T',' ')} · {s.visit.estimated_minutes} min de montaje</span>
            <label>Traslado desde anterior (min)<input type="number" min="0" max="10080" value={times[key] ?? evaluation?.legs[i]?.minutes ?? ''} onChange={e=>setTimes({...times,[key]:e.target.value===''?undefined:Number(e.target.value)})}/></label>
            <div className="visit-actions">
              <button disabled={i===0 || fixed.has(s.visit.id)} onClick={()=>move(i,-1)}>Subir</button>
              <button disabled={i===selected.length-1 || fixed.has(s.visit.id)} onClick={()=>move(i,1)}>Bajar</button>
              <label><input type="checkbox" checked={fixed.has(s.visit.id)} onChange={e=>{const f=new Set(fixed);if(e.target.checked)f.add(s.visit.id);else f.delete(s.visit.id);setFixed(f);}}/> Fijar</label>
            </div>
          </li>;
        })}</ol>
        {finish && <label>Último traslado a {finish.name} (min)<input type="number" min="0" value={times[legKey(ids[ids.length-1],'destination')] ?? roadLeg(road,ids[ids.length-1],'destination')?.minutes ?? ''} onChange={e=>setTimes({...times,[legKey(ids[ids.length-1],'destination')]:e.target.value===''?undefined:Number(e.target.value)})}/></label>}
        {evaluation && <p>{(evaluation.distance/1000).toFixed(1)} km {road ? 'según la matriz vial' : 'en línea recta'} · {evaluation.unknown} traslados sin tiempo · {evaluation.late} min de retraso estimado</p>}
        <button disabled={busy} onClick={()=>void requestRoad()}>Calcular por carretera</button>
        {roadStatus && <p role="status">{roadStatus}</p>}
        <button onClick={suggest}>Comparar propuestas</button>
        <button disabled={busy} onClick={recalculateHere}>Recalcular desde mi ubicación</button>
        {options.map((o,i)=><article className="visit-entry" key={i}><b>{o.name}</b>
          <span>{o.stops.map(s=>s.job.clientName).join(' → ')}</span>
          <button onClick={()=>{setIds(o.stops.map(s=>s.visit.id));setOptions([]);}}>Usar este orden</button></article>)}
        <div className="visit-actions"><button disabled={busy || Boolean(current && current.status!=='draft')} onClick={()=>void save(false)}>Guardar borrador</button>
          <button disabled={busy || Boolean(current && current.status!=='draft')} onClick={()=>void save(true)}>Confirmar ruta</button></div>
      </>}
      {current && ['confirmed','active','awaiting'].includes(current.status) && <fieldset>
        <legend>Responsable de la cuadrilla</legend>
        <select value={leader} onChange={e=>setLeader(e.target.value)}><option value="">Sin asignar</option>
          {[...new Set(selected.flatMap(s=>s.visit.assigned_users))].map(id=><option key={id} value={id}>
            {selected.find(s=>s.job.personNames?.[id])?.job.personNames?.[id] || 'Personal · '+id.slice(0,6)}</option>)}
        </select>
        <button disabled={busy} onClick={()=>void saveLeader()}>Guardar responsable</button>
      </fieldset>}
      {current && current.status==='confirmed' && <button disabled={busy} onClick={()=>void routeAction('start')}>Iniciar salida</button>}
      {current && current.status==='active' && <button disabled={busy} onClick={()=>void routeAction('complete')}>Cerrar salida</button>}
      {current && ['confirmed','active'].includes(current.status) && <fieldset><legend>Cancelar una parada</legend>
        <select value={cancelVisit} onChange={e=>setCancelVisit(e.target.value)}><option value="">Seleccionar visita</option>
          {selected.map(s=><option key={s.visit.id} value={s.visit.id}>{s.job.clientName} · {s.job.code}</option>)}</select>
        <input placeholder="Motivo de cancelación" value={cancelNote} maxLength={1000} onChange={e=>setCancelNote(e.target.value)}/>
        <button disabled={busy || !cancelVisit || !cancelNote.trim()} onClick={()=>void routeAction('cancel_stop')}>Cancelar parada y revisar ruta</button>
      </fieldset>}
      <button onClick={reset}>Nueva ruta</button>
      {saved.map(r=><button key={r.id} onClick={()=>restore(r)}>{r.name} · {({confirmed:'Confirmada',draft:'Borrador',active:'En ruta',awaiting:'Esperando instrucciones',completed:'Cerrada'})[r.status]}</button>)}
    </>}
  </section>;
}
