import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Check, Clock3, Copy, Plus, RotateCcw, Save, ShieldCheck, Trash2, Users } from 'lucide-react';
import { PageHeading } from '../../app/layout';
import { useAuth } from '../../auth/AuthProvider';
import { supabase } from '../../lib/supabaseClient';
import { Calendar, DatePicker, dateFromKey, dateToKey } from '../../components/ui/Calendar';
import { TeamIntelligenceStrip } from '../../components/suite/TeamIntelligenceStrip';
import './team-schedule.css';

type WorkHour = { organization_id: string; weekday: number; is_open: boolean; opens_at: string | null; closes_at: string | null };
type WorkException = { id: string; organization_id: string; work_date: string; user_id: string | null; kind: 'open' | 'closed'; opens_at: string | null; closes_at: string | null; note: string };
type Rotation = { id: string; area_name: string; task_name: string; weekday: number; starts_on: string; starts_at: string; ends_at: string; note: string; active: boolean };
type RotationMember = { rotation_id: string; user_id: string; position: number };
type TeamMember = { user_id: string; display_name: string; profile_names: string | null };
type Staffer = { id: string; full_name: string; status: string };
type StaffShift = { organization_id: string; personnel_id: string; weekday: number; is_working_day: boolean; starts_at: string | null; ends_at: string | null; note: string };
type AuditEntry = { id: number; actor_user_id: string | null; entity: string; entity_id: string; action: string; created_at: string };
type RotationDraft = { id: string | null; area_name: string; task_name: string; weekday: number; starts_on: string; starts_at: string; ends_at: string; note: string; active: boolean; member_ids: string[] };

const weekdays = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const defaultHour = (weekday: number): WorkHour => ({ organization_id: '', weekday, is_open: weekday !== 0, opens_at: weekday === 0 ? null : '08:00', closes_at: weekday === 6 ? '13:00' : weekday === 0 ? null : '18:30' });
const completeHours = (organizationId: string, rows: WorkHour[]) => weekdays.map((_, weekday) => ({ ...defaultHour(weekday), organization_id: organizationId, ...(rows.find((item) => item.weekday === weekday) || {}) }));
const shortDays = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const time = (value: string | null) => value?.slice(0, 5) || '';
const ecuadorToday = () => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};
const emptyRotation = (date: string): RotationDraft => ({ id: null, area_name: '', task_name: 'Limpieza del área', weekday: dateFromKey(date)?.getDay() ?? 1, starts_on: date, starts_at: '08:00', ends_at: '08:30', note: '', active: true, member_ids: [] });
const friendlyDate = (date: string) => dateFromKey(date)?.toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) || date;
const dayDifference = (from: string, to: string) => (Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000;

function assigneeForDate(rotation: Rotation, members: RotationMember[], date: string) {
  const day = dateFromKey(date);
  if (!day || !rotation.active || day.getDay() !== rotation.weekday || date < rotation.starts_on) return null;
  const first = dateToKey(new Date((dateFromKey(rotation.starts_on)?.getTime() || 0) + ((rotation.weekday - (dateFromKey(rotation.starts_on)?.getDay() || 0) + 7) % 7) * 86_400_000));
  const ordered = members.filter((row) => row.rotation_id === rotation.id).sort((a, b) => a.position - b.position);
  if (!ordered.length || date < first) return null;
  return ordered[Math.floor(dayDifference(first, date) / 7) % ordered.length]?.user_id || null;
}

export function TeamSchedulePage() {
  const { organizationId, user, hasPermission } = useAuth();
  const [hours, setHours] = useState<WorkHour[]>([]);
  const [savedHours, setSavedHours] = useState<WorkHour[]>([]);
  const [exceptions, setExceptions] = useState<WorkException[]>([]);
  const [rotations, setRotations] = useState<Rotation[]>([]);
  const [rotationMembers, setRotationMembers] = useState<RotationMember[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [staff, setStaff] = useState<Staffer[]>([]);
  const [staffShifts, setStaffShifts] = useState<StaffShift[]>([]);
  const [selectedPersonnelId, setSelectedPersonnelId] = useState('');
  const [shiftDraft, setShiftDraft] = useState<StaffShift[]>([]);
  const [shiftEditing, setShiftEditing] = useState(false);
  const [shiftDataAvailable, setShiftDataAvailable] = useState(true);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState(ecuadorToday);
  const [exceptionUser, setExceptionUser] = useState('');
  const [exceptionKind, setExceptionKind] = useState<'open' | 'closed'>('open');
  const [exceptionStart, setExceptionStart] = useState('08:00');
  const [exceptionEnd, setExceptionEnd] = useState('18:30');
  const [exceptionNote, setExceptionNote] = useState('');
  const [draft, setDraft] = useState<RotationDraft>(() => emptyRotation(ecuadorToday()));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const canManage = hasPermission('team_schedule', 'edit');
  const canViewPersonnel = hasPermission('personnel', 'view') || hasPermission('personnel', 'edit');
  const canEditPersonnel = hasPermission('personnel', 'edit');

  const load = useCallback(async () => {
    if (!supabase || !organizationId) { setError('No se pudo conectar con la organización.'); setLoading(false); return; }
    setLoading(true); setError('');
    const staffPromise = canViewPersonnel
      ? supabase.from('personnel_records').select('id,full_name,status').eq('organization_id', organizationId).eq('status', 'active').order('full_name')
      : Promise.resolve({ data: [] as Staffer[], error: null });
    const shiftsPromise = canViewPersonnel
      ? supabase.from('personnel_shift_patterns').select('organization_id,personnel_id,weekday,is_working_day,starts_at,ends_at,note').eq('organization_id', organizationId).order('weekday')
      : Promise.resolve({ data: [] as StaffShift[], error: null });
    const [h, e, r, rm, m, a, staffResult, shiftsResult] = await Promise.all([
      supabase.from('team_work_hours').select('*').eq('organization_id', organizationId).order('weekday'),
      supabase.from('team_work_exceptions').select('*').eq('organization_id', organizationId).order('work_date'),
      supabase.from('team_area_rotations').select('*').eq('organization_id', organizationId).order('weekday'),
      supabase.from('team_area_rotation_members').select('*').eq('organization_id', organizationId).order('position'),
      supabase.rpc('list_team_schedule_members'),
      supabase.from('team_schedule_audit').select('id,actor_user_id,entity,entity_id,action,created_at').eq('organization_id', organizationId).order('created_at', { ascending: false }).limit(30),
      staffPromise,
      shiftsPromise,
    ]);
    const failure = [h.error, e.error, r.error, rm.error, m.error, a.error].find(Boolean);
    if (failure) setError(`No se pudieron cargar los horarios: ${failure.message}`);
    else {
      const complete = completeHours(organizationId, h.data || []);
      setHours(complete);
      setSavedHours(complete);
      setExceptions(e.data || []); setRotations(r.data || []); setRotationMembers(rm.data || []); setMembers(m.data || []); setAuditEntries(a.data || []);
    }
    const staffRows = (staffResult.data || []) as Staffer[];
    setShiftDataAvailable(!staffResult.error && !shiftsResult.error);
    setStaff(staffRows);
    setStaffShifts((shiftsResult.data || []) as StaffShift[]);
    setSelectedPersonnelId((current) => staffRows.some((row) => row.id === current) ? current : staffRows[0]?.id || '');
    setLoading(false);
  }, [organizationId, canViewPersonnel]);
  useEffect(() => { void load(); }, [load]);

  const selectedException = exceptions.find((row) => row.work_date === selectedDate && (row.user_id || '') === exceptionUser);
  useEffect(() => {
    setExceptionKind(selectedException?.kind || 'open');
    setExceptionStart(time(selectedException?.opens_at || null) || '08:00');
    setExceptionEnd(time(selectedException?.closes_at || null) || '18:30');
    setExceptionNote(selectedException?.note || '');
  }, [selectedException?.id, selectedDate, exceptionUser]);
  const memberName = (id: string | null) => id ? members.find((member) => member.user_id === id)?.display_name || 'Integrante no disponible' : 'Todo el equipo';
  const selectedDuties = rotations.map((rotation) => ({ rotation, assignee: assigneeForDate(rotation, rotationMembers, selectedDate) })).filter((item) => item.assignee);
  const metadata = useCallback((date: Date) => {
    const key = dateToKey(date);
    const count = exceptions.filter((row) => row.work_date === key).length + rotations.filter((row) => assigneeForDate(row, rotationMembers, key)).length;
    return count ? { badge: String(count), description: `${count} horario${count === 1 ? '' : 's'} o turno${count === 1 ? '' : 's'}` } : undefined;
  }, [exceptions, rotations, rotationMembers]);
  const activeRotations = useMemo(() => rotations.filter((row) => row.active).length, [rotations]);
  const activeShiftPeople = useMemo(() => new Set(staffShifts.map((row) => row.personnel_id)).size, [staffShifts]);
  const hoursSummary = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const row of hours) {
      if (!row.is_open || !row.opens_at || !row.closes_at) continue;
      const key = `${time(row.opens_at)}–${time(row.closes_at)}`;
      groups.set(key, [...(groups.get(key) || []), shortDays[row.weekday]]);
    }
    return [...groups.entries()].map(([interval, days]) => `${days.join(', ')} ${interval}`).join(' · ') || 'Sin días de apertura';
  }, [hours]);
  const hoursDirty = useMemo(() => weekdays.some((_, weekday) => {
    const current = hours.find((row) => row.weekday === weekday) || defaultHour(weekday);
    const saved = savedHours.find((row) => row.weekday === weekday) || defaultHour(weekday);
    return current.is_open !== saved.is_open || time(current.opens_at) !== time(saved.opens_at) || time(current.closes_at) !== time(saved.closes_at);
  }), [hours, savedHours]);
  const selectedStaffShifts = useMemo(() => staffShifts.filter((row) => row.personnel_id === selectedPersonnelId), [staffShifts, selectedPersonnelId]);
  const auditLabel = (entry: AuditEntry) => {
    const entity = entry.entity === 'team_work_hours' ? `Horario de ${weekdays[Number(entry.entity_id)] || 'la semana'}` : entry.entity === 'team_work_exceptions' ? 'Excepción de calendario' : 'Turno de área';
    const action = entry.action === 'insert' ? 'creado' : entry.action === 'delete' ? 'eliminado' : 'actualizado';
    return `${entity} ${action}`;
  };
  const auditTime = (value: string) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Guayaquil' }).format(new Date(value));

  const updateHour = (weekday: number, values: Partial<WorkHour>) => {
    setHours((current) => current.map((row) => row.weekday === weekday ? { ...row, ...values } : row));
  };

  const applyMondayToWeekdays = () => {
    const monday = hours.find((row) => row.weekday === 1);
    if (!monday) return;
    setHours((current) => current.map((row) => row.weekday >= 1 && row.weekday <= 5
      ? { ...row, is_open: monday.is_open, opens_at: monday.is_open ? monday.opens_at : null, closes_at: monday.is_open ? monday.closes_at : null }
      : row));
  };

  const saveHours = async () => {
    if (!supabase || !organizationId || !user || !canManage) return;
    if (hours.some((row) => row.is_open && (!row.opens_at || !row.closes_at || row.opens_at >= row.closes_at))) { setError('Revisa los días abiertos: la hora de apertura debe ser anterior al cierre.'); return; }
    setBusy(true); setError(''); setNotice('');
    const nextRows = completeHours(organizationId, hours).map((row) => ({
      organization_id: organizationId,
      weekday: row.weekday,
      is_open: row.is_open,
      opens_at: row.is_open ? row.opens_at : null,
      closes_at: row.is_open ? row.closes_at : null,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    }));
    const { error: failure } = await supabase.from('team_work_hours').upsert(nextRows, { onConflict: 'organization_id,weekday' });
    if (failure) setError(`No se guardó el horario. Los cambios siguen en pantalla: ${failure.message}`);
    else { setHours(nextRows); setSavedHours(nextRows); setNotice('Horario del local guardado. El acceso digital es independiente.'); await load(); }
    setBusy(false);
  };

  const beginShiftEdit = () => {
    if (!organizationId || !selectedPersonnelId) return;
    const rowsByDay = new Map(selectedStaffShifts.map((row) => [row.weekday, row]));
    const startRows = weekdays.map((_, weekday) => {
      const existing = rowsByDay.get(weekday);
      const localHour = savedHours.find((row) => row.weekday === weekday) || defaultHour(weekday);
      return existing || {
        organization_id: organizationId,
        personnel_id: selectedPersonnelId,
        weekday,
        is_working_day: localHour.is_open,
        starts_at: localHour.is_open ? localHour.opens_at : null,
        ends_at: localHour.is_open ? localHour.closes_at : null,
        note: '',
      };
    });
    setShiftDraft(startRows);
    setShiftEditing(true);
  };

  const updateShift = (weekday: number, values: Partial<StaffShift>) => {
    setShiftDraft((current) => current.map((row) => row.weekday === weekday ? { ...row, ...values } : row));
  };

  const copyShiftMonday = () => {
    const monday = shiftDraft.find((row) => row.weekday === 1);
    if (!monday) return;
    setShiftDraft((current) => current.map((row) => row.weekday >= 1 && row.weekday <= 5
      ? { ...row, is_working_day: monday.is_working_day, starts_at: monday.is_working_day ? monday.starts_at : null, ends_at: monday.is_working_day ? monday.ends_at : null }
      : row));
  };

  const applyBusinessHoursToShift = () => {
    if (!organizationId || !selectedPersonnelId) return;
    setShiftDraft(weekdays.map((_, weekday) => {
      const base = savedHours.find((row) => row.weekday === weekday) || defaultHour(weekday);
      return { organization_id: organizationId, personnel_id: selectedPersonnelId, weekday, is_working_day: base.is_open, starts_at: base.is_open ? base.opens_at : null, ends_at: base.is_open ? base.closes_at : null, note: '' };
    }));
  };

  const savePersonnelShifts = async () => {
    if (!supabase || !organizationId || !user || !selectedPersonnelId || !canEditPersonnel) return;
    if (shiftDraft.length !== 7 || shiftDraft.some((row) => row.is_working_day && (!row.starts_at || !row.ends_at || row.starts_at >= row.ends_at))) {
      setError('Revisa los turnos: cada día activo necesita una hora de inicio anterior al fin.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    const payload = shiftDraft.map((row) => ({
      organization_id: organizationId,
      personnel_id: selectedPersonnelId,
      weekday: row.weekday,
      is_working_day: row.is_working_day,
      starts_at: row.is_working_day ? row.starts_at : null,
      ends_at: row.is_working_day ? row.ends_at : null,
      note: row.note.trim(),
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    }));
    const { error: failure } = await supabase.from('personnel_shift_patterns').upsert(payload, { onConflict: 'organization_id,personnel_id,weekday' });
    if (failure) setError(`No se guardaron los turnos de ${staff.find((row) => row.id === selectedPersonnelId)?.full_name || 'esta persona'}: ${failure.message}`);
    else {
      setStaffShifts((current) => [...current.filter((row) => row.personnel_id !== selectedPersonnelId), ...shiftDraft]);
      setShiftEditing(false);
      setNotice(`Semana de ${staff.find((row) => row.id === selectedPersonnelId)?.full_name || 'personal'} guardada.`);
      await load();
    }
    setBusy(false);
  };
  const saveException = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !organizationId || !user || !canManage) return;
    if (exceptionKind === 'open' && (!exceptionStart || !exceptionEnd || exceptionStart >= exceptionEnd)) { setError('La apertura especial debe terminar después de empezar.'); return; }
    setBusy(true); setError(''); setNotice('');
    const { error: failure } = await supabase.from('team_work_exceptions').upsert({ id: selectedException?.id || crypto.randomUUID(), organization_id: organizationId, work_date: selectedDate, user_id: exceptionUser || null, kind: exceptionKind, opens_at: exceptionKind === 'open' ? exceptionStart : null, closes_at: exceptionKind === 'open' ? exceptionEnd : null, note: exceptionNote.trim(), updated_by: user.id, updated_at: new Date().toISOString() }, { onConflict: 'id' });
    if (failure) setError(failure.message); else { setNotice('Excepción guardada para la fecha seleccionada.'); await load(); }
    setBusy(false);
  };
  const removeException = async () => {
    if (!supabase || !selectedException || !canManage) return;
    setBusy(true); setError(''); setNotice('');
    const { error: failure } = await supabase.from('team_work_exceptions').delete().eq('id', selectedException.id).eq('organization_id', organizationId);
    if (failure) setError(failure.message); else { setNotice('Excepción eliminada.'); await load(); }
    setBusy(false);
  };
  const saveRotation = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !canManage) return;
    if (!draft.member_ids.length) { setError('Selecciona al menos una persona para el turno.'); return; }
    setBusy(true); setError(''); setNotice('');
    const { error: failure } = await supabase.rpc('save_team_area_rotation', { p_id: draft.id, p_area_name: draft.area_name.trim(), p_task_name: draft.task_name.trim(), p_weekday: draft.weekday, p_starts_on: draft.starts_on, p_starts_at: draft.starts_at, p_ends_at: draft.ends_at, p_member_ids: draft.member_ids, p_note: draft.note.trim(), p_active: draft.active });
    if (failure) setError(failure.message); else { setNotice('Turno de área guardado. La rotación avanza cada semana.'); setDraft(emptyRotation(selectedDate)); await load(); }
    setBusy(false);
  };
  const editRotation = (rotation: Rotation) => {
    setDraft({ ...rotation, member_ids: rotationMembers.filter((row) => row.rotation_id === rotation.id).sort((a, b) => a.position - b.position).map((row) => row.user_id) });
    document.getElementById('team-rotation-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return <div className="team-schedule">
    <PageHeading
      eyebrow="ADMINISTRACIÓN · EQUIPO"
      title="Horarios y turnos"
      description="Configura el horario del negocio, los turnos individuales y las rotaciones por área. El horario orienta la operación; los permisos digitales siguen disponibles."
      action={
        <div className="team-schedule-header-actions">
          <span className="team-schedule-zone"><Clock3 size={15} aria-hidden="true" /> Ecuador · UTC−5</span>
          <Link className="button button-outline" to="/operaciones/personal"><Users size={15} aria-hidden="true" /> Personal</Link>
          <Link className="button button-outline" to="/operaciones/equipo/usuarios"><ShieldCheck size={15} aria-hidden="true" /> Usuarios y permisos</Link>
        </div>
      }
    />
    <div className="team-schedule-stats">
      <article><Clock3 size={19}/><span><b>Horario del negocio</b><small>{hoursSummary}</small></span></article>
      <article><Users size={19}/><span><b>Turno personal asignado</b><small>{activeShiftPeople} de {staff.length} personas activas</small></span></article>
      <article><CalendarClock size={19}/><span><b>{exceptions.length} excepciones</b><small>Fechas con horario especial o cierre</small></span></article>
      <article><RotateCcw size={19}/><span><b>{activeRotations} turnos de área</b><small>Tareas que rotan entre personas</small></span></article>
    </div>
    <TeamIntelligenceStrip />    {notice && <p className="team-schedule-notice" role="status"><Check size={16}/>{notice}</p>}
    {error && <p className="team-schedule-error" role="alert">{error} <button type="button" onClick={() => void load()}>Reintentar</button></p>}
    {loading ? <p role="status">Cargando horarios…</p> : <>
      <section className="team-schedule-panel" aria-labelledby="team-hours-title">
        <div className="team-schedule-section-title"><div><span>01 · NEGOCIO</span><h2 id="team-hours-title">Horario de apertura</h2><p>Horario general del local. No bloquea sesiones ni cambia permisos; los turnos individuales se configuran debajo.</p></div><Clock3 size={24}/></div>
        <div className="team-schedule-actions team-hours-actions">
          <button className="button button-outline" type="button" disabled={busy || !canManage} onClick={applyMondayToWeekdays}><Copy size={14}/> Aplicar lunes a viernes</button>
          <button className="button button-dark" type="button" disabled={busy || !canManage || !hoursDirty} onClick={() => void saveHours()}><Save size={14}/> {busy ? 'Guardando…' : 'Guardar semana'}</button>
        </div>
        {hoursDirty && <p className="team-schedule-draft-note" role="status">Hay cambios sin guardar. Se guardarán los siete días en una sola operación.</p>}
        <div className="team-hours-grid">{weekdays.map((label, weekday) => {
          const row = hours.find((item) => item.weekday === weekday) || defaultHour(weekday);
          const defaults = defaultHour(weekday);
          return <div className="team-hour-row" key={weekday}><strong>{label}</strong><label className="team-hour-toggle"><input type="checkbox" checked={row.is_open} disabled={busy || !canManage} onChange={(event) => updateHour(weekday, { organization_id: organizationId || '', is_open: event.target.checked, opens_at: event.target.checked ? row.opens_at || defaults.opens_at : null, closes_at: event.target.checked ? row.closes_at || defaults.closes_at : null })}/><span>{row.is_open ? 'Abierto' : 'Cerrado'}</span></label><div className="team-hour-times"><input aria-label={`Apertura ${label}`} type="time" value={time(row.opens_at)} disabled={!row.is_open || busy || !canManage} onChange={(event) => updateHour(weekday, { opens_at: event.target.value })}/><span>–</span><input aria-label={`Cierre ${label}`} type="time" value={time(row.closes_at)} disabled={!row.is_open || busy || !canManage} onChange={(event) => updateHour(weekday, { closes_at: event.target.value })}/></div></div>;
        })}</div>
      </section>
      {canViewPersonnel && <section className="team-schedule-panel" aria-labelledby="team-person-shifts-title">
        <div className="team-schedule-section-title"><div><span>02 · PERSONAL</span><h2 id="team-person-shifts-title">Semana de cada persona</h2><p>Asigna días de trabajo y horas habituales por colaborador. Las fechas especiales siguen teniendo prioridad.</p></div><Users size={24}/></div>
        {!shiftDataAvailable ? <p className="team-schedule-empty">La agenda personal estará disponible cuando se aplique la migración de turnos.</p>
          : staff.length === 0 ? <p className="team-schedule-empty">No hay fichas activas visibles para configurar.</p>
          : <>
            <div className="person-shift-toolbar">
              <label>Colaborador<select value={selectedPersonnelId} onChange={(event) => { setSelectedPersonnelId(event.target.value); setShiftEditing(false); }}>
                {staff.map((person) => <option key={person.id} value={person.id}>{person.full_name}</option>)}
              </select></label>
              <span className={`vc-semiotic-badge ${selectedStaffShifts.length ? 'is-positive is-pill' : 'is-neutral is-dashed is-pill'}`}>
                {selectedStaffShifts.length ? 'Horario personal configurado' : 'Sin horario personal'}
              </span>
            </div>
            {!shiftEditing ? <div className="person-shift-summary">
              <p>{selectedStaffShifts.length
                ? selectedStaffShifts.filter((row) => row.is_working_day).sort((a, b) => a.weekday - b.weekday).map((row) => `${shortDays[row.weekday]} ${time(row.starts_at)}–${time(row.ends_at)}`).join(' · ') || 'Descanso toda la semana'
                : 'Todavía no hay un turno semanal asignado a esta ficha.'}</p>
              {canEditPersonnel && <button className="button button-outline" type="button" disabled={busy} onClick={beginShiftEdit}><Clock3 size={14}/>{selectedStaffShifts.length ? 'Editar semana' : 'Asignar semana'}</button>}
            </div> : <>
              <div className="team-schedule-actions person-shift-actions">
                <button className="button button-outline" type="button" disabled={busy} onClick={applyBusinessHoursToShift}><Copy size={14}/> Usar horario del negocio</button>
                <button className="button button-outline" type="button" disabled={busy} onClick={copyShiftMonday}><Copy size={14}/> Copiar lunes a viernes</button>
              </div>
              <div className="person-shift-grid">{shiftDraft.map((row) => <article className="person-shift-day" key={row.weekday}>
                <label className="person-shift-day-toggle"><input type="checkbox" checked={row.is_working_day} disabled={busy || !canEditPersonnel} onChange={(event) => updateShift(row.weekday, { is_working_day: event.target.checked, starts_at: event.target.checked ? row.starts_at || '08:00' : null, ends_at: event.target.checked ? row.ends_at || '17:00' : null })}/><span><b>{weekdays[row.weekday]}</b><small>{row.is_working_day ? 'Jornada laboral' : 'Descanso'}</small></span></label>
                {row.is_working_day && <div className="person-shift-times"><label>Desde<input type="time" aria-label={`${weekdays[row.weekday]}: desde`} value={time(row.starts_at)} disabled={busy || !canEditPersonnel} onChange={(event) => updateShift(row.weekday, { starts_at: event.target.value })}/></label><label>Hasta<input type="time" aria-label={`${weekdays[row.weekday]}: hasta`} value={time(row.ends_at)} disabled={busy || !canEditPersonnel} onChange={(event) => updateShift(row.weekday, { ends_at: event.target.value })}/></label></div>}
              </article>)}</div>
              <div className="team-schedule-actions person-shift-actions"><button className="button button-outline" type="button" disabled={busy} onClick={() => setShiftEditing(false)}>Cancelar</button><button className="button button-dark" type="button" disabled={busy || !canEditPersonnel} onClick={() => void savePersonnelShifts()}><Save size={14}/>{busy ? 'Guardando…' : 'Guardar semana'}</button></div>
            </>}
          </>}
      </section>}
      <div className="team-schedule-columns"><section className="team-schedule-panel" aria-labelledby="team-calendar-title"><div className="team-schedule-section-title"><div><span>03 · CALENDARIO</span><h2 id="team-calendar-title">Fechas especiales</h2><p>Amplía el horario, abre un domingo o cierra un día para todo el equipo o para una cuenta vinculada. No cambia permisos de acceso.</p></div></div><Calendar value={selectedDate} onChange={setSelectedDate} label="Calendario de horarios del equipo" getDateMetadata={metadata} cellSize="comfortable"/><h3>{friendlyDate(selectedDate)}</h3><div className="team-day-list">{exceptions.filter((row) => row.work_date === selectedDate).map((row) => <button type="button" className={`team-day-chip${exceptionUser === (row.user_id || '') ? ' active' : ''}`} key={row.id} onClick={() => setExceptionUser(row.user_id || '')}><b>{row.kind === 'closed' ? 'Cerrado' : `${time(row.opens_at)}–${time(row.closes_at)}`}</b><span>{memberName(row.user_id)}</span></button>)}{selectedDuties.map(({ rotation, assignee }) => <div className="team-day-duty" key={rotation.id}><b>{rotation.task_name} · {rotation.area_name}</b><small>{time(rotation.starts_at)}–{time(rotation.ends_at)} · {memberName(assignee)}</small></div>)}{!exceptions.some((row) => row.work_date === selectedDate) && !selectedDuties.length && <p>Sin cambios ni turnos para esta fecha.</p>}</div></section>
      <section className="team-schedule-panel" aria-labelledby="team-exception-title"><div className="team-schedule-section-title"><div><span>04 · EXCEPCIÓN</span><h2 id="team-exception-title">Editar {friendlyDate(selectedDate)}</h2><p>La excepción por persona o equipo tiene prioridad para esa fecha. Solo afecta la planificación laboral.</p></div></div><form className="team-schedule-form" inert={!canManage} onSubmit={(event) => void saveException(event)}><label>Aplicar a<select value={exceptionUser} onChange={(event) => setExceptionUser(event.target.value)}><option value="">Todo el equipo</option>{members.map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name}</option>)}</select></label><div className="team-schedule-form-split"><label>Tipo<select value={exceptionKind} onChange={(event) => setExceptionKind(event.target.value as 'open' | 'closed')}><option value="open">Horario especial</option><option value="closed">Descanso / cierre de jornada</option></select></label><label>Fecha<DatePicker value={selectedDate} onChange={setSelectedDate} label="Fecha de excepción"/></label></div>{exceptionKind === 'open' && <div className="team-schedule-form-split"><label>Desde<input required type="time" value={exceptionStart} onChange={(event) => setExceptionStart(event.target.value)}/></label><label>Hasta<input required type="time" value={exceptionEnd} onChange={(event) => setExceptionEnd(event.target.value)}/></label></div>}<label>Motivo o nota<textarea rows={3} maxLength={300} value={exceptionNote} onChange={(event) => setExceptionNote(event.target.value)} placeholder="Ej. Producción extendida por entrega"/></label><div className="team-schedule-actions"><button className="button button-dark" type="submit" disabled={busy || !canManage}><Save size={15}/> {selectedException ? 'Actualizar excepción' : 'Guardar excepción'}</button>{selectedException && <button className="button button-outline" type="button" disabled={busy || !canManage} onClick={() => void removeException()}><Trash2 size={15}/> Eliminar</button>}</div></form></section></div>
      <section className="team-schedule-panel" id="team-rotation-editor" aria-labelledby="team-rotations-title"><div className="team-schedule-section-title"><div><span>05 · ÁREAS</span><h2 id="team-rotations-title">Turnos de limpieza y tareas</h2><p>Selecciona las personas en el orden del turno. La primera comienza en la fecha de inicio y la siguiente toma el mismo día de la semana siguiente.</p></div><button className="button button-outline" type="button" disabled={!canManage} onClick={() => setDraft(emptyRotation(selectedDate))}><Plus size={15}/> Nuevo turno</button></div><div className="team-schedule-columns"><form className="team-schedule-form" inert={!canManage} onSubmit={(event) => void saveRotation(event)}><div className="team-schedule-form-split"><label>Área<input disabled={!canManage} required minLength={2} maxLength={100} value={draft.area_name} onChange={(event) => setDraft({ ...draft, area_name: event.target.value })} placeholder="Oficinas o taller"/></label><label>Tarea<input disabled={!canManage} required minLength={3} maxLength={120} value={draft.task_name} onChange={(event) => setDraft({ ...draft, task_name: event.target.value })}/></label></div><div className="team-schedule-form-split"><label>Día de la semana<select disabled={!canManage} value={draft.weekday} onChange={(event) => setDraft({ ...draft, weekday: Number(event.target.value) })}>{weekdays.map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label><label>Comienza el<DatePicker value={draft.starts_on} onChange={(value) => setDraft({ ...draft, starts_on: value })} label="Inicio de la rotación"/></label></div><div className="team-schedule-form-split"><label>Desde<input disabled={!canManage} required type="time" value={draft.starts_at} onChange={(event) => setDraft({ ...draft, starts_at: event.target.value })}/></label><label>Hasta<input disabled={!canManage} required type="time" value={draft.ends_at} onChange={(event) => setDraft({ ...draft, ends_at: event.target.value })}/></label></div><label>Personas del turno <small>Haz clic en el orden de rotación.</small><div className="team-schedule-member-grid">{members.map((member) => { const position = draft.member_ids.indexOf(member.user_id); return <button className={position >= 0 ? 'selected' : ''} disabled={!canManage} type="button" key={member.user_id} onClick={() => setDraft((current) => ({ ...current, member_ids: position >= 0 ? current.member_ids.filter((id) => id !== member.user_id) : [...current.member_ids, member.user_id] }))}><span>{position >= 0 ? position + 1 : '+'}</span>{member.display_name}</button>; })}</div></label><label>Nota<textarea disabled={!canManage} rows={2} maxLength={500} value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} placeholder="Indicaciones para el área"/></label><label className="team-schedule-checkbox"><input disabled={!canManage} type="checkbox" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })}/> Turno activo</label><button className="button button-dark" type="submit" disabled={busy || !canManage || !members.length}><Save size={15}/> {draft.id ? 'Guardar cambios' : 'Crear turno'}</button></form><div className="team-rotations-list">{rotations.length ? rotations.map((rotation) => <button type="button" className={`team-rotation-card${draft.id === rotation.id ? ' selected' : ''}`} key={rotation.id} onClick={() => editRotation(rotation)}><span><b>{rotation.task_name}</b><small>{rotation.area_name} · {weekdays[rotation.weekday]} {time(rotation.starts_at)}–{time(rotation.ends_at)}</small></span><span>{rotation.active ? 'Activo' : 'Pausado'}<RotateCcw size={15}/></span><small>{rotationMembers.filter((row) => row.rotation_id === rotation.id).sort((a, b) => a.position - b.position).map((row) => memberName(row.user_id)).join(' → ')}</small></button>) : <p className="team-schedule-empty">Aún no hay turnos de área. Crea el primero para organizar la rotación.</p>}</div></div></section>
      <section className="team-schedule-panel" aria-labelledby="team-audit-title"><div className="team-schedule-section-title"><div><span>06 · HISTORIAL</span><h2 id="team-audit-title">Cambios recientes</h2><p>Registro de modificaciones a horarios, excepciones y turnos de área.</p></div></div>{auditEntries.length ? <ol className="team-schedule-audit">{auditEntries.map((entry) => <li key={entry.id}><span><b>{auditLabel(entry)}</b><small>{memberName(entry.actor_user_id)} · {auditTime(entry.created_at)}</small></span></li>)}</ol> : <p className="team-schedule-empty">Todavía no hay cambios registrados.</p>}</section>
    </>}
  </div>;
}
