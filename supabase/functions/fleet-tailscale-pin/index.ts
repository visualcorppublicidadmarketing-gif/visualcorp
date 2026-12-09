import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

const maxBodyBytes = 4096;
const encoder = new TextEncoder();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dnsSuffix = /^[a-z0-9][a-z0-9-]{0,62}\.ts\.net$/;
const tailscaleSecretPattern = /^tskey-(?:auth|client)-[A-Za-z0-9_-]{10,240}$/;
const tailscaleAuthKeyPattern = /^tskey-auth-[A-Za-z0-9_-]{10,240}$/;
const oauthTagPattern = /^tag:[a-z0-9][a-z0-9_-]{0,48}$/;

async function mintAuthKeyFromOAuthClient(clientSecret: string, oauthTag: string) {
  const match = clientSecret.match(/^tskey-client-([^-]+)-/);
  if (!match) return null;
  const clientId = match[1];
  const tokenBody = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'client_credentials',
  });
  const tokenResp = await fetch('https://api.tailscale.com/api/v2/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenBody.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  if (!tokenResp.ok) return null;
  const tokenJson = await tokenResp.json().catch(() => null);
  const accessToken = typeof tokenJson?.access_token === 'string' ? tokenJson.access_token : '';
  if (!accessToken) return null;

  const cleanTag = oauthTagPattern.test(oauthTag) ? oauthTag : 'tag:visualcorp';
  const keyResp = await fetch('https://api.tailscale.com/api/v2/tailnet/-/keys', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      capabilities: {
        devices: {
          create: {
            reusable: false,
            ephemeral: false,
            preauthorized: true,
            tags: [cleanTag],
          },
        },
      },
      expirySeconds: 3600,
      description: 'Visual Corp Control Auto-Enroll',
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!keyResp.ok) return null;
  const keyJson = await keyResp.json().catch(() => null);
  const authKey = typeof keyJson?.key === 'string' ? keyJson.key.trim() : '';
  if (!tailscaleAuthKeyPattern.test(authKey)) return null;
  const expiresAt = typeof keyJson?.expires === 'string' && Date.parse(keyJson.expires) > Date.now()
    ? keyJson.expires
    : new Date(Date.now() + 3600 * 1000).toISOString();
  return { authKey, expiresAt };
}

async function resolveUsableAuthKey(storedKey: unknown, storedExpiresAt: unknown, oauthTag: unknown) {
  if (typeof storedKey !== 'string' || !tailscaleSecretPattern.test(storedKey)) {
    return null;
  }
  if (storedKey.startsWith('tskey-client-')) {
    return await mintAuthKeyFromOAuthClient(storedKey, typeof oauthTag === 'string' ? oauthTag : 'tag:visualcorp');
  }
  if (typeof storedExpiresAt !== 'string' || !(Date.parse(storedExpiresAt) > Date.now())) {
    return null;
  }
  return { authKey: storedKey, expiresAt: storedExpiresAt };
}

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(data: Record<string, unknown>, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders,
      ...extraHeaders,
    },
  });
}

function environmentKey(mapName: string, names: string[]) {
  const map = Deno.env.get(mapName);
  if (map) {
    try {
      const value = JSON.parse(map)?.default;
      if (typeof value === 'string' && value) return value;
    } catch {
      // Fall back to the single-key environment variables.
    }
  }
  for (const name of names) {
    const value = Deno.env.get(name);
    if (value) return value;
  }
  return '';
}

function sessionIdFromVerifiedToken(token: string): string | null {
  try {
    const payload = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
    const sessionId = JSON.parse(atob(payload)).session_id;
    return typeof sessionId === 'string' && uuid.test(sessionId) ? sessionId : null;
  } catch {
    return null;
  }
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBodyBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  const parsed: unknown = JSON.parse(new TextDecoder().decode(body));
  return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : null;
}

async function pinProof(pin: string, serviceKey: string) {
  const explicitPepper = Deno.env.get('FLEET_TAILSCALE_PIN_PEPPER_HEX') || '';
  let keyBytes: Uint8Array;
  if (/^[a-f0-9]{64}$/i.test(explicitPepper)) {
    keyBytes = Uint8Array.from(explicitPepper.match(/../g)!, (byte) => Number.parseInt(byte, 16));
  } else if (serviceKey) {
    const derived = await crypto.subtle.digest(
      'SHA-256',
      encoder.encode('visualcorp/fleet-tailscale-pin/pepper/v1:' + serviceKey),
    );
    keyBytes = new Uint8Array(derived);
  } else {
    return null;
  }
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const proof = await crypto.subtle.sign('HMAC', key, encoder.encode('visualcorp/fleet-tailscale-pin/v1:' + pin));
  return Array.from(new Uint8Array(proof), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405, { Allow: 'POST, OPTIONS' });
  }

  const token = request.headers.get('authorization')?.match(/^Bearer (\S{1,8192})$/i)?.[1];
  if (!token) return json({ error: 'access_denied' }, 403);

  let body: Record<string, unknown> | null;
  try {
    body = await readJson(request);
  } catch {
    return json({ error: 'invalid_request' }, 400);
  }

  const action = typeof body?.action === 'string' ? body.action : '';
  const url = Deno.env.get('SUPABASE_URL');
  const publishable = environmentKey('SUPABASE_PUBLISHABLE_KEYS', ['SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY']);
  const secret = environmentKey('SUPABASE_SECRET_KEYS', ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY']);
  if (!url || !publishable || !secret) return json({ error: 'unavailable' }, 503);

  const options = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
  const publicClient = createClient(url, publishable, options);
  const { data: { user }, error: authError } = await publicClient.auth.getUser(token);
  if (authError || !user) {
    return json({ error: 'access_denied' }, 403);
  }

  const admin = createClient(url, secret, options);

  // Admin management actions (called by Suite Web UI with human user JWT)
  if (action.startsWith('admin_')) {
    if (user.app_metadata?.printer_device_type) {
      return json({ error: 'access_denied' }, 403);
    }
    const organizationId = typeof body?.organizationId === 'string' ? body.organizationId.toLowerCase() : '';
    if (!uuid.test(organizationId)) {
      return json({ error: 'invalid_request' }, 400);
    }

    try {
      if (action === 'admin_status') {
        const { data, error } = await admin.rpc('fleet_tailscale_admin_status', {
          p_organization_id: organizationId,
          p_admin_user_id: user.id,
        });
        if (error || !data || typeof data !== 'object') return json({ error: 'unavailable' }, 503);
        if (data.error === 'access_denied') return json({ error: 'access_denied' }, 403);
        return json({ ...data, secretConfigured: true });
      }

      if (action === 'admin_configure') {
        const rawSuffix = typeof body?.tailnetDnsSuffix === 'string'
          ? body.tailnetDnsSuffix.trim().toLowerCase().replace(/\.$/, '')
          : '';
        const rawAuthKey = typeof body?.authKey === 'string' ? body.authKey.trim() : '';
        const rawPin = typeof body?.pin === 'string' ? body.pin.trim() : '';
        const expiresDays = typeof body?.expiresDays === 'number' ? Math.round(body.expiresDays) : 0;
        const enabled = body?.enabled === undefined ? true : Boolean(body.enabled);
        const autoEnrollEnabled = body?.autoEnrollEnabled === undefined ? true : Boolean(body.autoEnrollEnabled);
        const rawTag = typeof body?.oauthTag === 'string' ? body.oauthTag.trim().toLowerCase() : 'tag:visualcorp';
        const normalizedTag = rawTag ? (rawTag.startsWith('tag:') ? rawTag : `tag:${rawTag}`) : 'tag:visualcorp';

        if (!dnsSuffix.test(rawSuffix)) {
          return json({ error: 'invalid_tailnet_suffix' }, 400);
        }
        let proofHex: string | null = null;
        if (rawPin.length > 0) {
          if (!/^\d{6}$/.test(rawPin)) return json({ error: 'invalid_pin_format' }, 400);
          proofHex = await pinProof(rawPin, secret);
          if (!proofHex) return json({ error: 'unavailable' }, 503);
        }
        if (rawAuthKey.length > 0 && !tailscaleSecretPattern.test(rawAuthKey)) {
          return json({ error: 'invalid_auth_key' }, 400);
        }

        const { data, error } = await admin.rpc('fleet_tailscale_admin_configure', {
          p_organization_id: organizationId,
          p_admin_user_id: user.id,
          p_tailnet_dns_suffix: rawSuffix,
          p_auth_key: rawAuthKey || null,
          p_pin_proof_hex: proofHex,
          p_expires_days: expiresDays,
          p_enabled: enabled,
          p_auto_enroll_enabled: autoEnrollEnabled,
          p_oauth_tag: oauthTagPattern.test(normalizedTag) ? normalizedTag : 'tag:visualcorp',
        });
        if (error || !data || typeof data !== 'object') return json({ error: 'unavailable' }, 503);
        if (data.error) return json({ error: data.error }, data.error === 'access_denied' ? 403 : 400);
        return json({ ...data, secretConfigured: true });
      }

      if (action === 'admin_approve_device' || action === 'admin_approve_all') {
        const targetDeviceId = action === 'admin_approve_device'
          ? (typeof body?.deviceId === 'string' ? body.deviceId.toLowerCase() : '')
          : null;
        if (action === 'admin_approve_device' && !uuid.test(targetDeviceId || '')) {
          return json({ error: 'invalid_request' }, 400);
        }
        const approved = body?.approved === undefined ? true : Boolean(body.approved);
        const { data, error } = await admin.rpc('fleet_tailscale_admin_set_approval', {
          p_organization_id: organizationId,
          p_admin_user_id: user.id,
          p_device_id: targetDeviceId,
          p_approved: approved,
        });
        if (error || !data || typeof data !== 'object') return json({ error: 'unavailable' }, 503);
        if (data.error) return json({ error: data.error }, 403);
        return json({ ...data, secretConfigured: true });
      }

      return json({ error: 'invalid_request' }, 400);
    } catch {
      return json({ error: 'unavailable' }, 503);
    }
  }

  // Windows bridge device actions
  const deviceId = typeof body?.deviceId === 'string' ? body.deviceId.toLowerCase() : '';
  if (!uuid.test(deviceId) || (action !== 'status' && action !== 'redeem' && action !== 'auto_enroll')) {
    return json({ error: 'invalid_request' }, 400);
  }

  const pin = typeof body?.pin === 'string' ? body.pin : '';
  const currentTailnet = body?.currentTailnetDnsSuffix === undefined ? null : body?.currentTailnetDnsSuffix;
  if (action === 'redeem' && (
    !/^[0-9]{6}$/.test(pin) ||
    (currentTailnet !== null && (typeof currentTailnet !== 'string' || !dnsSuffix.test(currentTailnet)))
  )) {
    return json({ error: 'invalid_request' }, 400);
  }
  if (action === 'auto_enroll' && currentTailnet !== null && (typeof currentTailnet !== 'string' || !dnsSuffix.test(currentTailnet))) {
    return json({ error: 'invalid_request' }, 400);
  }

  try {
    if (user.app_metadata?.printer_device_type !== 'windows_bridge' ||
      user.app_metadata?.printer_device_id !== deviceId) {
      return json({ error: 'access_denied' }, 403);
    }

    const sessionId = sessionIdFromVerifiedToken(token);
    if (!sessionId) return json({ error: 'access_denied' }, 403);

    if (action === 'auto_enroll') {
      const { data: autoData, error: autoError } = await admin.rpc('fleet_tailscale_auto_enroll_request', {
        p_device_id: deviceId,
        p_current_tailnet_dns_suffix: currentTailnet,
      });
      if (autoError || !autoData || typeof autoData !== 'object') return json({ error: 'unavailable' }, 503);
      if (autoData.error === 'access_denied') return json({ error: 'access_denied' }, 403);
      if (autoData.error === 'tailnet_mismatch') return json({ error: 'tailnet_mismatch' }, 409);
      if (autoData.error) return json({ error: 'unavailable' }, 503);
      if (typeof autoData.tailnetDnsSuffix !== 'string' || !dnsSuffix.test(autoData.tailnetDnsSuffix)) {
        return json({ error: 'unavailable' }, 503);
      }
      const issued = await resolveUsableAuthKey(autoData.authKey, autoData.expiresAt, autoData.oauthTag);
      if (!issued) {
        return json({ error: 'unavailable' }, 503);
      }
      return json({ authKey: issued.authKey, tailnetDnsSuffix: autoData.tailnetDnsSuffix, expiresAt: issued.expiresAt });
    }

    const proof = action === 'redeem' ? await pinProof(pin, secret) : null;
    if (action === 'redeem' && !proof) return json({ error: 'unavailable' }, 503);

    const { data, error } = await admin.rpc('fleet_tailscale_pin_request', {
      p_auth_user_id: user.id,
      p_session_id: sessionId,
      p_device_id: deviceId,
      p_action: action,
      p_pin_proof: proof,
      p_current_tailnet_dns_suffix: action === 'redeem' ? currentTailnet : null,
    });

    if (error || !data || typeof data !== 'object') return json({ error: 'unavailable' }, 503);
    switch (data.error) {
      case 'access_denied': return json({ error: 'access_denied' }, 403);
      case 'invalid_pin': return json({ error: 'invalid_pin' }, 401);
      case 'tailnet_mismatch': return json({ error: 'tailnet_mismatch' }, 409);
      case 'rate_limited': {
        const retryAfterSeconds = Number(data.retryAfterSeconds);
        if (!Number.isInteger(retryAfterSeconds) || retryAfterSeconds < 1 || retryAfterSeconds > 900) {
          return json({ error: 'unavailable' }, 503);
        }
        return json({ error: 'rate_limited', retryAfterSeconds }, 429, {
          'Retry-After': String(retryAfterSeconds),
        });
      }
    }
    if (typeof data.tailnetDnsSuffix !== 'string' || !dnsSuffix.test(data.tailnetDnsSuffix)) {
      return json({ error: 'unavailable' }, 503);
    }
    if (action === 'status') {
      return json({
        tailnetDnsSuffix: data.tailnetDnsSuffix,
        autoEnrollEnabled: data.autoEnrollEnabled === undefined ? true : Boolean(data.autoEnrollEnabled),
      });
    }
    const issued = await resolveUsableAuthKey(data.authKey, data.expiresAt, data.oauthTag);
    if (!issued) {
      return json({ error: 'unavailable' }, 503);
    }
    return json({ authKey: issued.authKey, tailnetDnsSuffix: data.tailnetDnsSuffix, expiresAt: issued.expiresAt });
  } catch {
    return json({ error: 'unavailable' }, 503);
  }
});
