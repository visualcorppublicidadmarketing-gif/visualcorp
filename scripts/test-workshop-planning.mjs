import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir=mkdtempSync(join(tmpdir(),'workshop-planning-'));
writeFileSync(join(dir,'geospatialProximity.ts'),readFileSync('src/lib/geospatialProximity.ts'));
writeFileSync(join(dir,'workshopRoutePlanning.ts'),readFileSync('src/lib/workshopRoutePlanning.ts','utf8')
  .replace("from './geospatialProximity'","from './geospatialProximity.ts'"));
const planning=await import(pathToFileURL(join(dir,'workshopRoutePlanning.ts')).href);
const agenda=await import('../src/lib/workshopAgenda.ts');
rmSync(dir,{recursive:true,force:true});
const stop=(id,lng,arrival='2037-01-01T15:00:00Z')=>({
  visit:{id,arrival_at:arrival,estimated_minutes:30,status:'authorized'},
  job:{id},point:{lat:-2.13,lng}
});
test('agenda distinguishes installation, delivery and pickup',()=>{
  assert.equal(agenda.serviceType(true,'pickup'),'installation');
  assert.equal(agenda.serviceType(false,'pickup'),'pickup');
  assert.equal(agenda.serviceType(false,'delivery'),'delivery');
  assert.equal(agenda.serviceType(false,null),'unknown');
  assert.equal(agenda.weekDays('2037-01-01').length,7);
  assert.equal(agenda.boardColumn(['ready','blocked']),'Bloqueado');
  assert.ok(agenda.validateVisit('window','2037-01-01T10:00','2037-01-01T09:00',''));
});
test('nearby grouping does not chain distant stops or mix days',()=>{
  const groups=planning.nearbyGroups([stop('a',-79.59),stop('b',-79.582),stop('c',-79.574),stop('d',-79.59,'2037-01-02T15:00:00Z')],1000);
  assert.deepEqual(groups.map(g=>g.map(s=>s.visit.id)),[['a','b']]);
});
test('directed road times and fixed stops are respected',()=>{
  const stops=[stop('a',-79.59),stop('b',-79.58),stop('c',-79.57)];
  const road={keys:['origin','a','b','c'],durations:[[0,60,120,180],[90,0,60,120],[120,180,0,60],[180,120,90,0]],
    distances:[[0,100,200,300],[150,0,100,200],[200,300,0,100],[300,200,150,0]]};
  assert.equal(planning.roadLeg(road,'b','a').minutes,3);
  const proposals=planning.proposeOrders(stops,{lat:-2.13,lng:-79.60},null,{},'2037-01-01T14:00:00Z',new Set(['b']),'balanced',road);
  assert.ok(proposals.every(p=>p.stops[1].visit.id==='b'));
  assert.ok(planning.evaluateRoute(stops,{lat:-2.13,lng:-79.60},null,{},'2037-01-01T14:00:00Z').unknown>0);
});
