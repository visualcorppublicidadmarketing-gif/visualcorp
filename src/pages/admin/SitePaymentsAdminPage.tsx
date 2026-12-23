import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppFrame, PageHeading } from '../../app/layout';
import { useWorkspace } from '../../app/workspace';
import { useAuth } from '../../auth/AuthProvider';
import { PaymentMethodCard } from '../../components/payments/PaymentMethodCard';
import {
  ECUADOR_PAYMENT_PRESETS,
  PAYMENT_BRAND_LABELS,
  PAYMENT_KIND_LABELS,
  parseBankTextSnippet,
  processQrImageFile,
  type PaymentBrandScope,
  type PaymentMethodKind,
  type PaymentPageConfig,
  type PaymentPreset,
  type PublicPaymentMethod,
} from '../../lib/paymentPresets';
import {
  DEFAULT_PAYMENT_CONFIG,
  deletePaymentMethod,
  fetchAdminPaymentsData,
  reorderPaymentMethods,
  savePaymentPageConfig,
  setPaymentMethodsVisibility,
  uploadPaymentQrImage,
  upsertPaymentMethod,
} from '../../lib/publicPaymentsRepository';
import { SiteAdminNav } from './SiteAdminNav';
import './site-payments-admin.css';

function createEmptyMethod(
  sortOrder: number,
  defaults?: { beneficiary?: string; tax_id?: string },
): PublicPaymentMethod {
  return {
    id: `draft-${Date.now()}`,
    kind: 'bank_transfer',
    brand_scope: 'visual_corp',
    label: '',
    subtitle: '',
    badge: '',
    brand_color: '#64218c',
    account_type: 'Cuenta de ahorros',
    account_number: '',
    beneficiary: defaults?.beneficiary || '',
    tax_id: defaults?.tax_id || '',
    qr_image_url: '',
    payment_url: '',
    instructions: '',
    is_active: true,
    is_featured: false,
    sort_order: sortOrder,
  };
}

export function SitePaymentsAdminPage() {
  const { flash } = useWorkspace();
  const { organizationId, hasPermission } = useAuth();
  const canEdit = hasPermission('website', 'edit');

  const [methods, setMethods] = useState<PublicPaymentMethod[]>([]);
  const [config, setConfig] = useState<PaymentPageConfig>(DEFAULT_PAYMENT_CONFIG);
  const [tableReady, setTableReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [error, setError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [draft, setDraft] = useState<PublicPaymentMethod>(() => createEmptyMethod(0));
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [showConfigPanel, setShowConfigPanel] = useState(false);

  const [qrStatus, setQrStatus] = useState<{
    tone: 'idle' | 'ok' | 'warn' | 'error';
    message: string;
  }>({ tone: 'idle', message: '' });
  const [pendingQrBlob, setPendingQrBlob] = useState<Blob | null>(null);
  const [pendingQrName, setPendingQrName] = useState('');
  const [pendingQrPreview, setPendingQrPreview] = useState('');
  const [isDraggingQr, setIsDraggingQr] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const lastBankDefaults = useMemo(() => {
    const bank = methods.find((item) => item.kind === 'bank_transfer' && (item.beneficiary || item.tax_id));
    return {
      beneficiary: bank?.beneficiary || '',
      tax_id: bank?.tax_id || '',
    };
  }, [methods]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void fetchAdminPaymentsData(organizationId)
      .then((result) => {
        if (!active) return;
        setMethods(result.methods);
        setConfig(result.config);
        setTableReady(result.tableReady);
        if (result.methods.length) {
          setSelectedId(result.methods[0].id);
          setDraft({ ...result.methods[0] });
        } else {
          setSelectedId(null);
          setDraft(createEmptyMethod(0));
        }
      })
      .catch((err: any) => {
        if (!active) return;
        setError(err?.message || 'No se pudieron cargar los métodos de pago.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [organizationId]);

  useEffect(() => {
    return () => {
      if (pendingQrPreview) URL.revokeObjectURL(pendingQrPreview);
    };
  }, [pendingQrPreview]);

  const clearPendingQr = () => {
    if (pendingQrPreview) URL.revokeObjectURL(pendingQrPreview);
    setPendingQrBlob(null);
    setPendingQrName('');
    setPendingQrPreview('');
    setQrStatus({ tone: 'idle', message: '' });
  };

  const selectMethod = (method: PublicPaymentMethod) => {
    clearPendingQr();
    setConfirmDeleteId(null);
    setSelectedId(method.id);
    setDraft({ ...method });
    setError('');
  };

  const startFromPreset = (preset: PaymentPreset) => {
    clearPendingQr();
    setConfirmDeleteId(null);
    setSelectedId(null);
    setDraft({
      ...createEmptyMethod(methods.length, preset.kind === 'bank_transfer' ? lastBankDefaults : undefined),
      kind: preset.kind,
      brand_scope: preset.defaultBrandScope || 'visual_corp',
      label: preset.id === 'custom' ? '' : preset.label,
      subtitle: preset.subtitle,
      brand_color: preset.brand_color,
      badge: preset.badge,
      account_type: preset.account_type,
      instructions: preset.instructions,
    });
    setError('');
  };

  const duplicateMethod = (method: PublicPaymentMethod) => {
    clearPendingQr();
    setSelectedId(null);
    setDraft({
      ...method,
      id: `draft-${Date.now()}`,
      label: `${method.label} (copia)`,
      is_featured: false,
      sort_order: methods.length,
    });
    setError('');
  };

  const handleApplyPaste = () => {
    const parsed = parseBankTextSnippet(pasteText);
    if (!Object.keys(parsed).length) {
      setError('No se reconocieron datos bancarios en el texto pegado.');
      return;
    }
    clearPendingQr();
    setSelectedId(null);
    setDraft({
      ...createEmptyMethod(methods.length, lastBankDefaults),
      kind: parsed.kind || 'bank_transfer',
      label: parsed.label || '',
      subtitle: parsed.subtitle || '',
      brand_color: parsed.brand_color || '#64218c',
      badge: parsed.badge || '',
      account_type: parsed.account_type || 'Cuenta de ahorros',
      account_number: parsed.account_number || '',
      beneficiary: parsed.beneficiary || lastBankDefaults.beneficiary,
      tax_id: parsed.tax_id || lastBankDefaults.tax_id,
      payment_url: parsed.payment_url || '',
    });
    setPasteText('');
    setShowPasteBox(false);
    setError('');
    flash('Datos detectados. Revisa el formulario y pulsa Guardar.');
  };

  const handleQrFile = async (file: File | undefined | null) => {
    if (!file || !file.type.startsWith('image/')) {
      setQrStatus({ tone: 'error', message: 'Selecciona o pega una imagen PNG, JPG o WebP.' });
      return;
    }
    setQrStatus({ tone: 'idle', message: 'Analizando y recortando código QR...' });
    try {
      const processed = await processQrImageFile(file);
      if (pendingQrPreview) URL.revokeObjectURL(pendingQrPreview);
      setPendingQrBlob(processed.croppedBlob);
      setPendingQrName(file.name || 'qr-pago.png');
      setPendingQrPreview(processed.previewUrl);
      if (processed.wasAutoCropped && processed.qrPayload) {
        setQrStatus({
          tone: 'ok',
          message: 'QR verificado y recortado automáticamente con margen blanco.',
        });
      } else {
        setQrStatus({
          tone: 'warn',
          message: 'No se detectó un QR estándar; revisa la vista previa antes de guardar.',
        });
      }
    } catch (err: any) {
      setQrStatus({ tone: 'error', message: err?.message || 'No se pudo procesar la imagen del QR.' });
    }
  };

  const handleQrDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingQr(false);
    const file = event.dataTransfer.files?.[0];
    void handleQrFile(file);
  };

  const handleQrPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        event.preventDefault();
        void handleQrFile(item.getAsFile());
        return;
      }
    }
  };

  const handleSaveMethod = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEdit) return;
    if (!draft.label.trim()) {
      setError('Escribe el nombre del banco o método de pago.');
      return;
    }
    if (!tableReady) {
      setError('Aplica la migración SQL de pagos en Supabase antes de guardar cambios.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      let qrUrl = draft.qr_image_url;
      if (draft.kind === 'qr_wallet' && pendingQrBlob) {
        qrUrl = await uploadPaymentQrImage(pendingQrBlob, pendingQrName || `${draft.label}-qr.png`);
      }

      const saved = await upsertPaymentMethod(
        {
          ...draft,
          id: selectedId || undefined,
          qr_image_url: qrUrl,
        },
        organizationId,
      );

      setMethods((current) => {
        const exists = current.some((item) => item.id === saved.id);
        const next = exists
          ? current.map((item) => (item.id === saved.id ? saved : item))
          : [...current, saved];
        return next.sort((a, b) => a.sort_order - b.sort_order);
      });
      setSelectedId(saved.id);
      setDraft({ ...saved });
      clearPendingQr();
      flash(`Método «${saved.label}» guardado en /pagos.`);
    } catch (err: any) {
      setError(err?.message || 'No se pudo guardar el método de pago.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (method: PublicPaymentMethod) => {
    if (!canEdit || !tableReady) return;
    try {
      const updated = await upsertPaymentMethod(
        { ...method, is_active: !method.is_active },
        organizationId,
      );
      setMethods((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      if (selectedId === updated.id) setDraft({ ...updated });
      flash(updated.is_active ? `«${updated.label}» visible en /pagos.` : `«${updated.label}» oculto de /pagos.`);
    } catch (err: any) {
      setError(err?.message || 'No se pudo cambiar la visibilidad.');
    }
  };

  const handleBulkVisibility = async (ids: string[], nextActive: boolean, label: string) => {
    if (!canEdit || !tableReady || !ids.length) return;
    setBulkBusy(true);
    setError('');
    try {
      await setPaymentMethodsVisibility(ids, nextActive, organizationId);
      const idSet = new Set(ids);
      setMethods((current) =>
        current.map((item) => (idSet.has(item.id) ? { ...item, is_active: nextActive } : item)),
      );
      if (selectedId && idSet.has(selectedId)) {
        setDraft((d) => ({ ...d, is_active: nextActive }));
      }
      setSelectedIds(new Set());
      flash(
        nextActive
          ? `${ids.length} ${label} ahora visibles en /pagos.`
          : `${ids.length} ${label} ocultos de /pagos (conservados aquí).`,
      );
    } catch (err: any) {
      setError(err?.message || 'No se pudo actualizar la visibilidad.');
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === methods.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(methods.map((item) => item.id)));
    }
  };

  const visibilityGroups = useMemo(() => {
    const order: Array<{ kind: PaymentMethodKind; shortLabel: string }> = [
      { kind: 'qr_wallet', shortLabel: 'Deuna / QR' },
      { kind: 'bank_transfer', shortLabel: 'Transferencias' },
      { kind: 'payment_link', shortLabel: 'Links' },
      { kind: 'cash', shortLabel: 'Efectivo' },
    ];
    return order
      .map(({ kind, shortLabel }) => {
        const groupItems = methods.filter((m) => m.kind === kind);
        return {
          kind,
          shortLabel,
          ids: groupItems.map((m) => m.id),
          count: groupItems.length,
          hasActive: groupItems.some((m) => m.is_active),
        };
      })
      .filter((group) => group.count > 0);
  }, [methods]);

  const anyMethodActive = methods.some((m) => m.is_active);
  const activeMethodCount = methods.filter((m) => m.is_active).length;

  const handleMove = async (index: number, direction: -1 | 1) => {
    if (!canEdit || !tableReady) return;
    const target = index + direction;
    if (target < 0 || target >= methods.length) return;
    const next = [...methods];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    const reindexed = next.map((item, idx) => ({ ...item, sort_order: idx }));
    setMethods(reindexed);
    try {
      await reorderPaymentMethods(reindexed.map((item) => item.id), organizationId);
      flash('Orden actualizado.');
    } catch (err: any) {
      setError(err?.message || 'No se pudo guardar el nuevo orden.');
      setMethods(methods);
    }
  };

  const handleDelete = async (method: PublicPaymentMethod) => {
    if (!canEdit || !tableReady) return;
    try {
      await deletePaymentMethod(method.id, organizationId);
      setMethods((current) => current.filter((item) => item.id !== method.id));
      const remaining = methods.filter((item) => item.id !== method.id);
      setSelectedIds((current) => {
        const next = new Set(current);
        next.delete(method.id);
        return next;
      });
      setConfirmDeleteId(null);
      if (selectedId === method.id) {
        if (remaining.length) {
          setSelectedId(remaining[0].id);
          setDraft({ ...remaining[0] });
        } else {
          setSelectedId(null);
          setDraft(createEmptyMethod(0));
        }
      }
      flash(`Método «${method.label}» eliminado.`);
    } catch (err: any) {
      setError(err?.message || 'No se pudo eliminar el método.');
    }
  };

  const handleAddAdvisor = () => {
    setConfig((c) => ({
      ...c,
      receiptAdvisors: [
        ...(c.receiptAdvisors || []),
        {
          id: `adv-${Date.now()}`,
          label: `Asesora ${(c.receiptAdvisors?.length || 0) + 1}`,
          phone: '',
          brand_scope: 'visual_corp',
          is_active: true,
        },
      ],
    }));
  };

  const handleUpdateAdvisor = (
    id: string,
    patch: Partial<{ label: string; phone: string; brand_scope: PaymentBrandScope; is_active: boolean }>,
  ) => {
    setConfig((c) => ({
      ...c,
      receiptAdvisors: (c.receiptAdvisors || []).map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    }));
  };

  const handleRemoveAdvisor = (id: string) => {
    setConfig((c) => ({
      ...c,
      receiptAdvisors: (c.receiptAdvisors || []).filter((item) => item.id !== id),
    }));
  };

  const handleSaveConfig = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEdit || !tableReady) return;
    setSavingConfig(true);
    setError('');
    try {
      const cleanedAdvisors = (config.receiptAdvisors || []).filter((a) => a.phone.trim());
      const nextConfig: PaymentPageConfig = {
        ...config,
        receiptAdvisors: cleanedAdvisors,
        receiptWhatsapp: cleanedAdvisors[0]?.phone.trim() || config.receiptWhatsapp,
      };
      await savePaymentPageConfig(nextConfig, organizationId);
      setConfig(nextConfig);
      flash('Configuración de comprobantes y asesoras guardada.');
    } catch (err: any) {
      setError(err?.message || 'No se pudo guardar la configuración.');
    } finally {
      setSavingConfig(false);
    }
  };

  const previewMethod: PublicPaymentMethod = {
    ...draft,
    qr_image_url: pendingQrPreview || draft.qr_image_url,
  };

  return (
    <AppFrame area="admin">
      <PageHeading
        eyebrow="EDITOR DEL SITIO"
        title="Pagos web"
        description="Agrega, edita, pausa o reordena cuentas bancarias, Deuna y enlaces de pago para Visual Corp y Gigaprint."
        action={
          <div className="pm-admin-head-actions">
            <button
              type="button"
              className="pm-admin-btn is-primary"
              onClick={() => startFromPreset(ECUADOR_PAYMENT_PRESETS[0])}
              disabled={!canEdit}
            >
              <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>Agregar método</span>
            </button>
            <Link className="pm-admin-btn" to="/pagos" target="_blank" rel="noreferrer">
              <span>Ver /pagos</span>
              <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
        }
      />

      <SiteAdminNav active="/admin/pagos" />

      {!tableReady && (
        <div className="pm-admin-banner is-warn" role="status">
          <AlertTriangle size={17} strokeWidth={1.75} aria-hidden="true" />
          <div>
            <strong>Base de datos pendiente de migración.</strong>
            <p>
              La vista pública usa hoy los datos de respaldo. Aplica{' '}
              <code>supabase/migrations/20261223100000_public_payment_methods.sql</code> en Supabase para guardar cambios desde este panel.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="pm-admin-banner is-error" role="alert">
          <AlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="pm-admin-grid">
        <section className="pm-admin-column">
          <div className="pm-admin-panel">
            <div className="pm-admin-panel-head">
              <h2>Plantillas rápidas (Ecuador)</h2>
              <button
                type="button"
                className="pm-admin-link-btn"
                onClick={() => setShowPasteBox((v) => !v)}
              >
                <ClipboardPaste size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>Pegar datos de WhatsApp</span>
              </button>
            </div>

            <div className="pm-admin-presets">
              {ECUADOR_PAYMENT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="pm-admin-preset-btn"
                  onClick={() => startFromPreset(preset)}
                  disabled={!canEdit}
                >
                  <span
                    className="pm-admin-preset-swatch"
                    style={{ backgroundColor: preset.brand_color }}
                    aria-hidden="true"
                  />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>

            {showPasteBox && (
              <div className="pm-admin-paste-box">
                <label htmlFor="pm-paste-input">
                  Pega el texto con los datos bancarios y lo rellenamos por ti:
                </label>
                <textarea
                  id="pm-paste-input"
                  rows={4}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={'Ej.\nBanco Pichincha\nCuenta de ahorros: 2201234567\nTitular: SAROMPRINTER S.A.S.\nRUC: 0993383283001'}
                />
                <div className="pm-admin-paste-actions">
                  <button
                    type="button"
                    className="pm-admin-btn is-primary"
                    onClick={handleApplyPaste}
                  >
                    Detectar datos
                  </button>
                  <button
                    type="button"
                    className="pm-admin-btn"
                    onClick={() => setShowPasteBox(false)}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="pm-admin-panel">
            <div className="pm-admin-panel-head">
              <div>
                <h2>Métodos configurados ({methods.length})</h2>
                <span className="pm-admin-muted-text">
                  {activeMethodCount} visibles · {methods.length - activeMethodCount} ocultos en /pagos
                </span>
              </div>
              {methods.length > 1 && (
                <button
                  type="button"
                  className="pm-admin-link-btn"
                  onClick={toggleSelectAll}
                  disabled={!canEdit || !tableReady}
                >
                  {selectedIds.size === methods.length ? 'Deseleccionar todos' : 'Seleccionar todos'}
                </button>
              )}
            </div>

            {methods.length > 0 && (
              <div className="pm-admin-vis-bar" aria-label="Acciones rápidas de visibilidad">
                <span className="pm-admin-vis-label">Visibilidad rápida:</span>
                <button
                  type="button"
                  className={`pm-admin-vis-chip ${anyMethodActive ? '' : 'is-hidden-state'}`}
                  disabled={!canEdit || !tableReady || bulkBusy}
                  onClick={() =>
                    void handleBulkVisibility(
                      methods.map((m) => m.id),
                      !anyMethodActive,
                      methods.length === 1 ? 'método' : 'métodos',
                    )
                  }
                >
                  {anyMethodActive ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                  <span>{anyMethodActive ? 'Ocultar todos' : 'Mostrar todos'}</span>
                </button>
                {visibilityGroups.map((group) => (
                  <button
                    key={group.kind}
                    type="button"
                    className={`pm-admin-vis-chip ${group.hasActive ? '' : 'is-hidden-state'}`}
                    disabled={!canEdit || !tableReady || bulkBusy}
                    onClick={() =>
                      void handleBulkVisibility(
                        group.ids,
                        !group.hasActive,
                        group.count === 1 ? `método de ${group.shortLabel}` : `métodos de ${group.shortLabel}`,
                      )
                    }
                  >
                    {group.hasActive ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                    <span>
                      {group.hasActive ? `Ocultar ${group.shortLabel}` : `Mostrar ${group.shortLabel}`} ({group.count})
                    </span>
                  </button>
                ))}
              </div>
            )}

            {selectedIds.size > 0 && (
              <div className="pm-admin-selection-bar" role="region" aria-label="Acciones para seleccionados">
                <strong>
                  {selectedIds.size} {selectedIds.size === 1 ? 'seleccionado' : 'seleccionados'}
                </strong>
                <div className="pm-admin-selection-actions">
                  <button
                    type="button"
                    className="pm-admin-btn"
                    disabled={!canEdit || !tableReady || bulkBusy}
                    onClick={() =>
                      void handleBulkVisibility(
                        Array.from(selectedIds),
                        false,
                        selectedIds.size === 1 ? 'método seleccionado' : 'métodos seleccionados',
                      )
                    }
                  >
                    <EyeOff size={14} aria-hidden="true" />
                    <span>Ocultar seleccionados</span>
                  </button>
                  <button
                    type="button"
                    className="pm-admin-btn"
                    disabled={!canEdit || !tableReady || bulkBusy}
                    onClick={() =>
                      void handleBulkVisibility(
                        Array.from(selectedIds),
                        true,
                        selectedIds.size === 1 ? 'método seleccionado' : 'métodos seleccionados',
                      )
                    }
                  >
                    <Eye size={14} aria-hidden="true" />
                    <span>Mostrar seleccionados</span>
                  </button>
                  <button
                    type="button"
                    className="pm-admin-link-btn"
                    onClick={() => setSelectedIds(new Set())}
                  >
                    Limpiar
                  </button>
                </div>
              </div>
            )}

            {loading ? (
              <p className="pm-admin-muted-text">Cargando métodos de pago...</p>
            ) : !methods.length ? (
              <p className="pm-admin-muted-text">Todavía no hay métodos guardados. Elige una plantilla arriba.</p>
            ) : (
              <ul className="pm-admin-list">
                {methods.map((method, index) => {
                  const isSelected = selectedId === method.id;
                  const isChecked = selectedIds.has(method.id);
                  return (
                    <li
                      key={method.id}
                      className={`pm-admin-row ${isSelected ? 'is-selected' : ''} ${!method.is_active ? 'is-paused' : ''}`}
                    >
                      <input
                        type="checkbox"
                        className="pm-admin-row-check"
                        checked={isChecked}
                        onChange={() => toggleSelectRow(method.id)}
                        disabled={!canEdit || !tableReady}
                        aria-label={`Seleccionar ${method.label}`}
                      />
                      <button
                        type="button"
                        className="pm-admin-row-select"
                        onClick={() => selectMethod(method)}
                      >
                        <span
                          className="pm-admin-row-swatch"
                          style={{ backgroundColor: method.brand_color || '#64218c' }}
                          aria-hidden="true"
                        />
                        <span className="pm-admin-row-info">
                          <strong>{method.label}</strong>
                          <span>
                            {PAYMENT_KIND_LABELS[method.kind]}
                            {method.account_number ? ` · ${method.account_number}` : ''}
                          </span>
                        </span>
                        <span className={`pm-admin-brand-tag is-${method.brand_scope}`}>
                          {PAYMENT_BRAND_LABELS[method.brand_scope]}
                        </span>
                      </button>

                      <div className="pm-admin-row-actions">
                        <button
                          type="button"
                          className={`pm-admin-vis-pill ${method.is_active ? 'is-visible' : 'is-hidden'}`}
                          onClick={() => void handleToggleActive(method)}
                          disabled={!canEdit || !tableReady}
                          aria-pressed={method.is_active}
                          aria-label={method.is_active ? `Ocultar ${method.label} de /pagos` : `Mostrar ${method.label} en /pagos`}
                          title={method.is_active ? 'Ocultar sin eliminar' : 'Volver a mostrar en /pagos'}
                        >
                          {method.is_active ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />}
                          <span>{method.is_active ? 'Visible' : 'Oculto'}</span>
                        </button>
                        <button
                          type="button"
                          className="pm-admin-icon-btn"
                          onClick={() => void handleMove(index, -1)}
                          disabled={!canEdit || !tableReady || index === 0}
                          aria-label={`Subir ${method.label}`}
                          title="Subir"
                        >
                          <ArrowUp size={15} />
                        </button>
                        <button
                          type="button"
                          className="pm-admin-icon-btn"
                          onClick={() => void handleMove(index, 1)}
                          disabled={!canEdit || !tableReady || index === methods.length - 1}
                          aria-label={`Bajar ${method.label}`}
                          title="Bajar"
                        >
                          <ArrowDown size={15} />
                        </button>
                        <button
                          type="button"
                          className="pm-admin-icon-btn"
                          onClick={() => duplicateMethod(method)}
                          disabled={!canEdit}
                          aria-label={`Duplicar ${method.label}`}
                          title="Duplicar"
                        >
                          <Copy size={15} />
                        </button>
                        {confirmDeleteId === method.id ? (
                          <button
                            type="button"
                            className="pm-admin-btn is-danger-sm"
                            onClick={() => void handleDelete(method)}
                            disabled={!canEdit || !tableReady}
                          >
                            Confirmar
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="pm-admin-icon-btn is-danger"
                            onClick={() => setConfirmDeleteId(method.id)}
                            disabled={!canEdit || !tableReady}
                            aria-label={`Eliminar ${method.label}`}
                            title="Eliminar"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="pm-admin-panel">
            <button
              type="button"
              className="pm-admin-collapse-toggle"
              aria-expanded={showConfigPanel}
              onClick={() => setShowConfigPanel((v) => !v)}
            >
              <span>Asesoras WhatsApp, correo y cabecera</span>
              <span className="pm-admin-muted-text">{showConfigPanel ? 'Ocultar' : 'Configurar'}</span>
            </button>

            {showConfigPanel && (
              <form className="pm-admin-form" onSubmit={(e) => void handleSaveConfig(e)}>
                <div className="pm-admin-advisors-section">
                  <div className="pm-admin-panel-head">
                    <span className="pm-admin-section-label">WhatsApp de asesoras (comprobantes)</span>
                    <button
                      type="button"
                      className="pm-admin-link-btn"
                      onClick={handleAddAdvisor}
                      disabled={!canEdit}
                    >
                      <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
                      <span>Agregar asesora</span>
                    </button>
                  </div>

                  <div className="pm-admin-advisors-list">
                    {(config.receiptAdvisors || []).map((advisor) => {
                      const advisorActive = advisor.is_active !== false;
                      return (
                        <div key={advisor.id} className={`pm-admin-advisor-row ${advisorActive ? '' : 'is-hidden'}`}>
                          <input
                            type="text"
                            value={advisor.label}
                            onChange={(e) => handleUpdateAdvisor(advisor.id, { label: e.target.value })}
                            placeholder="Nombre o etiqueta"
                            aria-label="Nombre de la asesora"
                          />
                          <input
                            type="text"
                            value={advisor.phone}
                            onChange={(e) => handleUpdateAdvisor(advisor.id, { phone: e.target.value })}
                            placeholder="0991234567"
                            aria-label="Número WhatsApp de la asesora"
                          />
                          <select
                            value={advisor.brand_scope}
                            onChange={(e) =>
                              handleUpdateAdvisor(advisor.id, {
                                brand_scope: e.target.value as PaymentBrandScope,
                              })
                            }
                            aria-label="Marca de la asesora"
                          >
                            <option value="visual_corp">Visual Corp</option>
                            <option value="gigaprint">Gigaprint</option>
                            <option value="all">Ambas</option>
                          </select>
                          <button
                            type="button"
                            className={`pm-admin-vis-pill ${advisorActive ? 'is-visible' : 'is-hidden'}`}
                            onClick={() => handleUpdateAdvisor(advisor.id, { is_active: !advisorActive })}
                            disabled={!canEdit}
                            aria-pressed={advisorActive}
                            aria-label={advisorActive ? `Ocultar ${advisor.label}` : `Mostrar ${advisor.label}`}
                            title={advisorActive ? 'Ocultar sin eliminar' : 'Mostrar en /pagos'}
                          >
                            {advisorActive ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />}
                            <span>{advisorActive ? 'Visible' : 'Oculto'}</span>
                          </button>
                          <button
                            type="button"
                            className="pm-admin-icon-btn is-danger"
                            onClick={() => handleRemoveAdvisor(advisor.id)}
                            disabled={!canEdit}
                            aria-label={`Quitar ${advisor.label}`}
                            title="Quitar"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <label className="pm-admin-field">
                  <span>Correo secundario</span>
                  <input
                    type="email"
                    value={config.receiptEmail}
                    onChange={(e) => setConfig((c) => ({ ...c, receiptEmail: e.target.value }))}
                    placeholder="correo@visualcorp.ec"
                  />
                </label>

                <label className="pm-admin-field">
                  <span>Título principal de /pagos</span>
                  <input
                    type="text"
                    value={config.heroTitle}
                    onChange={(e) => setConfig((c) => ({ ...c, heroTitle: e.target.value }))}
                  />
                </label>

                <label className="pm-admin-field">
                  <span>Descripción breve</span>
                  <textarea
                    rows={2}
                    value={config.heroSubtitle}
                    onChange={(e) => setConfig((c) => ({ ...c, heroSubtitle: e.target.value }))}
                  />
                </label>

                <div className="pm-admin-field-grid">
                  <label className="pm-admin-field">
                    <span>Dirección Visual Corp</span>
                    <input
                      type="text"
                      value={config.serviceAddress}
                      onChange={(e) => setConfig((c) => ({ ...c, serviceAddress: e.target.value }))}
                    />
                  </label>
                  <label className="pm-admin-field">
                    <span>Dirección Gigaprint</span>
                    <input
                      type="text"
                      value={config.gigaprintAddress}
                      onChange={(e) => setConfig((c) => ({ ...c, gigaprintAddress: e.target.value }))}
                    />
                  </label>
                </div>

                <div className="pm-admin-form-actions">
                  <button
                    type="submit"
                    className="pm-admin-btn is-primary"
                    disabled={!canEdit || !tableReady || savingConfig}
                  >
                    <Save size={15} strokeWidth={1.75} aria-hidden="true" />
                    <span>{savingConfig ? 'Guardando...' : 'Guardar configuración'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>

        <section className="pm-admin-column pm-admin-editor-col">
          <div className="pm-admin-panel">
            <div className="pm-admin-panel-head">
              <h2>{selectedId ? `Editar: ${draft.label || 'Método'}` : 'Nuevo método de pago'}</h2>
              <span className="pm-admin-muted-text">
                {draft.is_active ? 'Visible en /pagos' : 'Pausado'}
              </span>
            </div>

            <form className="pm-admin-form" onSubmit={(e) => void handleSaveMethod(e)}>
              <div className="pm-admin-field-grid">
                <label className="pm-admin-field">
                  <span>Tipo de método</span>
                  <select
                    value={draft.kind}
                    onChange={(e) => {
                      clearPendingQr();
                      setDraft((d) => ({ ...d, kind: e.target.value as PaymentMethodKind }));
                    }}
                  >
                    <option value="bank_transfer">Transferencia bancaria</option>
                    <option value="qr_wallet">Billetera QR / Deuna</option>
                    <option value="payment_link">Link de pago (PayPhone, etc.)</option>
                    <option value="cash">Efectivo / presencial</option>
                  </select>
                </label>

                <label className="pm-admin-field">
                  <span>Marca / sucursal</span>
                  <select
                    value={draft.brand_scope}
                    onChange={(e) => setDraft((d) => ({ ...d, brand_scope: e.target.value as PaymentBrandScope }))}
                  >
                    <option value="visual_corp">Visual Corp</option>
                    <option value="gigaprint">Gigaprint</option>
                    <option value="all">Ambas marcas</option>
                  </select>
                </label>
              </div>

              <div className="pm-admin-field-grid">
                <label className="pm-admin-field">
                  <span>Nombre visible</span>
                  <input
                    type="text"
                    required
                    value={draft.label}
                    onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
                    placeholder={draft.kind === 'bank_transfer' ? 'Ej. Banco Pichincha' : 'Ej. Deuna!'}
                  />
                </label>
                <label className="pm-admin-field">
                  <span>Subtítulo corto</span>
                  <input
                    type="text"
                    value={draft.subtitle}
                    onChange={(e) => setDraft((d) => ({ ...d, subtitle: e.target.value }))}
                    placeholder="Ej. Grupo Promerica"
                  />
                </label>
              </div>

              <div className="pm-admin-field-grid">
                <label className="pm-admin-field">
                  <span>Etiqueta corta</span>
                  <input
                    type="text"
                    value={draft.badge}
                    onChange={(e) => setDraft((d) => ({ ...d, badge: e.target.value }))}
                    placeholder="Ej. Principal, Ahorros, QR"
                  />
                </label>
                <label className="pm-admin-field">
                  <span>Color de entidad</span>
                  <div className="pm-admin-color-row">
                    <input
                      type="color"
                      value={draft.brand_color || '#64218c'}
                      onChange={(e) => setDraft((d) => ({ ...d, brand_color: e.target.value }))}
                      aria-label="Color de entidad"
                    />
                    <input
                      type="text"
                      value={draft.brand_color}
                      onChange={(e) => setDraft((d) => ({ ...d, brand_color: e.target.value }))}
                    />
                  </div>
                </label>
              </div>

              {draft.kind === 'bank_transfer' && (
                <>
                  <div className="pm-admin-field-grid">
                    <label className="pm-admin-field">
                      <span>Número de cuenta</span>
                      <input
                        type="text"
                        value={draft.account_number}
                        onChange={(e) => setDraft((d) => ({ ...d, account_number: e.target.value }))}
                        placeholder="12006874466"
                      />
                    </label>
                    <label className="pm-admin-field">
                      <span>Tipo de cuenta</span>
                      <select
                        value={draft.account_type || 'Cuenta de ahorros'}
                        onChange={(e) => setDraft((d) => ({ ...d, account_type: e.target.value }))}
                      >
                        <option value="Cuenta de ahorros">Cuenta de ahorros</option>
                        <option value="Cuenta corriente">Cuenta corriente</option>
                      </select>
                    </label>
                  </div>
                  <div className="pm-admin-field-grid">
                    <label className="pm-admin-field">
                      <span>Titular</span>
                      <input
                        type="text"
                        value={draft.beneficiary}
                        onChange={(e) => setDraft((d) => ({ ...d, beneficiary: e.target.value }))}
                        placeholder="SAROMPRINTER S.A.S."
                      />
                    </label>
                    <label className="pm-admin-field">
                      <span>RUC / Cédula</span>
                      <input
                        type="text"
                        value={draft.tax_id}
                        onChange={(e) => setDraft((d) => ({ ...d, tax_id: e.target.value }))}
                        placeholder="0993383283001"
                      />
                    </label>
                  </div>
                </>
              )}

              {draft.kind === 'qr_wallet' && (
                <>
                  <div className="pm-admin-field-grid">
                    <label className="pm-admin-field">
                      <span>Número para pagar</span>
                      <input
                        type="text"
                        value={draft.account_number}
                        onChange={(e) => setDraft((d) => ({ ...d, account_number: e.target.value }))}
                        placeholder="7701974427"
                      />
                    </label>
                    <label className="pm-admin-field">
                      <span>Beneficiario (opcional)</span>
                      <input
                        type="text"
                        value={draft.beneficiary}
                        onChange={(e) => setDraft((d) => ({ ...d, beneficiary: e.target.value }))}
                      />
                    </label>
                  </div>

                  <div
                    className={`pm-admin-qr-drop ${isDraggingQr ? 'is-dragging' : ''}`}
                    tabIndex={0}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingQr(true);
                    }}
                    onDragLeave={() => setIsDraggingQr(false)}
                    onDrop={handleQrDrop}
                    onPaste={handleQrPaste}
                  >
                    <Upload size={18} strokeWidth={1.75} aria-hidden="true" />
                    <div>
                      <strong>Sube, arrastra o pega (Ctrl+V) la captura del QR</strong>
                      <p>Si es una captura de pantalla de Deuna, la recortamos y verificamos automáticamente.</p>
                    </div>
                    <button
                      type="button"
                      className="pm-admin-btn"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Elegir imagen
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      hidden
                      onChange={(e) => void handleQrFile(e.target.files?.[0])}
                    />
                  </div>

                  {qrStatus.message && (
                    <p className={`pm-admin-qr-status is-${qrStatus.tone}`} role="status">
                      {qrStatus.tone === 'ok' && <CheckCircle2 size={14} aria-hidden="true" />}
                      {qrStatus.message}
                    </p>
                  )}
                </>
              )}

              {draft.kind === 'payment_link' && (
                <>
                  <label className="pm-admin-field">
                    <span>Enlace de pago (https://)</span>
                    <input
                      type="url"
                      value={draft.payment_url}
                      onChange={(e) => setDraft((d) => ({ ...d, payment_url: e.target.value }))}
                      placeholder="https://pay.payphonetodoesposible.com/..."
                    />
                  </label>
                  <label className="pm-admin-field">
                    <span>Beneficiario (opcional)</span>
                    <input
                      type="text"
                      value={draft.beneficiary}
                      onChange={(e) => setDraft((d) => ({ ...d, beneficiary: e.target.value }))}
                    />
                  </label>
                </>
              )}

              {draft.kind === 'cash' && (
                <label className="pm-admin-field">
                  <span>Sucursal / referencia</span>
                  <input
                    type="text"
                    value={draft.beneficiary}
                    onChange={(e) => setDraft((d) => ({ ...d, beneficiary: e.target.value }))}
                    placeholder="Ej. Caja principal Milagro"
                  />
                </label>
              )}

              <label className="pm-admin-field">
                <span>Nota o instrucción breve</span>
                <textarea
                  rows={2}
                  value={draft.instructions}
                  onChange={(e) => setDraft((d) => ({ ...d, instructions: e.target.value }))}
                />
              </label>

              <div className="pm-admin-checks">
                <label>
                  <input
                    type="checkbox"
                    checked={draft.is_active}
                    onChange={(e) => setDraft((d) => ({ ...d, is_active: e.target.checked }))}
                  />
                  <span>Visible en /pagos</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.is_featured}
                    onChange={(e) => setDraft((d) => ({ ...d, is_featured: e.target.checked }))}
                  />
                  <span>Destacar como principal</span>
                </label>
              </div>

              <div className="pm-admin-form-actions">
                <button
                  type="submit"
                  className="pm-admin-btn is-primary"
                  disabled={!canEdit || !tableReady || saving}
                >
                  <Save size={15} strokeWidth={1.75} aria-hidden="true" />
                  <span>{saving ? 'Guardando...' : selectedId ? 'Guardar cambios' : 'Crear método'}</span>
                </button>
              </div>
            </form>
          </div>

          <div className="pm-admin-preview-wrap">
            <span className="pm-admin-preview-label">Vista previa exacta del cliente</span>
            <PaymentMethodCard method={previewMethod} isPreview showBrandTag />
          </div>
        </section>
      </div>
    </AppFrame>
  );
}

export default SitePaymentsAdminPage;
