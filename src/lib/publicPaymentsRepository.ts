import { supabase } from './supabaseClient';
import { publicPaymentDetails } from './publicPaymentDetails';
import {
  DEFAULT_RECEIPT_ADVISORS,
  type PaymentBrandScope,
  type PaymentMethodKind,
  type PaymentPageConfig,
  type PublicPaymentMethod,
  type ReceiptAdvisorContact,
} from './paymentPresets';

export const DEFAULT_PAYMENT_CONFIG: PaymentPageConfig = {
  heroTitle: 'Medios de pago',
  heroSubtitle: 'Consulta los datos de transferencia o paga con Deuna. Después, envía tu comprobante por WhatsApp a tu asesora con el número de proforma o pedido.',
  receiptWhatsapp: '0967872396',
  receiptAdvisors: DEFAULT_RECEIPT_ADVISORS,
  receiptEmail: publicPaymentDetails.receiptEmail,
  serviceAddress: publicPaymentDetails.serviceAddress,
  gigaprintAddress: 'Av. García Moreno y 9 de Octubre, Milagro, Ecuador.',
  receiptSteps: [
    'Ten a mano tu número de proforma o pedido.',
    'Envía el comprobante por WhatsApp a tu asesora con tu nombre.',
    'El equipo validará el pago y lo asociará a tu proyecto.',
  ],
};

export const DEFAULT_PAYMENT_METHODS: PublicPaymentMethod[] = [
  {
    id: 'fallback-produbanco',
    kind: 'bank_transfer',
    brand_scope: 'visual_corp',
    label: publicPaymentDetails.bank,
    subtitle: 'Grupo Promerica',
    badge: 'Principal',
    brand_color: '#187344',
    account_type: publicPaymentDetails.accountType,
    account_number: publicPaymentDetails.accountNumber,
    beneficiary: publicPaymentDetails.beneficiary,
    tax_id: publicPaymentDetails.taxId,
    qr_image_url: '',
    payment_url: '',
    instructions: publicPaymentDetails.bankFeeNote,
    is_active: true,
    is_featured: true,
    sort_order: 0,
  },
  {
    id: 'fallback-deuna',
    kind: 'qr_wallet',
    brand_scope: 'visual_corp',
    label: 'Deuna!',
    subtitle: 'Pago inmediato',
    badge: 'QR',
    brand_color: '#63248c',
    account_type: '',
    account_number: publicPaymentDetails.deunaNumber,
    beneficiary: '',
    tax_id: '',
    qr_image_url: publicPaymentDetails.deunaQr,
    payment_url: '',
    instructions: 'Antes de confirmar, verifica el nombre del beneficiario y el valor en la app.',
    is_active: true,
    is_featured: false,
    sort_order: 1,
  },
];

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const message = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    message.includes('public_payment_methods') && message.includes('does not exist') ||
    message.includes('schema cache') && message.includes('public_payment_methods') ||
    message.includes('payment_page_config')
  );
}

function normalizeMethodRow(row: any): PublicPaymentMethod {
  const kind: PaymentMethodKind =
    row.kind === 'qr_wallet' || row.kind === 'payment_link' || row.kind === 'cash'
      ? row.kind
      : 'bank_transfer';
  const brand_scope: PaymentBrandScope =
    row.brand_scope === 'gigaprint' || row.brand_scope === 'all'
      ? row.brand_scope
      : 'visual_corp';

  return {
    id: String(row.id),
    organization_id: row.organization_id || undefined,
    kind,
    brand_scope,
    label: String(row.label || '').trim(),
    subtitle: String(row.subtitle || '').trim(),
    badge: String(row.badge || '').trim(),
    brand_color: String(row.brand_color || '#64218c').trim(),
    account_type: String(row.account_type || '').trim(),
    account_number: String(row.account_number || '').trim(),
    beneficiary: String(row.beneficiary || '').trim(),
    tax_id: String(row.tax_id || '').trim(),
    qr_image_url: String(row.qr_image_url || '').trim(),
    payment_url: String(row.payment_url || '').trim(),
    instructions: String(row.instructions || '').trim(),
    is_active: row.is_active !== false,
    is_featured: row.is_featured === true,
    sort_order: Number.isFinite(Number(row.sort_order)) ? Number(row.sort_order) : 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function normalizeReceiptAdvisors(raw: any): ReceiptAdvisorContact[] {
  if (!Array.isArray(raw)) return DEFAULT_RECEIPT_ADVISORS;
  const cleaned = raw
    .map((item: any, idx: number) => {
      const phone = String(item?.phone || '').trim();
      const brand_scope: PaymentBrandScope =
        item?.brand_scope === 'gigaprint' || item?.brand_scope === 'all'
          ? item.brand_scope
          : 'visual_corp';
      return {
        id: String(item?.id || `advisor-${idx + 1}`),
        label: String(item?.label || `Asesora ${idx + 1}`).trim(),
        phone,
        brand_scope,
        is_active: item?.is_active !== false,
      };
    })
    .filter((item) => item.phone.length > 0);
  return cleaned.length ? cleaned : DEFAULT_RECEIPT_ADVISORS;
}

export function normalizePaymentPageConfig(
  rawConfig: any,
  settingsFallback?: { whatsapp?: string | null; email?: string | null; address?: string | null } | null,
): PaymentPageConfig {
  const cfg = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  const rawSteps = Array.isArray(cfg.receiptSteps) ? cfg.receiptSteps : [];
  const receiptSteps: [string, string, string] = [
    String(rawSteps[0] || DEFAULT_PAYMENT_CONFIG.receiptSteps[0]),
    String(rawSteps[1] || DEFAULT_PAYMENT_CONFIG.receiptSteps[1]),
    String(rawSteps[2] || DEFAULT_PAYMENT_CONFIG.receiptSteps[2]),
  ];

  const receiptAdvisors = Array.isArray(cfg.receiptAdvisors) && cfg.receiptAdvisors.length > 0
    ? normalizeReceiptAdvisors(cfg.receiptAdvisors)
    : DEFAULT_RECEIPT_ADVISORS;

  return {
    heroTitle: String(cfg.heroTitle || DEFAULT_PAYMENT_CONFIG.heroTitle),
    heroSubtitle: String(cfg.heroSubtitle || DEFAULT_PAYMENT_CONFIG.heroSubtitle),
    receiptWhatsapp: String(cfg.receiptWhatsapp || settingsFallback?.whatsapp || receiptAdvisors[0]?.phone || DEFAULT_PAYMENT_CONFIG.receiptWhatsapp).trim(),
    receiptAdvisors,
    receiptEmail: String(cfg.receiptEmail || settingsFallback?.email || DEFAULT_PAYMENT_CONFIG.receiptEmail).trim(),
    serviceAddress: String(cfg.serviceAddress || settingsFallback?.address || DEFAULT_PAYMENT_CONFIG.serviceAddress).trim(),
    gigaprintAddress: String(cfg.gigaprintAddress || DEFAULT_PAYMENT_CONFIG.gigaprintAddress).trim(),
    receiptSteps,
  };
}

export async function fetchPublicPaymentsData(): Promise<{
  methods: PublicPaymentMethod[];
  config: PaymentPageConfig;
  source: 'supabase' | 'fallback';
}> {
  if (!supabase) {
    return { methods: DEFAULT_PAYMENT_METHODS, config: DEFAULT_PAYMENT_CONFIG, source: 'fallback' };
  }

  try {
    const [methodsRes, settingsRes] = await Promise.all([
      supabase
        .from('public_payment_methods')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('site_settings')
        .select('whatsapp, email, address, payment_page_config')
        .eq('id', 'main')
        .maybeSingle(),
    ]);

    if (methodsRes.error) {
      // If migration isn't applied yet, gracefully fetch basic site_settings so WhatsApp works.
      if (isMissingTableError(methodsRes.error)) {
        const basicSettings = await supabase
          .from('site_settings')
          .select('whatsapp, email, address')
          .eq('id', 'main')
          .maybeSingle();
        return {
          methods: DEFAULT_PAYMENT_METHODS,
          config: normalizePaymentPageConfig(null, basicSettings.data),
          source: 'fallback',
        };
      }
      throw methodsRes.error;
    }

    const configData = settingsRes.error && isMissingTableError(settingsRes.error)
      ? await supabase.from('site_settings').select('whatsapp, email, address').eq('id', 'main').maybeSingle()
      : settingsRes;

    const rows = Array.isArray(methodsRes.data) ? methodsRes.data.map(normalizeMethodRow) : [];
    const config = normalizePaymentPageConfig(
      (configData.data as any)?.payment_page_config,
      configData.data as any,
    );

    return { methods: rows, config, source: 'supabase' };
  } catch {
    return { methods: DEFAULT_PAYMENT_METHODS, config: DEFAULT_PAYMENT_CONFIG, source: 'fallback' };
  }
}

export async function fetchAdminPaymentsData(organizationId: string | null): Promise<{
  methods: PublicPaymentMethod[];
  config: PaymentPageConfig;
  tableReady: boolean;
}> {
  if (!supabase || !organizationId) {
    return { methods: DEFAULT_PAYMENT_METHODS, config: DEFAULT_PAYMENT_CONFIG, tableReady: false };
  }

  const [methodsRes, settingsRes] = await Promise.all([
    supabase
      .from('public_payment_methods')
      .select('*')
      .eq('organization_id', organizationId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('site_settings')
      .select('whatsapp, email, address, payment_page_config')
      .eq('id', 'main')
      .eq('organization_id', organizationId)
      .maybeSingle(),
  ]);

  if (methodsRes.error && isMissingTableError(methodsRes.error)) {
    const basicSettings = await supabase
      .from('site_settings')
      .select('whatsapp, email, address')
      .eq('id', 'main')
      .eq('organization_id', organizationId)
      .maybeSingle();
    return {
      methods: DEFAULT_PAYMENT_METHODS,
      config: normalizePaymentPageConfig(null, basicSettings.data),
      tableReady: false,
    };
  }

  if (methodsRes.error) throw methodsRes.error;

  const configData = settingsRes.error && isMissingTableError(settingsRes.error)
    ? await supabase
      .from('site_settings')
      .select('whatsapp, email, address')
      .eq('id', 'main')
      .eq('organization_id', organizationId)
      .maybeSingle()
    : settingsRes;

  return {
    methods: (methodsRes.data || []).map(normalizeMethodRow),
    config: normalizePaymentPageConfig(
      (configData.data as any)?.payment_page_config,
      configData.data as any,
    ),
    tableReady: true,
  };
}

function requireOrg(organizationId: string | null): asserts organizationId is string {
  if (!supabase || !organizationId) {
    throw new Error('La sesión no tiene una organización Visual Corp activa.');
  }
}

export async function upsertPaymentMethod(
  method: Omit<PublicPaymentMethod, 'id'> & { id?: string },
  organizationId: string | null,
): Promise<PublicPaymentMethod> {
  requireOrg(organizationId);
  const payload = {
    organization_id: organizationId,
    kind: method.kind,
    brand_scope: method.brand_scope,
    label: method.label.trim(),
    subtitle: method.subtitle.trim() || null,
    badge: method.badge.trim() || null,
    brand_color: method.brand_color.trim() || '#64218c',
    account_type: method.account_type.trim() || null,
    account_number: method.account_number.trim() || null,
    beneficiary: method.beneficiary.trim() || null,
    tax_id: method.tax_id.trim() || null,
    qr_image_url: method.qr_image_url.trim() || null,
    payment_url: method.payment_url.trim() || null,
    instructions: method.instructions.trim() || null,
    is_active: method.is_active !== false,
    is_featured: method.is_featured === true,
    sort_order: Number.isFinite(Number(method.sort_order)) ? Number(method.sort_order) : 0,
    updated_at: new Date().toISOString(),
  };

  const isExistingUuid = Boolean(
    method.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(method.id),
  );

  const query = isExistingUuid
    ? supabase
      .from('public_payment_methods')
      .update(payload)
      .eq('id', method.id)
      .eq('organization_id', organizationId)
      .select('*')
      .single()
    : supabase
      .from('public_payment_methods')
      .insert(payload)
      .select('*')
      .single();

  const { data, error } = await query;
  if (error) throw error;
  return normalizeMethodRow(data);
}

export async function deletePaymentMethod(id: string, organizationId: string | null): Promise<void> {
  requireOrg(organizationId);
  const { error } = await supabase
    .from('public_payment_methods')
    .delete()
    .eq('id', id)
    .eq('organization_id', organizationId);
  if (error) throw error;
}

export async function setPaymentMethodsVisibility(
  ids: string[],
  isActive: boolean,
  organizationId: string | null,
): Promise<void> {
  if (!ids.length) return;
  requireOrg(organizationId);
  const { error } = await supabase
    .from('public_payment_methods')
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .in('id', ids)
    .eq('organization_id', organizationId);
  if (error) throw error;
}

export async function reorderPaymentMethods(orderedIds: string[], organizationId: string | null): Promise<void> {
  requireOrg(organizationId);
  const now = new Date().toISOString();
  await Promise.all(
    orderedIds.map((id, index) =>
      supabase
        .from('public_payment_methods')
        .update({ sort_order: index, updated_at: now })
        .eq('id', id)
        .eq('organization_id', organizationId)
        .then(({ error }) => {
          if (error) throw error;
        }),
    ),
  );
}

export async function savePaymentPageConfig(
  config: PaymentPageConfig,
  organizationId: string | null,
): Promise<void> {
  requireOrg(organizationId);
  const { error } = await supabase
    .from('site_settings')
    .update({
      payment_page_config: config,
      updated_at: new Date().toISOString(),
    })
    .eq('id', 'main')
    .eq('organization_id', organizationId);
  if (error) throw error;
}

export async function uploadPaymentQrImage(blob: Blob, filename = 'qr-pago.png'): Promise<string> {
  if (!supabase) throw new Error('Supabase no está configurado.');
  const safeName = filename.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '') || 'qr-pago.png';
  const extension = safeName.endsWith('.png') || safeName.endsWith('.webp') || safeName.endsWith('.jpg') || safeName.endsWith('.jpeg')
    ? ''
    : '.png';
  const path = `payments/${crypto.randomUUID()}-${safeName}${extension}`;
  const { error } = await supabase.storage.from('gigaprint-media').upload(path, blob, {
    cacheControl: '31536000',
    upsert: false,
    contentType: blob.type || 'image/png',
  });
  if (error) throw error;
  const { data } = supabase.storage.from('gigaprint-media').getPublicUrl(path);
  return data.publicUrl;
}
