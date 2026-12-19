import { replay } from '../_shared/prisma-engine.ts';
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, apikey',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers });
const day = (time: number) =>
  new Date(time - 5 * 3600000).toISOString().slice(0, 10);
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return reply({}, 405);
  try {
    if (
      !req.headers.get('content-type')?.startsWith('application/json') ||
      Number(req.headers.get('content-length')) > 40000
    )
      return reply({}, 400);
    const raw = await req.text();
    if (raw.length > 40000) return reply({}, 413);
    const { id, mode, date, moves, ship, check, tick } = JSON.parse(raw);
    if (
      typeof id !== 'string' ||
      !/^[-a-f0-9]{36}$/.test(id) ||
      !['today', 'all', 'submit'].includes(mode)
    )
      return reply({}, 400);
    const now = Date.now(),
      today = day(now);
    const hash = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(id),
    );
    const pilot = Array.from(new Uint8Array(hash), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    const args: Record<string, unknown> = {
      p_pilot: pilot,
      p_day: today,
      p_daily: mode === 'today',
    };
    if (mode === 'submit') {
      if (
        (date !== today && date !== day(now - 15 * 60000)) ||
        !Number.isInteger(ship) ||
        ship < 0 ||
        ship > 4 ||
        !Array.isArray(moves) ||
        moves.length > 2048
      )
        return reply({}, 400);
      let prev = -1;
      for (const pair of moves) {
        if (
          !Array.isArray(pair) ||
          pair.length !== 2 ||
          !Number.isInteger(pair[0]) ||
          pair[0] < prev ||
          pair[0] > 20000 ||
          ![-1, 1].includes(pair[1])
        )
          return reply({}, 400);
        prev = pair[0];
      }
      const f = replay(Number(date.replaceAll('-', '')), moves);
      if (!['lost', 'won'].includes(f.phase) || prev > f.tick)
        return reply({}, 422);
      if (tick !== f.tick) return reply({}, 422);
      if (check)
        return reply({ points: f.score, meters: Math.floor(f.distance) });
      Object.assign(args, {
        p_day: date,
        p_points: f.score,
        p_meters: Math.floor(f.distance),
        p_ship: ship,
      });
    }
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const res = await fetch(
      Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/prisma_rush_board',
      {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: 'Bearer ' + key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(args),
      },
    );
    if (!res.ok) return reply({}, 503);
    return reply({ tag: pilot.slice(0, 8), today, rows: await res.json() });
  } catch {
    return reply({}, 400);
  }
});
