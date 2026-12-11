import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isAdminRequestAuthorized } from '@/lib/adminAuth';

export async function POST(
  req: Request,
  { params }: { params: { id: string } }
) {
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

    const skillIds =
      body && typeof body === 'object' && 'skillIds' in body
        ? (body as { skillIds?: unknown }).skillIds
        : undefined;

    if (
      !Array.isArray(skillIds) ||
      !skillIds.every((id) => typeof id === 'string' && id.trim().length > 0)
    ) {
      return NextResponse.json(
        { error: 'skillIds deve ser um array de strings válidas' },
        { status: 400 }
      );
    }

    await db.query('DELETE FROM cv_skills WHERE cv_id = $1', [params.id]);

    for (const skillId of skillIds) {
      await db.query(
        'INSERT INTO cv_skills (cv_id, skill_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [params.id, skillId]
      );
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error(
      '[CV TAGS ERROR]',
      err instanceof Error ? err.name : 'UnknownError'
    );
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
