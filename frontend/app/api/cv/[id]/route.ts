import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { isAdminRequestAuthorized } from '@/lib/adminAuth';

export async function DELETE(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    if (!isAdminRequestAuthorized(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await db.query('DELETE FROM cv_documents WHERE id = $1', [params.id]);

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error(
      '[CV DELETE ERROR]',
      err instanceof Error ? err.name : 'UnknownError'
    );
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
