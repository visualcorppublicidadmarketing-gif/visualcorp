import { useSalesAdvisor } from '../../hooks/useSalesAdvisor';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Calculator,
  Check,
  Copy,
  FileText,
  RefreshCw,
  Ruler,
  ShoppingCart,
  Tag,
} from 'lucide-react';
import { AppFrame, PageHeading } from '../../app/layout';
import { formatMoney, useWorkspace } from '../../app/workspace';
import { QuoteProductPicker } from '../../components/QuoteProductPicker';
import { useAdvisorProductFavorites } from '../../hooks/useAdvisorProductFavorites';
import { calculateQuotePrice, getQuoteBasis, quoteTiers } from '../../lib/quotePricing';
import { buildOperationalQuoteWhatsAppMessage, copyTextToClipboard } from '../../lib/whatsapp';
import { useAuth } from '../../auth/AuthProvider';
import {
  calculateCommercialFinishing,
  emptyCommercialFinishing,
  sanitizeCommercialFinishing,
} from '../../lib/commercialFinishing';
import { CommercialFinishingControls } from '../../components/CommercialFinishingControls';
import { ModuleSubTabs, QUOTES_SUB_TABS } from '../../components/ui/ModuleSubTabs';
import { Dialog } from '../../components/ui/OperationalKit';
import { LabelStudio, type LabelOrderPayload } from '../../features/tools/label-studio/LabelStudio';
import {
  isServiceLikeCatalogProduct,
  resolveAutoOptionChoice,
  resolveConfiguredTaxRate,
  saveCommercialHandoff,
} from '../../lib/commercialHandoff';
import './express-calculator.css';

const AREA_PRESETS = [
  { width: 100, height: 100, label: '1 × 1 m' },
  { width: 200, height: 100, label: '2 × 1 m' },
  { width: 300, height: 100, label: '3 × 1 m' },
  { width: 80, height: 200, label: '80 × 200 cm' },
  { width: 120, height: 80, label: '120 × 80 cm' },
  { width: 60, height: 40, label: '60 × 40 cm' },
];

const QUANTITY_PRESETS = [1, 2, 5, 10, 25, 50];
const DISCOUNT_PRESETS = [0, 5, 10, 15];

const roundMoney = (value: number) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export function ExpressCalculatorPage() {
  const navigate = useNavigate();
  const { organizationId, user } = useAuth();
  const salesAdvisor = useSalesAdvisor();
  const { data } = useWorkspace();
  const { favoriteIds, toggleFavorite } = useAdvisorProductFavorites(organizationId, user?.id);

  const catalog = useMemo(() => (Array.isArray(data?.catalog) ? data.catalog : []), [data?.catalog]);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [widthCm, setWidthCm] = useState<string>('100');
  const [heightCm, setHeightCm] = useState<string>('100');
  const [quantity, setQuantity] = useState<string>('1');
  const [priceTier, setPriceTier] = useState<string>('pvp');
  const [selectedOption, setSelectedOption] = useState<string>('');
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [applyIva, setApplyIva] = useState<boolean>(true);
  const [finishing, setFinishing] = useState(() => ({ ...emptyCommercialFinishing }));
  const [copied, setCopied] = useState<boolean>(false);
  const [copyError, setCopyError] = useState<string>('');
  const [showLabelStudio, setShowLabelStudio] = useState<boolean>(false);

  const selectedProduct = useMemo(
    () => catalog.find((item: any) => item.id === selectedProductId),
    [catalog, selectedProductId],
  );

  const isAreaMode = selectedProduct?.mode === 'area';
  const widthNum = Math.max(0, Number(widthCm) || 0);
  const heightNum = Math.max(0, Number(heightCm) || 0);
  const parsedQty = Number(quantity);
  const validQty = quantity.trim() !== '' && Number.isSafeInteger(parsedQty) && parsedQty >= 1;
  const qtyNum = validQty ? parsedQty : 0;
  const invalidQtyNotice = quantity.trim() !== '' && !validQty
    ? 'Ingresa una cantidad entera positiva (ej. 1, 5, 10).'
    : '';

  const areaPerPiece = isAreaMode && widthNum > 0 && heightNum > 0
    ? (widthNum * heightNum) / 10000
    : 0;
  const totalArea = roundMoney(areaPerPiece * Math.max(1, qtyNum));

  const basis = selectedProduct
    ? getQuoteBasis(selectedProduct, {
        quantity: Math.max(1, qtyNum),
        area: areaPerPiece,
      })
    : 0;

  const availableOptions: Array<{ label: string; price?: number }> = useMemo(() => {
    const opts = Array.isArray(selectedProduct?.optionPrices) ? selectedProduct.optionPrices : [];
    const isService = isServiceLikeCatalogProduct(selectedProduct);
    return isService ? opts.filter((opt: any) => opt?.label !== 'Cambio adicional') : opts;
  }, [selectedProduct]);

  const effectiveOption = useMemo(
    () => resolveAutoOptionChoice(selectedProduct, selectedOption),
    [selectedProduct, selectedOption],
  );

  const validSize = !isAreaMode || (widthNum > 0 && heightNum > 0);

  const baseSubtotal = useMemo(() => {
    if (!selectedProduct || !validSize || !validQty || basis <= 0) return null;
    const raw = calculateQuotePrice(selectedProduct, priceTier, basis, effectiveOption);
    return raw !== null ? roundMoney(raw) : null;
  }, [selectedProduct, validSize, validQty, basis, priceTier, effectiveOption]);

  const finishingPrices = (data?.calculatorSettings || {}) as Record<string, any>;
  const finishingCalc = useMemo(
    () => calculateCommercialFinishing(
      isAreaMode ? finishing : emptyCommercialFinishing,
      isAreaMode && validQty ? qtyNum : 0,
      finishingPrices,
    ),
    [isAreaMode, finishing, validQty, qtyNum, finishingPrices],
  );

  const effectiveTaxRate = resolveConfiguredTaxRate(finishingPrices, 15);
  const taxRate = applyIva ? effectiveTaxRate : 0;
  const safeDiscountPercent = Math.min(40, Math.max(0, Number(discountPercent) || 0));

  const subtotal = baseSubtotal !== null ? roundMoney(baseSubtotal + finishingCalc.total) : null;
  const discountAmount = subtotal !== null ? roundMoney((subtotal * safeDiscountPercent) / 100) : 0;
  const taxableSubtotal = subtotal !== null ? roundMoney(Math.max(0, subtotal - discountAmount)) : null;
  const taxAmount = taxableSubtotal !== null ? roundMoney((taxableSubtotal * taxRate) / 100) : null;
  const grandTotal = taxableSubtotal !== null && taxAmount !== null ? roundMoney(taxableSubtotal + taxAmount) : null;
  const unitRate = subtotal !== null && basis > 0 ? roundMoney(subtotal / basis) : null;

  const tierComparisons = useMemo(() => {
    return quoteTiers.map((tier) => {
      if (!selectedProduct || !validSize || !validQty || basis <= 0) {
        return { ...tier, total: null as number | null };
      }
      const raw = calculateQuotePrice(selectedProduct, tier.id, basis, effectiveOption);
      if (raw === null) return { ...tier, total: null as number | null };
      const lineSub = roundMoney(raw + finishingCalc.total);
      const lineDisc = roundMoney((lineSub * safeDiscountPercent) / 100);
      const lineTaxable = roundMoney(Math.max(0, lineSub - lineDisc));
      const lineTax = roundMoney((lineTaxable * taxRate) / 100);
      return { ...tier, total: roundMoney(lineTaxable + lineTax) };
    });
  }, [selectedProduct, validSize, validQty, basis, effectiveOption, finishingCalc.total, safeDiscountPercent, taxRate]);

  const handleSelectProduct = (product: any | null) => {
    setSelectedProductId(product?.id || '');
    setSelectedOption(resolveAutoOptionChoice(product, ''));
    setFinishing({ ...emptyCommercialFinishing });
    setCopied(false);
    setCopyError('');
  };

  const handleReset = () => {
    setSelectedProductId('');
    setWidthCm('100');
    setHeightCm('100');
    setQuantity('1');
    setPriceTier('pvp');
    setSelectedOption('');
    setDiscountPercent(0);
    setFinishing({ ...emptyCommercialFinishing });
    setCopied(false);
    setCopyError('');
  };

  const handleHandoff = (target: 'quote' | 'pos') => {
    const dest = target === 'pos' ? '/operaciones/pos' : '/operaciones/cotizador';
    if (!selectedProduct || !validSize || !validQty) {
      navigate(dest);
      return;
    }
    const saved = saveCommercialHandoff({
      target,
      productId: selectedProduct.id,
      mode: isAreaMode ? 'area' : 'quantity',
      ...(isAreaMode ? { widthCm: widthNum, heightCm: heightNum } : {}),
      quantity: qtyNum,
      priceTier,
      optionChoice: effectiveOption || undefined,
      finishing: isAreaMode ? sanitizeCommercialFinishing(finishing) : undefined,
      discountPercent: safeDiscountPercent,
      applyIva,
    });
    navigate(saved ? `${dest}?fromExpress=1` : dest);
  };

  const handleCopyWhatsApp = async () => {
    if (!selectedProduct || subtotal === null || grandTotal === null || taxAmount === null) return;
    setCopyError('');
    try {
      const tierLabel = quoteTiers.find((t) => t.id === priceTier)?.label || 'Normal';
      const catalogBase = calculateQuotePrice(selectedProduct, priceTier, basis, '');
      const message = buildOperationalQuoteWhatsAppMessage({
        advisor: salesAdvisor.name,
        advisorEmail: salesAdvisor.email,
        customer: '',
        tierLabel,
        items: [
          {
            name: selectedProduct.name,
            dimensions: isAreaMode ? `${widthNum} × ${heightNum} cm` : '',
            areaPerPiece,
            totalArea,
            quantity: qtyNum,
            unit: isAreaMode ? 'pieza' : selectedProduct.unit || 'unidad',
            rate: basis > 0 && baseSubtotal !== null ? baseSubtotal / basis : null,
            rateUnit: isAreaMode ? 'm²' : selectedProduct.unit || 'unidad',
            option: effectiveOption,
            optionAmount:
              baseSubtotal !== null && catalogBase !== null
                ? Math.max(0, roundMoney(baseSubtotal - catalogBase))
                : 0,
            description: finishingCalc.summary.filter(Boolean).join(' · '),
            lineTotal: subtotal,
          },
        ],
        subtotal,
        discountAmount,
        discountPercent: safeDiscountPercent,
        taxRate,
        taxAmount,
        otherCharges: 0,
        total: grandTotal,
      });
      await copyTextToClipboard(message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch (err: any) {
      setCopyError(err?.message || 'No se pudo copiar el mensaje para WhatsApp.');
    }
  };

  const handleApplyLabelsToExpress = (payload: LabelOrderPayload) => {
    const matched = catalog.find(
      (item: any) =>
        item.id === payload.catalogProductId ||
        String(item.sku || '').toUpperCase() === payload.catalogProductSku.toUpperCase(),
    );
    if (matched) {
      setSelectedProductId(matched.id);
      setSelectedOption(resolveAutoOptionChoice(matched, ''));
    }
    const sheetsQty = payload.fullSheets > 0 ? payload.fullSheets : Math.max(1, payload.halfSheets);
    setQuantity(String(sheetsQty));
    setPriceTier('pvp');
    if (payload.includeDesign) {
      setFinishing({
        ...emptyCommercialFinishing,
        designService: 'custom',
        designLabel: 'Diseño de etiqueta (desde $5 según complejidad)',
        designAmount: payload.suggestedDesignFee,
      });
    } else {
      setFinishing({ ...emptyCommercialFinishing });
    }
    setShowLabelStudio(false);
  };

  return (
    <AppFrame area="operations">
      <div className="express-calc-page">
        <PageHeading
          eyebrow="COMERCIAL · RESPUESTA EN 10 SEGUNDOS"
          title="Calculadora Exprés"
          description="Calcula valores rápidos con el catálogo y tarifas vigentes antes de crear una cotización formal."
        />
        <ModuleSubTabs tabs={QUOTES_SUB_TABS} ariaLabel="Cotizador y calculadora" />

        <div className="express-calc-grid">
          <section className="panel express-calc-form" aria-label="Parámetros de cálculo">
            <div className="express-calc-card-head">
              <div className="express-calc-title-wrap">
                <Calculator size={18} aria-hidden="true" />
                <h2>Material o producto</h2>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setShowLabelStudio(true)}
                >
                  <Tag size={14} aria-hidden="true" />
                  <span>Etiquetas</span>
                </button>
                {selectedProduct && (
                  <button type="button" className="button button-outline express-calc-reset" onClick={handleReset}>
                    <RefreshCw size={14} aria-hidden="true" />
                    <span>Reiniciar</span>
                  </button>
                )}
              </div>
            </div>

            <QuoteProductPicker
              products={catalog}
              selected={selectedProduct}
              onSelect={handleSelectProduct}
              idPrefix="express-calc-product"
              favoriteIds={favoriteIds}
              onToggleFavorite={toggleFavorite}
            />

            {selectedProduct && isAreaMode && (
              <div className="express-calc-block">
                <div className="express-calc-block-head">
                  <label className="express-calc-label">
                    <Ruler size={14} aria-hidden="true" />
                    <span>Medidas (cm)</span>
                  </label>
                  {widthNum > 0 && heightNum > 0 && (
                    <span className="express-calc-area-pill">
                      {areaPerPiece.toFixed(2)} m² / pza · Total: {totalArea.toFixed(2)} m²
                    </span>
                  )}
                </div>

                <div className="express-calc-dim-row">
                  <label className="express-calc-field">
                    <span>Ancho (cm)</span>
                    <input
                      type="number"
                      min={1}
                      step="any"
                      value={widthCm}
                      onChange={(e) => setWidthCm(e.target.value)}
                    />
                  </label>
                  <label className="express-calc-field">
                    <span>Alto (cm)</span>
                    <input
                      type="number"
                      min={1}
                      step="any"
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                    />
                  </label>
                </div>

                <div className="express-calc-chips" role="group" aria-label="Medidas frecuentes">
                  {AREA_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      className={`express-calc-chip${widthNum === preset.width && heightNum === preset.height ? ' is-active' : ''}`}
                      onClick={() => {
                        setWidthCm(String(preset.width));
                        setHeightCm(String(preset.height));
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedProduct && (
              <>
                <div className="express-calc-block">
                  <label className="express-calc-field">
                    <span>Cantidad ({isAreaMode ? 'piezas' : selectedProduct.unit || 'unidades'})</span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={quantity}
                      aria-invalid={Boolean(invalidQtyNotice) || undefined}
                      onChange={(e) => setQuantity(e.target.value)}
                    />
                  </label>
                  {invalidQtyNotice && (
                    <p className="express-calc-error" role="alert">{invalidQtyNotice}</p>
                  )}
                  <div className="express-calc-chips" role="group" aria-label="Cantidades rápidas">
                    {QUANTITY_PRESETS.map((presetQty) => (
                      <button
                        key={presetQty}
                        type="button"
                        className={`express-calc-chip${qtyNum === presetQty ? ' is-active' : ''}`}
                        onClick={() => setQuantity(String(presetQty))}
                      >
                        {presetQty}
                      </button>
                    ))}
                  </div>
                </div>

                {availableOptions.length > 0 && (
                  <div className="express-calc-block">
                    <label className="express-calc-field">
                      <span>Opción o acabado de catálogo</span>
                      <select
                        value={effectiveOption}
                        onChange={(e) => setSelectedOption(e.target.value)}
                      >
                        {!selectedProduct?.customOptions?.quantity_pricing && !isServiceLikeCatalogProduct(selectedProduct) && (
                          <option value="">Tarifa base estándar</option>
                        )}
                        {availableOptions.map((opt) => (
                          <option key={opt.label} value={opt.label}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                {isAreaMode && (
                  <div className="express-calc-block">
                    <span className="express-calc-label">Ojales y diseño opcional</span>
                    <CommercialFinishingControls
                      value={sanitizeCommercialFinishing(finishing)}
                      quantity={qtyNum}
                      prices={finishingPrices}
                      onChange={(nextVal) => setFinishing(nextVal)}
                    />
                  </div>
                )}

                <div className="express-calc-block">
                  <span className="express-calc-label">Tarifa aplicable</span>
                  <div className="express-calc-tiers" role="group" aria-label="Tarifa aplicable">
                    {quoteTiers.map((tier) => (
                      <button
                        key={tier.id}
                        type="button"
                        className={`express-calc-tier-btn${priceTier === tier.id ? ' is-active' : ''}`}
                        onClick={() => setPriceTier(tier.id)}
                      >
                        <strong>{tier.label}</strong>
                        <small>{tier.description}</small>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="express-calc-block">
                  <span className="express-calc-label">Descuento rápido</span>
                  <div className="express-calc-discount-pills" role="group" aria-label="Descuento rápido">
                    {DISCOUNT_PRESETS.map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        className={`express-calc-chip${safeDiscountPercent === pct ? ' is-active' : ''}`}
                        onClick={() => setDiscountPercent(pct)}
                      >
                        {pct === 0 ? 'Sin desc.' : `${pct}%`}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </section>

          <aside className="panel express-calc-summary" aria-label="Resumen en vivo">
            <div className="express-calc-card-head">
              <h2>Resultado en vivo</h2>
              <label className="express-calc-iva-toggle">
                <input
                  type="checkbox"
                  checked={applyIva}
                  onChange={(e) => setApplyIva(e.target.checked)}
                />
                <span>Incluir IVA ({effectiveTaxRate}%)</span>
              </label>
            </div>

            {!selectedProduct ? (
              <div className="express-calc-empty">
                <Calculator size={28} aria-hidden="true" />
                <p>Elige un producto o material del catálogo para calcular al instante.</p>
              </div>
            ) : grandTotal === null ? (
              <div className="express-calc-empty">
                <p>Este artículo no tiene tarifa automática configurada para esta combinación o tarifa. Verifica medidas, cantidad o ábrelo en el Cotizador.</p>
              </div>
            ) : (
              <>
                <div className="express-calc-total-box">
                  <span>TOTAL {applyIva ? 'CON IVA' : 'SIN IVA'}</span>
                  <strong>{formatMoney(grandTotal)}</strong>
                  {unitRate !== null && (
                    <small>
                      Equivalente a {formatMoney(unitRate)} / {isAreaMode ? 'm²' : selectedProduct.unit || 'unidad'} (subtotal {formatMoney(subtotal || 0)})
                    </small>
                  )}
                </div>

                <dl className="express-calc-breakdown">
                  <div>
                    <dt>Producto</dt>
                    <dd>{selectedProduct.name}</dd>
                  </div>
                  {isAreaMode && (
                    <div>
                      <dt>Medida total</dt>
                      <dd>{widthNum} × {heightNum} cm ({totalArea.toFixed(2)} m²)</dd>
                    </div>
                  )}
                  <div>
                    <dt>Base catálogo</dt>
                    <dd>{formatMoney(baseSubtotal || 0)}</dd>
                  </div>
                  {finishingCalc.total > 0 && (
                    <div>
                      <dt>Ojales / diseño</dt>
                      <dd>{formatMoney(finishingCalc.total)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Subtotal</dt>
                    <dd>{formatMoney(subtotal || 0)}</dd>
                  </div>
                  {discountAmount > 0 && (
                    <div>
                      <dt>Descuento ({safeDiscountPercent}%)</dt>
                      <dd>−{formatMoney(discountAmount)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>IVA ({taxRate}%)</dt>
                    <dd>{formatMoney(taxAmount || 0)}</dd>
                  </div>
                </dl>

                <div className="express-calc-tier-compare">
                  <span>Comparativa rápida</span>
                  <div className="express-calc-tier-compare-grid">
                    {tierComparisons.map((item) => (
                      <div key={item.id} className={item.id === priceTier ? 'is-selected' : ''}>
                        <small>{item.label}</small>
                        <strong>{item.total !== null ? formatMoney(item.total) : '—'}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {copyError && <p className="express-calc-error" role="alert">{copyError}</p>}

            <div className="express-calc-actions">
              <button
                type="button"
                className="button button-primary"
                disabled={!selectedProduct || grandTotal === null}
                onClick={() => void handleCopyWhatsApp()}
              >
                {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                <span>{copied ? 'Copiado para WhatsApp' : 'Copiar para WhatsApp'}</span>
              </button>
              <button
                type="button"
                className="button button-outline"
                onClick={() => handleHandoff('quote')}
              >
                <FileText size={15} aria-hidden="true" />
                <span>{selectedProduct ? 'Pasar al Cotizador' : 'Abrir Cotizador completo'}</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="button button-outline"
                onClick={() => handleHandoff('pos')}
              >
                <ShoppingCart size={15} aria-hidden="true" />
                <span>{selectedProduct ? 'Enviar al POS' : 'Abrir Punto de Venta'}</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            </div>
          </aside>
        </div>
      </div>
      <Dialog
        open={showLabelStudio}
        onOpenChange={setShowLabelStudio}
        size="xl"
        title="Calculadora de etiquetas y trazo SignMaster"
        description="Calcula planchas 90×90 o medidas personalizadas y cárgalo directo en la Calculadora Exprés."
      >
        <LabelStudio
          mode="internal"
          integrationMode="public-quote"
          onApplyCalculation={handleApplyLabelsToExpress}
        />
      </Dialog>
    </AppFrame>
  );
}
