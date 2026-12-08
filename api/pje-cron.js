/**
 * Vercel Cron — Sync automático de intimações PJe
 * Schedule: 0 11 * * 1-5  →  08h BRT (11h UTC) em dias úteis (Seg-Sex)
 *
 * Env vars necessárias no Vercel:
 *   CRON_SECRET       — segredo para proteger o endpoint
 *   SUPABASE_URL      — https://gcucadlnxttlxckravui.supabase.co
 *   SUPABASE_ANON_KEY — chave pública do projeto Supabase
 */

export default async function handler(req, res) {
  // ── Proteção: só aceita chamadas autorizadas ──────────────────────
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return res.status(500).json({ ok: false, error: 'CRON_SECRET não configurado' });
  }
  if (req.method && req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }
  const auth = req.headers['authorization'] ?? '';
  if (auth !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const supaUrl     = (process.env.SUPABASE_URL      ?? 'https://gcucadlnxttlxckravui.supabase.co').trim();
  const supaAnonKey = (process.env.SUPABASE_ANON_KEY ?? '').trim();

  // Permite acionar manualmente com datas específicas
  const dataInicio = req.query?.dataInicio ?? null;
  const dataFim    = req.query?.dataFim    ?? null;
  const body       = dataInicio
    ? JSON.stringify({ dataInicio, dataFim: dataFim || dataInicio })
    : '{}';

  try {
    const response = await fetch(
      `${supaUrl}/functions/v1/sync-intimacoes`,
      {
        method:  'POST',
        headers: {
          'Authorization': `Bearer ${supaAnonKey}`,
          'Content-Type':  'application/json',
          'X-Job-Secret':  cronSecret,
        },
        body,
      }
    );

    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.ok !== true) {
      console.error('[pje-cron] Conector não confirmou conclusão. HTTP', response.status);
      return res.status(502).json({ ...(payload && typeof payload === 'object' ? payload : {}), status: response.status, ok: false });
    }

    return res.status(200).json(payload);

  } catch (err) {
    console.error('[pje-cron] Erro:', err);
    return res.status(500).json({ ok: false, error: String(err) });
  }
}
