import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';

// TODO(security): Add rate limiting for production deployment.

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { url, apiKey } = body;

    const rapidApiKey = apiKey?.trim() || process.env.RAPIDAPI_KEY;

    if (!url || typeof url !== 'string') {
      return NextResponse.json(
        { error: 'A valid YouTube URL is required.' },
        { status: 400 }
      );
    }

    const videoId = extractVideoId(url);
    if (!videoId) {
      return NextResponse.json(
        { error: 'Invalid YouTube URL. Please provide a valid youtube.com or youtu.be link.' },
        { status: 400 }
      );
    }

    // 1. Try RapidAPI if valid key exists
    if (rapidApiKey && !rapidApiKey.includes('your_rapidapi_key')) {
      try {
        const response = await axios.get(
          'https://ytstream-download-youtube-videos.p.rapidapi.com/dl',
          {
            params: { id: videoId },
            headers: {
              'x-rapidapi-key': rapidApiKey,
              'x-rapidapi-host': 'ytstream-download-youtube-videos.p.rapidapi.com',
            },
            timeout: 10000,
          }
        );

        const { title, thumbnail, formats, adaptiveFormats } = response.data;
        if (formats && formats.length > 0) {
          return NextResponse.json({
            videoId,
            title: title || 'YouTube Video',
            thumbnail: thumbnail || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
            formats: formats || [],
            adaptiveFormats: adaptiveFormats || [],
          });
        }
      } catch (rapidErr) {
        console.warn('RapidAPI attempt failed, trying public instance fallback...');
      }
    }

    // 2. Free Public Invidious Instance Fallback (No API key required)
    const publicInstances = [
      'https://inv.nadeko.net',
      'https://invidious.nerdvpn.de',
      'https://yt.artemislena.eu',
    ];

    for (const inst of publicInstances) {
      try {
        const res = await axios.get(`${inst}/api/v1/videos/${videoId}`, {
          timeout: 6000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          },
        });

        if (res.data && (res.data.formatStreams || res.data.adaptiveFormats)) {
          const directFormats = (res.data.formatStreams || []).map((f: any) => ({
            qualityLabel: f.qualityLabel || f.quality || '720p',
            mimeType: f.type || 'video/mp4',
            url: f.url,
          }));

          return NextResponse.json({
            videoId,
            title: res.data.title || 'YouTube Video',
            thumbnail: `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
            formats: directFormats,
            adaptiveFormats: res.data.adaptiveFormats || [],
          });
        }
      } catch {
        continue;
      }
    }

    return NextResponse.json(
      {
        error: 'YouTube requires client authentication for this video. Please update app.py on your KataBump server with the Android client fix.',
      },
      { status: 400 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch video streams';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function extractVideoId(url: string): string | null {
  const match = url.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/);
  return match?.[1] ?? null;
}
