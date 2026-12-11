import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isAdminRequestAuthorized } from '@/lib/adminAuth';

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

    const skillIds =
      body && typeof body === 'object' && 'skillIds' in body
        ? (body as { skillIds?: unknown }).skillIds
        : undefined;

    if (
      !Array.isArray(skillIds) ||
      skillIds.length === 0 ||
      !skillIds.every((id) => typeof id === 'string' && id.trim().length > 0)
    ) {
      return NextResponse.json(
        { error: 'Forneça um array válido de skillIds' },
        { status: 400 }
      );
    }

    const result = await db.query(
      `
      SELECT 
        d.id, 
        d.title, 
        d.file_name,
        COUNT(cs.skill_id)::int as match_count,
        json_agg(s.name) as matched_skills
      FROM cv_documents d
      JOIN cv_skills cs ON d.id = cs.cv_id
      JOIN skills_dictionary s ON cs.skill_id = s.id
      WHERE cs.skill_id = ANY($1::uuid[])
      GROUP BY d.id
      ORDER BY match_count DESC
      LIMIT 5
    `,
      [skillIds]
    );

    return NextResponse.json(result.rows);
  } catch (err: unknown) {
    console.error(
      '[CV MATCH ERROR]',
      err instanceof Error ? err.name : 'UnknownError'
    );
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
