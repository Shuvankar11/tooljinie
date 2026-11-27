import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';
import {
  extractYouTubeId,
  fetchInnerTubeMedia,
  InnerTubeStreamFormat,
  resolveFfmpegPath,
  sanitizeDownloadTitle,
} from '@/lib/youtube-innertube';
import { fetchSabrMetadataFallback } from '@/lib/youtube-sabr';

// TODO(security): Add rate limiting for production deployment.

export const dynamic = 'force-dynamic';

function pickBestStreamByHeight(
  formats: InnerTubeStreamFormat[],
  canMerge: boolean
): Array<{ height: number; stream: InnerTubeStreamFormat; canCombine: boolean }> {
  const byHeight = new Map<number, { stream: InnerTubeStreamFormat; canCombine: boolean }>();

  for (const fmt of formats) {
    const height = fmt.height || 0;
    if (height < 144) continue;
    const canCombine = fmt.hasAudio || canMerge;
    const existing = byHeight.get(height);

    // Prefer progressive combined or H.264/AVC1 MP4 for universal compatibility & fast muxing
    if (!existing) {
      byHeight.set(height, { stream: fmt, canCombine });
    } else if (
      (!existing.stream.hasAudio && fmt.hasAudio) ||
      (!existing.stream.isAvc1 && fmt.isAvc1 && canMerge) ||
      ((fmt.bitrate || 0) > (existing.stream.bitrate || 0) && fmt.isAvc1 === existing.stream.isAvc1)
    ) {
      byHeight.set(height, { stream: fmt, canCombine });
    }
  }

  return Array.from(byHeight.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([height, entry]) => ({ height, ...entry }));
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const url = body?.url;
    const apiKey = body?.apiKey;

    if (!url || typeof url !== 'string') {
      return NextResponse.json(
        { error: 'A valid YouTube URL is required.' },
        { status: 400 }
      );
    }

    const videoId = extractYouTubeId(url);
    if (!videoId) {
      return NextResponse.json(
        { error: 'Invalid YouTube URL. Please provide a valid youtube.com or youtu.be link.' },
        { status: 400 }
      );
    }

    // 1. Primary Engine: Direct YouTube InnerTube (ANDROID / IOS)
    const media = await fetchInnerTubeMedia(videoId);
    if (media) {
      const ffmpegAvailable = Boolean(resolveFfmpegPath());
      const safeTitle = sanitizeDownloadTitle(media.title);
      const encodedTitle = encodeURIComponent(safeTitle);

      const candidateStreams = ffmpegAvailable
        ? [...media.progressiveFormats, ...media.videoFormats]
        : media.progressiveFormats;

      const rankedVideo = pickBestStreamByHeight(candidateStreams, ffmpegAvailable);

      // Prefer M4A audio for instant copy-muxing; otherwise use highest bitrate audio
      const sortedAudio = [...media.audioFormats].sort((a, b) => {
        if (a.isM4a !== b.isM4a) return a.isM4a ? -1 : 1;
        return (b.bitrate || 0) - (a.bitrate || 0);
      });
      const bestAudio = sortedAudio[0];

      const formattedList = rankedVideo.map(({ height, stream, canCombine }) => {
        const qualityTag = height >= 2160 ? '2160p' : `${height}p`;
        const hdLabel = height >= 2160 ? '4K UHD ' : height >= 1080 ? 'Full HD ' : height >= 720 ? 'HD ' : '';
        return {
          format_id: String(stream.itag),
          format_note: `${height}p ${hdLabel}(Video + Song MP4)`,
          ext: 'mp4',
          resolution: `${height}p`,
          url: stream.url,
          download_url: `/api/yt-video/download?videoId=${videoId}&quality=${encodeURIComponent(qualityTag)}&title=${encodedTitle}`,
          filesize_approx: stream.contentLength,
          has_video: true,
          has_audio: canCombine,
        };
      });

      if (bestAudio) {
        formattedList.push({
          format_id: 'audio',
          format_note: ffmpegAvailable ? 'MP3 Audio (192kbps High Quality)' : 'M4A Audio (High Bitrate)',
          ext: ffmpegAvailable ? 'mp3' : 'm4a',
          resolution: 'Audio Only',
          url: bestAudio.url,
          download_url: `/api/yt-video/download?videoId=${videoId}&quality=audio&title=${encodedTitle}`,
          filesize_approx: bestAudio.contentLength,
          has_video: false,
          has_audio: true,
        });
      }

      const bestProgressive = media.progressiveFormats[0];
      const defaultQuality = rankedVideo.find((v) => v.height <= 1080)?.height || 360;

      return NextResponse.json({
        success: true,
        title: media.title,
        thumbnail: media.thumbnail,
        duration: media.duration,
        videoId,
        platform: `YouTube (${media.clientName} Direct Stream${ffmpegAvailable ? ' + FFmpeg' : ''})`,
        video_url: bestProgressive?.url || formattedList[0]?.url || '',
        download_url: `/api/yt-video/download?videoId=${videoId}&quality=${defaultQuality}p&title=${encodedTitle}`,
        audio_url: bestAudio
          ? `/api/yt-video/download?videoId=${videoId}&quality=audio&title=${encodedTitle}`
          : undefined,
        can_merge_hd: ffmpegAvailable,
        formats: formattedList,
      });
    }

    // 2. Secondary Engine: YouTube SABR + BotGuard Metadata Fallback
    try {
      const sabrMeta = await fetchSabrMetadataFallback(videoId);
      if (sabrMeta && sabrMeta.heights.length > 0) {
        const ffmpegAvailable = Boolean(resolveFfmpegPath());
        const safeTitle = sanitizeDownloadTitle(sabrMeta.title);
        const encodedTitle = encodeURIComponent(safeTitle);
        const targetHeights = ffmpegAvailable ? sabrMeta.heights : [360];

        const sabrFormats = targetHeights.map((h) => ({
          format_id: `${h}p`,
          format_note: `${h}p ${h >= 1080 ? 'Full HD ' : h >= 720 ? 'HD ' : ''}(Video + Song MP4)`,
          ext: 'mp4',
          resolution: `${h}p`,
          url: `/api/yt-video/download?videoId=${videoId}&quality=${h}p&title=${encodedTitle}`,
          download_url: `/api/yt-video/download?videoId=${videoId}&quality=${h}p&title=${encodedTitle}`,
          has_video: true,
          has_audio: true,
        }));

        sabrFormats.push({
          format_id: 'audio',
          format_note: ffmpegAvailable ? 'MP3 Audio (192kbps High Quality)' : 'M4A Audio (High Bitrate)',
          ext: ffmpegAvailable ? 'mp3' : 'm4a',
          resolution: 'Audio Only',
          url: `/api/yt-video/download?videoId=${videoId}&quality=audio&title=${encodedTitle}`,
          download_url: `/api/yt-video/download?videoId=${videoId}&quality=audio&title=${encodedTitle}`,
          has_video: false,
          has_audio: true,
        });

        return NextResponse.json({
          success: true,
          title: sabrMeta.title,
          thumbnail: sabrMeta.thumbnail,
          duration: sabrMeta.duration,
          videoId,
          platform: 'YouTube (SABR + BotGuard Engine)',
          video_url: sabrFormats[0].download_url,
          download_url: sabrFormats[0].download_url,
          audio_url: `/api/yt-video/download?videoId=${videoId}&quality=audio&title=${encodedTitle}`,
          can_merge_hd: ffmpegAvailable,
          formats: sabrFormats,
        });
      }
    } catch {
      // Fall through cleanly to RapidAPI / Render
    }

    // 3. Fallback: RapidAPI if explicitly configured
    const rapidApiKey = typeof apiKey === 'string' && apiKey.trim()
      ? apiKey.trim()
      : process.env.RAPIDAPI_KEY;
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

        const { title, thumbnail, formats } = response.data || {};
        if (Array.isArray(formats) && formats.length > 0) {
          return NextResponse.json({
            success: true,
            videoId,
            title: title || 'YouTube Video',
            thumbnail: thumbnail || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
            platform: 'YouTube (Cloud API)',
            video_url: formats[0].url,
            formats: formats.map((f: Record<string, unknown>) => ({
              format_id: String(f.itag || 'mp4'),
              format_note: String(f.qualityLabel || 'MP4'),
              ext: 'mp4',
              resolution: String(f.qualityLabel || 'HD'),
              url: String(f.url || ''),
              has_video: true,
              has_audio: true,
            })),
          });
        }
      } catch {
        // Proceed cleanly to next error handling
      }
    }

    return NextResponse.json(
      {
        error: 'Direct YouTube extraction was challenged on this server IP. Trying cloud extractor...',
      },
      { status: 502 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch video streams';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
