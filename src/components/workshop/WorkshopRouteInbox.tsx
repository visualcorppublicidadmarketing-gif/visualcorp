import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import './workshop-visit-editor.css';

type RouteNotice = {id:string;name:string;departure_at:string;updated_at:string;status:string;acknowledged:boolean};
export function WorkshopRouteInbox({refreshKey}:{refreshKey:unknown}) {
  const [routes,setRoutes]=useState<RouteNotice[]>([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState<string|null>(null);
  const load=useCallback(async()=>{
    if(!supabase)return;
    const {data,error}=await supabase.rpc('my_workshop_route_inbox');
    if(error)throw error;
    setRoutes((data || []) as RouteNotice[]);
  },[]);
  useEffect(()=>{void load().catch(()=>setRoutes([]));},[load,refreshKey]);
  async function acknowledge(route:RouteNotice) {
    if(!supabase)return;
    setBusy(route.id);setMessage('');
    try {
      const {error}=await supabase.rpc('ack_workshop_route',{p_route:route.id,p_expected:route.updated_at});
      if(error)throw error;
      await load();setMessage('Recibo de ruta confirmado.');
    } catch(e){setMessage((e as Error).message || 'No se pudo confirmar el recibo.');await load().catch(()=>{});}
    finally{setBusy(null);}
  }
  if(!routes.length && !message)return null;
  return <section className="visit-inner" aria-label="Mis salidas">
    <h3>Mis salidas de instalación</h3>
    {message && <p role="status">{message}</p>}
    {routes.map(route=><div className="visit-entry" key={route.id}>
      <b>{route.name}</b>
      <span>{new Intl.DateTimeFormat('es-EC',{timeZone:'America/Guayaquil',dateStyle:'medium',timeStyle:'short'}).format(new Date(route.departure_at))}
        {' · '}{route.status==='active'?'En ruta':'Confirmada'}</span>
      {route.acknowledged ? <span>Recibida</span> :
        <button disabled={busy===route.id} onClick={()=>void acknowledge(route)}>Confirmar recibo</button>}
    </div>)}
  </section>;
}
