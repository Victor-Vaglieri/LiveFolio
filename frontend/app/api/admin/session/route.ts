import { NextResponse } from 'next/server';
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  constantTimeEqual,
  createSessionToken,
} from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const adminSecret = process.env.ADMIN_SECRET;
    if (!adminSecret) {
      return NextResponse.json(
        { error: 'ADMIN_SECRET not configured' },
        { status: 500 }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const providedSecret =
      body &&
      typeof body === 'object' &&
      'secret' in body &&
      typeof (body as { secret?: unknown }).secret === 'string'
        ? (body as { secret: string }).secret
        : '';

    if (!constantTimeEqual(providedSecret, adminSecret)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = createSessionToken(adminSecret);
    const cookieHeader = buildSessionCookieHeader(
      token,
      process.env.NODE_ENV === 'production'
    );

    return NextResponse.json(
      { authenticated: true },
      {
        status: 200,
        headers: {
          'Set-Cookie': cookieHeader,
        },
      }
    );
  } catch (err: unknown) {
    console.error(
      '[ADMIN SESSION ERROR]',
      err instanceof Error ? err.name : 'UnknownError'
    );
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const cookieHeader = buildClearSessionCookieHeader(
    process.env.NODE_ENV === 'production'
  );

  return NextResponse.json(
    { authenticated: false },
    {
      status: 200,
      headers: {
        'Set-Cookie': cookieHeader,
      },
    }
  );
}
