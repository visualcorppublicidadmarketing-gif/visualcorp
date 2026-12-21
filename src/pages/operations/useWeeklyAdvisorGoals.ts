import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { normalizePersonName } from '../../lib/personName';
import type { GoalAdvisor, WeeklyGoalRow } from './weeklyAdvisorGoalsModel';

export const WEEKLY_GOAL_CHANGE_TABLES = ['sales', 'sale_returns', 'sale_return_lines', 'cash_registers', 'cash_register_weekly_goals', 'organization_memberships'] as const;
type Snapshot = { key: string; rows: WeeklyGoalRow[]; advisors: GoalAdvisor[]; updatedAt: number };
type Connection = 'connecting' | 'live' | 'polling';

type Options = { organizationId: string | null; userId?: string; weekStart: string; teamScope: boolean; directoryAllowed: boolean };

export function useWeeklyAdvisorGoals({ organizationId, userId, weekStart, teamScope, directoryAllowed }: Options) {
  const instanceId = useId();
  const key = JSON.stringify([organizationId, userId, weekStart, teamScope, directoryAllowed]);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [directoryError, setDirectoryError] = useState('');
  const [connection, setConnection] = useState<Connection>('connecting');
  const refreshRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => refreshRef.current(), []);

  useEffect(() => {
    if (!supabase || !organizationId || !userId) {
      setLoading(false);
      setError('No hay una sesión disponible para consultar metas.');
      return;
    }
    const client = supabase;
    let active = true;
    let running = false;
    let queued = false;
    let timer: number | undefined;
    setLoading(true);
    setError('');
    setDirectoryError('');
    setConnection('connecting');

    const load = async () => {
      if (!active) return;
      if (running) { queued = true; return; }
      running = true;
      try {
        const [progressResult, rosterResult] = await Promise.all([
          client.rpc('get_weekly_advisor_goal_progress', {
            p_organization_id: organizationId, p_week_start: weekStart, p_team_scope: teamScope,
          }),
          teamScope && directoryAllowed
            ? client.rpc('list_visualcorp_team_members')
            : Promise.resolve({ data: [], error: null }),
        ]);
        if (!active) return;
        if (progressResult.error) throw progressResult.error;
        const rows = (progressResult.data || []) as WeeklyGoalRow[];
        let advisors: GoalAdvisor[];
        if (teamScope) {
          advisors = (rosterResult.data || []).filter((member: any) => member.active &&
            (member.role === 'advisor' || member.access_profile_key === 'asesoras'))
            .map((member: any) => ({ id: member.user_id, name: normalizePersonName(member.full_name) || 'Asesora' }))
            .filter((advisor: GoalAdvisor) => !!advisor.id);
        } else {
          const own = rows.find(row => row.advisor_id === userId);
          advisors = [{ id: userId, name: normalizePersonName(own?.advisor_name) || 'Mi meta' }];
        }
        setSnapshot({ key, rows, advisors, updatedAt: Date.now() });
        setDirectoryError(rosterResult.error ? 'No se pudo cargar el directorio completo de asesoras.' : '');
        setError('');
      } catch (cause: any) {
        if (active) setError(cause?.message || 'No se pudo actualizar el cumplimiento de metas.');
      } finally {
        running = false;
        if (active) {
          setLoading(false);
          if (queued) { queued = false; void load(); }
        }
      }
    };
    const schedule = () => {
      if (!active) return;
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => { timer = undefined; void load(); }, 180);
    };
    refreshRef.current = schedule;
    void load();

    const channel = client.channel('weekly-goals-' + organizationId + '-' + instanceId.replace(/[^a-zA-Z0-9_-]/g, ''));
    WEEKLY_GOAL_CHANGE_TABLES.forEach(table => {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: 'organization_id=eq.' + organizationId }, schedule);
    });
    channel.subscribe(status => {
      if (!active) return;
      if (status === 'SUBSCRIBED') {
        setConnection('live');
        schedule(); // Close the gap between the initial read and subscription.
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        setConnection('polling');
      }
    });
    // Also reconcile missed events (including deletes and a temporarily disconnected socket).
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') schedule(); }, 15_000);
    const returnToPage = () => { if (document.visibilityState === 'visible') schedule(); };
    window.addEventListener('focus', returnToPage);
    window.addEventListener('online', schedule);
    document.addEventListener('visibilitychange', returnToPage);
    return () => {
      active = false;
      refreshRef.current = () => {};
      if (timer !== undefined) window.clearTimeout(timer);
      window.clearInterval(poll);
      window.removeEventListener('focus', returnToPage);
      window.removeEventListener('online', schedule);
      document.removeEventListener('visibilitychange', returnToPage);
      void client.removeChannel(channel);
    };
  }, [key, organizationId, userId, weekStart, teamScope, directoryAllowed, instanceId]);

  return { snapshot: snapshot?.key === key ? snapshot : null, loading, error, directoryError, connection, refresh };
}
