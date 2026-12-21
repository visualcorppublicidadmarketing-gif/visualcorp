import { useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, LoaderCircle, Save, Target } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { Dialog, DialogCallout } from '../../components/ui/DialogSystem';
import { canManageCashControl } from '../../lib/adminCashSalesControl';
import { normalizePersonName } from '../../lib/personName';
import { supabase } from '../../lib/supabaseClient';
import { addDays, businessDate, dateLabel, mondayOf } from './weeklyFinanceSummaryModel';
import './weekly-goal-assignment.css';

type Assignment = {
  key: string;
  branchId: string;
  branchName: string;
  advisorId: string;
  advisorName: string;
  registerId: string | null;
  registerName: string | null;
  saved: number | null;
  amount: string;
  error?: string;
};

type Props = {
  organizationId: string;
  weekStart: string;
  onClose: () => void;
  onSaved: () => void;
};

const formatMoney = (value: number) => new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(value);
const errorMessage = (cause: unknown) => (cause as { message?: string } | null)?.message || 'No se pudo completar la operación.';

export function WeeklyGoalAssignmentDialog({ organizationId, weekStart, onClose, onSaved }: Props) {
  const { roles, hasPermission } = useAuth();
  const [rows, setRows] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        if (!supabase) throw new Error('La conexión no está disponible.');
        const client = supabase;
        const branchResult = await client.from('branches').select('id,name').eq('organization_id', organizationId).eq('active', true).order('name');
        if (branchResult.error) throw branchResult.error;
        const branches = (branchResult.data || []).filter(branch => canManageCashControl(roles, hasPermission, branch.id));
        const branchIds = branches.map(branch => branch.id);
        if (!branchIds.length) {
          if (!cancelled) setRows([]);
          return;
        }
        const [registerResult, advisorResults] = await Promise.all([
          client.from('cash_registers').select('id,branch_id,name,assigned_advisor_id').eq('organization_id', organizationId).eq('active', true).in('branch_id', branchIds),
          Promise.all(branches.map(async branch => {
            const result = await client.rpc('list_visualcorp_cash_register_advisors', { p_branch_id: branch.id });
            if (result.error) throw result.error;
            return { branch, advisors: (result.data || []).filter((person: { role: string }) => person.role === 'advisor') };
          })),
        ]);
        if (registerResult.error) throw registerResult.error;
        const registers = registerResult.data || [];
        const goalResult = registers.length
          ? await client.from('cash_register_weekly_goals').select('cash_register_id,goal_amount').eq('organization_id', organizationId).eq('week_start', weekStart).in('cash_register_id', registers.map(register => register.id))
          : { data: [], error: null };
        if (goalResult.error) throw goalResult.error;
        const goals = new Map((goalResult.data || []).map(goal => [goal.cash_register_id, Number(goal.goal_amount)]));
        const nextRows: Assignment[] = advisorResults.flatMap(({ branch, advisors }) => advisors.map((advisor: { user_id: string; full_name: string }) => {
          const register = registers.find(item => item.branch_id === branch.id && item.assigned_advisor_id === advisor.user_id);
          const saved = register ? goals.get(register.id) ?? null : null;
          return {
            key: branch.id + ':' + advisor.user_id, branchId: branch.id, branchName: branch.name,
            advisorId: advisor.user_id, advisorName: normalizePersonName(advisor.full_name) || 'Asesora',
            registerId: register?.id || null, registerName: register?.name || null,
            saved, amount: saved === null ? '' : String(saved),
          };
        }));
        nextRows.sort((left, right) => left.branchName.localeCompare(right.branchName) || left.advisorName.localeCompare(right.advisorName));
        if (!cancelled) setRows(nextRows);
      } catch (cause) {
        if (!cancelled) setError(errorMessage(cause));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [organizationId, weekStart, roles, hasPermission, attempt]);

  const readOnly = weekStart < mondayOf(businessDate());
  const changed = rows.filter(row => row.amount.trim() !== '' && Number(row.amount) !== row.saved);
  const save = async () => {
    if (readOnly || saving || loading || !supabase || !changed.length) return;
    const invalid = changed.filter(row => {
      const amount = Number(row.amount);
      return !Number.isFinite(amount) || amount < 0.01 || amount >= 1e12 || Number(amount.toFixed(2)) !== amount;
    });
    if (invalid.length) {
      const keys = new Set(invalid.map(row => row.key));
      setRows(current => current.map(row => keys.has(row.key) ? { ...row, error: 'Ingresa un valor mayor a cero con máximo dos decimales.' } : row));
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    let savedCount = 0;
    try {
      for (const row of changed) {
        const amount = Number(row.amount);
        try {
          const result = await supabase.rpc('set_advisor_weekly_goal', {
            p_organization_id: organizationId, p_branch_id: row.branchId, p_advisor_id: row.advisorId,
            p_week_start: weekStart, p_goal_amount: amount,
          });
          if (result.error) throw result.error;
          savedCount++;
          setRows(current => current.map(item => item.key === row.key ? {
            ...item, saved: amount, amount: String(amount), registerId: String(result.data), error: undefined,
          } : item));
        } catch (cause) {
          setRows(current => current.map(item => item.key === row.key ? { ...item, error: errorMessage(cause) } : item));
        }
      }
      if (savedCount) {
        setNotice(savedCount === 1 ? 'Meta guardada correctamente.' : `${savedCount} metas guardadas correctamente.`);
        onSaved();
      }
      if (savedCount !== changed.length) setError('Algunas metas no se pudieron guardar. Revisa los mensajes de cada asesora e inténtalo nuevamente.');
    } finally {
      setSaving(false);
    }
  };

  const branchNames = [...new Set(rows.map(row => row.branchId))];
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}
    title="Configurar metas semanales"
    description="Asigna el objetivo de ventas de cada asesora para la semana seleccionada."
    icon={<Target size={22}/>} tone="brand" size="lg" busy={saving} closeOnOverlayClick={false}
    className="weekly-goal-assignment-dialog"
    footer={<><button type="button" className="button button-outline" disabled={saving} onClick={onClose}>Cerrar</button>
      <button type="button" className="button button-dark" disabled={readOnly || loading || saving || !changed.length} onClick={() => void save()}>
        {saving ? <LoaderCircle className="spin" size={16}/> : <Save size={16}/>} {saving ? 'Guardando…' : changed.length > 1 ? `Guardar ${changed.length} metas` : 'Guardar metas'}
      </button></>}>
    <div className="weekly-goal-assignment-week"><CalendarDays size={17}/><span>{dateLabel(weekStart)} – {dateLabel(addDays(weekStart, 6), { day:'numeric', month:'long', year:'numeric' })}</span></div>
    {loading ? <p className="weekly-goal-assignment-message"><LoaderCircle className="spin" size={16}/> Consultando asesoras y metas…</p> : <>
      {error && <DialogCallout tone="danger" role="alert">{error}
        {!rows.length && <button type="button" className="button button-outline" onClick={() => setAttempt(value => value + 1)}>Reintentar</button>}
      </DialogCallout>}
      {readOnly && <DialogCallout tone="info">Las metas de semanas anteriores se consultan en modo de solo lectura.</DialogCallout>}
      {notice && <DialogCallout tone="success">{notice}</DialogCallout>}
      {!rows.length && !error && <p className="weekly-goal-assignment-message">No hay asesoras activas en las sucursales que puedes gestionar.</p>}
      {branchNames.map(branchId => <section key={branchId} className="weekly-goal-assignment-group">
        <h3>{rows.find(row => row.branchId === branchId)?.branchName}</h3>
        {rows.filter(row => row.branchId === branchId).map(row => <div className="weekly-goal-assignment-row" key={row.key}>
          <div className="weekly-goal-assignment-person">
            <strong>{row.advisorName}</strong>
            <small>{row.registerId ? row.registerName || 'Caja asignada' : 'Se creará una caja para esta asesora al guardar.'}</small>
            {row.saved !== null && <span className="weekly-goal-assignment-saved"><CheckCircle2 size={13}/> Meta actual {formatMoney(row.saved)}</span>}
          </div>
          <label className="weekly-goal-assignment-input">Meta semanal · USD 
            <input type="number" min="0.01" max="999999999999.99" step="0.01" inputMode="decimal"
              aria-label={'Meta semanal de ' + row.advisorName + ' en ' + row.branchName}
              aria-invalid={!!row.error} placeholder="0,00" disabled={saving || readOnly} value={row.amount}
              onChange={event => setRows(current => current.map(item => item.key === row.key ? { ...item, amount: event.target.value, error: undefined } : item))}/>
          </label>
          {row.error && <p className="weekly-goal-assignment-row-error" role="alert">{row.error}</p>}
        </div>)}
      </section>)}
      {!!rows.length && <p className="weekly-goal-assignment-message">Las metas se registran por sucursal y asesora. Si existe una caja activa, se conserva su configuración. Los campos vacíos no se guardan.</p>}
    </>}
  </Dialog>;
}
