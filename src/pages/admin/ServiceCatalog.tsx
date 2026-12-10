import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BriefcaseBusiness, Check, ChevronDown, CircleHelp, Megaphone, Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { useWorkspace } from '../../app/workspace';
import { supabase } from '../../lib/supabaseClient';
import { findCatalogIdentityCollisions, getCatalogCommercialHealthIssues } from '../../public-site/storefrontCatalog';
import './service-catalog.css';

type PackageDraft = { label: string; price: string };
type ServiceDraft = { id: string; updatedAt?: string; type: 'logo' | 'digital-ads' | 'other'; name: string; category: string; description: string; brief: string; deliverables: string; conditions: string; changeFee: string; packages: PackageDraft[]; published: boolean };
const slug = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 52);
const money = (value: number) => new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(value || 0);
const presets: Record<ServiceDraft['type'], Partial<ServiceDraft>> = {
  logo: { name: 'Creación de logo', category: 'Diseño de identidad', brief: 'Definir objetivo, público, personalidad y referencias de marca.', deliverables: 'Archivos y formatos por confirmar con el cliente.', conditions: 'Alcance, tiempos y condiciones finales se confirman antes de iniciar.', changeFee: '10', packages: [{ label: 'Básico', price: '30' }, { label: 'Completo', price: '100' }, { label: 'Universo Visual', price: '500' }] },
  'digital-ads': { name: 'Publicidad digital para negocios', category: 'Marketing digital', brief: '', deliverables: '', conditions: 'Plataformas, inversión publicitaria, accesos y calendario se confirman con el cliente.', changeFee: '', packages: [{ label: 'Paquete por definir', price: '' }] },
  other: { name: '', category: 'Servicios', brief: '', deliverables: '', conditions: '', changeFee: '', packages: [{ label: '', price: '' }] },
};
const empty = (type: ServiceDraft['type'] = 'logo', withPrices = false): ServiceDraft => ({ id: '', type, name: String(presets[type].name || ''), category: String(presets[type].category || ''), description: '', brief: String(presets[type].brief || ''), deliverables: String(presets[type].deliverables || ''), conditions: String(presets[type].conditions || ''), changeFee: withPrices ? String(presets[type].changeFee || '') : '', packages: (presets[type].packages || []).map((p) => ({ label: p.label || '', price: withPrices ? p.price || '' : '' })), published: false });

function servicePackages(row: any): PackageDraft[] {
  const service = row.custom_options?.service || {};
  return (service.packages || (row.price_scales || []).filter((pack: any) => pack.option && !(service.type === 'logo' && pack.option === 'Cambio adicional')).map((pack: any) => ({ label: pack.option, price: pack.price })))
    .map((pack: any) => ({ label: String(pack.label || ''), price: pack.price == null ? '' : String(pack.price) }));
}

export function ServiceCatalog({ canEdit, canEditPrices, canDelete }: { canEdit: boolean; canEditPrices: boolean; canDelete: boolean }) {
  const { organizationId, hasPermission } = useAuth();
  const canPublish = canEdit && hasPermission('website', 'publish_content', null);
  const { refreshRemote } = useWorkspace();
  const [rows, setRows] = useState<any[]>([]); const [identityRows, setIdentityRows] = useState<any[]>([]); const [identityError, setIdentityError] = useState(''); const [identityLoading, setIdentityLoading] = useState(true); const [draft, setDraft] = useState<ServiceDraft | null>(null); const [kind, setKind] = useState<ServiceDraft['type'] | 'all'>('all'); const [status, setStatus] = useState<'all' | 'published' | 'draft'>('all'); const [query, setQuery] = useState(''); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [saving, setSaving] = useState(false);
  const refresh = useCallback(async () => {
    if (!supabase || !organizationId) return;
    setIdentityLoading(true);
    const [services, identities] = await Promise.all([
      supabase.from('catalog_products').select('id,sku,name,slug,description,category_id,subcategory,price,price_scales,custom_options,is_published,product_kind,product_type,updated_at').eq('organization_id', organizationId).eq('product_kind', 'service').order('name'),
      supabase.from('catalog_products').select('id,sku,name,slug,product_kind,product_type').eq('organization_id', organizationId).order('id').limit(5000),
    ]);
    if (services.error) { setError(services.error.message); setIdentityLoading(false); return; }
    setRows(services.data || []);
    if (identities.error) setIdentityError('No se pudo verificar si el SKU o el nombre ya están registrados. Vuelve a cargar antes de guardar.');
    else { setIdentityRows(identities.data || []); setIdentityError(''); }
    setIdentityLoading(false);
  }, [organizationId]);
  useEffect(() => { void refresh(); }, [refresh]);
  const visible = useMemo(() => rows.filter((row) => {
    const service = row.custom_options?.service || {}; const serviceType = service.type || 'other';
    return (kind === 'all' || kind === serviceType) && (status === 'all' || (status === 'published' ? row.is_published : !row.is_published)) && `${row.name} ${row.description} ${row.subcategory} ${service.conditions}`.toLocaleLowerCase('es').includes(query.trim().toLocaleLowerCase('es'));
  }), [rows, kind, status, query]);
  const identityCollision = useMemo(() => {
    if (!draft || !canEdit || !draft.name.trim()) return null;
    const original = rows.find((row) => row.id === draft.id);
    return findCatalogIdentityCollisions({ id: draft.id || null, sku: original?.sku, name: draft.name, slug: slug(draft.name) }, identityRows)[0] || null;
  }, [draft?.id, draft?.name, canEdit, rows, identityRows]);
  const publishedHealthIssues = useMemo(() => rows.reduce((count, row) => count + (row.is_published && getCatalogCommercialHealthIssues(row).length ? 1 : 0), 0), [rows]);
  const showExistingService = (service: any) => {
    setDraft(null); setKind('all'); setStatus('all'); setQuery('');
    window.requestAnimationFrame(() => {
      const card = document.getElementById(`service-catalog-${service.id}`);
      card?.scrollIntoView({ block: 'center' });
      card?.focus({ preventScroll: true });
    });
  };
  const openEdit = (row?: any, type: ServiceDraft['type'] = 'logo') => {
    if (!canEdit && (!row || !canEditPrices)) return;
    setError(''); setNotice('');
    if (!row) { setDraft(empty(type, canEditPrices)); return; }
    const service = row.custom_options?.service || {};
    setDraft({ id: row.id, updatedAt: row.updated_at, type: service.type || 'other', name: row.name || '', category: row.subcategory || row.category_id || 'Servicios', description: row.description || '', brief: service.brief || '', deliverables: service.deliverables || '', conditions: service.conditions || '', changeFee: service.changeFee == null ? '' : String(service.changeFee), packages: servicePackages(row), published: Boolean(row.is_published) });
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase || !organizationId || !draft || saving || (!canEdit && (!draft.id || !canEditPrices))) return;
    if (canEdit && (identityLoading || identityError)) { setError(identityError || 'Espera a que termine la comprobación del catálogo.'); return; }
    if (identityCollision) { setError('No se guardó el servicio porque su SKU o nombre normalizado ya existe en este catálogo.'); return; }
    const original = rows.find((row) => row.id === draft.id);
    if (draft.id && (!original || original.updated_at !== draft.updatedAt)) {
      setError('El servicio cambió. Cierra esta ficha y vuelve a abrirla para revisar los cambios.');
      return;
    }
    const originalService = original?.custom_options?.service || {};
    const pricesChanged = canEditPrices && (!original ||
      JSON.stringify(draft.packages) !== JSON.stringify(servicePackages(original)) ||
      draft.changeFee !== String(originalService.changeFee ?? ''));
    if (!canEdit && !pricesChanged) { setDraft(null); return; }
    const selectedPackages = pricesChanged ? draft.packages : original ? servicePackages(original) : [];
    const packages = selectedPackages.map((item) => ({ label: item.label.trim(), price: item.price.trim() ? Number(item.price) : null })).filter((item) => item.label);
    const priced = packages.flatMap((item) => item.price !== null ? [item.price] : []);
    const name = draft.name.trim();
    const isPublished = canEdit ? (canPublish ? draft.published : Boolean(original?.is_published && draft.published)) : Boolean(original?.is_published);
    if (canEdit && !name) { setError('Escribe el nombre del servicio.'); return; }
    if (pricesChanged && priced.some((price) => !Number.isFinite(price) || price <= 0)) { setError('Los precios de paquetes deben ser mayores que cero.'); return; }
    if (isPublished && (pricesChanged || !original?.is_published) && !priced.some((price) => price > 0)) { setError('Añade al menos un paquete con tarifa para publicar el servicio.'); return; }
    const changeFee = draft.changeFee.trim() ? Number(draft.changeFee) : null;
    if (pricesChanged && changeFee !== null && (!Number.isFinite(changeFee) || changeFee < 0)) { setError('La tarifa por cambios no puede ser negativa.'); return; }
    const id = draft.id || `VC-SV-${slug(name).replace(/-/g, '').slice(0, 12).toUpperCase()}-${crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`;
    const details = canEdit ? { type: draft.type, brief: draft.brief.trim(), deliverables: draft.deliverables.trim(), conditions: draft.conditions.trim() } : {};
    const customOptions = { ...original?.custom_options, service: { ...originalService, ...details, ...(pricesChanged ? { changeFee, packages } : {}) } };
    const priceScales = [
      ...(original?.price_scales || []).filter((scale: any) => !scale.option),
      ...packages.filter((item) => item.price !== null).map((item) => ({ option: item.label, price: item.price })),
      ...(draft.type === 'logo' && changeFee !== null ? [{ option: 'Cambio adicional', price: changeFee }] : []),
    ];
    setSaving(true); setError('');
    const metadata = { name, slug: `${slug(name) || 'servicio'}-${id.slice(-6).toLowerCase()}`, description: draft.description.trim(), category_id: draft.category.trim() || 'Servicios', subcategory: draft.category.trim() || 'Servicios', features: [draft.deliverables.trim(), draft.conditions.trim()].filter(Boolean), is_published: isPublished };
    const pricing = { price: priced.length ? Math.min(...priced) : 0, price_scales: priceScales };
    const row = { custom_options: customOptions, updated_at: new Date().toISOString() };
    try {
      if (canEdit) {
        const { data: latestIdentities, error: identityReadError } = await supabase.from('catalog_products')
          .select('id,sku,name,slug,product_kind,product_type').eq('organization_id', organizationId).order('id').limit(5000);
        if (identityReadError) { setIdentityError('No se pudo verificar el catálogo completo. Vuelve a cargar antes de guardar.'); throw new Error('No se guardó el servicio porque no se pudo comprobar su SKU y nombre.'); }
        setIdentityRows(latestIdentities || []);
        setIdentityError('');
        const latestCollision = findCatalogIdentityCollisions(
          { id: draft.id || null, sku: original?.sku, name, slug: slug(name) },
          latestIdentities || [],
        )[0];
        if (latestCollision) {
          setError(`No se guardó: “${latestCollision.record.name || 'El servicio existente'}” ya usa el mismo SKU o nombre normalizado.`);
          return;
        }
      }
      const table = supabase.from('catalog_products');
      const result = draft.id
        ? await table.update({ ...row, ...(canEdit ? metadata : {}), ...(pricesChanged ? pricing : {}) })
          .eq('organization_id', organizationId).eq('id', id).eq('product_kind', 'service').eq('updated_at', draft.updatedAt).select('id').maybeSingle()
        : await table.insert({ ...row, ...metadata, ...(pricesChanged ? pricing : { price: 0, price_scales: [] }), id, organization_id: organizationId, product_type: 'service', calc_type: 'unit', product_kind: 'service' }).select('id').maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) {
        await refresh();
        throw new Error('No se guardó el servicio. Comprueba tus permisos y si alguien actualizó la ficha.');
      }
      setNotice(canEdit ? (isPublished ? 'Servicio guardado y disponible en el POS y el cotizador.' : 'Borrador de servicio guardado; todavía no aparece para la venta.') : 'Tarifas del servicio guardadas.');
      setDraft(null); await refresh(); await refreshRemote();
    } catch (saveError: any) {
      setError(saveError?.code === '23505'
        ? 'Ese SKU ya pertenece a otro artículo del catálogo. Revisa la ficha existente antes de volver a guardar.'
        : saveError.message || 'No se pudo guardar el servicio.');
    }
    finally { setSaving(false); }
  };
  const remove = async (row: any) => {
    if (!canDelete || !supabase || !organizationId || !window.confirm(`¿Eliminar “${row.name}”? Las ventas históricas deben conservar sus conceptos.`)) return;
    const { data: deleted, error: deleteError } = await supabase.from('catalog_products').delete().eq('organization_id', organizationId).eq('id', row.id).eq('product_kind', 'service').select('id').maybeSingle();
    if (deleteError || !deleted) { setError(`No se pudo eliminar el servicio. ${deleteError?.message || 'Comprueba tus permisos.'}`); return; }
    setRows((current) => current.filter((item) => item.id !== row.id)); await refreshRemote();
  };
  return <section className="service-catalog panel" aria-labelledby="service-catalog-title">
    <header className="service-catalog-heading"><div><span className="eyebrow">VENTA POR PAQUETES · SIN STOCK FÍSICO</span><h2 id="service-catalog-title">Catálogo de servicios</h2><p>Define alcance, entregables, condiciones y paquetes. Solo los servicios publicados con una tarifa confirmada aparecen en el POS y el cotizador.</p>{publishedHealthIssues > 0 && <span className="service-catalog-error" role="status">{publishedHealthIssues} servicio(s) publicado(s) requieren una tarifa o un paquete con precio.</span>}</div>{canEdit && <div className="service-catalog-actions"><button className="button button-outline" type="button" onClick={() => openEdit(undefined, 'logo')}><Sparkles size={15}/> Crear logo</button><button className="button button-outline" type="button" onClick={() => openEdit(undefined, 'digital-ads')}><Megaphone size={15}/> Publicidad digital</button><button className="button button-dark" type="button" onClick={() => openEdit(undefined, 'other')}><Plus size={15}/> Nuevo servicio</button></div>}</header>
    {notice && <p className="service-catalog-notice" role="status"><Check size={15}/>{notice}</p>}{error && !draft && <p className="service-catalog-error" role="alert">{error}</p>}
    <div className="service-catalog-toolbar"><label className="service-search"><span className="sr-only">Buscar servicios</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por servicio, categoría o condición…"/></label><label className="service-filter">Tipo<select value={kind} onChange={(event) => setKind(event.target.value as any)}><option value="all">Todos los tipos ({rows.length})</option><option value="logo">Logos</option><option value="digital-ads">Publicidad digital</option><option value="other">Otros servicios</option></select></label><label className="service-filter">Disponibilidad<select value={status} onChange={(event) => setStatus(event.target.value as any)}><option value="all">Todos los estados</option><option value="published">Disponibles en POS</option><option value="draft">Borradores</option></select></label><span>{visible.length} de {rows.length} servicios</span></div>
    {visible.length ? <div className="service-catalog-grid">{visible.map((row) => { const service = row.custom_options?.service || {}; const packs = servicePackages(row); const commercialIssues = row.is_published ? getCatalogCommercialHealthIssues(row) : []; const issueText = commercialIssues.map((issue) => issue === 'missing-price' ? 'Sin tarifa base o paquete con precio' : 'Sin precio para las opciones requeridas').join('; '); return <article id={'service-catalog-' + row.id} tabIndex={-1} className="service-card" key={row.id}><div className="service-card-top"><span className="service-kind-icon">{service.type === 'digital-ads' ? <Megaphone size={18}/> : service.type === 'logo' ? <Sparkles size={18}/> : <BriefcaseBusiness size={18}/>}</span><span className={`service-state ${row.is_published ? 'is-published' : ''}`}>{row.is_published ? 'Disponible en POS' : 'Borrador · interno'}</span></div>{commercialIssues.length > 0 && <p className="service-catalog-error" role="status"><AlertTriangle size={13}/> Requiere revisión: {issueText}.</p>}<h3>{row.name}</h3><span className="service-category">{row.subcategory || row.category_id || 'Servicios'}</span><p>{row.description || service.brief || 'Descripción pendiente de completar.'}</p><div className="service-package-list">{packs.map((pack: any, index: number) => <span key={index}><b>{pack.label}</b><strong>{Number(pack.price) > 0 ? money(Number(pack.price)) : 'Tarifa pendiente'}</strong></span>)}</div>{service.changeFee != null && <small className="service-change-fee">Cambios adicionales: {money(Number(service.changeFee))} cada uno</small>}<details className="service-conditions"><summary><CircleHelp size={14}/> Alcance y condiciones <ChevronDown size={14}/></summary><div><b>Brief</b><p>{service.brief || 'Pendiente de definir'}</p><b>Entregables</b><p>{service.deliverables || 'Pendiente de definir'}</p><b>Condiciones</b><p>{service.conditions || 'Pendiente de definir'}</p></div></details>{(canEdit || canEditPrices || canDelete) && <footer>
      {(canEdit || canEditPrices) && <button type="button" className="button button-outline" onClick={() => openEdit(row)}><Pencil size={14}/> {canEdit ? 'Editar / publicar' : 'Editar tarifas'}</button>}
      {canDelete && <button type="button" className="service-delete" onClick={() => void remove(row)} aria-label={`Eliminar ${row.name}`}><Trash2 size={15}/></button>}
    </footer>}</article>; })}</div> : <div className="service-empty"><BriefcaseBusiness size={22}/><b>{rows.length ? 'No hay servicios para este filtro' : 'El catálogo empieza aquí'}</b><span>{rows.length ? 'Prueba otra categoría, estado o término de búsqueda.' : 'Crea una ficha de logo, publicidad digital u otro servicio. Podrás guardarla como borrador y publicarla cuando su alcance y precio estén confirmados.'}</span>{canEdit && rows.length === 0 && <div className="service-empty-actions"><button type="button" className="button button-outline" onClick={() => openEdit(undefined, 'logo')}><Sparkles size={14}/> Crear servicio de logos</button><button type="button" className="button button-dark" onClick={() => openEdit(undefined, 'other')}><Plus size={14}/> Crear servicio</button></div>}</div>}
    {draft && (canEdit || (draft.id && canEditPrices)) && <div className="service-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setDraft(null); }}><form className="service-editor" role="dialog" aria-modal="true" aria-labelledby="service-editor-title" onSubmit={save}><header><div><span className="eyebrow">FICHA COMERCIAL · POS</span><h3 id="service-editor-title">{draft.id ? (canEdit ? 'Editar servicio' : 'Editar tarifas') : draft.type === 'logo' ? 'Crear servicio de logos' : draft.type === 'digital-ads' ? 'Crear publicidad digital' : 'Crear servicio'}</h3><p>Completa solo condiciones confirmadas. Lo pendiente se puede definir antes de publicar.</p></div><button type="button" aria-label="Cerrar" disabled={saving} onClick={() => setDraft(null)}><X size={18}/></button></header><div className="service-editor-fields"><label>Tipo de servicio<select value={draft.type} disabled={!canEdit || Boolean(draft.id)} onChange={(event) => { const next = empty(event.target.value as ServiceDraft['type'], canEditPrices); setDraft((current) => current ? { ...next, id: current.id, published: current.published } : next); }}><option value="logo">Creación de logos</option><option value="digital-ads">Publicidad digital para negocios</option><option value="other">Otro servicio</option></select></label><label>Nombre<input required maxLength={120} disabled={!canEdit} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })}/></label><label>Categoría<input maxLength={80} disabled={!canEdit} value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })}/></label><label className="wide">Descripción comercial<textarea rows={2} maxLength={800} disabled={!canEdit} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Qué necesidad resuelve este servicio"/></label><label>Brief inicial<textarea rows={3} maxLength={1000} disabled={!canEdit} value={draft.brief} onChange={(event) => setDraft({ ...draft, brief: event.target.value })} placeholder="Información que debe confirmar el asesor"/></label><label>Entregables<textarea rows={3} maxLength={1000} disabled={!canEdit} value={draft.deliverables} onChange={(event) => setDraft({ ...draft, deliverables: event.target.value })} placeholder="Entregables confirmados"/></label><label className="wide">Condiciones comerciales<textarea rows={3} maxLength={1200} disabled={!canEdit} value={draft.conditions} onChange={(event) => setDraft({ ...draft, conditions: event.target.value })} placeholder="Revisiones, tiempos, accesos, exclusiones y límites acordados"/></label><div className="service-package-editor wide"><div><div><b>Paquetes y tarifas</b><small>El POS exige elegir un paquete con precio. Tarifas sin confirmar quedan como borrador.</small></div><button type="button" className="button button-outline" disabled={!canEditPrices} onClick={() => setDraft({ ...draft, packages: [...draft.packages, { label: '', price: '' }] })}><Plus size={14}/> Añadir paquete</button></div>{draft.packages.map((pack, index) => <div className="service-package-row" key={index}><label>Paquete<input disabled={!canEditPrices} value={pack.label} onChange={(event) => setDraft({ ...draft, packages: draft.packages.map((item, i) => i === index ? { ...item, label: event.target.value } : item) })} placeholder="Ej.: Completo"/></label><label>Precio USD<input type="number" min="0" step="0.01" disabled={!canEditPrices} value={pack.price} onChange={(event) => setDraft({ ...draft, packages: draft.packages.map((item, i) => i === index ? { ...item, price: event.target.value } : item) })} placeholder="Por definir"/></label><button type="button" aria-label={`Quitar paquete ${index + 1}`} disabled={!canEditPrices || draft.packages.length === 1} onClick={() => setDraft({ ...draft, packages: draft.packages.filter((_, i) => i !== index) })}><Trash2 size={14}/></button></div>)}</div>{draft.type === 'logo' && <label>Precio por cambio adicional · USD<input type="number" min="0" step="0.01" disabled={!canEditPrices} value={draft.changeFee} onChange={(event) => setDraft({ ...draft, changeFee: event.target.value })}/><small>Valor indicado: $10 por cambio; confirma el alcance del cambio en las condiciones.</small></label>}<label className="service-publish"><input type="checkbox" disabled={!canEdit || (!canPublish && !rows.some((row) => row.id === draft.id && row.is_published))} checked={draft.published} onChange={(event) => setDraft({ ...draft, published: event.target.checked })}/><span><b>Disponible para venta</b><small>Se incluye en cotizaciones y en la búsqueda de servicios del POS.</small></span></label></div>{identityLoading && canEdit && <p className="service-catalog-notice" role="status">Comprobando SKU y nombre en el catálogo…</p>}{identityError && canEdit && <p className="service-catalog-error" role="alert">{identityError}</p>}{identityCollision && <div className="service-catalog-error" role="alert" style={{ flexWrap: 'wrap', minWidth: 0, overflowWrap: 'anywhere' }}><span style={{ minWidth: 0, flex: '1 1 220px', overflowWrap: 'anywhere' }}>Ya existe “{identityCollision.record.name || 'El servicio existente'}” con el mismo SKU o nombre normalizado. Cambia el nombre antes de guardar.</span>{identityCollision.record.product_kind === 'service' && <button type="button" className="button button-outline" onClick={() => showExistingService(identityCollision.record)}>Abrir servicio existente</button>}</div>}{error && <p className="service-catalog-error" role="alert">{error}</p>}<footer><span>SKU del servicio asignado al guardar · sin stock físico</span><button className="button button-dark" type="submit" disabled={saving || identityLoading || Boolean(identityCollision) || (canEdit && Boolean(identityError))}>{saving ? 'Guardando…' : canEdit ? 'Guardar servicio' : 'Guardar tarifas'}</button></footer></form></div>}
  </section>;
}
