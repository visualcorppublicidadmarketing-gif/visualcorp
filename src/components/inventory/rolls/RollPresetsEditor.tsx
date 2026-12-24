import React, { useState } from 'react';
import { Pencil, Plus, Ruler, Trash2, X } from 'lucide-react';
import {
  computePrintableWidthCm,
  type RollFamily,
  type RollSpecPreset,
} from '../../../lib/rollSpecsCatalog';

type RollPresetsEditorProps = {
  presets: RollSpecPreset[];
  canEdit: boolean;
  onSave: (preset: Omit<RollSpecPreset, 'id'> & { id?: string }) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
};

const EMPTY_DRAFT = {
  id: '',
  materialName: '',
  materialFamily: 'lona' as RollFamily,
  standardLabel: '',
  realWidthCm: '127',
  marginEachSideCm: '5',
  printableWidthCm: '117',
  standardLengthM: '50',
  isPrintable: true,
  notes: '',
};

export function RollPresetsEditor({ presets, canEdit, onSave, onDelete }: RollPresetsEditorProps) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(EMPTY_DRAFT);

  const openNew = () => {
    setDraft(EMPTY_DRAFT);
    setEditing(true);
  };

  const openEdit = (preset: RollSpecPreset) => {
    setDraft({
      id: preset.id,
      materialName: preset.materialName,
      materialFamily: preset.materialFamily,
      standardLabel: preset.standardLabel,
      realWidthCm: String(preset.realWidthCm),
      marginEachSideCm: String(preset.marginEachSideCm ?? 5),
      printableWidthCm: preset.printableWidthCm != null ? String(preset.printableWidthCm) : '',
      standardLengthM: String(preset.standardLengthM || 50),
      isPrintable: preset.isPrintable,
      notes: preset.notes || '',
    });
    setEditing(true);
  };

  const handleRealWidthChange = (value: string) => {
    const computed = computePrintableWidthCm(Number(value), draft.isPrintable, Number(draft.marginEachSideCm));
    setDraft((current) => ({
      ...current,
      realWidthCm: value,
      printableWidthCm: computed !== null ? String(computed) : '',
    }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const realWidthCm = Number(draft.realWidthCm);
    if (!draft.materialName.trim() || !Number.isFinite(realWidthCm) || realWidthCm <= 0) return;
    setBusy(true);
    try {
      await onSave({
        ...(draft.id ? { id: draft.id } : {}),
        materialName: draft.materialName.trim(),
        materialFamily: draft.materialFamily,
        standardLabel: draft.standardLabel.trim() || `${(realWidthCm / 100).toFixed(2).replace('.', ',')} m`,
        realWidthCm,
        printableWidthCm: draft.isPrintable
          ? (Number(draft.printableWidthCm) > 0
            ? Number(draft.printableWidthCm)
            : computePrintableWidthCm(realWidthCm, true, Number(draft.marginEachSideCm)))
          : null,
        standardLengthM: Number(draft.standardLengthM) > 0 ? Number(draft.standardLengthM) : 50,
        isPrintable: draft.isPrintable,
        marginEachSideCm: draft.isPrintable ? Math.max(0, Number(draft.marginEachSideCm) || 0) : 0,
        notes: draft.notes.trim(),
      });
      setEditing(false);
      setDraft(EMPTY_DRAFT);
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="roll-book__disclosure roll-presets-editor">
      <summary>
        <Ruler size={15} aria-hidden="true" />
        <span>Medidas de rollos: estándar, real e imprimible ({presets.length})</span>
      </summary>
      <div className="roll-presets-body">
        <div className="roll-presets-head">
          <p className="roll-presets-hint">
            Todos los rollos usan 50 m de largo por defecto. Si un proveedor cambia medidas, edítalas aquí.
          </p>
          {canEdit && !editing && (
            <button type="button" className="roll-book__inspect-btn is-primary" onClick={openNew}>
              <Plus size={14} aria-hidden="true" /> Añadir medida
            </button>
          )}
        </div>

        {editing && canEdit && (
          <form className="roll-presets-form" onSubmit={(e) => void handleSubmit(e)}>
            <label>
              Material
              <input
                required
                value={draft.materialName}
                onChange={(e) => setDraft({ ...draft, materialName: e.target.value })}
                placeholder="Ej. Lona Ec Standar"
              />
            </label>
            <label>
              Familia
              <select
                value={draft.materialFamily}
                onChange={(e) => setDraft({ ...draft, materialFamily: e.target.value as RollFamily })}
              >
                <option value="lona">Lona</option>
                <option value="vinil">Vinil</option>
                <option value="papel">Papel</option>
                <option value="otro">Otro / Transfer</option>
              </select>
            </label>
            <label>
              Medida estándar visible
              <input
                required
                value={draft.standardLabel}
                onChange={(e) => setDraft({ ...draft, standardLabel: e.target.value })}
                placeholder="Ej. 3,20 m"
              />
            </label>
            <label>
              Medida real (cm)
              <input
                required
                type="number"
                min="1"
                step="0.5"
                value={draft.realWidthCm}
                onChange={(e) => handleRealWidthChange(e.target.value)}
              />
            </label>
            <label>
              Largo estándar (m)
              <input
                required
                type="number"
                min="1"
                step="1"
                value={draft.standardLengthM}
                onChange={(e) => setDraft({ ...draft, standardLengthM: e.target.value })}
              />
            </label>
            <label className="roll-presets-checkbox">
              <input
                type="checkbox"
                checked={draft.isPrintable}
                onChange={(e) => {
                  const checked = e.target.checked;
                  const computed = computePrintableWidthCm(Number(draft.realWidthCm), checked, Number(draft.marginEachSideCm));
                  setDraft({ ...draft, isPrintable: checked, printableWidthCm: computed !== null ? String(computed) : '' });
                }}
              />
              Se imprime (desmarcar para Transfer)
            </label>
            {draft.isPrintable && (
              <>
                <label>
                  Margen por lado (cm)
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={draft.marginEachSideCm}
                    onChange={(e) => {
                      const m = e.target.value;
                      const computed = computePrintableWidthCm(Number(draft.realWidthCm), true, Number(m));
                      setDraft({ ...draft, marginEachSideCm: m, printableWidthCm: computed !== null ? String(computed) : '' });
                    }}
                  />
                </label>
                <label>
                  Medida imprimible (cm)
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    value={draft.printableWidthCm}
                    onChange={(e) => setDraft({ ...draft, printableWidthCm: e.target.value })}
                  />
                </label>
              </>
            )}
            <label>
              Nota (opcional)
              <input
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                placeholder="Detalle para taller o compras"
              />
            </label>
            <div className="roll-presets-form-actions">
              <button type="button" className="button button-outline" onClick={() => setEditing(false)}>
                <X size={14} aria-hidden="true" /> Cancelar
              </button>
              <button type="submit" className="button button-dark" disabled={busy}>
                {busy ? 'Guardando…' : draft.id ? 'Guardar cambios' : 'Crear medida'}
              </button>
            </div>
          </form>
        )}

        <div className="table-wrap">
          <table className="roll-presets-table">
            <thead>
              <tr>
                <th>Material</th>
                <th>Estándar</th>
                <th>Real</th>
                <th>Imprimible</th>
                <th>Largo</th>
                {canEdit && <th>Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {presets.map((preset) => (
                <tr key={preset.id}>
                  <td><strong>{preset.materialName}</strong>{preset.notes ? <small className="roll-preset-note"> · {preset.notes}</small> : null}</td>
                  <td>{preset.standardLabel}</td>
                  <td>{preset.realWidthCm} cm</td>
                  <td>{preset.isPrintable && preset.printableWidthCm ? `${preset.printableWidthCm} cm` : 'Solo transferencia'}</td>
                  <td>{preset.standardLengthM} m</td>
                  {canEdit && (
                    <td className="roll-presets-row-actions">
                      <button type="button" className="icon-button" aria-label={`Editar ${preset.materialName} ${preset.standardLabel}`} onClick={() => openEdit(preset)}>
                        <Pencil size={13} aria-hidden="true" />
                      </button>
                      <button type="button" className="icon-button danger" aria-label={`Eliminar ${preset.materialName} ${preset.standardLabel}`} onClick={() => void onDelete(preset.id)}>
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  );
}
