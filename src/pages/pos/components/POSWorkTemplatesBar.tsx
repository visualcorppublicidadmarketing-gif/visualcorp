import React, { useState } from 'react';
import { Bookmark, Plus, Trash2 } from 'lucide-react';
import type { POSWorkTemplate } from '../../../lib/posWorkTemplates.ts';

export type POSWorkTemplatesBarProps = {
  templates: POSWorkTemplate[];
  canSaveCurrent: boolean;
  onSaveCurrent: (name: string) => void;
  onApplyTemplate: (template: POSWorkTemplate) => void;
  onDeleteTemplate: (templateId: string) => void;
};

export function POSWorkTemplatesBar({
  templates,
  canSaveCurrent,
  onSaveCurrent,
  onApplyTemplate,
  onDeleteTemplate,
}: POSWorkTemplatesBarProps) {
  const [saving, setSaving] = useState(false);
  const [draftName, setDraftName] = useState('');

  if (!templates.length && !canSaveCurrent) return null;

  const handleConfirmSave = () => {
    const clean = draftName.trim();
    if (!clean) return;
    onSaveCurrent(clean);
    setDraftName('');
    setSaving(false);
  };

  return (
    <div className="pos-templates-bar" aria-label="Plantillas personales de trabajo">
      <div className="pos-templates-head">
        <span className="pos-templates-label">
          <Bookmark size={13} strokeWidth={1.6} aria-hidden="true" />
          Plantillas personales
        </span>
        {canSaveCurrent && !saving && (
          <button
            type="button"
            className="pos-inline-link-btn"
            onClick={() => setSaving(true)}
          >
            <Plus size={12} aria-hidden="true" /> Guardar actual
          </button>
        )}
      </div>

      {saving && (
        <div className="pos-templates-save-row">
          <input
            type="text"
            value={draftName}
            onChange={(event) => setDraftName(event.target.value)}
            placeholder="Ej. Lona 2×1 con ojales"
            aria-label="Nombre de la plantilla"
            maxLength={60}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                handleConfirmSave();
              } else if (event.key === 'Escape') {
                setSaving(false);
                setDraftName('');
              }
            }}
          />
          <button type="button" className="button button-dark" onClick={handleConfirmSave} disabled={!draftName.trim()}>
            Guardar
          </button>
          <button type="button" className="button button-outline" onClick={() => { setSaving(false); setDraftName(''); }}>
            Cancelar
          </button>
        </div>
      )}

      {templates.length > 0 && (
        <div className="pos-templates-chips">
          {templates.map((template) => (
            <span className="pos-template-chip" key={template.id}>
              <button
                type="button"
                className="pos-template-apply"
                onClick={() => onApplyTemplate(template)}
                title="Valida catálogo y tarifa actual antes de cargar"
              >
                {template.name}
              </button>
              <button
                type="button"
                className="pos-template-remove"
                aria-label={`Eliminar plantilla ${template.name}`}
                onClick={() => onDeleteTemplate(template.id)}
              >
                <Trash2 size={11} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
