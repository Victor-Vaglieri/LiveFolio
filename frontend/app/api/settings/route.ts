import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isAdminRequestAuthorized, isAllowedSettingKey } from '@/lib/adminAuth';

export async function POST(req: Request) {
  try {
    if (!isAdminRequestAuthorized(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const key =
      body && typeof body === 'object' && 'key' in body
        ? (body as { key?: unknown }).key
        : undefined;
    const value =
      body && typeof body === 'object' && 'value' in body
        ? (body as { value?: unknown }).value
        : undefined;

    if (!isAllowedSettingKey(key) || typeof value !== 'string') {
      return NextResponse.json(
        { error: 'Invalid setting key or value' },
        { status: 400 }
      );
    }

    await db.query(
      'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2',
      [key, value]
    );

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error(
      '[SETTINGS ERROR]',
      err instanceof Error ? err.name : 'UnknownError'
    );
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
