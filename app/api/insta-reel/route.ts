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
        { error: 'A valid Instagram Reel URL is required.' },
        { status: 400 }
      );
    }

    const instaRegex = /^https?:\/\/(www\.)?instagram\.com\/(reel|p|tv)\/([\w-]+)/;
    if (!instaRegex.test(url)) {
      return NextResponse.json(
        { error: 'Invalid Instagram URL format. Please paste a link starting with instagram.com/reel/ or /p/.' },
        { status: 400 }
      );
    }

    if (!rapidApiKey) {
      return NextResponse.json(
        {
          error: 'RapidAPI key not configured.',
          needsApiKey: true,
          message:
            'A free RapidAPI key is required to resolve direct Reel media streams (Cost: ₹0, 500 free requests/month).',
        },
        { status: 401 }
      );
    }

    // RapidAPI Instagram resolver
    // IMPORTANT: Only direct URLs are extracted. Media streams are never proxied through Next.js/Vercel.
    const response = await axios.get(
      'https://instagram-downloader-download-instagram-videos-stories1.p.rapidapi.com/',
      {
        params: { url: url.trim() },
        headers: {
          'x-rapidapi-key': rapidApiKey,
          'x-rapidapi-host':
            'instagram-downloader-download-instagram-videos-stories1.p.rapidapi.com',
        },
        timeout: 15000,
      }
    );

    const directDownloadUrl =
      response.data?.download_url ||
      response.data?.media ||
      response.data?.url ||
      response.data?.video_url ||
      null;

    const thumbnail =
      response.data?.thumbnail ||
      response.data?.cover ||
      response.data?.picture ||
      null;

    return NextResponse.json({
      downloadUrl: directDownloadUrl,
      thumbnail,
      title: response.data?.title || 'Instagram Reel',
    });
  } catch (err: unknown) {
    console.error('Instagram direct link extraction failed');
    if (axios.isAxiosError(err)) {
      if (err.response?.status === 401 || err.response?.status === 403) {
        return NextResponse.json(
          {
            error: 'Invalid RapidAPI Key. Please verify your RapidAPI credentials.',
            needsApiKey: true,
          },
          { status: 401 }
        );
      }
      if (err.response?.status === 429) {
        return NextResponse.json(
          {
            error: 'RapidAPI monthly quota limit reached (500 free requests/month). Please use an alternate free RapidAPI key.',
          },
          { status: 429 }
        );
      }
    }

    const message = err instanceof Error ? err.message : 'Failed to fetch Instagram Reel';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
