import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

type DeviceType = 'windows_bridge' | 'android_controller';
type Json = Record<string, unknown>;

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

function isDeviceType(value: unknown): value is DeviceType {
  return value === 'windows_bridge' || value === 'android_controller';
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

function safeMessage(value: unknown): string {
  const text = value instanceof Error ? value.message : String(value || 'Error de enrolamiento.');
  return text.replace(/https?:\/\/\S+/gi, '[enlace]').replace(/[\r\n\t]+/g, ' ').slice(0, 300);
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return hex(new Uint8Array(digest));
}

function deviceEmail(enrollmentId: string): string {
  // Auth email local parts are limited to 64 chars; the reservation UUID is unique per attempt.
  return `device-${enrollmentId}@printer-devices.visualcorp.invalid`;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const contentLength = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > 4096) {
    return json({ error: 'request_too_large' }, 413);
  }

  let body: Json;
  try {
    const text = await request.text();
    if (text.length > 4096) return json({ error: 'request_too_large' }, 413);
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ error: 'invalid_request' }, 400);
    }
    body = parsed as Json;
  } catch {
    return json({ error: 'invalid_request' }, 400);
  }

  const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
  const deviceType = body.deviceType;
  const deviceId = body.deviceId;
  const deviceLabel = typeof body.deviceLabel === 'string' ? body.deviceLabel.trim().slice(0, 120) : '';
  if (!/^[A-Z0-9-]{20,80}$/.test(code) || !isDeviceType(deviceType) || !isUuid(deviceId) || !deviceLabel) {
    return json({ error: 'invalid_or_expired' }, 400);
  }

  const url = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = publishableKey();
  const serviceKey = secretKey();
  if (!url || !anonKey || !serviceKey) {
    return json({ error: 'enrollment_unavailable' }, 503);
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  let authUserId: string | null = null;
  let previousAuthUserId: string | null = null;
  let reservation: Json | null = null;
  let publicClient: SupabaseClient | null = null;

  try {
    const digest = await sha256(code);
    const reserve = await admin.rpc('reserve_printer_pairing_code', {
      p_code_digest: digest,
      p_device_type: deviceType,
      p_device_id: deviceId,
    });
    if (reserve.error || !reserve.data?.ok) return json({ error: 'invalid_or_expired' }, 401);
    reservation = reserve.data as Json;

    const existingResult = await admin.from('printer_controller_devices')
      .select('id,organization_id,branch_id,device_type,auth_user_id')
      .eq('id', deviceId)
      .maybeSingle();
    if (existingResult.error) {
      throw new Error('No se pudo comprobar la identidad guardada del dispositivo.');
    }
    const existingDevice = existingResult.data;
    if (existingDevice) {
      const sameOrganization = existingDevice.organization_id === reservation.organization_id;
      const sameBranch = existingDevice.branch_id === reservation.branch_id;
      const sameType = existingDevice.device_type === deviceType;
      if (!sameOrganization || !sameBranch || !sameType) {
        throw new Error('Este dispositivo ya está vinculado a otra sucursal o tipo. Libera su vínculo antes de migrarlo.');
      }
      previousAuthUserId = existingDevice.auth_user_id;
    }

    const email = deviceEmail(String(reservation.reservation_id));
    const password = randomSecret(48);
    const created = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: {
        printer_device_id: deviceId,
        printer_device_type: deviceType,
      },
      user_metadata: { display_name: deviceLabel },
    });
    if (created.error || !created.data.user) {
      throw new Error('No se pudo crear la identidad segura del dispositivo.');
    }
    authUserId = created.data.user.id;

    publicClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const signedIn = await publicClient.auth.signInWithPassword({ email, password });
    if (signedIn.error || !signedIn.data.session) {
      throw new Error('No se pudo iniciar la sesión del dispositivo.');
    }

    const consumed = await admin.rpc('consume_printer_pairing_code', {
      p_pairing_code_id: reservation.pairing_code_id,
      p_reservation_id: reservation.reservation_id,
      p_device_id: deviceId,
      p_auth_user_id: authUserId,
      p_display_name: deviceLabel,
    });
    if (consumed.error || !consumed.data?.ok) {
      throw new Error(safeMessage(consumed.error?.message) || 'No se pudo completar el emparejamiento. Genera un código nuevo e inténtalo otra vez.');
    }

    if (previousAuthUserId && previousAuthUserId !== authUserId) {
      try {
        const retired = await admin.auth.admin.deleteUser(previousAuthUserId, true);
        if (retired.error) console.warn(`No se pudo desactivar una identidad anterior del dispositivo: ${safeMessage(retired.error.message)}`);
      } catch (retireError) {
        console.warn(`No se pudo desactivar una identidad anterior del dispositivo: ${safeMessage(retireError)}`);
      }
    }

    const accessToken = signedIn.data.session.access_token;
    const refreshToken = signedIn.data.session.refresh_token;

    return json({
      accessToken,
      refreshToken,
      // Keep the v2.2.0 Windows client working while newer clients use camelCase.
      access_token: accessToken,
      refresh_token: refreshToken,
      expiresIn: signedIn.data.session.expires_in,
      organizationId: consumed.data.organization_id,
      branchId: consumed.data.branch_id,
      printerId: consumed.data.printer_asset_id ?? null,
      deviceId: consumed.data.device_id,
      supabaseUrl: url,
      anonKey,
    });
  } catch (error) {
    if (authUserId) {
      try { await admin.auth.admin.deleteUser(authUserId); } catch { /* Do not expose cleanup details. */ }
    }
    if (reservation) {
      const pairingCodeId = String(reservation.pairing_code_id || '');
      const reservationId = String(reservation.reservation_id || '');
      if (pairingCodeId && reservationId) {
        try {
          await admin.from('printer_pairing_codes').update({
            reservation_id: null,
            reservation_device_id: null,
            reserved_at: null,
            reservation_expires_at: null,
          })
            .eq('id', pairingCodeId)
            .eq('reservation_id', reservationId)
            .is('consumed_at', null);
        } catch { /* Keep the original, safe enrollment error. */ }
      }
    }
    return json({ error: safeMessage(error) }, 400);
  }
});
