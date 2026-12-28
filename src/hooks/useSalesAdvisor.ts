import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabaseClient';

type SalesAdvisor = { id: string; full_name: string; email: string };

export function useSalesAdvisor(enabled = true) {
  const { user, organizationId } = useAuth();
  const key = enabled && user && organizationId ? organizationId + '/' + user.id : '';
  const [result, setResult] = useState<{ key: string; advisor: SalesAdvisor | null }>();

  useEffect(() => {
    if (!key || !supabase) return;
    let active = true;
    const client = supabase;
    let generation = 0;
    function refresh() {
      const request = ++generation;
      client.rpc('my_sales_advisor').then(({ data, error }) => {
        if (active && request === generation) setResult(error ? undefined : { key, advisor: data });
      }, () => {
        if (active && request === generation) setResult(undefined);
      });
    }
    refresh();
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, 60000);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [key]);

  if (!key || result?.key !== key) return { id: null, name: 'Visual Corp', email: '', delegated: false, resolved: false };
  const advisor = result.advisor;
  return {
    id: advisor?.id || null,
    name: advisor ? advisor.full_name || 'Visual Corp' : user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email || 'Visual Corp',
    email: advisor ? advisor.email || '' : user?.email || '',
    delegated: Boolean(advisor),
    resolved: true,
  };
}
