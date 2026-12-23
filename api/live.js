import { getLiveSky } from '../server/live.js';

export default async function handler(_req, res) {
  try {
    const snapshot = await getLiveSky(8000);
    res.setHeader('Cache-Control', 'public, s-maxage=7, stale-while-revalidate=12');
    return res.status(200).json(snapshot);
  } catch (err) {
    console.error('Error in /api/live:', err);
    return res.status(500).json({ error: 'Failed to load live sky' });
  }
}
