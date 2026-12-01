import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type Json = Record<string, unknown>;
type Verdict = 'optimo' | 'bueno' | 'requiere_mejora' | 'obsoleto';
type UsageRole =
  | 'diseno_grafico'
  | 'diseno_3d_video'
  | 'impresion_rip'
  | 'corte_cnc_laser'
  | 'ventas_atencion'
  | 'administracion'
  | 'taller_produccion'
  | 'general';

interface AiIssue {
  component: string;
  status: 'bien' | 'atencion' | 'critico';
  detail: string;
}

interface AiShoppingItem {
  priority: 'alta' | 'media' | 'baja';
  component: string;
  item: string;
  reason: string;
}

interface AiAnalysisResult {
  verdict: Verdict;
  score: number;
  summary: string;
  issues: AiIssue[];
  shoppingList: AiShoppingItem[];
  model: string;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
};

const ROLE_REQUIREMENTS: Record<
  UsageRole,
  {
    label: string;
    targetDesc: string;
    minRamGb: number;
    idealRamGb: number;
    needsDedicatedGpu: boolean;
    minGpuVramGb: number;
    needsNvme: boolean;
    needsGigabit: boolean;
    minCpuCores: number;
  }
> = {
  diseno_3d_video: {
    label: 'Diseño 3D / Video / Render',
    targetDesc:
      'Exige GPU dedicada con >= 6-8 GB VRAM (RTX/GTX/Radeon dedicada), >= 32 GB RAM, SSD NVMe rápido (>= 500 GB / 1 TB) y CPU multinúcleo (>= 6-8 núcleos).',
    minRamGb: 16,
    idealRamGb: 32,
    needsDedicatedGpu: true,
    minGpuVramGb: 6,
    needsNvme: true,
    needsGigabit: true,
    minCpuCores: 6,
  },
  diseno_grafico: {
    label: 'Diseño Gráfico y Vectorial',
    targetDesc:
      'Exige >= 16 GB RAM (ideal 32 GB para CorelDRAW/Illustrator/Photoshop con archivos grandes), SSD NVMe, GPU dedicada o integrada moderna con aceleración y red Gigabit.',
    minRamGb: 16,
    idealRamGb: 32,
    needsDedicatedGpu: false,
    minGpuVramGb: 2,
    needsNvme: true,
    needsGigabit: true,
    minCpuCores: 4,
  },
  impresion_rip: {
    label: 'Impresión Gran Formato / RIP',
    targetDesc:
      'Exige >= 16 GB RAM, SSD NVMe (spooling y ripeo sin cuello de botella), red cableada Gigabit (1000 Mbps) estable para enviar archivos pesados al plotter y CPU estable.',
    minRamGb: 16,
    idealRamGb: 16,
    needsDedicatedGpu: false,
    minGpuVramGb: 0,
    needsNvme: true,
    needsGigabit: true,
    minCpuCores: 4,
  },
  corte_cnc_laser: {
    label: 'Corte Láser / CNC / Plotter',
    targetDesc:
      'Exige >= 8-16 GB RAM, SSD confiable (evitar HDD mecánico lento), placa madre con USB/puertos estables y red estable para recepción de diseños.',
    minRamGb: 8,
    idealRamGb: 16,
    needsDedicatedGpu: false,
    minGpuVramGb: 0,
    needsNvme: false,
    needsGigabit: false,
    minCpuCores: 4,
  },
  ventas_atencion: {
    label: 'Ventas / Atención al Cliente',
    targetDesc:
      'Exige SSD (NVMe o SATA), >= 8-16 GB RAM para navegador/CRM/POS fluido y red estable. No requiere GPU dedicada.',
    minRamGb: 8,
    idealRamGb: 16,
    needsDedicatedGpu: false,
    minGpuVramGb: 0,
    needsNvme: false,
    needsGigabit: false,
    minCpuCores: 2,
  },
  administracion: {
    label: 'Administración / Contabilidad',
    targetDesc:
      'Exige SSD saludable, >= 8-16 GB RAM para hojas de cálculo y sistema contable, y red estable. No requiere GPU dedicada.',
    minRamGb: 8,
    idealRamGb: 16,
    needsDedicatedGpu: false,
    minGpuVramGb: 0,
    needsNvme: false,
    needsGigabit: false,
    minCpuCores: 2,
  },
  taller_produccion: {
    label: 'Producción / Taller',
    targetDesc:
      'Exige SSD confiable, >= 8-16 GB RAM para órdenes de producción/kiosco y red estable en taller.',
    minRamGb: 8,
    idealRamGb: 16,
    needsDedicatedGpu: false,
    minGpuVramGb: 0,
    needsNvme: false,
    needsGigabit: false,
    minCpuCores: 2,
  },
  general: {
    label: 'Oficina / Uso General',
    targetDesc:
      'Exige SSD y >= 8 GB RAM (ideal 16 GB) para tareas ofimáticas y navegación fluida.',
    minRamGb: 8,
    idealRamGb: 16,
    needsDedicatedGpu: false,
    minGpuVramGb: 0,
    needsNvme: false,
    needsGigabit: false,
    minCpuCores: 2,
  },
};

function json(data: Json, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function keyFromMap(name: string): string {
  const raw = Deno.env.get(name);
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const value = parsed.default;
    return typeof value === 'string' ? value : '';
  } catch {
    return '';
  }
}

function publishableKey(): string {
  return keyFromMap('SUPABASE_PUBLISHABLE_KEYS')
    || Deno.env.get('SUPABASE_PUBLISHABLE_KEY')
    || Deno.env.get('SUPABASE_ANON_KEY')
    || '';
}

function secretKey(): string {
  return keyFromMap('SUPABASE_SECRET_KEYS')
    || Deno.env.get('SUPABASE_SECRET_KEY')
    || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    || '';
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function sanitizeError(value: unknown): string {
  const text = value instanceof Error ? value.message : String(value || 'No se pudo analizar el hardware.');
  return text.replace(/https?:\/\/\S+/gi, '[enlace]').replace(/[\r\n\t]+/g, ' ').slice(0, 360);
}

function normalizeRole(value: unknown): UsageRole {
  const raw = typeof value === 'string' ? value.trim() : '';
  return raw in ROLE_REQUIREMENTS ? (raw as UsageRole) : 'impresion_rip';
}

function normalizeVerdict(value: unknown, score: number): Verdict {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (raw === 'optimo' || raw === 'óptimo' || raw === 'optimal') return 'optimo';
  if (raw === 'bueno' || raw === 'good') return 'bueno';
  if (raw === 'requiere_mejora' || raw === 'mejora' || raw === 'warning') return 'requiere_mejora';
  if (raw === 'obsoleto' || raw === 'critico' || raw === 'critical') return 'obsoleto';
  if (score >= 85) return 'optimo';
  if (score >= 68) return 'bueno';
  if (score >= 45) return 'requiere_mejora';
  return 'obsoleto';
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const tryParse = (candidate: string) => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  };
  const direct = tryParse(trimmed);
  if (direct) return direct;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    const parsed = tryParse(fenced[1].trim());
    if (parsed) return parsed;
  }
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  if (first >= 0 && last > first) {
    return tryParse(trimmed.slice(first, last + 1));
  }
  return null;
}

function normalizeAiPayload(raw: Record<string, unknown>, model: string): AiAnalysisResult | null {
  const rawScore = Number(raw.score ?? raw.ai_score);
  if (!Number.isFinite(rawScore)) return null;
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));
  const verdict = normalizeVerdict(raw.verdict ?? raw.ai_verdict, score);
  const summary = String(raw.summary ?? raw.ai_summary ?? '').trim();
  if (!summary) return null;

  const rawIssues = Array.isArray(raw.issues ?? raw.ai_issues) ? (raw.issues ?? raw.ai_issues) as unknown[] : [];
  const issues: AiIssue[] = [];
  for (const item of rawIssues.slice(0, 12)) {
    if (typeof item === 'string' && item.trim()) {
      issues.push({ component: 'General', status: 'atencion', detail: item.trim() });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const component = String(obj.component ?? obj.area ?? obj.title ?? 'Hardware').trim();
    const rawStatus = String(obj.status ?? obj.severity ?? 'atencion').trim().toLowerCase();
    const status: AiIssue['status'] =
      rawStatus === 'bien' || rawStatus === 'ok' || rawStatus === 'optimo' || rawStatus === 'bueno'
        ? 'bien'
        : rawStatus === 'critico' || rawStatus === 'critical' || rawStatus === 'alta' || rawStatus === 'mal'
          ? 'critico'
          : 'atencion';
    const detail = String(obj.detail ?? obj.reason ?? obj.message ?? obj.description ?? '').trim();
    if (component && detail) issues.push({ component, status, detail });
  }

  const rawShopping = Array.isArray(raw.shoppingList ?? raw.shopping_list ?? raw.ai_shopping_list)
    ? (raw.shoppingList ?? raw.shopping_list ?? raw.ai_shopping_list) as unknown[]
    : [];
  const shoppingList: AiShoppingItem[] = [];
  for (const item of rawShopping.slice(0, 10)) {
    if (typeof item === 'string' && item.trim()) {
      shoppingList.push({
        priority: 'media',
        component: 'Mejora',
        item: item.trim(),
        reason: 'Recomendado para el rol asignado de esta PC.',
      });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawPri = String(obj.priority ?? obj.severity ?? 'media').trim().toLowerCase();
    const priority: AiShoppingItem['priority'] =
      rawPri === 'alta' || rawPri === 'high' || rawPri === 'urgente'
        ? 'alta'
        : rawPri === 'baja' || rawPri === 'low'
          ? 'baja'
          : 'media';
    const component = String(obj.component ?? obj.area ?? 'Hardware').trim();
    const buyItem = String(obj.item ?? obj.suggestedPurchase ?? obj.purchase ?? obj.title ?? '').trim();
    const reason = String(obj.reason ?? obj.motivo ?? obj.detail ?? '').trim();
    if (buyItem) {
      shoppingList.push({
        priority,
        component: component || 'Hardware',
        item: buyItem,
        reason: reason || 'Mejora recomendada según el uso asignado.',
      });
    }
  }

  return { verdict, score, summary, issues, shoppingList, model };
}

function buildPrompt(diag: Record<string, unknown>, role: UsageRole): { system: string; user: string } {
  const roleInfo = ROLE_REQUIREMENTS[role];
  const system = [
    'Eres un ingeniero senior de hardware y soporte técnico para una agencia de publicidad, diseño e impresión gran formato (Visual Corp).',
    'Analiza el hardware real de la PC considerando ESTRICTAMENTE el rol asignado y las notas del operador.',
    'Responde únicamente con un objeto JSON válido (sin texto adicional) con esta estructura exacta:',
    '{',
    '  "verdict": "optimo" | "bueno" | "requiere_mejora" | "obsoleto",',
    '  "score": number (0 a 100),',
    '  "summary": "Resumen claro en español (2-3 frases) explicando si la PC cumple o dónde está el cuello de botella para ese rol",',
    '  "issues": [',
    '    { "component": "CPU" | "RAM" | "GPU" | "Discos" | "Red" | "Placa madre", "status": "bien" | "atencion" | "critico", "detail": "Explicación concreta de qué está bien o qué está mal" }',
    '  ],',
    '  "shoppingList": [',
    '    { "priority": "alta" | "media" | "baja", "component": "RAM" | "SSD" | "GPU" | "Red" | "CPU/Plataforma", "item": "Compra exacta sugerida en español", "reason": "Por qué se necesita para este rol" }',
    '  ]',
    '}',
    'Incluye todos los componentes principales en "issues" indicando claramente qué está bien y qué está mal. Si no hace falta comprar nada, devuelve "shoppingList": [].',
  ].join('\n');

  const user = [
    `Hostname: ${String(diag.hostname || 'PC')}`,
    `Rol asignado: ${role} (${roleInfo.label})`,
    `Exigencias del rol: ${roleInfo.targetDesc}`,
    `Notas de uso: ${String(diag.usage_notes || 'Sin notas adicionales')}`,
    `Puntaje base reportado por el agente Windows: ${String(diag.overall_score ?? 'N/D')}/100 (${String(diag.health_grade || 'N/D')})`,
    `Cambios de hardware detectados: ${JSON.stringify(diag.hardware_change_summary ?? [])}`,
    `Calificaciones por componente: ${JSON.stringify(diag.component_grades ?? {})}`,
    `Snapshot completo de hardware: ${JSON.stringify(diag.hardware_snapshot ?? {})}`,
  ].join('\n');

  return { system, user };
}

async function tryGemini(prompt: { system: string; user: string }): Promise<AiAnalysisResult | null> {
  const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
  if (!apiKey) return null;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${prompt.system}\n\n${prompt.user}` }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        }),
        signal: AbortSignal.timeout(25_000),
      },
    );
    if (!response.ok) return null;
    const payload = await response.json() as Record<string, any>;
    const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== 'string') return null;
    const parsed = extractJsonObject(text);
    return parsed ? normalizeAiPayload(parsed, 'gemini-2.5-flash') : null;
  } catch {
    return null;
  }
}

async function tryOpenAi(prompt: { system: string; user: string }): Promise<AiAnalysisResult | null> {
  const apiKey = Deno.env.get('OPENAI_API_KEY')?.trim();
  if (!apiKey) return null;

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        response_format: { type: 'json_object' },
        temperature: 0.2,
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) return null;
    const payload = await response.json() as Record<string, any>;
    const text = payload?.choices?.[0]?.message?.content;
    if (typeof text !== 'string') return null;
    const parsed = extractJsonObject(text);
    return parsed ? normalizeAiPayload(parsed, 'gpt-4o-mini') : null;
  } catch {
    return null;
  }
}

async function tryAnthropic(prompt: { system: string; user: string }): Promise<AiAnalysisResult | null> {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')?.trim();
  if (!apiKey) return null;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-3-5-haiku-latest',
        max_tokens: 1400,
        temperature: 0.2,
        system: prompt.system,
        messages: [{ role: 'user', content: prompt.user }],
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) return null;
    const payload = await response.json() as Record<string, any>;
    const text = payload?.content?.[0]?.text;
    if (typeof text !== 'string') return null;
    const parsed = extractJsonObject(text);
    return parsed ? normalizeAiPayload(parsed, 'claude-3-5-haiku-latest') : null;
  } catch {
    return null;
  }
}

function asText(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  if (Array.isArray(val)) return val.map(asText).filter(Boolean).join(' · ');
  if (val && typeof val === 'object') {
    const o = val as Record<string, unknown>;
    for (const k of ['summary', 'spec', 'detail', 'model', 'name', 'label', 'description']) {
      if (typeof o[k] === 'string' && String(o[k]).trim()) return String(o[k]).trim();
    }
    return JSON.stringify(o);
  }
  return '';
}

function parseNumberMatch(text: string, regex: RegExp): number | null {
  const match = text.match(regex);
  if (!match?.[1]) return null;
  const num = Number(match[1].replace(',', '.'));
  return Number.isFinite(num) ? num : null;
}

function componentGradeFromObj(grades: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const entry = grades[k];
    if (typeof entry === 'string') return entry.toLowerCase();
    if (entry && typeof entry === 'object') {
      const g = (entry as Record<string, unknown>).grade ?? (entry as Record<string, unknown>).status ?? (entry as Record<string, unknown>).level;
      if (typeof g === 'string') return g.toLowerCase();
    }
  }
  return '';
}

function runRoleExpertEngine(diag: Record<string, unknown>, role: UsageRole): AiAnalysisResult {
  const req = ROLE_REQUIREMENTS[role];
  const snapshot = (diag.hardware_snapshot && typeof diag.hardware_snapshot === 'object' ? diag.hardware_snapshot : {}) as Record<string, unknown>;
  const grades = (diag.component_grades && typeof diag.component_grades === 'object' ? diag.component_grades : {}) as Record<string, unknown>;

  const cpuRaw = snapshot.cpu ?? snapshot.cpuModel ?? snapshot.processor ?? grades.cpu;
  const ramRaw = snapshot.ram ?? snapshot.memory ?? snapshot.ramSummary ?? grades.ram;
  const gpuRaw = snapshot.gpus ?? snapshot.gpu ?? snapshot.gpuName ?? snapshot.graphics ?? grades.gpu;
  const diskRaw = snapshot.storage ?? snapshot.disks ?? snapshot.diskSummary ?? snapshot.drives ?? grades.storage ?? grades.disks;
  const netRaw = snapshot.network ?? snapshot.nic ?? snapshot.networkSummary ?? grades.network;
  const boardRaw = snapshot.motherboard ?? snapshot.board ?? snapshot.mainboard ?? grades.motherboard;

  const cpuText = asText(cpuRaw);
  const ramText = asText(ramRaw);
  const gpuText = asText(gpuRaw);
  const diskText = asText(diskRaw);
  const netText = asText(netRaw);
  const boardText = asText(boardRaw);

  const issues: AiIssue[] = [];
  const shoppingList: AiShoppingItem[] = [];
  let score = 92;

  // 1. RAM evaluation
  let ramGb: number | null = null;
  if (ramRaw && typeof ramRaw === 'object' && !Array.isArray(ramRaw)) {
    const r = ramRaw as Record<string, unknown>;
    if (typeof r.totalGb === 'number') ramGb = r.totalGb;
    else if (typeof r.totalGB === 'number') ramGb = r.totalGB;
    else if (typeof r.capacityGb === 'number') ramGb = r.capacityGb;
  }
  if (ramGb === null) {
    ramGb = parseNumberMatch(ramText, /(\d+(?:[.,]\d+)?)\s*gb/i);
  }
  const ramGradeHint = componentGradeFromObj(grades, ['ram', 'memory', 'memoria']);

  if (ramGb !== null) {
    if (ramGb < req.minRamGb) {
      score -= 26;
      issues.push({
        component: 'RAM',
        status: 'critico',
        detail: `Tiene ${ramGb} GB de RAM, por debajo del mínimo (${req.minRamGb} GB) exigido para ${req.label}.`,
      });
      shoppingList.push({
        priority: 'alta',
        component: 'RAM',
        item: `Ampliar memoria RAM a ${req.idealRamGb} GB (módulo(s) compatibles con la placa)`,
        reason: `Con ${ramGb} GB se producen trabas y paginación en ${req.label}.`,
      });
    } else if (ramGb < req.idealRamGb) {
      score -= 10;
      issues.push({
        component: 'RAM',
        status: 'atencion',
        detail: `Tiene ${ramGb} GB de RAM: cumple lo mínimo, pero para ${req.label} lo recomendable son ${req.idealRamGb} GB.`,
      });
      shoppingList.push({
        priority: 'media',
        component: 'RAM',
        item: `Subir memoria RAM de ${ramGb} GB a ${req.idealRamGb} GB`,
        reason: `Da margen cómodo para archivos pesados y multitarea en ${req.label}.`,
      });
    } else {
      issues.push({
        component: 'RAM',
        status: 'bien',
        detail: `Memoria RAM adecuada (${ramGb} GB) para ${req.label}.`,
      });
    }
  } else if (ramGradeHint === 'critico' || ramGradeHint === 'atencion') {
    score -= ramGradeHint === 'critico' ? 22 : 10;
    issues.push({
      component: 'RAM',
      status: ramGradeHint === 'critico' ? 'critico' : 'atencion',
      detail: `La memoria RAM (${ramText || 'sin detalle'}) presenta alerta para ${req.label}.`,
    });
    shoppingList.push({
      priority: ramGradeHint === 'critico' ? 'alta' : 'media',
      component: 'RAM',
      item: `Actualizar memoria RAM a ${req.idealRamGb} GB`,
      reason: `Recomendado para evitar cuellos de botella en ${req.label}.`,
    });
  } else {
    issues.push({
      component: 'RAM',
      status: 'bien',
      detail: ramText ? `RAM reportada (${ramText}) dentro de rango operativo.` : 'RAM en estado aceptable.',
    });
  }

  // 2. Storage (SSD/NVMe vs HDD) evaluation
  const diskLower = diskText.toLowerCase();
  const hasNvme = /nvme|pcie|m\.2/.test(diskLower);
  const hasSsd = hasNvme || /ssd|solid state/.test(diskLower);
  const hasOnlyHdd = /hdd|mec[aá]nico|5400|7200/.test(diskLower) && !hasSsd;
  const diskGradeHint = componentGradeFromObj(grades, ['disks', 'disk', 'storage', 'drives', 'discos']);

  if (hasOnlyHdd || diskGradeHint === 'critico') {
    score -= 24;
    issues.push({
      component: 'Discos',
      status: 'critico',
      detail: `Almacenamiento en disco mecánico o estado crítico (${diskText || 'HDD'}). Ralentiza arranque, apertura de archivos y cola de trabajo.`,
    });
    shoppingList.push({
      priority: 'alta',
      component: 'Discos',
      item: req.needsNvme ? 'SSD NVMe M.2 de 1 TB (o 500 GB mínimo) para sistema y proyectos' : 'SSD SATA/NVMe de 500 GB para sistema y programas',
      reason: `Eliminar el disco lento acelera radicalmente tiempos de carga y guardado en ${req.label}.`,
    });
  } else if (req.needsNvme && !hasNvme && diskText) {
    score -= 8;
    issues.push({
      component: 'Discos',
      status: 'atencion',
      detail: `Tiene SSD (${diskText}), aunque para ${req.label} un NVMe mejora lectura/escritura de archivos pesados y caché.`,
    });
    shoppingList.push({
      priority: 'baja',
      component: 'Discos',
      item: 'SSD NVMe M.2 de 1 TB para caché/proyectos si la placa dispone de ranura M.2',
      reason: `Acelera caché de RIP, render y manejo de archivos grandes.`,
    });
  } else {
    issues.push({
      component: 'Discos',
      status: 'bien',
      detail: diskText ? `Almacenamiento saludable (${diskText}).` : 'Discos sin alertas críticas.',
    });
  }

  // 3. GPU evaluation
  const gpuLower = gpuText.toLowerCase();
  let vramGb: number | null = null;
  const gpuEntries = Array.isArray(gpuRaw) ? gpuRaw : (gpuRaw && typeof gpuRaw === 'object' ? [gpuRaw] : []);
  for (const entry of gpuEntries) {
    if (!entry || typeof entry !== 'object') continue;
    const g = entry as Record<string, unknown>;
    const candidateVram = typeof g.vramGb === 'number' ? g.vramGb : (typeof g.vramMb === 'number' ? g.vramMb / 1024 : null);
    if (candidateVram !== null && (vramGb === null || candidateVram > vramGb)) {
      vramGb = candidateVram;
    }
  }
  if (vramGb === null) {
    vramGb = parseNumberMatch(gpuText, /(\d+(?:[.,]\d+)?)\s*gb/i);
  }
  const hasDedicatedGpu = gpuEntries.some((entry) => entry && typeof entry === 'object' && (entry as Record<string, unknown>).dedicated === true)
    || /rtx|gtx|radeon\s*rx|quadro|arc\s*a\d|gt\s*7\d0|geforce/i.test(gpuLower);
  const isIntegrated = !hasDedicatedGpu && /intel\s*(uhd|hd|iris)|microsoft basic|vega\s*\d|radeon\(tm\)\s*graphics/.test(gpuLower);
  const gpuGradeHint = componentGradeFromObj(grades, ['gpu', 'graphics', 'video', 'grafica']);

  if (req.needsDedicatedGpu) {
    if (isIntegrated || (vramGb !== null && vramGb < req.minGpuVramGb) || gpuGradeHint === 'critico') {
      score -= 28;
      issues.push({
        component: 'GPU',
        status: 'critico',
        detail: `GPU insuficiente para ${req.label} (${gpuText || 'gráficos integrados'}). Se requiere gráfica dedicada de >= ${req.minGpuVramGb} GB VRAM.`,
      });
      shoppingList.push({
        priority: 'alta',
        component: 'GPU',
        item: 'Tarjeta gráfica dedicada NVIDIA RTX 3060 / 4060 (8-12 GB VRAM) o equivalente',
        reason: `Indispensable para viewport 3D, aceleración por GPU y renderizado en ${req.label}.`,
      });
    } else if (vramGb === null || gpuGradeHint === 'atencion') {
      score -= 10;
      issues.push({
        component: 'GPU',
        status: 'atencion',
        detail: `GPU detectada (${gpuText || 'sin detalle'}). Verificar que cuente con >= ${req.minGpuVramGb} GB VRAM para ${req.label}.`,
      });
    } else {
      issues.push({
        component: 'GPU',
        status: 'bien',
        detail: `GPU adecuada para el rol (${gpuText}).`,
      });
    }
  } else {
    issues.push({
      component: 'GPU',
      status: gpuGradeHint === 'critico' ? 'atencion' : 'bien',
      detail: gpuText ? `GPU (${gpuText}) suficiente para ${req.label}.` : `Gráficos suficientes para ${req.label}.`,
    });
  }

  // 4. CPU evaluation
  let cpuCores: number | null = null;
  if (cpuRaw && typeof cpuRaw === 'object' && !Array.isArray(cpuRaw)) {
    const c = cpuRaw as Record<string, unknown>;
    if (typeof c.cores === 'number') cpuCores = c.cores;
    else if (typeof c.physicalCores === 'number') cpuCores = c.physicalCores;
  }
  if (cpuCores === null) {
    cpuCores = parseNumberMatch(cpuText, /(\d+)\s*(?:cores?|n[uú]cleos?)/i);
  }
  const cpuLower = cpuText.toLowerCase();
  const cpuGradeHint = componentGradeFromObj(grades, ['cpu', 'processor', 'procesador']);
  const isVeryOldCpu = /celeron|pentium|core\s*2|athlon|fx-\d|i[357]-\s*[234]\d{3}/i.test(cpuLower);

  if (isVeryOldCpu || cpuGradeHint === 'critico' || (cpuCores !== null && cpuCores < req.minCpuCores)) {
    score -= 20;
    issues.push({
      component: 'CPU',
      status: isVeryOldCpu || cpuGradeHint === 'critico' ? 'critico' : 'atencion',
      detail: `Procesador limitado para ${req.label} (${cpuText || 'CPU antigua/bajos núcleos'}).`,
    });
    shoppingList.push({
      priority: isVeryOldCpu ? 'alta' : 'media',
      component: 'CPU/Plataforma',
      item: `Actualizar procesador a gama media-alta actual (mínimo ${req.minCpuCores} núcleos, ej. Intel Core i5/i7 o Ryzen 5/7)`,
      reason: `Evita lentitud al procesar trabajos de ${req.label}.`,
    });
  } else {
    issues.push({
      component: 'CPU',
      status: cpuGradeHint === 'atencion' ? 'atencion' : 'bien',
      detail: cpuText ? `Procesador (${cpuText}) acorde a ${req.label}.` : 'CPU en estado aceptable.',
    });
  }

  // 5. Network evaluation
  let linkMbps: number | null = null;
  if (netRaw && typeof netRaw === 'object' && !Array.isArray(netRaw)) {
    const n = netRaw as Record<string, unknown>;
    if (typeof n.linkSpeedMbps === 'number') {
      linkMbps = n.linkSpeedMbps;
    } else if (Array.isArray(n.adapters)) {
      for (const adapter of n.adapters) {
        if (!adapter || typeof adapter !== 'object') continue;
        const speed = Number((adapter as Record<string, unknown>).linkSpeedMbps);
        if (Number.isFinite(speed) && speed > 0 && (linkMbps === null || speed > linkMbps)) {
          linkMbps = speed;
        }
      }
    }
  }
  if (linkMbps === null) {
    linkMbps = parseNumberMatch(netText, /(\d+)\s*mbps/i);
  }
  const netGradeHint = componentGradeFromObj(grades, ['network', 'net', 'nic', 'red']);
  const isWifi = /wi-?fi|wireless|wlan|802\.11/i.test(netText);

  if (req.needsGigabit && ((linkMbps !== null && linkMbps < 1000) || isWifi || netGradeHint === 'atencion' || netGradeHint === 'critico')) {
    score -= 10;
    issues.push({
      component: 'Red',
      status: linkMbps !== null && linkMbps <= 100 ? 'critico' : 'atencion',
      detail: `Conexión de red (${netText || 'no Gigabit/Wi-Fi'}). Para ${req.label} conviene Ethernet cableado Gigabit (1000 Mbps) para transferencia estable al plotter/servidor.`,
    });
    shoppingList.push({
      priority: 'media',
      component: 'Red',
      item: 'Cable Cat6 + adaptador/switch Gigabit Ethernet 1000 Mbps',
      reason: 'Evita cortes o transferencias lentas al enviar archivos grandes.',
    });
  } else {
    issues.push({
      component: 'Red',
      status: netGradeHint === 'critico' ? 'atencion' : 'bien',
      detail: netText ? `Red (${netText}) adecuada para el rol.` : 'Conectividad de red estable.',
    });
  }

  // 6. Motherboard check
  const boardGradeHint = componentGradeFromObj(grades, ['motherboard', 'board', 'mainboard', 'placa_madre']);
  issues.push({
    component: 'Placa madre',
    status: boardGradeHint === 'critico' ? 'critico' : boardGradeHint === 'atencion' ? 'atencion' : 'bien',
    detail: boardText ? `Placa base (${boardText}) registrada.` : 'Placa base sin alertas reportadas.',
  });

  score = Math.max(10, Math.min(99, score));
  const verdict = normalizeVerdict(null, score);
  const critCount = issues.filter((i) => i.status === 'critico').length;
  const warnCount = issues.filter((i) => i.status === 'atencion').length;

  const summary =
    critCount > 0
      ? `Evaluación para ${req.label}: se detectaron ${critCount} cuello(s) de botella críticos y ${warnCount} puntos de atención. Conviene priorizar las compras sugeridas para operar sin trabas.`
      : warnCount > 0
        ? `Evaluación para ${req.label}: el equipo es funcional (${score}/100), con ${warnCount} mejora(s) recomendadas para mayor fluidez y margen operativo.`
        : `Evaluación para ${req.label}: el equipo cumple holgadamente los requisitos de este puesto (${score}/100) sin compras urgentes.`;

  return {
    verdict,
    score,
    summary,
    issues,
    shoppingList,
    model: 'visualcorp-experto-rol-v1',
  };
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const authorization = request.headers.get('Authorization') || '';
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = publishableKey();
  const serviceKey = secretKey();
  if (!authorization || !supabaseUrl || !anonKey || !serviceKey) {
    return json({ error: 'Configuración incompleta de Supabase para analizar hardware.' }, 503);
  }

  let body: Json;
  try {
    const parsed = await request.json() as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ error: 'Solicitud inválida.' }, 400);
    }
    body = parsed as Json;
  } catch {
    return json({ error: 'JSON inválido.' }, 400);
  }

  const diagnosticId = isUuid(body.diagnosticId) ? body.diagnosticId : null;
  const deviceId = isUuid(body.deviceId) ? body.deviceId : null;
  if (!diagnosticId && !deviceId) {
    return json({ error: 'Indica diagnosticId o deviceId para analizar.' }, 400);
  }

  try {
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) {
      return json({ error: 'Tu sesión expiró. Inicia sesión nuevamente.' }, 401);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });

    let query = admin.from('device_hardware_diagnostics').select('*');
    if (diagnosticId) {
      query = query.eq('id', diagnosticId);
    } else if (deviceId) {
      query = query.eq('device_id', deviceId);
    }

    const { data: diag, error: diagError } = await query.maybeSingle();
    if (diagError) {
      return json({ error: sanitizeError(diagError.message) }, 500);
    }
    if (!diag) {
      return json({ error: 'No encontramos el diagnóstico de hardware solicitado.' }, 404);
    }

    const { data: canControl, error: accessError } = await userClient.rpc('check_printer_control_access', {
      p_organization_id: diag.organization_id,
      p_branch_id: diag.branch_id,
      p_action: 'control',
    });

    if (accessError) {
      // Fallback: check RLS visibility + control/manage permission via userClient update check
      const { data: visibleRow, error: visErr } = await userClient
        .from('device_hardware_diagnostics')
        .select('id')
        .eq('id', diag.id)
        .maybeSingle();
      if (visErr || !visibleRow) {
        return json({ error: 'No tienes permiso para analizar equipos de esta sucursal.' }, 403);
      }
    } else if (canControl !== true) {
      const { data: canManage } = await userClient.rpc('check_printer_control_access', {
        p_organization_id: diag.organization_id,
        p_branch_id: diag.branch_id,
        p_action: 'manage',
      });
      if (canManage !== true) {
        return json({ error: 'Tu perfil no tiene permiso para ejecutar análisis IA en esta sucursal.' }, 403);
      }
    }

    const role = normalizeRole(diag.usage_role);
    const prompt = buildPrompt(diag, role);

    const analysis =
      (await tryGemini(prompt)) ??
      (await tryOpenAi(prompt)) ??
      (await tryAnthropic(prompt)) ??
      runRoleExpertEngine(diag, role);

    const analyzedAt = new Date().toISOString();
    const { data: updated, error: updateError } = await admin
      .from('device_hardware_diagnostics')
      .update({
        ai_verdict: analysis.verdict,
        ai_score: analysis.score,
        ai_summary: analysis.summary,
        ai_issues: analysis.issues,
        ai_shopping_list: analysis.shoppingList,
        ai_model: analysis.model,
        ai_analyzed_at: analyzedAt,
        ai_review_pending: false,
      })
      .eq('id', diag.id)
      .select('*')
      .single();

    if (updateError) {
      return json({ error: sanitizeError(updateError.message) }, 500);
    }

    return json({ ok: true, diagnostic: updated }, 200);
  } catch (err) {
    return json({ error: sanitizeError(err) }, 500);
  }
});
