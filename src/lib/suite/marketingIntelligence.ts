export function attributeCampaignResults(
  campaigns: ReadonlyArray<{ id: string; name: string; postsCount: number; leadsCount: number; salesCount: number; salesAmount: number }>,
): Array<{ id: string; name: string; postsCount: number; leadsCount: number; salesCount: number; salesAmount: number; conversionPct: number }> {
  return campaigns.map((campaign) => ({
    ...campaign,
    conversionPct: campaign.leadsCount > 0
      ? Math.round((campaign.salesCount / campaign.leadsCount) * 1000) / 10
      : 0,
  }));
}

export function filterReusableAssets(
  assets: ReadonlyArray<{ id: string; title: string; campaign?: string; format?: string; brand?: 'visual_corp' | 'gigaprint'; approved: boolean }>,
  filters: { campaign?: string; format?: string; brand?: 'visual_corp' | 'gigaprint' },
) {
  return assets.filter((asset) => {
    if (!asset.approved) return false;
    if (filters.campaign && asset.campaign !== filters.campaign) return false;
    if (filters.format && asset.format !== filters.format) return false;
    if (filters.brand && asset.brand !== filters.brand) return false;
    return true;
  });
}

export function buildFormatAdaptationChecklist(masterFormat: 'story' | 'feed' | 'square' | 'ad') {
  const targets = [
    { key: 'story', label: 'Historia 9:16', dimensions: '1080×1920 px', safeZone: 'Dejar 250 px libres arriba y abajo' },
    { key: 'feed', label: 'Publicación 4:5', dimensions: '1080×1350 px', safeZone: 'Centrar titular y logo con margen 60 px' },
    { key: 'square', label: 'Cuadrado 1:1', dimensions: '1080×1080 px', safeZone: 'Evitar texto pegado a esquinas' },
    { key: 'ad', label: 'Anuncio horizontal', dimensions: '1200×628 px', safeZone: 'Priorizar propuesta y CTA legible' },
  ];
  return targets.filter((target) => target.key !== masterFormat);
}

export function validateBrandIdentityConsistency(input: {
  brand: 'visual_corp' | 'gigaprint';
  text?: string;
  logoAsset?: string;
  accentHex?: string;
}): { valid: boolean; issues: string[] } {
  const issues: string[] = [];
  const text = String(input.text || '').toLowerCase();
  const logo = String(input.logoAsset || '').toLowerCase();
  const hex = String(input.accentHex || '').toLowerCase();

  if (input.brand === 'gigaprint') {
    if (text.includes('visual corp') || text.includes('visualcorp')) {
      issues.push('El texto menciona Visual Corp en una pieza de Gigaprint.');
    }
    if (logo.includes('visualcorp') || logo.includes('visual-corp')) {
      issues.push('El logo seleccionado pertenece a Visual Corp.');
    }
    if (text.includes('0967872396') || text.includes('0997078212')) {
      issues.push('El teléfono incluido corresponde a Visual Corp, no a Gigaprint.');
    }
    if (hex && (hex === '#ec4899' || hex === '#2563eb' || hex === '#0284c7')) {
      issues.push('La paleta usa acento azul/magenta de Visual Corp en lugar del naranja de Gigaprint.');
    }
  } else {
    if (text.includes('gigaprint')) {
      issues.push('El texto menciona Gigaprint en una pieza de Visual Corp.');
    }
    if (logo.includes('gigaprint')) {
      issues.push('El logo seleccionado pertenece a Gigaprint.');
    }
    if (text.includes('99 316 2667') || text.includes('95 922 3222') || text.includes('993162667') || text.includes('959223222')) {
      issues.push('El teléfono incluido corresponde a Gigaprint, no a Visual Corp.');
    }
    if (hex === '#ea580c') {
      issues.push('La paleta usa naranja de Gigaprint en una pieza de Visual Corp.');
    }
  }

  return { valid: issues.length === 0, issues };
}

export function getUpcomingCommercialOpportunities(
  events: ReadonlyArray<{ id: string; title: string; dateIso: string; prepLeadDays?: number }>,
  referenceDateIso?: string,
  horizonDays = 45,
): Array<{ id: string; title: string; dateIso: string; daysUntil: number; startPrepNow: boolean }> {
  const refMs = referenceDateIso ? Date.parse(referenceDateIso) : Date.now();
  return events
    .map((event) => {
      const eventMs = Date.parse(event.dateIso);
      const daysUntil = Number.isFinite(eventMs) && Number.isFinite(refMs)
        ? Math.ceil((eventMs - refMs) / 86400000)
        : -1;
      const lead = Math.max(7, Number(event.prepLeadDays) || 14);
      return {
        id: event.id,
        title: event.title,
        dateIso: event.dateIso,
        daysUntil,
        startPrepNow: daysUntil >= 0 && daysUntil <= lead,
      };
    })
    .filter((event) => event.daysUntil >= 0 && event.daysUntil <= horizonDays)
    .sort((a, b) => a.daysUntil - b.daysUntil);
}
