import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { supabase, supabaseConfigured } from '../../lib/supabaseClient';

const labels: Record<string, string> = { new: 'Nuevo', contacted: 'Contactado', quoted: 'Cotizando', won: 'Ganado', lost: 'Perdido', closed: 'Cerrado' };

/** Dashboard and inbox use the same permission-checked CRM query and prioritization. */
export function CRMRequestsWidget() {
  const { user, hasPermission } = useAuth();
  const canView = hasPermission('crm', 'view');
  const [state, setState] = useState<{ items: any[]; status: string }>({ items: [], status: 'Cargando solicitudes…' });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    if (!supabaseConfigured || !supabase || !user || !canView) {
      setState({ items: [], status: 'Solicitudes no disponibles para tu perfil.' });
      return () => { active = false; };
    }
    void supabase.rpc('get_visualcorp_crm_inbox', { p_view: 'all', p_page: 1, p_page_size: 5 }).then(({ data, error }) => {
      if (active) setState(error ? { items: [], status: 'No se pudieron cargar las solicitudes.' } : { items: data?.items || [], status: '' });
    });
    return () => { active = false; };
  }, [user?.id, canView, revision]);
  useEffect(() => {
    if (!supabase || !user || !canView) return;
    const client = supabase;
    const channel = client.channel(`crm-widget-${user.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'public_requests' }, () => setRevision(n => n + 1)).subscribe(status => { if (status === 'SUBSCRIBED') setRevision(n => n + 1); });
    const onFocus = () => setRevision(n => n + 1);
    window.addEventListener('focus', onFocus);
    return () => { window.removeEventListener('focus', onFocus); void client.removeChannel(channel); };
  }, [user?.id, canView]);
  if (state.status) return <p role="status">{state.status} <button type="button" onClick={() => setRevision(n => n + 1)}>Actualizar</button></p>;
  if (!state.items.length) return <p>No hay solicitudes registradas.</p>;
  return <div className="table-wrap"><table><thead><tr><th>Contacto</th><th>Interés</th><th>Responsable</th><th>Etapa</th></tr></thead><tbody>{state.items.map(item => <tr key={item.id}><td><Link to="/operaciones/crm">{item.name || 'Sin nombre'}</Link></td><td>{item.service || 'Por definir'}</td><td>{item.assigned_name || 'Sin asignar'}</td><td>{labels[item.status] || item.status}</td></tr>)}</tbody></table></div>;
}
