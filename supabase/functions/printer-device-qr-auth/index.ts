import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

type Json = Record<string, unknown>;
type QrAction = 'start' | 'approve' | 'poll' | 'direct_google_enroll' | 'delete_device' | 'list_branches';

type BranchRow = {
  id: string;
  organization_id: string;
  name: string;
  code?: string | null;
};

function isVisualCorpBranch(branch: BranchRow): boolean {
  const code = (branch.code ?? '').trim().toUpperCase();
  const name = (branch.name ?? '').trim();
  return code === 'VIS' || /visual\s*corp/i.test(name);
}

function sortBranchesVisualCorpFirst<T extends BranchRow>(branches: T[]): T[] {
  return [...branches].sort((a, b) => {
    const aPri = isVisualCorpBranch(a) ? 0 : 1;
    const bPri = isVisualCorpBranch(b) ? 0 : 1;
    if (aPri !== bPri) return aPri - bPri;
    return (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' });
  });
}

const APPROVE_BASE_URL = 'https://visualcorp-suite.vercel.app/operaciones/herramientas/control-impresora';
const SHORT_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const QR_TTL_MS = 3 * 60 * 1000;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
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

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function randomSecret(bytes = 32): string {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  let binary = '';
  for (const byte of data) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function generateShortCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  const chars = Array.from(bytes, (b) => SHORT_CODE_ALPHABET[b % SHORT_CODE_ALPHABET.length]).join('');
  return `VC-${chars}`;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return hex(new Uint8Array(digest));
}

function safeMessage(value: unknown): string {
  const text = value instanceof Error ? value.message : String(value || 'Error en autenticación QR de dispositivo.');
  return text.replace(/https?:\/\/\S+/gi, '[enlace]').replace(/[\r\n\t]+/g, ' ').slice(0, 300);
}

function deviceEmail(enrollmentId: string): string {
  return `device-${enrollmentId}@printer-devices.visualcorp.invalid`;
}

function cleanHostname(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, 120);
}

async function requireAuthenticatedUser(
  request: Request,
  url: string,
  anonKey: string,
): Promise<{ userId: string; userClient: SupabaseClient } | Response> {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization') || '';
  if (!authHeader.toLowerCase().startsWith('bearer ') || authHeader.length < 20) {
    return json({ ok: false, error: 'Se requiere sesión autenticada.' }, 401);
  }
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { data, error } = await userClient.auth.getUser();
  if (error || !data?.user?.id) {
    return json({ ok: false, error: 'Sesión inválida o expirada. Vuelve a iniciar sesión.' }, 401);
  }
  return { userId: data.user.id, userClient };
}

async function hasPrinterControlAccess(
  userClient: SupabaseClient,
  organizationId: string,
  branchId: string,
  action: 'view' | 'control' | 'manage',
): Promise<boolean> {
  const { data, error } = await userClient.rpc('check_printer_control_access', {
    p_organization_id: organizationId,
    p_branch_id: branchId,
    p_action: action,
  });
  return !error && data === true;
}

async function enrollWindowsBridgeDevice(params: {
  admin: SupabaseClient;
  url: string;
  anonKey: string;
  deviceId: string;
  hostname: string;
  organizationId: string;
  branchId: string;
  registeredBy: string | null;
  printerAssetId?: string | null;
  printerName?: string | null;
  autoCreatePrinter?: boolean;
  replaceExisting?: boolean;
  userClient?: SupabaseClient;
}): Promise<{
  deviceId: string;
  organizationId: string;
  branchId: string;
  printerId: string | null;
  session: {
    access_token: string;
    refresh_token: string;
    expires_at: number | null;
    expires_in: number | null;
    token_type: string;
    user: unknown;
  };
}> {
  const {
    admin,
    url,
    anonKey,
    deviceId,
    hostname,
    organizationId,
    branchId,
    registeredBy,
    printerAssetId,
    printerName,
    autoCreatePrinter = false,
    replaceExisting = false,
    userClient,
  } = params;

  const existingResult = await admin
    .from('printer_controller_devices')
    .select('id,organization_id,branch_id,device_type,auth_user_id')
    .eq('id', deviceId)
    .maybeSingle();

  if (existingResult.error) {
    throw new Error('No se pudo comprobar la identidad guardada del dispositivo.');
  }

  let previousAuthUserId: string | null = null;
  const existingDevice = existingResult.data;
  if (existingDevice) {
    const sameOrg = existingDevice.organization_id === organizationId;
    const sameBranch = existingDevice.branch_id === branchId;
    const sameType = existingDevice.device_type === 'windows_bridge';
    if (!sameOrg || !sameBranch || !sameType) {
      if (!replaceExisting) {
        throw new Error('Este dispositivo ya está vinculado a otra sucursal o tipo. Elimina o libera su vínculo antes de migrarlo.');
      }
      if (userClient) {
        const canManagePrevious = await hasPrinterControlAccess(
          userClient,
          existingDevice.organization_id,
          existingDevice.branch_id,
          'manage',
        );
        if (!canManagePrevious) {
          throw new Error('No tienes permiso para desvincular este dispositivo de su sucursal anterior.');
        }
      }
      await admin
        .from('printer_control_targets')
        .update({ bridge_device_id: null, updated_at: new Date().toISOString() })
        .eq('bridge_device_id', deviceId)
        .eq('organization_id', existingDevice.organization_id)
        .eq('branch_id', existingDevice.branch_id);

      await admin.from('printer_pairing_codes').delete().eq('consumed_device_id', deviceId);
      await admin.from('printer_remote_commands').delete().eq('device_id', deviceId);
      await admin.from('printer_remote_commands').delete().eq('controller_device_id', deviceId);
    }
    previousAuthUserId = existingDevice.auth_user_id;
  }

  const enrollmentId = crypto.randomUUID();
  const email = deviceEmail(enrollmentId);
  const password = randomSecret(48);

  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: {
      printer_device_id: deviceId,
      printer_device_type: 'windows_bridge',
    },
    user_metadata: { display_name: hostname },
  });

  if (created.error || !created.data.user) {
    throw new Error('No se pudo crear la identidad segura del dispositivo.');
  }

  const authUserId = created.data.user.id;

  try {
    const publicClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });

    const signedIn = await publicClient.auth.signInWithPassword({ email, password });
    if (signedIn.error || !signedIn.data.session) {
      throw new Error('No se pudo iniciar la sesión del dispositivo.');
    }

    const upsertResult = await admin
      .from('printer_controller_devices')
      .upsert(
        {
          id: deviceId,
          organization_id: organizationId,
          branch_id: branchId,
          device_type: 'windows_bridge',
          auth_user_id: authUserId,
          display_name: hostname,
          status: 'active',
          revoked_at: null,
          registered_by: registeredBy,
        },
        { onConflict: 'id' },
      )
      .select('id')
      .single();

    if (upsertResult.error) {
      throw new Error(safeMessage(upsertResult.error.message) || 'No se pudo registrar el dispositivo en la sucursal.');
    }

    if (previousAuthUserId && previousAuthUserId !== authUserId) {
      try {
        const retired = await admin.auth.admin.deleteUser(previousAuthUserId, true);
        if (retired.error) {
          console.warn(`No se pudo desactivar identidad anterior del dispositivo: ${safeMessage(retired.error.message)}`);
        }
      } catch (retireError) {
        console.warn(`No se pudo desactivar identidad anterior del dispositivo: ${safeMessage(retireError)}`);
      }
    }

    let linkedPrinterId: string | null = null;
    if (printerAssetId && isUuid(printerAssetId)) {
      const assetCheck = await admin
        .from('equipment_assets')
        .select('id,status')
        .eq('id', printerAssetId)
        .eq('organization_id', organizationId)
        .eq('branch_id', branchId)
        .maybeSingle();

      if (!assetCheck.error && assetCheck.data && assetCheck.data.status !== 'Retirado') {
        const targetCheck = await admin
          .from('printer_control_targets')
          .select('id,bridge_device_id')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .eq('printer_asset_id', printerAssetId)
          .eq('active', true)
          .maybeSingle();

        if (!targetCheck.error && targetCheck.data) {
          if (targetCheck.data.bridge_device_id === null) {
            const { error: bindError } = await admin
              .from('printer_control_targets')
              .update({ bridge_device_id: deviceId, updated_at: new Date().toISOString() })
              .eq('id', targetCheck.data.id)
              .is('bridge_device_id', null);
            if (!bindError) linkedPrinterId = printerAssetId;
          } else if (targetCheck.data.bridge_device_id === deviceId) {
            linkedPrinterId = printerAssetId;
          }
        } else if (!targetCheck.error && !targetCheck.data && registeredBy) {
          const { error: insertTargetError } = await admin
            .from('printer_control_targets')
            .insert({
              organization_id: organizationId,
              branch_id: branchId,
              printer_asset_id: printerAssetId,
              bridge_device_id: deviceId,
              active: true,
              created_by: registeredBy,
            });
          if (!insertTargetError) linkedPrinterId = printerAssetId;
        }
      }
    } else {
      const existingTarget = await admin
        .from('printer_control_targets')
        .select('id,printer_asset_id')
        .eq('organization_id', organizationId)
        .eq('branch_id', branchId)
        .eq('bridge_device_id', deviceId)
        .eq('active', true)
        .maybeSingle();

      if (!existingTarget.error && existingTarget.data?.printer_asset_id) {
        linkedPrinterId = existingTarget.data.printer_asset_id;
      } else if (autoCreatePrinter && registeredBy) {
        const label = cleanHostname(printerName) || hostname;
        const cleanSlug = label.toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 10) || 'PC';
        const shortHex = crypto.randomUUID().replaceAll('-', '').slice(0, 6).toUpperCase();
        const assetCode = `PRN-${cleanSlug}-${shortHex}`;
        const createdAsset = await admin
          .from('equipment_assets')
          .insert({
            organization_id: organizationId,
            branch_id: branchId,
            asset_code: assetCode,
            name: label,
            equipment_type: 'Impresora',
            status: 'Por verificar',
            created_by: registeredBy,
          })
          .select('id')
          .single();

        if (!createdAsset.error && createdAsset.data?.id) {
          const createdTarget = await admin
            .from('printer_control_targets')
            .insert({
              organization_id: organizationId,
              branch_id: branchId,
              printer_asset_id: createdAsset.data.id,
              bridge_device_id: deviceId,
              active: true,
              created_by: registeredBy,
            });
          if (!createdTarget.error) {
            linkedPrinterId = createdAsset.data.id;
          }
        }
      }
    }

    const s = signedIn.data.session;
    return {
      deviceId,
      organizationId,
      branchId,
      printerId: linkedPrinterId,
      session: {
        access_token: s.access_token,
        refresh_token: s.refresh_token,
        expires_at: s.expires_at ?? null,
        expires_in: s.expires_in ?? null,
        token_type: s.token_type,
        user: signedIn.data.user ?? s.user ?? null,
      },
    };
  } catch (error) {
    try {
      await admin.auth.admin.deleteUser(authUserId);
    } catch {
      /* Preserve original error without leaking cleanup state. */
    }
    throw error;
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);

  const contentLength = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > 8192) {
    return json({ ok: false, error: 'request_too_large' }, 413);
  }

  let body: Json;
  try {
    const text = await request.text();
    if (text.length > 8192) return json({ ok: false, error: 'request_too_large' }, 413);
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ ok: false, error: 'invalid_request' }, 400);
    }
    body = parsed as Json;
  } catch {
    return json({ ok: false, error: 'invalid_request' }, 400);
  }

  const action = body.action as QrAction | undefined;
  if (!action || !['start', 'approve', 'poll', 'direct_google_enroll', 'delete_device', 'list_branches'].includes(action)) {
    return json({ ok: false, error: 'Acción no válida.' }, 400);
  }

  const url = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = publishableKey();
  const serviceKey = secretKey();
  if (!url || !anonKey || !serviceKey) {
    return json({ ok: false, error: 'Servicio de enrolamiento no disponible.' }, 503);
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

  if (action === 'start') {
    const deviceId = body.deviceId;
    const hostname = cleanHostname(body.hostname);
    if (!isUuid(deviceId) || !hostname) {
      return json({ ok: false, error: 'Indica un deviceId UUID y un hostname válido.' }, 400);
    }

    const pollToken = randomSecret(32);
    const tokenHash = await sha256(pollToken);
    const shortCode = generateShortCode();
    const expiresAt = new Date(Date.now() + QR_TTL_MS).toISOString();

    const { data: createdSession, error: insertError } = await admin
      .from('printer_device_auth_sessions')
      .insert({
        session_token_hash: tokenHash,
        short_code: shortCode,
        device_id: deviceId,
        hostname,
        status: 'pending',
        expires_at: expiresAt,
      })
      .select('id, expires_at')
      .single();

    if (insertError || !createdSession) {
      return json({ ok: false, error: 'No se pudo iniciar la sesión QR.' }, 500);
    }

    const approveUrl = `${APPROVE_BASE_URL}?aprobar_pc=${createdSession.id}&codigo=${shortCode}`;
    return json({
      ok: true,
      sessionId: createdSession.id,
      pollToken,
      shortCode,
      approveUrl,
      expiresAt: createdSession.expires_at,
    });
  }

  if (action === 'approve') {
    const authResult = await requireAuthenticatedUser(request, url, anonKey);
    if (authResult instanceof Response) return authResult;
    const { userId, userClient } = authResult;

    const sessionId = body.sessionId;
    const organizationId = body.organizationId;
    const branchId = body.branchId;
    const shortCode = typeof body.shortCode === 'string' ? body.shortCode.trim().toUpperCase() : '';
    const printerAssetId = typeof body.printerAssetId === 'string' && body.printerAssetId.trim()
      ? body.printerAssetId.trim()
      : null;

    if (!isUuid(sessionId) || !isUuid(organizationId) || !isUuid(branchId)) {
      return json({ ok: false, error: 'Faltan identificadores válidos de sesión, organización o sucursal.' }, 400);
    }
    if (printerAssetId && !isUuid(printerAssetId)) {
      return json({ ok: false, error: 'El identificador de impresora inicial no es válido.' }, 400);
    }

    const canManage = await hasPrinterControlAccess(userClient, organizationId, branchId, 'manage');
    if (!canManage) {
      return json({ ok: false, error: 'No tienes permiso para aprobar equipos en esta sucursal.' }, 403);
    }

    const { data: branchRow, error: branchError } = await admin
      .from('branches')
      .select('id')
      .eq('id', branchId)
      .eq('organization_id', organizationId)
      .eq('active', true)
      .maybeSingle();

    if (branchError || !branchRow) {
      return json({ ok: false, error: 'La sucursal seleccionada no está activa.' }, 400);
    }

    const { data: authSession, error: sessionError } = await admin
      .from('printer_device_auth_sessions')
      .select('id, short_code, status, expires_at')
      .eq('id', sessionId)
      .maybeSingle();

    if (sessionError || !authSession) {
      return json({ ok: false, error: 'La solicitud QR no existe.' }, 404);
    }
    if (authSession.status !== 'pending') {
      const message = authSession.status === 'approved' || authSession.status === 'consumed'
        ? 'Este código QR ya fue aprobado anteriormente.'
        : 'Esta solicitud QR ya no está pendiente.';
      return json({ ok: false, error: message }, 409);
    }
    if (new Date(authSession.expires_at).getTime() <= Date.now()) {
      await admin
        .from('printer_device_auth_sessions')
        .update({ status: 'expired' })
        .eq('id', sessionId)
        .eq('status', 'pending');
      return json({ ok: false, error: 'El QR expiró. Pide a la PC que genere uno nuevo.' }, 410);
    }
    if (shortCode && authSession.short_code !== shortCode) {
      return json({ ok: false, error: 'El código corto no coincide con la sesión QR.' }, 400);
    }

    const { data: updatedSession, error: updateError } = await admin
      .from('printer_device_auth_sessions')
      .update({
        status: 'approved',
        organization_id: organizationId,
        branch_id: branchId,
        printer_asset_id: printerAssetId,
        approved_by: userId,
        approved_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();

    if (updateError || !updatedSession) {
      return json({ ok: false, error: 'No se pudo aprobar la solicitud QR.' }, 409);
    }

    return json({ ok: true });
  }

  if (action === 'poll') {
    const sessionId = body.sessionId;
    const pollToken = typeof body.pollToken === 'string' ? body.pollToken.trim() : '';
    if (!isUuid(sessionId) || pollToken.length < 16) {
      return json({ ok: false, error: 'Parámetros de consulta QR inválidos.' }, 400);
    }

    const tokenHash = await sha256(pollToken);
    const { data: authSession, error: fetchError } = await admin
      .from('printer_device_auth_sessions')
      .select('*')
      .eq('id', sessionId)
      .maybeSingle();

    if (fetchError || !authSession || authSession.session_token_hash !== tokenHash) {
      return json({ ok: false, error: 'Sesión QR inválida.' }, 401);
    }

    const expired = new Date(authSession.expires_at).getTime() <= Date.now();
    if (authSession.status === 'expired' || (authSession.status === 'pending' && expired)) {
      if (authSession.status === 'pending') {
        await admin
          .from('printer_device_auth_sessions')
          .update({ status: 'expired' })
          .eq('id', sessionId)
          .eq('status', 'pending');
      }
      return json({ ok: false, status: 'expired', error: 'El QR expiró. Genera uno nuevo.' });
    }

    if (authSession.status === 'pending') {
      return json({ ok: true, status: 'pending' });
    }
    if (authSession.status === 'rejected') {
      return json({ ok: false, status: 'rejected', error: 'La solicitud QR fue rechazada.' });
    }
    if (authSession.status === 'consumed') {
      return json({ ok: false, status: 'consumed', error: 'Este QR ya fue utilizado.' });
    }
    if (authSession.status !== 'approved' || !authSession.organization_id || !authSession.branch_id) {
      return json({ ok: false, error: 'La sesión QR no tiene una sucursal válida.' }, 400);
    }

    const { data: claimed, error: claimError } = await admin
      .from('printer_device_auth_sessions')
      .update({ status: 'consumed' })
      .eq('id', sessionId)
      .eq('status', 'approved')
      .select('*')
      .maybeSingle();

    if (claimError || !claimed) {
      return json({ ok: false, status: 'consumed', error: 'Este QR ya fue utilizado.' });
    }

    try {
      const enrolled = await enrollWindowsBridgeDevice({
        admin,
        url,
        anonKey,
        deviceId: claimed.device_id,
        hostname: claimed.hostname,
        organizationId: claimed.organization_id,
        branchId: claimed.branch_id,
        registeredBy: claimed.approved_by ?? null,
        printerAssetId: claimed.printer_asset_id ?? null,
      });

      return json({
        ok: true,
        status: 'approved',
        organizationId: enrolled.organizationId,
        branchId: enrolled.branchId,
        deviceId: enrolled.deviceId,
        printerId: enrolled.printerId,
        session: enrolled.session,
        supabaseSession: enrolled.session,
        access_token: enrolled.session.access_token,
        refresh_token: enrolled.session.refresh_token,
      });
    } catch (error) {
      await admin
        .from('printer_device_auth_sessions')
        .update({ status: 'approved' })
        .eq('id', sessionId)
        .eq('status', 'consumed');
      return json({ ok: false, error: safeMessage(error) }, 400);
    }
  }

  if (action === 'delete_device') {
    const authResult = await requireAuthenticatedUser(request, url, anonKey);
    if (authResult instanceof Response) return authResult;
    const { userClient } = authResult;

    const deviceId = body.deviceId;
    if (!isUuid(deviceId)) {
      return json({ ok: false, error: 'Identificador de dispositivo inválido.' }, 400);
    }

    const { data: targetDevice, error: fetchDeviceError } = await admin
      .from('printer_controller_devices')
      .select('id,organization_id,branch_id,auth_user_id')
      .eq('id', deviceId)
      .maybeSingle();

    if (fetchDeviceError) {
      return json({ ok: false, error: safeMessage(fetchDeviceError.message) }, 500);
    }
    if (!targetDevice) {
      return json({ ok: false, error: 'Dispositivo no encontrado.' }, 404);
    }

    const canManage = await hasPrinterControlAccess(
      userClient,
      targetDevice.organization_id,
      targetDevice.branch_id,
      'manage',
    );
    if (!canManage) {
      return json({ ok: false, error: 'No tienes permiso para eliminar este dispositivo.' }, 403);
    }

    await admin
      .from('printer_control_targets')
      .update({ bridge_device_id: null, updated_at: new Date().toISOString() })
      .eq('bridge_device_id', deviceId)
      .eq('organization_id', targetDevice.organization_id)
      .eq('branch_id', targetDevice.branch_id);

    await admin.from('printer_pairing_codes').delete().eq('consumed_device_id', deviceId);
    await admin.from('printer_remote_commands').delete().eq('device_id', deviceId);
    await admin.from('printer_remote_commands').delete().eq('controller_device_id', deviceId);

    const { error: deleteErr } = await admin
      .from('printer_controller_devices')
      .delete()
      .eq('id', deviceId);

    if (deleteErr) {
      return json({ ok: false, error: safeMessage(deleteErr.message) }, 500);
    }

    if (targetDevice.auth_user_id) {
      try {
        await admin.auth.admin.deleteUser(targetDevice.auth_user_id, true);
      } catch {
        /* Keep deletion successful even if auth user cleanup fails. */
      }
    }

    return json({ ok: true, deletedDeviceId: deviceId });
  }

  if (action === 'list_branches') {
    const authResult = await requireAuthenticatedUser(request, url, anonKey);
    if (authResult instanceof Response) return authResult;
    const { userId, userClient } = authResult;

    const { data: memberships, error: memError } = await admin
      .from('organization_memberships')
      .select('organization_id, branch_id, role')
      .eq('user_id', userId)
      .eq('active', true);

    if (memError || !memberships?.length) {
      return json({ ok: false, error: 'Tu cuenta Google no tiene acceso activo a ninguna organización en Visual Corp.' }, 403);
    }

    const orgIds = Array.from(new Set(memberships.map((m) => m.organization_id)));
    const { data: activeBranches, error: branchesError } = await admin
      .from('branches')
      .select('id, organization_id, name, code')
      .in('organization_id', orgIds)
      .eq('active', true);

    if (branchesError || !activeBranches?.length) {
      return json({ ok: false, error: 'No hay sucursales activas disponibles para tu cuenta.' }, 404);
    }

    const scopedBranchIds = new Set(
      memberships
        .map((m) => m.branch_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    );

    const accessChecks = await Promise.all(
      activeBranches.map(async (branch) => ({
        branch,
        canManage: await hasPrinterControlAccess(userClient, branch.organization_id, branch.id, 'manage'),
      })),
    );

    const manageBranches = sortBranchesVisualCorpFirst(
      accessChecks
        .filter((item) => item.canManage)
        .map((item) => ({
          ...item.branch,
          isScopedMember: scopedBranchIds.has(item.branch.id),
        })),
    );

    if (!manageBranches.length) {
      return json({ ok: false, error: 'No tienes permiso de administración (manage) para vincular PCs en ninguna sucursal.' }, 403);
    }

    let existingDevice: {
      id: string;
      organizationId: string;
      branchId: string;
      branchName: string;
      branchCode: string | null;
      displayName: string;
      status: string;
      deviceType: string;
      canManagePrevious: boolean;
    } | null = null;

    if (typeof body.deviceId === 'string' && isUuid(body.deviceId)) {
      const { data: deviceRow } = await admin
        .from('printer_controller_devices')
        .select('id, organization_id, branch_id, display_name, status, device_type')
        .eq('id', body.deviceId)
        .maybeSingle();

      if (deviceRow) {
        const { data: prevBranch } = await admin
          .from('branches')
          .select('name, code')
          .eq('id', deviceRow.branch_id)
          .maybeSingle();

        const canManagePrevious = await hasPrinterControlAccess(
          userClient,
          deviceRow.organization_id,
          deviceRow.branch_id,
          'manage',
        );

        existingDevice = {
          id: deviceRow.id,
          organizationId: deviceRow.organization_id,
          branchId: deviceRow.branch_id,
          branchName: prevBranch?.name || deviceRow.branch_id,
          branchCode: prevBranch?.code ?? null,
          displayName: deviceRow.display_name,
          status: deviceRow.status,
          deviceType: deviceRow.device_type,
          canManagePrevious,
        };
      }
    }

    const manageBranchIds = manageBranches.map((b) => b.id);
    const [assetsRes, targetsRes] = await Promise.all([
      admin
        .from('equipment_assets')
        .select('id, organization_id, branch_id, name, asset_code, equipment_type, status')
        .in('branch_id', manageBranchIds)
        .neq('status', 'Retirado')
        .order('name'),
      admin
        .from('printer_control_targets')
        .select('printer_asset_id, bridge_device_id, active')
        .in('branch_id', manageBranchIds)
        .eq('active', true),
    ]);

    const targetByAssetId = new Map<string, string | null>();
    for (const row of (targetsRes.data ?? [])) {
      if (typeof row.printer_asset_id === 'string') {
        targetByAssetId.set(row.printer_asset_id, row.bridge_device_id ?? null);
      }
    }

    const printers = (assetsRes.data ?? [])
      .filter((asset) => {
        if (targetByAssetId.has(asset.id)) return true;
        return /impresora|printer|plotter|l[aá]ser|corte|cnc|dtf/i.test(String(asset.equipment_type || ''));
      })
      .map((asset) => {
        const assignedDeviceId = targetByAssetId.get(asset.id) ?? null;
        return {
          id: asset.id,
          organizationId: asset.organization_id,
          branchId: asset.branch_id,
          name: asset.name,
          assetCode: asset.asset_code,
          assignedDeviceId,
          isCurrentDevice: typeof body.deviceId === 'string' && assignedDeviceId === body.deviceId,
        };
      });

    return json({
      ok: true,
      branches: manageBranches.map((b) => ({
        id: b.id,
        organizationId: b.organization_id,
        name: b.name,
        code: b.code ?? null,
      })),
      printers,
      existingDevice,
    });
  }

  // action === 'direct_google_enroll'
  const authResult = await requireAuthenticatedUser(request, url, anonKey);
  if (authResult instanceof Response) return authResult;
  const { userId, userClient } = authResult;

  const deviceId = body.deviceId;
  const hostname = cleanHostname(body.hostname);
  const requestedOrgId = typeof body.organizationId === 'string' && body.organizationId.trim()
    ? body.organizationId.trim()
    : null;
  const requestedBranchId = typeof body.branchId === 'string' && body.branchId.trim()
    ? body.branchId.trim()
    : null;
  const printerAssetId = typeof body.printerAssetId === 'string' && body.printerAssetId.trim()
    ? body.printerAssetId.trim()
    : null;
  const printerName = cleanHostname(body.printerName);

  if (!isUuid(deviceId) || !hostname) {
    return json({ ok: false, error: 'Indica un deviceId UUID y un hostname válido.' }, 400);
  }
  if (requestedOrgId && !isUuid(requestedOrgId)) {
    return json({ ok: false, error: 'Identificador de organización inválido.' }, 400);
  }
  if (requestedBranchId && !isUuid(requestedBranchId)) {
    return json({ ok: false, error: 'Identificador de sucursal inválido.' }, 400);
  }
  if (printerAssetId && !isUuid(printerAssetId)) {
    return json({ ok: false, error: 'Identificador de impresora inválido.' }, 400);
  }

  let resolvedOrgId = requestedOrgId;
  let resolvedBranchId = requestedBranchId;
  let resolvedBranchName = '';

  if (resolvedOrgId && resolvedBranchId) {
    const { data: branchRow, error: branchError } = await admin
      .from('branches')
      .select('id, organization_id, name')
      .eq('id', resolvedBranchId)
      .eq('organization_id', resolvedOrgId)
      .eq('active', true)
      .maybeSingle();

    if (branchError || !branchRow) {
      return json({ ok: false, error: 'La sucursal indicada no existe o está inactiva.' }, 404);
    }
    resolvedBranchName = branchRow.name;
  } else {
    const membershipsQuery = admin
      .from('organization_memberships')
      .select('organization_id, branch_id, role')
      .eq('user_id', userId)
      .eq('active', true);

    const { data: memberships, error: memError } = requestedOrgId
      ? await membershipsQuery.eq('organization_id', requestedOrgId)
      : await membershipsQuery;

    if (memError || !memberships?.length) {
      return json({ ok: false, error: 'Tu cuenta Google no tiene acceso activo a ninguna organización en Visual Corp.' }, 403);
    }

    const orgIds = Array.from(new Set(memberships.map((m) => m.organization_id)));
    const { data: activeBranches, error: branchesError } = await admin
      .from('branches')
      .select('id, organization_id, name, code')
      .in('organization_id', orgIds)
      .eq('active', true);

    if (branchesError || !activeBranches?.length) {
      return json({ ok: false, error: 'No hay sucursales activas disponibles para tu cuenta.' }, 404);
    }

    const sortedActiveBranches = sortBranchesVisualCorpFirst(activeBranches);
    const orderedBranches = sortedActiveBranches.filter((b) => !resolvedBranchId || b.id === resolvedBranchId);

    let fallbackControlBranch: { id: string; organization_id: string; name: string } | null = null;
    let matchedManageBranch: { id: string; organization_id: string; name: string } | null = null;

    for (const branch of orderedBranches) {
      if (await hasPrinterControlAccess(userClient, branch.organization_id, branch.id, 'manage')) {
        matchedManageBranch = branch;
        break;
      }
      if (!fallbackControlBranch && await hasPrinterControlAccess(userClient, branch.organization_id, branch.id, 'control')) {
        fallbackControlBranch = branch;
      }
    }

    if (!matchedManageBranch) {
      if (fallbackControlBranch) {
        return json({ ok: false, error: 'Tu usuario tiene permiso operativo, pero necesita permiso de administración (manage) para vincular una PC.' }, 403);
      }
      return json({ ok: false, error: 'No tienes permiso para vincular dispositivos en ninguna sucursal.' }, 403);
    }

    resolvedOrgId = matchedManageBranch.organization_id;
    resolvedBranchId = matchedManageBranch.id;
    resolvedBranchName = matchedManageBranch.name;
  }

  const canManage = await hasPrinterControlAccess(userClient, resolvedOrgId, resolvedBranchId, 'manage');
  if (!canManage) {
    return json({ ok: false, error: 'No tienes permiso para vincular PCs en esta sucursal.' }, 403);
  }

  try {
    const replaceExisting = body.replaceExisting !== false;
    const autoCreatePrinter = body.autoCreatePrinter !== false;
    const enrolled = await enrollWindowsBridgeDevice({
      admin,
      url,
      anonKey,
      deviceId,
      hostname,
      organizationId: resolvedOrgId,
      branchId: resolvedBranchId,
      registeredBy: userId,
      printerAssetId,
      printerName: printerName || null,
      autoCreatePrinter,
      replaceExisting,
      userClient,
    });

    return json({
      ok: true,
      organizationId: enrolled.organizationId,
      branchId: enrolled.branchId,
      branchName: resolvedBranchName,
      deviceId: enrolled.deviceId,
      printerId: enrolled.printerId,
      session: enrolled.session,
      supabaseSession: enrolled.session,
      access_token: enrolled.session.access_token,
      refresh_token: enrolled.session.refresh_token,
    });
  } catch (error) {
    return json({ ok: false, error: safeMessage(error) }, 400);
  }
});
