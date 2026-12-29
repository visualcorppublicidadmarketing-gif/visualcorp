import { calculateHaversineDistance, type GeoCoordinates } from './geospatialProximity';
import type { WorkshopScheduleJob, WorkshopVisit } from '../components/workshop/workshopTypes';

export type RouteStop = { visit: WorkshopVisit; job: WorkshopScheduleJob; point: GeoCoordinates };
export type RoutePriority = 'balanced' | 'more_today' | 'fewer_trips';
export type TravelTimes = Record<string, number | undefined>;
export type RoadTable = {keys:string[];durations:(number|null)[][];distances:(number|null)[][]};
export function roadLeg(table:RoadTable|null,from:string,to:string) {
  if(!table)return null;
  const a=table.keys.indexOf(from),b=table.keys.indexOf(to);
  if(a<0||b<0)return null;
  const seconds=table.durations[a]?.[b], meters=table.distances[a]?.[b];
  return typeof seconds==='number' && typeof meters==='number' ? {minutes:Math.ceil(seconds/60),meters} : null;
}
export const legKey = (from: string, to: string) => from + ':' + to;
export function routeStops(jobs: WorkshopScheduleJob[]): RouteStop[] {
  return jobs.flatMap(job => {
    if (!Number.isFinite(job.lat) || !Number.isFinite(job.lng) || Math.abs(job.lat!)>90 || Math.abs(job.lng!)>180) return [];
    return (job.visits || []).filter(v => ['draft','authorized'].includes(v.status) && v.arrival_at)
      .map(visit => ({visit,job,point:{lat:job.lat!,lng:job.lng!}}));
  });
}
export function nearbyGroups(stops: RouteStop[], radius = 1000) {
  const groups: RouteStop[][] = [];
  const day = (s: RouteStop) => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Guayaquil',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s.visit.arrival_at!));
  for (const stop of [...stops].sort((a,b) => (a.visit.arrival_at || '').localeCompare(b.visit.arrival_at || ''))) {
    const group = groups.find(g => day(g[0]) === day(stop) && g.every(s => calculateHaversineDistance(s.point,stop.point)<=radius));
    if (group) group.push(stop); else groups.push([stop]);
  }
  return groups.filter(g => g.length>1);
}
export function evaluateRoute(stops: RouteStop[], origin: GeoCoordinates, destination: GeoCoordinates | null, times: TravelTimes, departure: string, road:RoadTable|null=null) {
  let point=origin, prev='origin', end=Date.parse(departure), distance=0, late=0, unknown=0;
  const legs = stops.map(stop => {
    const key=legKey(prev,stop.visit.id), leg=roadLeg(road,prev,stop.visit.id), minutes=times[key] ?? leg?.minutes, meters=leg?.meters ?? calculateHaversineDistance(point,stop.point);
    distance+=meters;
    const arrival=Date.parse(stop.visit.arrival_at || '');
    if (minutes === undefined) unknown++;
    else if (Number.isFinite(end)) late+=Math.max(0,Math.ceil((end+minutes*60000-arrival)/60000));
    end=arrival+stop.visit.estimated_minutes*60000;
    point=stop.point; prev=stop.visit.id;
    return {key,meters,minutes};
  });
  if (destination && stops.length) distance+=roadLeg(road,prev,'destination')?.meters ?? calculateHaversineDistance(point,destination);
  return {distance,late,unknown,legs};
}
export function proposeOrders(stops: RouteStop[], origin: GeoCoordinates, destination: GeoCoordinates | null,
  times: TravelTimes, departure: string, fixed: Set<string>, priority: RoutePriority, road:RoadTable|null=null) {
  const fixedAt = new Map(stops.map((s,i) => [s.visit.id,i]).filter(([id]) => fixed.has(id as string)) as Array<[string,number]>);
  const compare = (a: RouteStop[],b: RouteStop[]) => {
    const x=evaluateRoute(a,origin,destination,times,departure,road), y=evaluateRoute(b,origin,destination,times,departure,road);
    const score = (r: ReturnType<typeof evaluateRoute>) => r.late*100000 + r.unknown*(priority==='more_today' ? 10000 : 1000) + r.distance;
    return score(x)-score(y);
  };
  const restore = (order: RouteStop[]) => {
    const free=order.filter(s => !fixedAt.has(s.visit.id)); const result=Array<RouteStop>(order.length);
    for (const s of order) { const index=fixedAt.get(s.visit.id); if(index!==undefined) result[index]=s; }
    for(let i=0;i<result.length;i++) if(!result[i]) result[i]=free.shift()!;
    return result;
  };
  const nearest: RouteStop[]=[]; const remaining=[...stops]; let point=origin;
  while(remaining.length) {
    remaining.sort((a,b) => calculateHaversineDistance(point,a.point)-calculateHaversineDistance(point,b.point));
    const next=remaining.shift()!;nearest.push(next);point=next.point;
  }
  const chronological=[...stops].sort((a,b) => (a.visit.arrival_at || '').localeCompare(b.visit.arrival_at || ''));
  const improve = (initial: RouteStop[]) => {
    let best=restore(initial);
    for(let pass=0;pass<4;pass++) {
      let changed=false;
      for(let i=0;i<best.length;i++) for(let j=i+1;j<best.length;j++) {
        if(fixedAt.has(best[i].visit.id) || fixedAt.has(best[j].visit.id)) continue;
        const next=[...best]; [next[i],next[j]]=[next[j],next[i]];
        if(compare(next,best)<0) {best=next;changed=true;}
      }
      if(!changed) break;
    }
    return best;
  };
  const options=[{name:'Orden actual',stops},{name:'Proximidad y mejoras',stops:improve(nearest)},
    {name:'Horario y mejoras',stops:improve(chronological)}];
  return options.sort((a,b) => compare(a.stops,b.stops));
}
