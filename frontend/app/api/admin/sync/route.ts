import { NextResponse } from 'next/server';
import { isAdminRequestAuthorized } from '@/lib/adminAuth';
import {
  parseSyncDays,
  resolveBackendBaseUrl,
  triggerBackendGitHubSync,
} from '@/lib/adminSync';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const adminSecret = process.env.ADMIN_SECRET;
    if (!isAdminRequestAuthorized(req, adminSecret)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    let rawDays: unknown = searchParams.get('days');

    const rawBody = await req.text();
    if (rawBody.trim().length > 0) {
      let parsedBody: unknown;
      try {
        parsedBody = JSON.parse(rawBody);
      } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
      }

      if (
        parsedBody &&
        typeof parsedBody === 'object' &&
        'days' in parsedBody &&
        (parsedBody as { days?: unknown }).days !== undefined
      ) {
        rawDays = (parsedBody as { days?: unknown }).days;
      }
    }

    const parsedDays = parseSyncDays(rawDays);
    if (!parsedDays.ok) {
      return NextResponse.json({ error: parsedDays.error }, { status: 400 });
    }

    const backendBaseUrl = resolveBackendBaseUrl();
    if (!backendBaseUrl) {
      return NextResponse.json(
        { error: 'Backend URL not configured' },
        { status: 503 }
      );
    }

    const result = await triggerBackendGitHubSync({
      backendBaseUrl,
      adminSecret: adminSecret!,
      days: parsedDays.days,
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (err: unknown) {
    console.error(
      '[ADMIN SYNC ROUTE ERROR]',
      err instanceof Error ? err.name : 'UnknownError'
    );
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
