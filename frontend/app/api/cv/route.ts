import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isAdminRequestAuthorized } from '@/lib/adminAuth';

export async function GET(req: Request) {
  try {
    if (!isAdminRequestAuthorized(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const result = await db.query(`
      SELECT 
        d.id, 
        d.title, 
        d.file_name, 
        d.created_at,
        COALESCE(json_agg(s.name) FILTER (WHERE s.name IS NOT NULL), '[]') as skills
      FROM cv_documents d
      LEFT JOIN cv_skills cs ON d.id = cs.cv_id
      LEFT JOIN skills_dictionary s ON cs.skill_id = s.id
      GROUP BY d.id
      ORDER BY d.created_at DESC
    `);

    return NextResponse.json(result.rows);
  } catch (err: unknown) {
    console.error(
      '[CV LIST ERROR]',
      err instanceof Error ? err.name : 'UnknownError'
    );
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
