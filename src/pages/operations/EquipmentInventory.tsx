import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { BriefcaseBusiness, Camera, CircleAlert, Computer, Copy, LayoutGrid, List, Pencil, Plus, Printer, Search, Wrench, X } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { supabase } from '../../lib/supabaseClient';
import { Badge } from '../../components/ui/OperationalKit';
import { ContextMenu, type ContextMenuAction } from '../../components/ui/ContextMenu';
import './equipment-inventory.css';

type Area = { id: string; name: string; code: string };
type Asset = { id: string; asset_code: string; name: string; equipment_type: string; manufacturer: string; model: string; serial_number: string; status: string; condition: string; location: string; notes: string; reference_image_url: string | null; area_id: string | null; branch_id: string | null; custom_fields: Record<string, unknown> };
const kinds = ['Impresora gran formato', 'Impresora láser / multifunción', 'Impresora de tinta', 'Impresora de sublimación', 'Computadora', 'Prensa de sublimación', 'Equipo para tazas', 'Equipo para gorras', 'Equipo para pines', 'Equipo para llaveros', 'Equipo láser', 'Mobiliario', 'Herramienta de taller', 'Otro'];
const statuses = ['Por verificar', 'Operativo', 'En mantenimiento', 'Fuera de servicio', 'Retirado'];
const conditions = ['Sin revisar', 'Buen estado', 'Regular', 'Mal estado'];
const fresh = { name: '', equipment_type: kinds[0], manufacturer: '', model: '', serial_number: '', status: 'Por verificar', condition: 'Sin revisar', area_id: '', area_name: '', branch_id: '', location: '', notes: '', reference_image_url: '' };

export function EquipmentInventory() {
  const { organizationId, user, hasPermission, allowedBranchIds } = useAuth();
  const canManage = hasPermission('inventory', 'edit');
  const canManageShared = hasPermission('inventory', 'edit', null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [branches, setBranches] = useState<{id:string;name:string}[]>([]);
  const [draft, setDraft] = useState(fresh);
  const [conditionCustom, setConditionCustom] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [term, setTerm] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'operational' | 'pending' | 'attention' | 'retired'>('all');
  const [conditionFilter, setConditionFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [inkBusy, setInkBusy] = useState(false);
  const [inkMessage, setInkMessage] = useState('');
  const [error, setError] = useState('');
  const visibleBranchIds = allowedBranchIds('inventory', 'view');
  const editableBranchIds = allowedBranchIds('inventory', 'edit');
  const visibleBranches = visibleBranchIds === null ? branches : branches.filter(branch => visibleBranchIds.includes(branch.id));
  const editableBranches = editableBranchIds === null ? branches : branches.filter(branch => editableBranchIds.includes(branch.id));
  const canManageEquipment = canManage && (canManageShared || editableBranches.length > 0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!showForm || !dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, [showForm]);

  const load = useCallback(async () => {
    setHasLoaded(false);
    setAssets([]); setAreas([]); setBranches([]);
    if (!supabase || !organizationId) {
      setError(!supabase ? 'No hay una conexión activa para consultar los equipos.' : 'No se identificó una organización activa para consultar los equipos.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [assetResult, areaResult, branchResult] = await Promise.all([
        supabase.from('equipment_assets').select('*').eq('organization_id', organizationId).order('name'),
        supabase.from('equipment_areas').select('id,name,code').eq('organization_id', organizationId).eq('active', true).order('name'),
        supabase.from('branches').select('id,name').eq('organization_id', organizationId).eq('active', true).order('name'),
      ]);
      if (assetResult.error || areaResult.error || branchResult.error) throw assetResult.error || areaResult.error || branchResult.error;
      setAssets((assetResult.data || []) as Asset[]);
      setHasLoaded(true);
      setAreas((areaResult.data || []) as Area[]);
      setBranches((branchResult.data || []) as {id:string;name:string}[]);
    } catch (loadError) {
      const message = loadError && typeof loadError === 'object' && 'message' in loadError && typeof loadError.message === 'string'
        ? loadError.message
        : 'No se pudieron cargar los equipos.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [organizationId]);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => assets.filter(asset => {
    const query = term.toLocaleLowerCase();
    const matches = [asset.asset_code, asset.name, asset.manufacturer, asset.model, asset.serial_number, asset.equipment_type].join(' ').toLocaleLowerCase().includes(query);
    const matchesStatus = statusFilter === 'all'
      || (statusFilter === 'operational' && asset.status === 'Operativo')
      || (statusFilter === 'pending' && asset.status === 'Por verificar')
      || (statusFilter === 'attention' && ['En mantenimiento', 'Fuera de servicio'].includes(asset.status))
      || (statusFilter === 'retired' && asset.status === 'Retirado');
    return matches && (!areaFilter || asset.area_id === areaFilter) && (!branchFilter || asset.branch_id === branchFilter) && (!conditionFilter || asset.condition === conditionFilter) && matchesStatus;
  }), [assets, term, areaFilter, branchFilter, conditionFilter, statusFilter]);
  const areaName = (id: string | null) => id
    ? areas.find(area => area.id === id)?.name || 'Área asignada no disponible'
    : 'Área pendiente';
  const branchName = (id: string | null) => id
    ? visibleBranches.find(branch => branch.id === id)?.name || 'Sucursal asignada no disponible'
    : 'Sucursal pendiente';
  const canManageAsset = (asset: Asset) => hasPermission('inventory', 'edit', asset.branch_id);

  const assetActions = (asset: Asset): ContextMenuAction[] => [
    { kind: 'label', label: asset.asset_code, onSelect: () => {} },
    { label: 'Copiar código de activo', icon: <Copy size={14}/>, onSelect: () => {
      if (!navigator.clipboard?.writeText) { setInkMessage('El navegador no permitió copiar el código del equipo.'); return; }
      void navigator.clipboard.writeText(asset.asset_code).then(() => setInkMessage(`Código ${asset.asset_code} copiado.`)).catch(() => setInkMessage('No se pudo copiar el código del equipo.'));
    } },
    { label: 'Editar ficha del equipo', icon: <Pencil size={14}/>, onSelect: () => openEdit(asset), disabled: !canManageAsset(asset) },
  ];

  const openNew = () => { setEditing(null); setDraft({ ...fresh, branch_id: !canManageShared && editableBranches.length === 1 ? editableBranches[0].id : '' }); setConditionCustom(false); setShowForm(true); setError(''); };
  const openEdit = (asset: Asset) => {
    setEditing(asset.id);
    setDraft({ name: asset.name, equipment_type: asset.equipment_type, manufacturer: asset.manufacturer, model: asset.model, serial_number: asset.serial_number, status: asset.status, condition: asset.condition, area_id: asset.area_id || '', area_name: '', branch_id: asset.branch_id || '', location: asset.location || '', notes: asset.notes || '', reference_image_url: asset.reference_image_url || '' });
    setConditionCustom(!conditions.includes(asset.condition));
    setShowForm(true); setError('');
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !organizationId || !user || !canManage || !draft.name.trim()) return;
    setBusy(true); setError('');
    try {
      if (!canManageShared && !draft.branch_id) throw new Error('Selecciona una sucursal dentro de tu alcance antes de guardar.');
      if (!canManageShared && !editableBranches.some(branch => branch.id === draft.branch_id)) throw new Error('No tienes permiso para editar equipos en esa sucursal.');
      if (!canManageShared && draft.area_name.trim()) throw new Error('Solo un perfil con alcance de organización puede crear un área compartida.');
      let areaId = draft.area_id || null;
      if (!draft.area_id && draft.area_name.trim()) {
          const name = draft.area_name.trim();
          const code = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 48);
          if (!code) throw new Error('Escribe un nombre de área con letras o números.');
          const { data: existingArea, error: existingAreaError } = await supabase.from('equipment_areas').select('id').eq('organization_id', organizationId).eq('code', code).maybeSingle();
          if (existingAreaError) throw existingAreaError;
          if (existingArea) areaId = existingArea.id;
          else {
            const { data: savedArea, error: areaError } = await supabase.from('equipment_areas').insert({ organization_id: organizationId, code, name, active: true }).select('id').single();
            if (areaError) throw areaError;
            areaId = savedArea.id;
          }
      }
      const { area_name: _areaName, ...fields } = draft;
      const payload = { ...fields, area_id: areaId, branch_id: draft.branch_id || null, name: draft.name.trim(), manufacturer: draft.manufacturer.trim(), model: draft.model.trim(), serial_number: draft.serial_number.trim(), location: draft.location.trim(), notes: draft.notes.trim(), reference_image_url: draft.reference_image_url.trim() || null, updated_at: new Date().toISOString() };
      if (editing) {
        const { data: updated, error: updateError } = await supabase.from('equipment_assets').update(payload).eq('id', editing).eq('organization_id', organizationId).select('id').maybeSingle();
        if (updateError) throw updateError;
        if (!updated) throw new Error('No se guardó el equipo. Verifica tu permiso de edición y vuelve a intentar.');
      } else {
        const assetCode = `EQ-${Date.now().toString(36).toUpperCase()}`;
        const { error: insertError } = await supabase.from('equipment_assets').insert({ ...payload, organization_id: organizationId, asset_code: assetCode, created_by: user.id });
        if (insertError) throw insertError;
      }
      setShowForm(false); setDraft(fresh); setEditing(null); await load();
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'No se pudo guardar el equipo.'); }
    finally { setBusy(false); }
  };

  const stats = useMemo(() => ({
    total: assets.length,
    operational: assets.filter(row => row.status === 'Operativo').length,
    pending: assets.filter(row => row.status === 'Por verificar').length,
    maintenance: assets.filter(row => row.status === 'En mantenimiento' || row.status === 'Fuera de servicio').length,
  }), [assets]);
  const prepareInkCatalog = async () => {
    if (!supabase || !canManageShared || inkBusy) return;
    setInkBusy(true); setInkMessage('');
    const { data, error: seedError } = await supabase.rpc('seed_visualcorp_ink_inventory');
    if (seedError) { setInkBusy(false); setInkMessage(`No se pudo guardar el catálogo: ${seedError.message}`); return; }
    const { data: extras, error: extrasError } = await supabase.rpc('seed_visualcorp_ink_catalog_extensions');
    setInkBusy(false);
    if (extrasError) { setInkMessage(`Se guardó la primera parte del catálogo; falta T664 y tóner Ricoh: ${extrasError.message}`); return; }
    setInkMessage(`Catálogo preparado: ${(data?.items ?? 4) + (extras?.items ?? 2)} familias y ${(data?.variants ?? 13) + (extras?.variants ?? 8)} colores/tipos. No se creó saldo disponible; conteos y ubicación quedan pendientes.`);
  };

  return <main className="equipment-workspace">
    <nav className="equipment-subnav" aria-label="Secciones del inventario"><a href="/operaciones/inventario">Materiales y existencias</a><a className="active" href="/operaciones/equipos">Equipos y activos</a></nav>
    <header className="equipment-intro"><div><span className="eyebrow">ACTIVOS DURADEROS · POR ÁREA</span><h2>Equipos de Visual Corp</h2><p>Registra máquinas, computadoras, mobiliario y herramientas por área, sucursal y estado. Las fichas nuevas quedan pendientes de verificación hasta completar placa, ubicación y condición.</p></div>{canManageEquipment&&<button className="button button-dark" onClick={openNew}><Plus size={16}/> Añadir equipo</button>}</header>
    {error&&<div className="equipment-error" role="alert"><CircleAlert size={16}/>{error}</div>}
    <section className="equipment-ink-callout"><div><span className="eyebrow">CONSUMIBLES · TINTAS Y TÓNER</span><h3>Separar por tecnología, familia y color</h3><p>Prepara fichas para Galaxy TEE y DX-Eco, FUSION sublimación, Epson T544/T664 y tóner Ricoh MP C3503. El conteo escrito en la foto queda como referencia y no se convierte en saldo hasta confirmar sucursal y ubicación.</p>{inkMessage&&<small role="status">{inkMessage}</small>}</div><div className="equipment-ink-actions">{canManageShared&&<button className="button button-outline" onClick={prepareInkCatalog} disabled={inkBusy}>{inkBusy?'Preparando…':'Preparar catálogo de consumibles'}</button>}<a className="button button-dark" href="/operaciones/inventario">Abrir materiales y conteo</a></div></section>
    {hasLoaded && <section className="equipment-stats" aria-label="Filtros rápidos por estado">
      <button type="button" className={`${statusFilter === 'all' ? 'is-active' : ''} ${stats.total === 0 ? 'is-clear' : ''}`} aria-label={`Activos registrados: ${stats.total}. Mostrar todos los equipos.`} aria-pressed={statusFilter === 'all'} onClick={() => setStatusFilter('all')}><BriefcaseBusiness aria-hidden="true"/><span>Activos registrados</span><b>{stats.total}</b></button>
      <button type="button" className={`is-operational ${stats.operational === 0 ? 'is-clear' : ''} ${statusFilter === 'operational' ? 'is-active' : ''}`} aria-label={`Operativos: ${stats.operational}. ${stats.operational ? 'Mostrar equipos operativos.' : 'No hay equipos registrados como operativos.'}`} aria-pressed={statusFilter === 'operational'} onClick={() => setStatusFilter(current => current === 'operational' ? 'all' : 'operational')}><Computer aria-hidden="true"/><span>Operativos</span><b>{stats.operational}</b></button>
      <button type="button" className={`is-pending ${stats.pending === 0 ? 'is-clear' : ''} ${statusFilter === 'pending' ? 'is-active' : ''}`} aria-label={`Por verificar: ${stats.pending}. ${stats.pending ? 'Mostrar equipos pendientes de verificación.' : 'No hay equipos pendientes de verificación.'}`} aria-pressed={statusFilter === 'pending'} onClick={() => setStatusFilter(current => current === 'pending' ? 'all' : 'pending')}><CircleAlert aria-hidden="true"/><span>Por verificar</span><b>{stats.pending}</b></button>
      <button type="button" className={`is-attention ${stats.maintenance === 0 ? 'is-clear' : ''} ${statusFilter === 'attention' ? 'is-active' : ''}`} aria-label={`Requieren atención: ${stats.maintenance}. ${stats.maintenance ? 'Mostrar equipos en mantenimiento o fuera de servicio.' : 'No hay equipos en mantenimiento ni fuera de servicio.'}`} aria-pressed={statusFilter === 'attention'} onClick={() => setStatusFilter(current => current === 'attention' ? 'all' : 'attention')}><Wrench aria-hidden="true"/><span>Requieren atención</span><b>{stats.maintenance}</b></button>
    </section>}
    <section className="equipment-list panel"><div className="equipment-toolbar"><label className="equipment-search"><Search size={16}/><input value={term} onChange={event=>setTerm(event.target.value)} placeholder="Buscar nombre, marca, modelo o serie" aria-label="Buscar equipos"/></label><select value={areaFilter} onChange={event=>setAreaFilter(event.target.value)} aria-label="Filtrar por área"><option value="">Todas las áreas</option>{areas.map(area=><option key={area.id} value={area.id}>{area.name}</option>)}</select><select value={branchFilter} onChange={event=>setBranchFilter(event.target.value)} aria-label="Filtrar por sucursal"><option value="">Todas las sucursales</option>{visibleBranches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}</select><select value={conditionFilter} onChange={event=>setConditionFilter(event.target.value)} aria-label="Filtrar por condición"><option value="">Todas las condiciones</option>{conditions.map(condition=><option key={condition}>{condition}</option>)}</select><select value={statusFilter} onChange={event=>setStatusFilter(event.target.value as typeof statusFilter)} aria-label="Filtrar por estado"><option value="all">Todos los estados</option><option value="operational">Operativos</option><option value="pending">Por verificar</option><option value="attention">Requieren atención</option><option value="retired">Retirados</option></select><div className="equipment-view-toggle" role="group" aria-label="Presentación del inventario"><button type="button" aria-pressed={viewMode==='cards'} className={viewMode==='cards'?'is-active':''} onClick={()=>setViewMode('cards')} title="Tarjetas" aria-label="Ver equipos como tarjetas"><LayoutGrid size={15}/></button><button type="button" aria-pressed={viewMode==='table'} className={viewMode==='table'?'is-active':''} onClick={()=>setViewMode('table')} title="Tabla" aria-label="Ver equipos como tabla"><List size={15}/></button></div></div>
      {loading?<div className="equipment-empty" role="status"><Computer size={28}/><h3>Cargando equipos…</h3><p>Consultando las fichas de activos de la organización.</p></div>:filtered.length===0?<div className="equipment-empty"><Computer size={28}/><h3>{error&&!assets.length?'No se pudieron cargar los equipos':assets.length?'Sin coincidencias':'Empieza el inventario de equipos'}</h3><p>{error&&!assets.length?'Revisa el aviso anterior y vuelve a intentar.':assets.length?'Prueba otro término o área, o limpia los filtros.':'Añade las impresoras y máquinas identificadas, luego continúa con computadoras, mobiliario y herramientas.'}</p>{error&&!assets.length?<button type="button" className="button button-outline" onClick={() => void load()}>Reintentar</button>:assets.length>0?<button type="button" className="button button-outline" onClick={() => { setTerm(''); setAreaFilter(''); setBranchFilter(''); setConditionFilter(''); setStatusFilter('all'); }}>Limpiar filtros</button>:canManageEquipment&&<button className="button button-outline" onClick={openNew}><Plus size={15}/> Registrar primer equipo</button>}</div>:viewMode==='table'?<div className="equipment-table-wrap"><table className="equipment-table"><thead><tr><th>Activo</th><th>Tipo</th><th>Área / sucursal</th><th>Estado</th><th>Condición</th><th>Ubicación / serie</th><th>Acciones</th></tr></thead><tbody>{filtered.map(asset=><tr key={asset.id}><td><strong>{asset.name}</strong><small>{asset.asset_code} · {[asset.manufacturer,asset.model].filter(Boolean).join(' ')||'Sin marca o modelo'}</small></td><td>{asset.equipment_type}</td><td>{areaName(asset.area_id)}<small>{branchName(asset.branch_id)}</small></td><td><Badge tone={asset.status==='Operativo'?'success':asset.status==='Fuera de servicio'?'danger':asset.status==='En mantenimiento'?'warning':'info'}>{asset.status}</Badge></td><td>{asset.condition}</td><td>{asset.location||'Ubicación pendiente'}<small>{asset.serial_number||'Serie pendiente'}</small></td><td>{canManageAsset(asset)&&<button className="equipment-edit" onClick={()=>openEdit(asset)} aria-label={`Editar ${asset.name}`}><Pencil size={14}/> Editar</button>}</td></tr>)}</tbody></table></div>:<div className="equipment-grid">{filtered.map(asset=><ContextMenu className="equipment-card-context" key={asset.id} label={`Acciones para ${asset.name}`} actions={assetActions(asset)}><article className="equipment-card">
        {asset.reference_image_url?<img className="equipment-photo" src={asset.reference_image_url} alt={`Referencia visual: ${asset.name}`} loading="lazy"/>:<div className="equipment-photo equipment-photo-empty"><Printer size={26}/><span>Foto pendiente</span></div>}
        <div className="equipment-card-body"><div className="equipment-card-top"><span className="equipment-code">{asset.asset_code}</span><Badge className={`equipment-state is-${asset.status==='Operativo'?'operational':asset.status==='Por verificar'?'pending':asset.status==='En mantenimiento'?'maintenance':'offline'}`} tone={asset.status==='Operativo'?'success':asset.status==='Fuera de servicio'?'danger':asset.status==='En mantenimiento'?'warning':'info'}>{asset.status}</Badge></div><h3>{asset.name}</h3><p>{[asset.manufacturer,asset.model].filter(Boolean).join(' · ')||'Marca y modelo por identificar'}</p><div className="equipment-facts"><span>{areaName(asset.area_id)}</span><span>{branchName(asset.branch_id)}</span><span className={`equipment-condition is-${asset.condition.toLowerCase().replaceAll(' ','-')}`}>{asset.condition}</span></div>{asset.location&&<small>Ubicación: {asset.location}</small>}{asset.serial_number&&<small>Serie: {asset.serial_number}</small>}{asset.notes&&<p className="equipment-notes">{asset.notes}</p>}</div>
        {canManageAsset(asset)&&<button className="equipment-edit" onClick={()=>openEdit(asset)} aria-label={`Editar ${asset.name}`}><Pencil size={15}/> Editar ficha</button>}
      </article></ContextMenu>)}</div>}
    </section>
    <aside className="equipment-area-key"><strong>Áreas listas para organizar</strong><span>Impresión gran formato</span><span>Impresión digital</span><span>Sublimación</span><span>Cómputo</span><span>Láser</span><span>Equipos de taller</span><span>Acabados</span><small>Las áreas de equipos se administran por separado y pueden ampliarse con nombres propios.</small></aside>
    {showForm&&<dialog ref={dialogRef} className="equipment-modal-backdrop" aria-labelledby="equipment-form-title" onCancel={event=>{event.preventDefault();if(!busy)setShowForm(false);}} onMouseDown={event=>{if(event.target===event.currentTarget&&!busy)setShowForm(false);}}><form className="equipment-modal" onSubmit={save}><header><div><span className="eyebrow">FICHA DE ACTIVO</span><h2 id="equipment-form-title">{editing?'Editar equipo':'Registrar equipo'}</h2></div><button className="icon-button" type="button" onClick={()=>setShowForm(false)} aria-label="Cerrar" disabled={busy}><X size={18}/></button></header><div className="equipment-fields">
      <label>Nombre del equipo<input required maxLength={160} value={draft.name} onChange={event=>setDraft({...draft,name:event.target.value})} placeholder="Ej. Impresora de gran formato 01"/></label>
      <label>Tipo<select value={draft.equipment_type} onChange={event=>setDraft({...draft,equipment_type:event.target.value})}>{kinds.map(kind=><option key={kind}>{kind}</option>)}</select></label>
      <label>Área<select value={draft.area_id} onChange={event=>setDraft({...draft,area_id:event.target.value,area_name:''})}>{canManageShared?<option value="">Nueva área o pendiente…</option>:<option value="">Área pendiente</option>}{draft.area_id&&!areas.some(area=>area.id===draft.area_id)&&<option value={draft.area_id} disabled>Área asignada no disponible</option>}{areas.map(area=><option key={area.id} value={area.id}>{area.name}</option>)}</select>{canManageShared&&!draft.area_id?<input aria-label="Nombre de nueva área" maxLength={100} value={draft.area_name} onChange={event=>setDraft({...draft,area_name:event.target.value})} placeholder="Escribe el área o déjala pendiente"/>:!canManageShared&&<small>Las áreas compartidas las administra un perfil con alcance de organización.</small>}</label>
      <label>Sucursal<select required={!canManageShared} value={draft.branch_id} onChange={event=>setDraft({...draft,branch_id:event.target.value})}>{canManageShared?<option value="">Pendiente de asignar</option>:<option value="">Selecciona una sucursal de tu alcance</option>}{draft.branch_id&&!editableBranches.some(branch=>branch.id===draft.branch_id)&&<option value={draft.branch_id} disabled>Sucursal asignada no editable</option>}{editableBranches.map(branch=><option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
      <label>Marca<input maxLength={100} value={draft.manufacturer} onChange={event=>setDraft({...draft,manufacturer:event.target.value})} placeholder="Pendiente si no se lee la placa"/></label><label>Modelo<input maxLength={120} value={draft.model} onChange={event=>setDraft({...draft,model:event.target.value})} placeholder="Ej. MP C3503"/></label>
      <label>Número de serie<input maxLength={160} value={draft.serial_number} onChange={event=>setDraft({...draft,serial_number:event.target.value})} placeholder="Pendiente de revisar placa"/></label><label>Estado<select value={draft.status} onChange={event=>setDraft({...draft,status:event.target.value})}>{statuses.map(status=><option key={status}>{status}</option>)}</select></label>
      <label>Condición<select value={conditionCustom?'Otra':draft.condition} onChange={event=>{if(event.target.value==='Otra'){setConditionCustom(true);setDraft({...draft,condition:conditions.includes(draft.condition)?'':draft.condition});}else{setConditionCustom(false);setDraft({...draft,condition:event.target.value});}}}>{conditions.map(condition=><option key={condition}>{condition}</option>)}<option value="Otra">{conditionCustom&&draft.condition?`Otra: ${draft.condition}`:'Otra…'}</option></select>{conditionCustom&&<input maxLength={100} value={draft.condition} onChange={event=>setDraft({...draft,condition:event.target.value})} placeholder="Describe la condición"/>}</label><label>Ubicación<input maxLength={160} value={draft.location} onChange={event=>setDraft({...draft,location:event.target.value})} placeholder="Área, puesto o referencia interna"/></label>
      <label className="equipment-wide">Imagen de referencia<input value={draft.reference_image_url} onChange={event=>setDraft({...draft,reference_image_url:event.target.value})} placeholder="URL de imagen o ruta /inventory/..."/><small><Camera size={13}/> Usa fotos reales del equipo cuando estén guardadas en la biblioteca. Las imágenes de fabricante sirven solo como referencia, no prueban que sean el mismo equipo.</small></label>
      <label className="equipment-wide">Notas y especificaciones<textarea rows={3} maxLength={2000} value={draft.notes} onChange={event=>setDraft({...draft,notes:event.target.value})} placeholder="Capacidades, consumibles compatibles verificados, accesorios, mantenimiento…"/></label>
    </div>{error&&<div className="equipment-error" role="alert">{error}</div>}<footer><button type="button" className="button button-outline" onClick={()=>setShowForm(false)} disabled={busy}>Cancelar</button><button className="button button-dark" disabled={busy}>{busy?'Guardando…':'Guardar ficha'}</button></footer></form></dialog>}
  </main>;
}
