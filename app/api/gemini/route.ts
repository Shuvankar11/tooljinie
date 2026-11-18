import { NextRequest, NextResponse } from 'next/server';

// TODO(security): Add rate limiting for production deployment.
// TODO(security): Consider adding authentication/authorization for API access.

export async function POST(request: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { error: 'Gemini API key is not configured. Set GEMINI_API_KEY in .env.local' },
      { status: 500 }
    );
  }

  try {
    const body = await request.json();
    const { prompt, model } = body;

    if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
      return NextResponse.json(
        { error: 'A non-empty prompt string is required.' },
        { status: 400 }
      );
    }

    // Limit prompt length to prevent abuse
    if (prompt.length > 10000) {
      return NextResponse.json(
        { error: 'Prompt is too long. Maximum 10,000 characters.' },
        { status: 400 }
      );
    }

    const selectedModel = model === 'gemini-2.0-flash' ? 'gemini-2.0-flash' : 'gemini-2.0-flash';

    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model: selectedModel,
      contents: prompt.trim(),
    });

    const text = response.text ?? '';

    return NextResponse.json({ result: text });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error occurred';
    // Log safely without exposing sensitive information
    console.error('Gemini API error occurred');
    return NextResponse.json(
      { error: `AI request failed: ${message}` },
      { status: 500 }
    );
  }
}
