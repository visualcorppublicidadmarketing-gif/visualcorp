import React, { useMemo } from 'react';
import {
  ArrowRight,
  ClipboardCheck,
  Flame,
  PackageCheck,
  Palette,
  Printer,
  Route,
  Scissors,
  Wrench,
} from 'lucide-react';
import { suggestWorkflowForProduct, type ProductWorkflowProduct } from '../../../lib/productWorkflowRoutes';
import type { ProductionDetailsValue, ProductionLine, ProductionWorkflowCode } from '../POSProductionDetails';
import './pos-production-pipeline.css';

export type WorkflowStageDescriptor = {
  code: string;
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
};

const WORKFLOW_STAGE_MAP: Record<string, WorkflowStageDescriptor[]> = {
  none: [{ code: 'direct', label: 'Entrega directa', icon: PackageCheck }],
  review: [{ code: 'review', label: 'Asesoría', icon: ClipboardCheck }],
  design_only: [{ code: 'design', label: 'Diseño', icon: Palette }],
  print: [
    { code: 'design', label: 'Diseño', icon: Palette },
    { code: 'print', label: 'Impresión', icon: Printer },
  ],
  printing_press: [
    { code: 'design', label: 'Diseño', icon: Palette },
    { code: 'print', label: 'Impresión', icon: Printer },
  ],
  troquelado: [
    { code: 'design', label: 'Diseño', icon: Palette },
    { code: 'print', label: 'Impresión', icon: Printer },
    { code: 'workshop', label: 'Troquelado', icon: Scissors },
  ],
  laser: [
    { code: 'design', label: 'Diseño', icon: Palette },
    { code: 'laser', label: 'Corte láser', icon: Scissors },
  ],
  laser_cut_finish: [
    { code: 'design', label: 'Diseño', icon: Palette },
    { code: 'laser', label: 'Corte láser', icon: Scissors },
    { code: 'workshop', label: 'Taller', icon: Wrench },
  ],
  sublimation: [
    { code: 'design', label: 'Diseño', icon: Palette },
    { code: 'sublimation', label: 'Sublimación', icon: Flame },
  ],
  sign: [
    { code: 'design', label: 'Diseño', icon: Palette },
    { code: 'print', label: 'Impresión', icon: Printer },
    { code: 'workshop', label: 'Taller', icon: Wrench },
  ],
  sign_measure: [
    { code: 'measure', label: 'Medidas en sitio', icon: Wrench },
    { code: 'design', label: 'Diseño', icon: Palette },
    { code: 'print', label: 'Impresión', icon: Printer },
    { code: 'workshop', label: 'Taller', icon: Wrench },
  ],
  neon: [
    { code: 'design', label: 'Diseño', icon: Palette },
    { code: 'laser', label: 'Corte láser', icon: Scissors },
    { code: 'workshop', label: 'Taller', icon: Wrench },
  ],
};

export function getWorkflowStages(workflowCode: string): WorkflowStageDescriptor[] {
  return WORKFLOW_STAGE_MAP[workflowCode] || WORKFLOW_STAGE_MAP.review;
}

export function getWorkflowChainLabel(workflowCode: string, templates?: Array<{ code: string; name: string }>): string {
  const known = WORKFLOW_STAGE_MAP[workflowCode];
  if (known) return known.map((stage) => stage.label).join(' → ');
  const template = templates?.find((item) => item.code === workflowCode);
  return template?.name || 'Asesoría';
}

export function resolveSmartWorkflowCode(
  line: { productId?: string | null; name?: string | null },
  recommendedWorkflowByProduct: Record<string, ProductionWorkflowCode>,
  catalogById: Map<string, ProductWorkflowProduct>,
  activeWorkflowCodes?: ReadonlySet<string>,
): { code: string; source: 'explicit' | 'suggested' | 'review' } {
  const productId = line.productId || '';
  if (productId && recommendedWorkflowByProduct[productId]) {
    return { code: recommendedWorkflowByProduct[productId], source: 'explicit' };
  }
  const product = productId ? catalogById.get(productId) : undefined;
  const candidate: ProductWorkflowProduct = product || {
    id: productId || 'custom',
    name: line.name || '',
  };
  const suggestion = suggestWorkflowForProduct(candidate, activeWorkflowCodes);
  if (suggestion && suggestion.workflow_code && suggestion.workflow_code !== 'review') {
    return { code: suggestion.workflow_code, source: 'suggested' };
  }
  return { code: 'review', source: 'review' };
}

type Props = {
  lines: ProductionLine[];
  values: Record<string, ProductionDetailsValue>;
  recommendedWorkflowByProduct: Record<string, ProductionWorkflowCode>;
  workflowTemplates: Array<{ code: string; name: string }>;
  catalog?: ProductWorkflowProduct[];
  mode?: 'sale' | 'quote';
  onAdjustDetails?: () => void;
};

export function POSProductionPipelineStrip({
  lines,
  values,
  recommendedWorkflowByProduct,
  workflowTemplates,
  catalog = [],
  mode = 'sale',
  onAdjustDetails,
}: Props) {
  const activeWorkflowCodes = useMemo(
    () => new Set(workflowTemplates.map((template) => template.code)),
    [workflowTemplates],
  );
  const catalogById = useMemo(
    () => new Map(catalog.map((product) => [product.id, product])),
    [catalog],
  );

  const resolvedLines = useMemo(() => lines.map((line) => {
    const manualCode = values[line.line_key]?.workflow_code;
    if (manualCode) {
      return {
        line,
        code: manualCode,
        source: 'explicit' as const,
        stages: getWorkflowStages(manualCode),
      };
    }
    const smart = resolveSmartWorkflowCode(line, recommendedWorkflowByProduct, catalogById, activeWorkflowCodes);
    return {
      line,
      code: smart.code,
      source: smart.source,
      stages: getWorkflowStages(smart.code),
    };
  }), [lines, values, recommendedWorkflowByProduct, catalogById, activeWorkflowCodes]);

  const orderedAreas = useMemo(() => {
    const seen = new Map<string, WorkflowStageDescriptor>();
    const priorityOrder = ['measure', 'review', 'design', 'print', 'sublimation', 'laser', 'workshop', 'direct'];
    for (const item of resolvedLines) {
      for (const stage of item.stages) {
        if (stage.code === 'direct' && resolvedLines.some((entry) => entry.code !== 'none')) continue;
        if (!seen.has(stage.code)) seen.set(stage.code, stage);
      }
    }
    return [...seen.values()].sort((a, b) => priorityOrder.indexOf(a.code) - priorityOrder.indexOf(b.code));
  }, [resolvedLines]);

  if (!lines.length) return null;

  const productionCount = resolvedLines.filter((item) => item.code !== 'none').length;

  return (
    <section
      className="pos-pipeline-strip"
      aria-label="Ruta de producción automática"
    >
      <div className="pos-pipeline-strip-head">
        <span className="pos-pipeline-strip-title">
          <Route size={14} strokeWidth={1.5} aria-hidden="true" />
          {mode === 'quote'
            ? `Ruta estimada (${productionCount} ${productionCount === 1 ? 'orden' : 'órdenes'})`
            : productionCount > 0
              ? `Disparará ${productionCount} ${productionCount === 1 ? 'orden' : 'órdenes'} de trabajo`
              : 'Entrega directa en mostrador'}
        </span>
        {onAdjustDetails && mode === 'sale' && (
          <button
            type="button"
            className="pos-pipeline-adjust-btn"
            onClick={onAdjustDetails}
          >
            Ajustar rutas / entrega
          </button>
        )}
      </div>

      <div className="pos-pipeline-chain" role="list" aria-label="Áreas involucradas">
        {orderedAreas.map((stage, index) => {
          const Icon = stage.icon;
          const modifier = stage.code === 'direct'
            ? ' is-direct'
            : stage.code === 'review'
              ? ' is-review'
              : '';
          return (
            <React.Fragment key={stage.code}>
              <span className={`pos-pipeline-node${modifier}`} role="listitem">
                <Icon size={13} strokeWidth={1.5} aria-hidden="true" />
                {stage.label}
              </span>
              {index < orderedAreas.length - 1 && (
                <ArrowRight size={12} strokeWidth={1.5} className="pos-pipeline-arrow" aria-hidden="true" />
              )}
            </React.Fragment>
          );
        })}
      </div>

      {resolvedLines.length > 1 && (
        <div className="pos-pipeline-lines">
          {resolvedLines.slice(0, 4).map(({ line, code, source }) => {
            const label = getWorkflowChainLabel(code, workflowTemplates);
            const routeClass = code === 'none'
              ? ' is-direct'
              : code === 'review'
                ? ' is-review'
                : source === 'suggested'
                  ? ' is-auto'
                  : '';
            return (
              <div className="pos-pipeline-line-row" key={line.line_key}>
                <span className="pos-pipeline-line-name" title={line.name}>{line.name}</span>
                <span className={`pos-pipeline-line-route${routeClass}`}>{label}</span>
              </div>
            );
          })}
          {resolvedLines.length > 4 && (
            <p className="pos-pipeline-strip-caption">
              Y {resolvedLines.length - 4} artículos más en esta orden
            </p>
          )}
        </div>
      )}
    </section>
  );
}
