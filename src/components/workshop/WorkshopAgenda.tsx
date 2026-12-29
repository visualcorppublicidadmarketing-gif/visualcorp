import { useState } from 'react';
import { boardColumn, weekDays } from '../../lib/workshopAgenda';
import { parseWorkOrderTitle } from '../../lib/productionJobMediaModel';
import { getWorkshopTodayKey, type WorkshopScheduleJob } from './workshopTypes';
import './workshop-agenda.css';

type Props = {
  jobs: WorkshopScheduleJob[];
  mode: 'week' | 'day' | 'kanban';
  date: string;
  area: string;
  onDate: (date: string) => void;
  onOpen: (id: string) => void;
};

const statuses: Record<string, string> = {
  waiting: 'En espera', ready: 'Listo para iniciar', in_progress: 'En proceso', blocked: 'Bloqueado',
};

export function WorkshopAgenda({ jobs, mode, date, area, onDate, onOpen }: Props) {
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
    if (mode !== 'kanban' && area === 'ALL' && (job.requiresInstallation || job.deliveryDueAt)) {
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
            {dates.map(day => <div key={day} className="wa-slot">
              {day !== '*' && <strong>{day ? new Date(day+'T12:00:00Z').toLocaleDateString('es-EC',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}) : 'Sin fecha'}</strong>}
              {items.filter(item => day === '*' || day === item.date).map(({job,id,detail,date:due}) =>
                <button type="button" key={id} onClick={() => onOpen(job.id)}>
                  <small>{job.code} {day === '*' && (due || 'Sin fecha')}</small>
                  <b>{job.clientName}</b>
                  <span>{parseWorkOrderTitle(job.title).headline}</span>
                  <small>{detail}</small>
                  {mode === 'kanban' && job.requiresInstallation && <small>Instalación · {job.visitLabel || 'Sin fecha'}</small>}
                </button>)}
            </div>)}
          </div>
        </section>;
      })}
    </div>
  </section>;
}
