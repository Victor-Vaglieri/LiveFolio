import { NextResponse } from 'next/server';
import { handleGitHubWebhookProxy } from '@/lib/webhookProxy';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const result = await handleGitHubWebhookProxy(req);
  return NextResponse.json(result.body, { status: result.status });
}
