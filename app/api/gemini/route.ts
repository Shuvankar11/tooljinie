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

    const fallbackModels = [
      'gemini-3-flash-preview',
      'gemini-3.1-flash-lite',
      'gemini-3.8-flash',
      'gemini-flash-latest',
    ];
    const modelsToTry =
      typeof model === 'string' && fallbackModels.includes(model)
        ? [model, ...fallbackModels.filter((m) => m !== model)]
        : fallbackModels;

    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });

    let lastErr: unknown = null;
    for (const selectedModel of modelsToTry) {
      try {
        const response = await ai.models.generateContent({
          model: selectedModel,
          contents: prompt.trim(),
        });
        return NextResponse.json({ result: response.text ?? '' });
      } catch (err) {
        lastErr = err;
      }
    }

    throw lastErr instanceof Error ? lastErr : new Error('All Gemini models failed');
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
