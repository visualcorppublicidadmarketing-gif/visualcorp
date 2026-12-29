import test from 'node:test'
import assert from 'node:assert/strict'
import { weekDays, serviceType, boardColumn } from '../src/lib/workshopAgenda.ts'
test('Semana lunes a domingo cruza año',()=>assert.deepEqual(weekDays('2027-01-03'),['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']))
test('Tipos de atención y órdenes históricas',()=>{
 assert.deepEqual(['pickup','delivery',undefined].map(mode=>serviceType(false,mode)),['pickup','delivery','unknown'])
 assert.equal(serviceType(true,'delivery'),'installation')
})
test('Un bloqueo de otra área sigue visible',()=>{
 assert.equal(boardColumn(['in_progress','blocked']),'Bloqueado')
 assert.equal(boardColumn(['ready','waiting']),'Pendiente')
 assert.equal(boardColumn([]),'Por revisar')
})
import { validateVisit } from '../src/lib/workshopAgenda.ts'
test('Hora límite y ventana de llegada',()=>{
  assert.ok(validateVisit('window','2026-12-30T10:00','2026-12-30T09:00',''))
  assert.ok(validateVisit('fixed','2026-12-30T10:00','','2026-12-30T09:00'))
  assert.equal(validateVisit('window','2026-12-30T10:00','2026-12-30T12:00','2026-12-30T11:00'),'')
})
