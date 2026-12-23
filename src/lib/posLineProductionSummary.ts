export type POSLineProductionChip = {
  code: 'size' | 'finishing' | 'route' | 'art' | 'date';
  label: string;
  tone: 'neutral' | 'ready' | 'warning';
};

export type POSLineProductionSummary = {
  chips: POSLineProductionChip[];
  missingFieldFocusId: string | null;
  complete: boolean;
};

export function buildPOSLineProductionSummary(
  line: Record<string, any>,
  context: {
    routeLabel?: string | null;
    hasArtFile?: boolean;
    requiresArt?: boolean;
    requiredDate?: string | null;
  } = {},
): POSLineProductionSummary {
  const chips: POSLineProductionChip[] = [];
  let missingFieldFocusId: string | null = null;

  if (line.mode === 'area') {
    const w = Number(line.widthCm) || 0;
    const h = Number(line.heightCm) || 0;
    if (w > 0 && h > 0) {
      chips.push({ code: 'size', label: `${w}×${h} cm`, tone: 'neutral' });
    } else {
      chips.push({ code: 'size', label: 'Medidas pendientes', tone: 'warning' });
      missingFieldFocusId = missingFieldFocusId ?? 'pos-work-details-section';
    }
  } else {
    chips.push({ code: 'size', label: `${Number(line.quantity) || 1} ${line.unit || 'u.'}`, tone: 'neutral' });
  }

  const finishingParts: string[] = [];
  const finishing = line.finishing || {};
  if (finishing.eyeletType && finishing.eyeletType !== 'none') finishingParts.push('Ojales');
  if (finishing.designService && finishing.designService !== 'ready') finishingParts.push('Diseño');
  if (finishingParts.length) {
    chips.push({ code: 'finishing', label: finishingParts.join(' · '), tone: 'neutral' });
  }

  const routeLabel = String(context.routeLabel || line.productionRoute || '').trim();
  if (routeLabel) {
    chips.push({ code: 'route', label: routeLabel, tone: 'ready' });
  } else {
    chips.push({ code: 'route', label: 'Ruta por asignar', tone: 'warning' });
    missingFieldFocusId = missingFieldFocusId ?? 'pos-work-details-section';
  }

  if (context.requiresArt) {
    if (context.hasArtFile) {
      chips.push({ code: 'art', label: 'Arte cargado', tone: 'ready' });
    } else {
      chips.push({ code: 'art', label: 'Arte pendiente', tone: 'warning' });
      missingFieldFocusId = missingFieldFocusId ?? 'pos-assets-section';
    }
  }

  const requiredDate = String(context.requiredDate || '').trim();
  if (requiredDate) {
    chips.push({ code: 'date', label: requiredDate, tone: 'neutral' });
  }

  return {
    chips,
    missingFieldFocusId,
    complete: missingFieldFocusId === null,
  };
}
