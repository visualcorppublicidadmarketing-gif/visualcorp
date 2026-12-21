import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, CalendarDays, CheckCircle2, RefreshCw, Target, TrendingUp } from 'lucide-react';
import NumberFlow from '@number-flow/react';
import { motion, useReducedMotion } from 'motion/react';
import { WeeklyGoalAssignmentDialog } from './WeeklyGoalAssignmentDialog';
import { canManageCashControl } from '../../lib/adminCashSalesControl';
import { useAuth } from '../../auth/AuthProvider';
import { FinancialReportButton } from '../../components/FinancialReportDocument';
import { addDays, businessDate, dateLabel, mondayOf } from './weeklyFinanceSummaryModel';
import { aggregateWeeklyGoals, type GoalAdvisor } from './weeklyAdvisorGoalsModel';
import { useWeeklyAdvisorGoals } from './useWeeklyAdvisorGoals';
import './weekly-advisor-goals.css';

const money = (value: number | null) => value == null ? '—' : new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(value);
const percent = (value: number | null) => value == null ? '—' : new Intl.NumberFormat('es-EC', { maximumFractionDigits: 2 }).format(value) + '%';

function GoalValue({ value, kind = 'money' }: { value: number | null; kind?: 'money' | 'percent' | 'count' }) {
  const reduceMotion = useReducedMotion();
  if (value === null) return <>—</>;
  const label = kind === 'money' ? money(value) : kind === 'percent' ? percent(value) : String(value);
  if (reduceMotion) return <>{label}</>;
  return <NumberFlow value={kind === 'percent' ? value / 100 : value} locales="es-EC"
    format={kind === 'money' ? { style: 'currency', currency: 'USD' } : kind === 'percent' ? { style: 'percent', maximumFractionDigits: 2 } : { maximumFractionDigits: 0 }}
    aria-label={label} aria-live="off" />;
}

export function WeeklyAdvisorGoals({ weekStart: selectedWeek, refreshKey, setupAnchor }: {
  weekStart?: string;
  refreshKey?: number;
  setupAnchor?: string;
}) {
  const reduceMotion = useReducedMotion();
  const { organizationId, user, roles, profiles, hasPermission } = useAuth();
  const isAdvisor = roles.includes('advisor') || profiles.some(profile => profile.key === 'asesoras');
  const privileged = roles.some(role => ['owner', 'admin', 'manager'].includes(role));
  const directoryAllowed = hasPermission('team', 'view');
  const teamScope = (privileged || !isAdvisor) && (directoryAllowed || hasPermission('finance', 'view')) && !(!privileged && isAdvisor);
  const canConfigure = teamScope && canManageCashControl(roles, hasPermission);
  const [configureWeek, setConfigureWeek] = useState<string | null>(null);
  const [currentWeek, setCurrentWeek] = useState(() => mondayOf(businessDate()));
  useEffect(() => {
    if (selectedWeek) return;
    const sync = () => setCurrentWeek(mondayOf(businessDate()));
    const timer = window.setInterval(sync, 30_000);
    document.addEventListener('visibilitychange', sync);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', sync); };
  }, [selectedWeek]);
  const weekStart = selectedWeek || currentWeek;
  const weekEnd = addDays(weekStart, 6);
  const { snapshot, loading, error, directoryError, connection, refresh } = useWeeklyAdvisorGoals({
    organizationId, userId: user?.id, weekStart, teamScope, directoryAllowed,
  });
  const lastRefresh = useRef(refreshKey);
  useEffect(() => {
    if (lastRefresh.current !== refreshKey) { lastRefresh.current = refreshKey; refresh(); }
  }, [refresh, refreshKey]);
  const cards = useMemo(() => {
    if (!snapshot) return [];
    const ownDirectory: GoalAdvisor[] = teamScope ? snapshot.advisors : snapshot.advisors.filter(advisor => advisor.id === user?.id);
    const visibleRows = teamScope ? snapshot.rows : snapshot.rows.filter(row => row.advisor_id === user?.id);
    return aggregateWeeklyGoals(visibleRows, ownDirectory);
  }, [snapshot, teamScope, user?.id]);
  const withTarget = cards.filter(card => card.target !== null);
  const reached = withTarget.filter(card => card.reached && !card.missing).length;
  const partial = withTarget.filter(card => card.missing > 0).length;
  const range = dateLabel(weekStart) + ' – ' + dateLabel(weekEnd, { day:'numeric', month:'long', year:'numeric' });
  const live = connection === 'live' && !error && !!snapshot;
  const lastUpdate = snapshot ? new Intl.DateTimeFormat('es-EC', { timeZone:'America/Guayaquil', hour:'2-digit', minute:'2-digit', second:'2-digit' }).format(snapshot.updatedAt) : '';
  return (
    <section className="panel weekly-goals-section" aria-label={teamScope ? 'Cumplimiento de metas semanales por asesora' : 'Mi meta semanal'} aria-busy={loading && !snapshot}>
      <header className="weekly-goals-header">
        <div>
          <span className="eyebrow"><Target size={14} aria-hidden="true"/> METAS SEMANALES</span>
          <h2>{teamScope ? 'Cumplimiento por asesora' : 'Mi meta semanal'}</h2>
          <p><CalendarDays size={15} aria-hidden="true"/> {range}</p>
        </div>
        <div className="weekly-goals-header-actions">
          <div className={'weekly-goals-live' + (live ? ' is-live' : '')} role="status">
            <span aria-hidden="true"/> {live ? 'En tiempo real' : error ? 'Actualización pendiente' : connection === 'connecting' ? 'Conectando…' : 'Actualización automática'}
            {lastUpdate && <small>Actualizado {lastUpdate}</small>}
          </div>
          <button type="button" className="button button-outline" onClick={refresh} disabled={loading && !snapshot}><RefreshCw size={15}/> Actualizar</button>
          {canConfigure && organizationId && <button type="button" className="button button-outline" onClick={() => setConfigureWeek(weekStart)}>Configurar metas <Target size={15}/></button>}
          {!teamScope && setupAnchor && <a className="button button-outline" href={setupAnchor}>Configurar mi meta <ArrowUpRight size={15}/></a>}
          {snapshot && !error && !!cards.length && <FinancialReportButton label="Ver reporte de metas" buildReport={() => ({
            title:teamScope ? 'Cumplimiento de metas semanales' : 'Mi meta semanal', code:weekStart+' a '+weekEnd,
            facts:[{label:'Semana',value:range},{label:'Asesoras con meta',value:withTarget.length},{label:'Metas completas alcanzadas',value:reached}],
            tables:[{title:'Avance por asesora y sucursal',columns:['Asesora','Sucursal / caja','Meta','Ventas para meta','Restante','Cumplimiento'],rows:cards.flatMap(card=>card.branches.length?card.branches.map(branch=>[
              card.name,[branch.branch_name,branch.register_name].filter(Boolean).join(' · '),money(branch.progress.target),money(branch.progress.sold),money(branch.progress.remaining),percent(branch.progress.percent),
            ]):[[card.name,'Sin caja / meta','—',money(card.totalSales),'—','—']])}],
            notes:['Ventas confirmadas netas de artículos devueltos. Lunes a domingo, hora de Ecuador. Solo las sucursales con meta suman al cumplimiento.'],
          })}/>}
        </div>
      </header>
      {configureWeek && canConfigure && organizationId && <WeeklyGoalAssignmentDialog organizationId={organizationId} weekStart={configureWeek} onClose={() => setConfigureWeek(null)} onSaved={refresh}/>}
      {error && <p className="weekly-goals-alert" role="alert">{snapshot ? 'Se muestra el último resultado confirmado. ' : ''}No se pudo actualizar la meta: {error}</p>}
      {directoryError && <p className="weekly-goals-note" role="status">{directoryError}</p>}
      {loading && !snapshot ? <p className="weekly-goals-note">Consultando ventas y metas de la semana…</p> : !snapshot && !error ? <p className="weekly-goals-note">Consultando el periodo seleccionado…</p> : snapshot && <>
        {teamScope && <div className="weekly-goals-overview">
          <div><span>Asesoras con meta</span><strong><GoalValue value={withTarget.length} kind="count"/> de <GoalValue value={cards.length} kind="count"/></strong></div>
          <div><span>Meta alcanzada</span><strong><GoalValue value={reached} kind="count"/></strong></div>
          <div><span>Meta pendiente</span><strong><GoalValue value={cards.length-withTarget.length} kind="count"/></strong></div>
          {partial>0 && <div><span>Meta parcial</span><strong><GoalValue value={partial} kind="count"/></strong></div>}
        </div>}
        {!cards.length ? <div className="weekly-goals-empty"><Target size={24}/><b>Aún no hay asesoras con metas o movimientos en este alcance.</b><span>Configura una caja y su meta semanal para comenzar a medir el avance.</span></div> :
          <div className={'weekly-goals-grid' + (!teamScope ? ' is-own' : '')}>
            {cards.map(card => (
              <motion.article className={'weekly-goal-card' + (card.reached && !card.missing ? ' is-reached' : '') + (card.percent !== null && card.percent >= 75 && !card.reached ? ' is-near' : '')}
                key={card.id} initial={reduceMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.35 }}>
                <header>
                  <div><h3>{teamScope ? card.name : 'Avance de tu semana'}</h3><small><GoalValue value={card.saleCount} kind="count"/> {card.saleCount === 1 ? 'venta confirmada' : 'ventas confirmadas'}</small></div>
                  <div className="weekly-goal-percent"><strong><GoalValue value={card.percent} kind="percent"/></strong><small>{card.target==null ? 'Sin meta' : card.reached ? (card.missing ? 'Meta parcial alcanzada' : 'Meta alcanzada') : 'Cumplido'}</small></div>
                </header>
                {card.target !== null && <div className="weekly-goal-progress" role="progressbar" aria-label={'Cumplimiento de '+card.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,card.percent || 0)} aria-valuetext={percent(card.percent)}>
                  <motion.span initial={reduceMotion ? false : { width: 0 }} animate={{ width: Math.max(0,Math.min(100,card.percent || 0))+'%' }} transition={{ duration: reduceMotion ? 0 : 0.75, ease: 'easeOut' }}/>
                </div>}
                <div className="weekly-goal-metrics">
                  <div><span>Meta semanal</span><strong><GoalValue value={card.target}/></strong></div>
                  <div><span>Ventas para la meta</span><strong><GoalValue value={card.target===null ? null : card.sold}/></strong></div>
                  <div><span>Dinero restante</span><strong><GoalValue value={card.remaining}/></strong></div>
                </div>
                {card.target === null ? <p className="weekly-goals-note">Meta pendiente de configurar · Ventas netas: <b>{money(card.totalSales)}</b></p> :
                  card.reached ? <p className="weekly-goal-reached"><CheckCircle2 size={15}/> {card.surplus > 0 ? 'Superaste la meta por ' + money(card.surplus) : 'Meta alcanzada'}</p> :
                    <p className="weekly-goals-note"><TrendingUp size={14}/> Faltan <GoalValue value={card.remaining}/> para alcanzar la meta.</p>}
                {!!card.missing && card.target !== null && <p className="weekly-goals-note">Meta parcial: {card.missing} {card.missing===1?'sucursal sin objetivo':'sucursales sin objetivo'}. Ventas netas totales: {money(card.totalSales)}.</p>}
                {card.branches.length > 0 && <details className="weekly-goal-branches" open={card.branches.length===1 || !teamScope}>
                  <summary>Detalle por sucursal ({card.branches.length})</summary>
                  {card.branches.map(branch => <div className="weekly-goal-branch" key={branch.branch_id}>
                    <div><b>{branch.branch_name || 'Sucursal'}</b><small>{branch.register_name || 'Sin caja asignada'}</small></div>
                    <div><b><GoalValue value={branch.progress.sold}/></b><small>{branch.progress.target===null?'Meta pendiente':'de '+money(branch.progress.target)+' · '+percent(branch.progress.percent)}</small></div>
                    {branch.progress.target!==null && <span>Restan <GoalValue value={branch.progress.remaining}/></span>}
                  </div>)}
                </details>}
              </motion.article>
            ))}
          </div>}
        <p className="weekly-goals-footnote">Ventas confirmadas netas de artículos devueltos, por fecha de venta y asesora responsable. La meta corresponde a las cajas configuradas de cada sucursal. Los abonos se consultan por separado.</p>
      </>}
    </section>
  );
}
