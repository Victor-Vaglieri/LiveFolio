import { db } from '@/lib/db';
import { headers } from 'next/headers';

async function getLocation(ip: string) {
  if (ip === '127.0.0.1' || ip === '::1' || ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('172.')) {
    return { country: 'Local', state: 'Local' };
  }
  try {
    const res = await fetch(`http://ip-api.com/json/${ip}?fields=status,message,country,regionName`, { cache: 'no-store' });
    const data = await res.json();
    if (data.status === 'success') {
      return { country: data.country, state: data.regionName };
    } else {
      console.log(`[IP-API FAIL] IP: ${ip}, Message: ${data.message}`);
      if (data.message === 'private range' || data.message === 'reserved range') {
         return { country: 'Local', state: 'Local' };
      }
    }
  } catch (e) {
    console.error('[IP-API ERROR]', e);
  }
  return { country: 'Unknown', state: 'Unknown' };
}

export async function initTrackingTable() {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS visits (
        id SERIAL PRIMARY KEY,
        source VARCHAR(255),
        ip VARCHAR(255),
        user_agent TEXT,
        path VARCHAR(255),
        country VARCHAR(255) DEFAULT 'Unknown',
        state VARCHAR(255) DEFAULT 'Unknown',
        created_at TIMESTAMP DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')
      );
    `);
    
    await db.query(`ALTER TABLE visits ADD COLUMN IF NOT EXISTS country VARCHAR(255) DEFAULT 'Unknown';`);
    await db.query(`ALTER TABLE visits ADD COLUMN IF NOT EXISTS state VARCHAR(255) DEFAULT 'Unknown';`);
    await db.query(`ALTER TABLE visits ALTER COLUMN created_at SET DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo');`);
  } catch (error) {
    console.error('[TRACKING INIT ERROR]', error);
  }
}

export async function trackVisit(source: string | null, path: string = '/') {
  try {
    await initTrackingTable();
    
    const headersList = headers();
    const userAgent = headersList.get('user-agent') || 'unknown'; 
    const xForwardedFor = headersList.get('x-forwarded-for');
    const ip = xForwardedFor ? xForwardedFor.split(',')[0].trim() : '127.0.0.1';

    if (ip === '127.0.0.1' || ip === '::1' || ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('172.')) {
      return;
    }

    const location = await getLocation(ip);

    await db.query(
      'INSERT INTO visits (source, ip, user_agent, path, country, state) VALUES ($1, $2, $3, $4, $5, $6)',
      [source || 'direct', ip, userAgent, path, location.country, location.state]
    );
  } catch (error) {
    console.error('[TRACKING ERROR]', error);
  }
}
