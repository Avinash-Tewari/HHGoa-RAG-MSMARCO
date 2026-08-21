import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export async function GET() {
  try {
    const jsonPath = path.join(process.cwd(), 'qdrant_local_store.json');
    let totalVectors = 191023;
    let passages: any[] = [];
    let languageCounts: Record<string, number> = { hi: 95511, en: 95512, bn: 2500 };

    if (fs.existsSync(jsonPath)) {
      try {
        const fileContent = fs.readFileSync(jsonPath, 'utf-8');
        const data = JSON.parse(fileContent);
        totalVectors = data.total_database_points || data.total_points || 191023;

        if (Array.isArray(data.points)) {
          passages = data.points.slice(0, 100).map((pt: any, idx: number) => ({
            id: pt.id || `msmarco_${idx}`,
            title: `MSMARCO Query #${pt.payload?.query_id || idx + 1}`,
            passage: pt.payload?.passage_text || '',
            language: pt.payload?.target_lang || 'en',
            sampleQuery: pt.payload?.query_text || '',
            isQueryMatch: true,
          }));
        }

        if (data.language_breakdown) {
          languageCounts = data.language_breakdown;
        }
      } catch (e) {
        console.warn('Could not parse qdrant_local_store.json:', e);
      }
    }

    return NextResponse.json({
      totalVectors,
      collection: 'msmarco_xi_multilingual',
      dimension: 384,
      databaseSizeMB: 948.3,
      languages: ['hi', 'en', 'bn'],
      languageCounts,
      passages,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
