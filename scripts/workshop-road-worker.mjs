import { createClient } from '@supabase/supabase-js';
import { setTimeout as sleep } from 'node:timers/promises';

const url=process.env.SUPABASE_URL;
const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
const engine=new URL(process.env.WORKSHOP_OSRM_URL || 'http://127.0.0.1:5000');
if(!url || !key) throw new Error('Configura SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el equipo local.');
if(!['localhost','127.0.0.1','[::1]'].includes(engine.hostname) || engine.protocol!=='http:')
  throw new Error('El motor de rutas debe estar en la dirección local HTTP.');
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
async function runOne() {
  const {data:request,error}=await db.rpc('claim_workshop_road_request');
  if(error) throw error;
  if(!request)return false;
  let result=null, failure=null;
  try {
    const points=request.points;
    if(!Array.isArray(points) || points.length<2 || points.length>50 ||
      points.some(p=>!Number.isFinite(p.lat)||!Number.isFinite(p.lng)||Math.abs(p.lat)>90||Math.abs(p.lng)>180))
      throw new Error('Coordenadas inválidas.');
    const coordinates=points.map(p=>p.lng+','+p.lat).join(';');
    const endpoint=new URL('/table/v1/driving/'+coordinates,engine);
    endpoint.searchParams.set('annotations','duration,distance');
    const response=await fetch(endpoint,{signal:AbortSignal.timeout(25000)});
    if(!response.ok) throw new Error('El motor local no respondió correctamente.');
    const table=await response.json();
    if(table.code!=='Ok' || !Array.isArray(table.durations) || !Array.isArray(table.distances))
      throw new Error('No hay rutas disponibles para estos puntos.');
    result={keys:points.map(p=>p.key),durations:table.durations,distances:table.distances};
  } catch(e) {failure=String(e.message || e).slice(0,300);}
  const finished=await db.rpc('finish_workshop_road_request',{p_id:request.id,p_attempt:request.attempt,p_result:result,p_error:failure});
  if(finished.error)throw finished.error;
  return true;
}
do {
  try {const processed=await runOne(); if(!processed && !process.argv.includes('--once')) await sleep(2500);}
  catch(e){console.error('No se pudo procesar la solicitud:',e.message || 'Error'); if(process.argv.includes('--once')) process.exitCode=1; else await sleep(5000);}
} while(!process.argv.includes('--once'));
