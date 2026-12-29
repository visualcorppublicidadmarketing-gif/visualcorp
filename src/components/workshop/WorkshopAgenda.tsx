import { useState } from 'react';
import { boardColumn, weekDays } from '../../lib/workshopAgenda';
import { DefaultQueueCard, type ProductionQueueViewItem } from '../../pages/operations/ProductionQueueViews';
import { getWorkshopTodayKey, type WorkshopScheduleJob } from './workshopTypes';
import './workshop-agenda.css';

type Props = {
  jobs: WorkshopScheduleJob[];
  mode: 'week' | 'day' | 'kanban';
  date: string;
  area: string;
  onDate: (date: string) => void;
  onOpen: (id: string) => void;
  onPlan: (job: WorkshopScheduleJob) => void;
  canPlan: boolean;
  onSchedule: (job:WorkshopScheduleJob,step:string,day?:string) => void;
  onMove: (step: string, status: string, target: string) => void;
};

const visitStatuses: Record<string,string> = {draft:'Por validar',authorized:'Salida autorizada',active:'En curso',completed:'Instalada',cancelled:'Cancelada'};
const statuses: Record<string, string> = {
  waiting: 'En espera', ready: 'Listo para iniciar', in_progress: 'En proceso', blocked: 'Bloqueado',
};

export function WorkshopAgenda({ jobs, mode, date, area, onDate, onOpen, onPlan, canPlan, onMove, onSchedule }: Props) {
  const [grouping, setGrouping] = useState<Record<string, string>>({});
  const group = grouping[mode] || (mode === 'week' ? 'area' : 'owner');
  const days = mode === 'week' ? weekDays(date) : [date];
  const rows = jobs.flatMap(job => {
    const tasks = job.tasks || [];
    const scoped = tasks.filter(task => area === 'ALL' || task.areaCode === area);
    if (mode === 'kanban' && area === 'ALL') {
      return [{ job, id: job.id, date: job.scheduledDate, label: boardColumn(tasks.map(t => t.status)),
        detail: tasks.map(t => t.area + ' · ' + statuses[t.status]).join(' / ') || 'Revisar ficha' }];
    }
    if (!tasks.length && (mode === 'kanban' || area !== 'ALL' || (!job.requiresInstallation && !job.deliveryDueAt))) return [{ job, id: job.id, date: job.scheduledDate, label: mode === 'kanban' ? 'Por revisar' : group === 'area' ? job.areaLabel || 'Sin área' : 'Sin asignar', detail: 'Revisar ficha' }];
    const result = scoped.map(t => ({
      job, id: t.id, date: t.date,
      label: mode === 'kanban' ? boardColumn([t.status]) : group === 'area' ? t.area : t.owner,
      detail: [t.title, group === 'area' ? t.owner : t.area, statuses[t.status]].join(' · '),
    }));
    if (mode !== 'kanban' && area === 'ALL' && job.visits?.length) {
      for (const v of job.visits.filter(v => v.status !== 'completed')) {
        const date = v.arrival_at ? new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Guayaquil',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v.arrival_at)) : '';
        const labels = group === 'area' ? ['Entrega e instalación'] : v.assigned_users.length
          ? v.assigned_users.map(id => job.personNames?.[id] || 'Asignado · '+id.slice(0,6)) : ['Sin asignar'];
        labels.forEach((label,i) => result.push({job,id:v.id+':'+i,date,label,
          detail:'Instalación · '+v.quantity+' unidades · '+visitStatuses[v.status]}));
      }
    } else if (mode !== 'kanban' && area === 'ALL' && (job.requiresInstallation || job.deliveryDueAt)) {
      result.push({
        job, id: job.id, date: job.requiresInstallation ? job.installationDay || '' : job.deliveryDay || '',
        label: group === 'area' ? 'Entrega e instalación' : 'Sin asignar',
        detail: job.requiresInstallation ? 'Instalación ' + (job.visitLabel || '') : job.serviceType === 'pickup' ? 'Retiro en local' : 'Entrega prevista',
      });
    }
    return result;
  });
  const inRange = rows.filter(row => mode === 'kanban' || !row.date || days.includes(row.date));
  const labels = mode === 'kanban' ? ['Pendiente','En proceso','Bloqueado','Por revisar'] : [...new Set(inRange.map(row => row.label))].sort();
  const move = (sign: number) => {
    const next = new Date(date + 'T12:00:00Z');
    next.setUTCDate(next.getUTCDate() + sign * days.length);
    if (Number.isFinite(next.getTime())) onDate(next.toISOString().slice(0,10));
  };
  return <section className="work-agenda" aria-label="Agenda de producción">
    {mode !== 'kanban' && <header>
      <button type="button" onClick={() => move(-1)}>Anterior</button>
      <button type="button" onClick={() => onDate(getWorkshopTodayKey())}>Hoy</button>
      <input type="date" aria-label="Fecha de agenda" value={date} onChange={e => onDate(e.target.value || getWorkshopTodayKey())}/>
      <button type="button" onClick={() => move(1)}>Siguiente</button>
      <select aria-label="Agrupar por" value={group} onChange={e => setGrouping({...grouping,[mode]:e.target.value})}>
        <option value="area">Departamento</option><option value="owner">Persona</option>
      </select>
    </header>}
    {!inRange.length && <p>Sin trabajos para esta selección.</p>}
    <div className={mode === 'kanban' ? 'wa-board' : ''}>
      {labels.map(label => {
        const items = inRange.filter(row => row.label === label);
        const dates = mode === 'kanban' ? ['*'] : [...days, ...(items.some(row => !row.date) ? [''] : [])];
        return <section key={label}>
          <h3>{label} · {items.length}</h3>
          <div className={mode === 'week' ? 'wa-week' : ''}>
            {dates.map(day => <div key={day} className="wa-slot"
              onDragOver={mode === 'kanban' ? e => e.preventDefault() : undefined}
              onDrop={mode === 'kanban' ? e => {
                e.preventDefault();
                try {const data = JSON.parse(e.dataTransfer.getData('application/x-workshop-step'));
                  onMove(data.id,data.status,label);
                } catch { /* Ignore external drops. */ }
              } : undefined}
              onDragEnter={mode !== 'kanban' ? e=>e.preventDefault() : undefined}
              onDragOverCapture={mode !== 'kanban' ? e=>e.preventDefault() : undefined}
              onDropCapture={mode !== 'kanban' && day ? e=>{
                e.preventDefault();
                try {const data=JSON.parse(e.dataTransfer.getData('application/x-workshop-step'));
                  const job=jobs.find(j=>j.id===data.jobId);if(job && job.tasks?.some(t=>t.id===data.id)) onSchedule(job,data.id,day);
                } catch { /* Ignore external drops. */ }
              } : undefined}>
              {day !== '*' && <strong>{day ? new Date(day+'T12:00:00Z').toLocaleDateString('es-EC',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}) : 'Sin fecha'}</strong>}
              {items.filter(item => day === '*' || day === item.date).map(({job,id,detail,date:due}) =>
                <div key={id} className="wa-card"
                  draggable={canPlan && (job.tasks || []).some(t => t.id === id || (mode==='kanban' && area==='ALL' && boardColumn([t.status])===label))}
                  onDragStart={e => {
                    const task=job.tasks?.find(t => t.id === id || (mode==='kanban' && area==='ALL' && boardColumn([t.status])===label));
                    if(task) e.dataTransfer.setData('application/x-workshop-step',JSON.stringify({id:task.id,status:task.status,jobId:job.id}));
                  }}>
                <DefaultQueueCard compact kanbanPreview={mode === 'kanban'} areaName={job.areaLabel || 'Taller'} canAct={false}
                  item={{id,title:job.title,code:job.code,customer:job.clientName,dueAt:null,dueKey:due || '',
                    status:job.tasks?.find(t=>t.id===id)?.status || job.status,statusLabel:detail,
                    ownerLabel:job.tasks?.find(t=>t.id===id)?.owner || 'Sin asignar',overdue:false,
                    jobId:job.id,original:job} satisfies ProductionQueueViewItem<WorkshopScheduleJob>}
                  onOpen={()=>onOpen(job.id)} />
                {canPlan && job.tasks?.some(t=>t.id===id) && <button type="button" className="wa-plan" onClick={()=>onSchedule(job,id)}>Mover horario</button>}
                {canPlan && job.requiresInstallation && <button type="button" className="wa-plan" onClick={() => onPlan(job)}>Planificar visita</button>}
                {mode==='kanban' && area==='ALL' && canPlan && job.tasks?.some(t=>boardColumn([t.status])===label) &&
                  <select aria-label="Mover etapa actual" value="" onChange={e=>{
                    const task=job.tasks?.find(t=>boardColumn([t.status])===label);
                    if(task)onMove(task.id,task.status,e.target.value);
                  }}><option value="">Mover etapa actual…</option>{labels.map(l=><option key={l} value={l}>{l}</option>)}<option value="Listo">Listo</option></select>}
                {mode === 'kanban' && job.tasks?.some(t => t.id === id) && <select aria-label="Mover etapa" value="" onChange={e => {
                  const task=job.tasks?.find(t => t.id === id); if(task) onMove(id,task.status,e.target.value);
                }}><option value="">Mover etapa…</option>{labels.map(l => <option key={l} value={l}>{l}</option>)}<option value="Listo">Listo</option></select>}
                </div>)}
            </div>)}
          </div>
        </section>;
      })}
    </div>
  </section>;
}
