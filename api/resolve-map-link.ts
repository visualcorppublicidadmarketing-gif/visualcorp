type Request = { method?: string; query: Record<string, string | string[] | undefined> };
type Response = { status: (code: number) => Response; end: () => void; json: (data: unknown) => void; setHeader: (name: string, value: string) => void };

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'GET') return res.status(405).end();
  const input = typeof req.query.url === 'string' ? req.query.url : '';
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return res.status(400).json({ error: 'Enlace inválido' });
  }
  if (url.protocol !== 'https:' || url.hostname !== 'maps.app.goo.gl' || !/^\/[a-zA-Z0-9]+\/?$/.test(url.pathname) || url.search || url.hash || url.username || url.password || url.port) {
    return res.status(400).json({ error: 'Enlace no compatible' });
  }
  try {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
    const location = response.headers.get('location') || '';
    const target = new URL(location);
    if (target.protocol !== 'https:' || !(target.hostname === 'google.com' || target.hostname.endsWith('.google.com'))) {
      return res.status(422).json({ error: 'Destino no compatible' });
    }
    const match = location.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) || location.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    if (!match || Math.abs(Number(match[1])) > 90 || Math.abs(Number(match[2])) > 180) {
      return res.status(422).json({ error: 'No se encontraron coordenadas' });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json({ coordinates: `${match[1]},${match[2]}` });
  } catch {
    return res.status(502).json({ error: 'No se pudo consultar el enlace' });
  }
}