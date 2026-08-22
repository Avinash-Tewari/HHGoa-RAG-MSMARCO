import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  const startTime = performance.now();
  const sarvamApiKey = process.env.SARVAM_API_KEY || '';

  if (!sarvamApiKey) {
    return NextResponse.json(
      { error: 'SARVAM_API_KEY is not configured on the server.' },
      { status: 500 }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get('file') as Blob | null;
    const languageCode = (formData.get('language_code') as string) || 'hi-IN';

    if (!file || file.size === 0) {
      return NextResponse.json(
        { error: 'No audio file provided in request body.' },
        { status: 400 }
      );
    }

    // Call Sarvam AI Speech-to-Text with saaras:v2 (fallback saaras:v1)
    const sarvamFormData = new FormData();
    sarvamFormData.append('file', file, 'audio.webm');
    sarvamFormData.append('model', 'saaras:v2');
    sarvamFormData.append('language_code', languageCode);

    let sarvamRes = await fetch('https://api.sarvam.ai/speech-to-text', {
      method: 'POST',
      headers: {
        'api-subscription-key': sarvamApiKey,
      },
      body: sarvamFormData,
    });

    if (!sarvamRes.ok) {
      // Fallback to saaras:v1
      const fallbackForm = new FormData();
      fallbackForm.append('file', file, 'audio.webm');
      fallbackForm.append('model', 'saaras:v1');
      fallbackForm.append('language_code', languageCode);

      sarvamRes = await fetch('https://api.sarvam.ai/speech-to-text', {
        method: 'POST',
        headers: {
          'api-subscription-key': sarvamApiKey,
        },
        body: fallbackForm,
      });
    }

    if (!sarvamRes.ok) {
      const errText = await sarvamRes.text();
      return NextResponse.json(
        { error: `Sarvam API error (${sarvamRes.status}): ${errText}` },
        { status: sarvamRes.status }
      );
    }

    const data = await sarvamRes.json();
    const transcript = (data.transcript || '').trim();
    const durationMs = Math.round(performance.now() - startTime);

    return NextResponse.json({
      transcript,
      language: data.language_code || languageCode,
      durationMs,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Internal Server Error during STT transcription' },
      { status: 500 }
    );
  }
}
