import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ClipboardList, MessageSquare, Plus } from 'lucide-react';
import {
  getGuidedProductQuestions,
  parseWhatsAppOrderText,
  suggestComplementaryServices,
  type ParsedWhatsAppOrder,
} from './posFastSellingModel';
import './pos-fast-sell-assist.css';

type Props = {
  selectedProductName: string;
  isCorporateCustomer: boolean;
  poNumber: string;
  paymentTerms: string;
  onPoChange: (patch: { poNumber?: string; paymentTerms?: string }) => void;
  onApplyWhatsAppDraft: (draft: ParsedWhatsAppOrder) => void;
  onSearchAccessory: (query: string) => void;
};

export function POSFastSellAssist({
  selectedProductName,
  isCorporateCustomer,
  poNumber,
  paymentTerms,
  onPoChange,
  onApplyWhatsAppDraft,
  onSearchAccessory,
}: Props) {
  const [open, setOpen] = useState(false);
  const [rawText, setRawText] = useState('');

  const parsed = useMemo(() => (rawText.trim() ? parseWhatsAppOrderText(rawText) : null), [rawText]);
  const complements = useMemo(
    () => (selectedProductName ? suggestComplementaryServices({ productName: selectedProductName }) : []),
    [selectedProductName],
  );
  const guidedQuestions = useMemo(
    () => (parsed?.productKeyword ? getGuidedProductQuestions(parsed.productKeyword) : selectedProductName ? getGuidedProductQuestions(selectedProductName) : []),
    [parsed?.productKeyword, selectedProductName],
  );

  return (
    <section className="pos-fast-assist" aria-label="Asistente de venta rápida">
      <div className="pos-fast-assist-bar">
        <button
          type="button"
          className="pos-fast-assist-toggle"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          <MessageSquare size={15} strokeWidth={1.6} aria-hidden="true" />
          <span>Asistente rápido (WhatsApp / complementos{isCorporateCustomer ? ' / OC' : ''})</span>
          {open ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
        </button>

        {complements.length > 0 && !open && (
          <div className="pos-fast-assist-chips" aria-label="Sugerencias complementarias">
            {complements.map((item) => (
              <button
                key={item.id}
                type="button"
                className="pos-fast-chip"
                onClick={() => onSearchAccessory(item.searchQuery)}
              >
                <Plus size={12} aria-hidden="true" /> {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {open && (
        <div className="pos-fast-assist-body">
          <div className="pos-fast-block">
            <label htmlFor="pos-wa-input">Pegar mensaje de WhatsApp</label>
            <textarea
              id="pos-wa-input"
              rows={2}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Ej.: Necesito 3 lonas de 2 × 1 m con ojales e instalación"
            />
            {parsed && (
              <div className="pos-fast-preview">
                <span>
                  <b>{parsed.quantity}</b> u. · <b>{parsed.productKeyword || 'producto por confirmar'}</b>
                  {parsed.widthCm && parsed.heightCm ? ` · ${parsed.widthCm} × ${parsed.heightCm} cm` : ''}
                  {parsed.finishes.length ? ` · ${parsed.finishes.join(', ')}` : ''}
                </span>
                <button
                  type="button"
                  className="pos-fast-apply"
                  onClick={() => {
                    onApplyWhatsAppDraft(parsed);
                    setOpen(false);
                  }}
                >
                  Aplicar al producto
                </button>
              </div>
            )}
          </div>

          {guidedQuestions.length > 0 && (
            <div className="pos-fast-block">
              <small className="pos-fast-label">
                <ClipboardList size={13} aria-hidden="true" /> Datos clave a confirmar
              </small>
              <ul className="pos-fast-questions">
                {guidedQuestions.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </div>
          )}

          {isCorporateCustomer && (
            <div className="pos-fast-po">
              <label>
                <span>N.º Orden de Compra (OC)</span>
                <input
                  type="text"
                  maxLength={60}
                  value={poNumber}
                  onChange={(e) => onPoChange({ poNumber: e.target.value })}
                  placeholder="OC-2026-001"
                />
              </label>
              <label>
                <span>Condiciones comerciales</span>
                <input
                  type="text"
                  maxLength={120}
                  value={paymentTerms}
                  onChange={(e) => onPoChange({ paymentTerms: e.target.value })}
                  placeholder="Ej.: Crédito 15 días / factura"
                />
              </label>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
