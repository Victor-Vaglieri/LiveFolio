import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import pdf from 'pdf-parse-fork';
import {
  isAdminRequestAuthorized,
  isValidPdfBuffer,
  MAX_CV_UPLOAD_BYTES,
} from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    if (!isAdminRequestAuthorized(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const formData = await req.formData();
    const fileEntry = formData.get('file');
    const titleEntry = formData.get('title');

    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { error: 'Nenhum arquivo enviado' },
        { status: 400 }
      );
    }

    if (fileEntry.size > MAX_CV_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Arquivo excede o limite de 10 MB' },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    if (buffer.length > MAX_CV_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Arquivo excede o limite de 10 MB' },
        { status: 413 }
      );
    }

    if (!isValidPdfBuffer(buffer)) {
      return NextResponse.json(
        { error: 'Arquivo inválido: envie um PDF válido' },
        { status: 400 }
      );
    }

    const title =
      typeof titleEntry === 'string' && titleEntry.trim().length > 0
        ? titleEntry.trim()
        : fileEntry.name;

    const pdfData = await pdf(buffer);
    const extractedText = pdfData.text.toLowerCase();

    const cvResult = await db.query(
      'INSERT INTO cv_documents (title, file_name, pdf_data) VALUES ($1, $2, $3) RETURNING id',
      [title, fileEntry.name, buffer]
    );
    const cvId = cvResult.rows[0].id;

    const skillsDict = await db.query(
      'SELECT id, name, search_terms FROM skills_dictionary'
    );

    const detectedSkillIds: string[] = [];
    const detectedSkillNames: string[] = [];

    for (const skill of skillsDict.rows) {
      const terms = skill.search_terms as string[];
      const hasMatch = terms.some((term) =>
        extractedText.includes(term.toLowerCase())
      );

      if (hasMatch) {
        detectedSkillIds.push(skill.id);
        detectedSkillNames.push(skill.name);
      }
    }

    if (detectedSkillIds.length > 0) {
      for (const skillId of detectedSkillIds) {
        await db.query(
          'INSERT INTO cv_skills (cv_id, skill_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [cvId, skillId]
        );
      }
    }

    return NextResponse.json({
      success: true,
      cvId,
      fileName: fileEntry.name,
      detectedSkills: detectedSkillNames,
    });
  } catch (err: unknown) {
    console.error(
      '[CV UPLOAD ERROR]',
      err instanceof Error ? err.name : 'UnknownError'
    );
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
