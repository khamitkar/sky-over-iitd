import { getAnalytics } from '../server/store.js';

export default async function handler(req, res) {
  try {
    const h = req.query?.horizon;
    const horizon = h === '7d' || h === '30d' ? h : '24h';
    const data = await getAnalytics(horizon);
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120');
    return res.status(200).json(data);
  } catch (err) {
    console.error('Error in /api/analytics:', err);
    return res.status(500).json({ error: 'Failed to load analytics' });
  }
}
