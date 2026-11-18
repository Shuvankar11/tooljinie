import { NextRequest, NextResponse } from 'next/server';

// TODO(security): Add rate limiting for production deployment.

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { url } = body;

    if (!url || typeof url !== 'string') {
      return NextResponse.json({ error: 'A valid YouTube URL is required.' }, { status: 400 });
    }

    const videoId = extractVideoId(url);
    if (!videoId) {
      return NextResponse.json({ error: 'Could not extract video ID from URL.' }, { status: 400 });
    }

    // YouTube provides thumbnails at predictable URLs — no API key needed
    const thumbnails = [
      { quality: 'Max Resolution (1280x720)', url: `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg` },
      { quality: 'Standard (640x480)', url: `https://img.youtube.com/vi/${videoId}/sddefault.jpg` },
      { quality: 'High (480x360)', url: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` },
      { quality: 'Medium (320x180)', url: `https://img.youtube.com/vi/${videoId}/mqdefault.jpg` },
      { quality: 'Default (120x90)', url: `https://img.youtube.com/vi/${videoId}/default.jpg` },
    ];

    return NextResponse.json({ videoId, thumbnails });
  } catch {
    return NextResponse.json({ error: 'Failed to process request.' }, { status: 500 });
  }
}

function extractVideoId(url: string): string | null {
  const match = url.match(/(?:v=|youtu\.be\/)([\w-]{11})/);
  return match?.[1] ?? null;
}
