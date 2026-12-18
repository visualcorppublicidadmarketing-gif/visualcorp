import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';

type RowState<T> = {
  payload: T;
  revision: string | null;
  loading: boolean;
  available: boolean;
  message: string;
};

export function useEditorialRow<T>(
  table: string,
  organizationId: string | null,
  permitted: boolean,
  fallback: T,
  parse: (value: unknown) => T,
) {
  const initial = {
    payload: fallback,
    revision: null,
    loading: permitted,
    available: false,
    message: '',
  };
  const [state, setState] = useState<RowState<T>>(initial);
  const current = useRef(state);
  current.current = state;
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [retry, refresh] = useState(0);

  useEffect(() => {
    let live = true;
    setState(initial);
    if (!permitted || !organizationId || !supabase) return;
    const client = supabase;
    void (async () => {
      try {
        const { data, error } = await client
          .from(table)
          .select('payload,revision')
          .eq('organization_id', organizationId)
          .maybeSingle();
        if (!live) return;
        if (error) throw error;
        setState({
          payload: data ? parse(data.payload) : fallback,
          revision: data?.revision || null,
          loading: false,
          available: true,
          message: '',
        });
      } catch {
        if (live)
          setState({
            ...initial,
            loading: false,
            message: 'No se pudo sincronizar con el servidor.',
          });
      }
    })();
    return () => {
      live = false;
    };
  }, [table, organizationId, permitted, retry]);

  const save = useCallback(
    async (payload: T) => {
      if (
        !permitted ||
        !organizationId ||
        !supabase ||
        !current.current.available ||
        current.current.loading
      )
        throw new Error(
          'La conexión no está disponible. Reintenta la sincronización.',
        );
      if (busy.current) throw new Error('Hay un guardado en curso.');
      busy.current = true;
      setSaving(true);
      try {
        const validated = parse(payload);
        const expected = current.current.revision;
        const revision = crypto.randomUUID();
        const row = {
          payload: validated,
          revision,
          updated_at: new Date().toISOString(),
        };
        const query = expected
          ? supabase
              .from(table)
              .update(row)
              .eq('organization_id', organizationId)
              .eq('revision', expected)
          : supabase
              .from(table)
              .insert({ organization_id: organizationId, ...row });
        const { data, error } = await query
          .select('payload,revision')
          .maybeSingle();
        if (error?.code === '23505' || (!error && !data))
          throw new Error(
            'Otra sesión actualizó las fichas. Exporta tu borrador si quieres conservarlo y vuelve a sincronizar.',
          );
        if (error) throw error;
        const next = {
          payload: parse(data.payload),
          revision: data.revision,
          loading: false,
          available: true,
          message: '',
        };
        current.current = next;
        setState(next);
      } finally {
        busy.current = false;
        setSaving(false);
      }
    },
    [table, organizationId, permitted, parse],
  );

  return { ...state, saving, save, reload: () => refresh((n) => n + 1) };
}
