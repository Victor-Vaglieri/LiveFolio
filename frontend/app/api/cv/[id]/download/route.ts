import { db } from '@/lib/db';
import {
  isAdminRequestAuthorized,
  sanitizeDownloadFilename,
} from '@/lib/adminAuth';

export async function GET(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    if (!isAdminRequestAuthorized(req)) {
      return new Response('Unauthorized', { status: 401 });
    }

    const result = await db.query(
      'SELECT pdf_data, file_name FROM cv_documents WHERE id = $1',
      [params.id]
    );

    if (result.rows.length === 0) {
      return new Response('Arquivo não encontrado', { status: 404 });
    }

    const doc = result.rows[0];
    const safeFilename = sanitizeDownloadFilename(doc.file_name);

    return new Response(doc.pdf_data, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${safeFilename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err: unknown) {
    console.error(
      '[CV DOWNLOAD ERROR]',
      err instanceof Error ? err.name : 'UnknownError'
    );
    return new Response('Internal server error', { status: 500 });
  }
}
