import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isAdminRequestAuthorized } from '@/lib/adminAuth';

export async function GET(req: Request) {
  try {
    if (!isAdminRequestAuthorized(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const result = await db.query(
      'SELECT id, name, search_terms, color FROM skills_dictionary ORDER BY name ASC'
    );
    return NextResponse.json(result.rows);
  } catch (err: unknown) {
    console.error(
      '[SKILLS GET ERROR]',
      err instanceof Error ? err.name : 'UnknownError'
    );
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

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

    const raw = (body && typeof body === 'object' ? body : {}) as {
      name?: unknown;
      search_terms?: unknown;
      color?: unknown;
    };

    if (
      typeof raw.name !== 'string' ||
      raw.name.trim().length === 0 ||
      !Array.isArray(raw.search_terms) ||
      !raw.search_terms.every((t) => typeof t === 'string')
    ) {
      return NextResponse.json(
        { error: 'Invalid skill payload' },
        { status: 400 }
      );
    }

    const color =
      typeof raw.color === 'string' && raw.color.trim().length > 0
        ? raw.color.trim()
        : '#3b82f6';

    const result = await db.query(
      'INSERT INTO skills_dictionary (name, search_terms, color) VALUES ($1, $2, $3) RETURNING *',
      [raw.name.trim(), JSON.stringify(raw.search_terms), color]
    );

    return NextResponse.json(result.rows[0]);
  } catch (err: unknown) {
    console.error(
      '[SKILLS POST ERROR]',
      err instanceof Error ? err.name : 'UnknownError'
    );
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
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

    const raw = (body && typeof body === 'object' ? body : {}) as {
      id?: unknown;
      name?: unknown;
      search_terms?: unknown;
      color?: unknown;
    };

    if (
      typeof raw.id !== 'string' ||
      raw.id.trim().length === 0 ||
      typeof raw.name !== 'string' ||
      raw.name.trim().length === 0 ||
      !Array.isArray(raw.search_terms) ||
      !raw.search_terms.every((t) => typeof t === 'string')
    ) {
      return NextResponse.json(
        { error: 'Invalid skill payload' },
        { status: 400 }
      );
    }

    const color =
      typeof raw.color === 'string' && raw.color.trim().length > 0
        ? raw.color.trim()
        : '#3b82f6';

    const result = await db.query(
      'UPDATE skills_dictionary SET name = $1, search_terms = $2, color = $3 WHERE id = $4 RETURNING *',
      [raw.name.trim(), JSON.stringify(raw.search_terms), color, raw.id.trim()]
    );

    if (result.rowCount === 0) {
      return NextResponse.json({ error: 'Skill not found' }, { status: 404 });
    }

    return NextResponse.json(result.rows[0]);
  } catch (err: unknown) {
    console.error(
      '[SKILLS PUT ERROR]',
      err instanceof Error ? err.name : 'UnknownError'
    );
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
