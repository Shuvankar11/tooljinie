from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, FileResponse, RedirectResponse, JSONResponse
from pydantic import BaseModel
from typing import Optional, List
import yt_dlp
import logging
import os
import re
import json
import time
import tempfile
import urllib.request
import urllib.error
import urllib.parse

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("extractor-backend")

app = FastAPI(
    title="ToolJinie Media Extractor API",
    description="Full-Speed Direct Media Extraction and Downloader engine using yt-dlp with auto-fallbacks.",
    version="2.1.0"
)

# Configure CORS to allow all origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Local Temporary Cache for Ultra-Fast Multi-Threaded Downloads
CACHE_DIR = os.path.join(tempfile.gettempdir(), "tooljinie_media_cache")
os.makedirs(CACHE_DIR, exist_ok=True)

try:
    import static_ffmpeg
    static_ffmpeg.add_paths()
except Exception:
    pass

def cleanup_cache(max_age_seconds: int = 3600):
    """Deletes temporary media files older than 1 hour to prevent disk clutter."""
    try:
        now = time.time()
        for fname in os.listdir(CACHE_DIR):
            fpath = os.path.join(CACHE_DIR, fname)
            if os.path.isfile(fpath) and (now - os.path.getmtime(fpath)) > max_age_seconds:
                try:
                    os.remove(fpath)
                except Exception:
                    pass
    except Exception as e:
        logger.warning(f"Cache cleanup warning: {e}")

class ExtractRequest(BaseModel):
    url: str

class FormatInfo(BaseModel):
    format_id: Optional[str] = None
    format_note: Optional[str] = None
    ext: Optional[str] = None
    resolution: Optional[str] = None
    url: str
    download_url: Optional[str] = None
    filesize_approx: Optional[int] = None
    has_video: bool = True
    has_audio: bool = True

class ExtractResponse(BaseModel):
    success: bool
    title: str
    thumbnail: Optional[str] = None
    video_url: str
    download_url: Optional[str] = None
    audio_url: Optional[str] = None
    duration: Optional[int] = None
    platform: Optional[str] = None
    videoId: Optional[str] = None
    formats: List[FormatInfo] = []

class PrepareDownloadRequest(BaseModel):
    url: str
    quality: Optional[str] = "1080p"
    format_id: Optional[str] = None
    title: Optional[str] = None

class GeminiRequest(BaseModel):
    prompt: str
    model: Optional[str] = "gemini-2.0-flash"

class FastDownloadRequest(BaseModel):
    url: str
    quality: Optional[str] = "best"

def extract_youtube_id(url: str) -> Optional[str]:
    """Extract 11-character YouTube video ID from various URL shapes."""
    if not url:
        return None
    patterns = [
        r'(?:https?:\/\/)?(?:www\.)?youtu\.be\/([a-zA-Z0-9_-]{11})',
        r'(?:https?:\/\/)?(?:www\.)?youtube\.com\/(?:watch\?v=|shorts\/|embed\/|v\/)([a-zA-Z0-9_-]{11})',
        r'(?:https?:\/\/)?(?:www\.)?youtube\.com\/.*[&?]v=([a-zA-Z0-9_-]{11})',
    ]
    for pattern in patterns:
        m = re.search(pattern, url)
        if m:
            return m.group(1)
    if len(url.strip()) == 11 and re.match(r'^[a-zA-Z0-9_-]{11}$', url.strip()):
        return url.strip()
    return None

def normalize_netscape_cookies(raw_content: str) -> str:
    """
    Normalizes cookie text into strict Netscape HTTP Cookie format:
    domain <tab> include_subdomains <tab> path <tab> secure <tab> expiry <tab> name <tab> value
    Handles spaces-instead-of-tabs and unwraps accidentally wrapped long lines from textareas.
    """
    if not raw_content:
        return ""

    out_lines = [
        "# Netscape HTTP Cookie File",
        "# https://curl.haxx.se/rfc/cookie_spec.html",
        "# This is a generated file! Do not edit.",
        ""
    ]

    raw_lines = raw_content.splitlines()
    stitched_lines = []

    for line in raw_lines:
        line_str = line.strip()
        if not line_str or line_str.startswith("#"):
            continue
        if line_str.lower().startswith("domain") or line_str.lower().startswith("table"):
            continue
        if "buy developer a coffee" in line_str.lower():
            continue

        # Check if line starts with a domain name (.youtube.com, youtube.com, etc.)
        if re.match(r'^\.?([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}', line_str):
            stitched_lines.append(line_str)
        elif stitched_lines:
            # Wrapped continuation of previous line!
            stitched_lines[-1] += line_str

    for sline in stitched_lines:
        parts = sline.split('\t')
        if len(parts) < 7:
            parts = re.split(r'\s+', sline, maxsplit=6)

        if len(parts) >= 7:
            domain = parts[0].strip()
            subdomains = "TRUE" if parts[1].strip().upper() in ["TRUE", "YES", "1"] else "FALSE"
            path = parts[2].strip() or "/"
            secure = "TRUE" if parts[3].strip().upper() in ["TRUE", "YES", "1"] else "FALSE"
            expiry = parts[4].strip()
            name = parts[5].strip()
            value = parts[6].strip()
            out_lines.append(f"{domain}\t{subdomains}\t{path}\t{secure}\t{expiry}\t{name}\t{value}")

    return "\n".join(out_lines) + "\n"

def is_valid_cookie_content(content: str) -> bool:
    """Checks if cookie content contains actual cookies for youtube/google, not just comment headers."""
    if not content or len(content.strip()) < 50:
        return False
    lines = [line.strip() for line in content.splitlines() if line.strip() and not line.strip().startswith('#')]
    has_target_domain = any(('youtube.com' in line or 'google.com' in line) for line in lines)
    return has_target_domain and len(lines) >= 1

def find_cookie_file() -> Optional[str]:
    """Find cookies file whether named cookies.txt, environment variable, or similar."""
    # 1. Environment variable YOUTUBE_COOKIES / COOKIE_CONTENT (raw text content)
    cookie_content = os.environ.get("YOUTUBE_COOKIES") or os.environ.get("COOKIE_CONTENT")
    if cookie_content and is_valid_cookie_content(cookie_content):
        cpath = os.path.join(tempfile.gettempdir(), "render_youtube_cookies.txt")
        try:
            normalized = normalize_netscape_cookies(cookie_content)
            with open(cpath, "w", encoding="utf-8") as f:
                f.write(normalized)
            logger.info("Successfully normalized and saved Netscape cookies from environment variable.")
            return cpath
        except Exception as e:
            logger.warning(f"Failed to write YOUTUBE_COOKIES env var to file: {e}")

    # 2. File path from COOKIE_FILE env var
    env_file = os.environ.get("COOKIE_FILE")
    if env_file and os.path.exists(env_file):
        try:
            with open(env_file, "r", encoding="utf-8", errors="ignore") as f:
                content = f.read()
                if is_valid_cookie_content(content):
                    cpath = os.path.join(tempfile.gettempdir(), "render_env_cookies.txt")
                    with open(cpath, "w", encoding="utf-8") as out_f:
                        out_f.write(normalize_netscape_cookies(content))
                    return cpath
        except Exception:
            pass

    candidates = [
        "cookies.txt",
        "extractor-backend/cookies.txt",
        "/etc/secrets/cookies.txt",
        "www.youtube.com_cookies.txt",
        "youtube.com_cookies.txt",
        "youtube_cookies.txt",
    ]
    for c in candidates:
        if os.path.exists(c):
            try:
                with open(c, "r", encoding="utf-8", errors="ignore") as f:
                    content = f.read()
                    if is_valid_cookie_content(content):
                        cpath = os.path.join(tempfile.gettempdir(), "clean_candidate_cookies.txt")
                        with open(cpath, "w", encoding="utf-8") as out_f:
                            out_f.write(normalize_netscape_cookies(content))
                        logger.info(f"Loaded and normalized valid cookies from candidate file: {c}")
                        return cpath
            except Exception:
                pass

    try:
        for f in os.listdir("."):
            if f.lower().endswith(".txt") and "cookie" in f.lower():
                try:
                    with open(f, "r", encoding="utf-8", errors="ignore") as fc:
                        content = fc.read()
                        if is_valid_cookie_content(content):
                            cpath = os.path.join(tempfile.gettempdir(), "clean_found_cookies.txt")
                            with open(cpath, "w", encoding="utf-8") as out_f:
                                out_f.write(normalize_netscape_cookies(content))
                            return cpath
                except Exception:
                    pass
    except Exception:
        pass

    return None

def fetch_cobalt_stream(target_url: str, is_audio: bool = False) -> Optional[str]:
    """Fallback fetch via Cobalt public API which bypasses datacenter blocks."""
    cobalt_instances = [
        "https://api.cobalt.tools",
        "https://cobalt.api.scip.io",
        "https://api.wuk.sh",
        "https://cobalt-api.kwiatekm.tokyo"
    ]
    for c_api in cobalt_instances:
        try:
            payload = json.dumps({
                "url": target_url,
                "videoQuality": "1080",
                "audioFormat": "mp3",
                "downloadMode": "audio" if is_audio else "auto"
            }).encode('utf-8')
            req = urllib.request.Request(
                c_api,
                data=payload,
                headers={
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
                }
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                if resp.status == 200:
                    data = json.loads(resp.read().decode('utf-8'))
                    stream_url = data.get("url")
                    if stream_url:
                        return stream_url
        except Exception as e:
            logger.warning(f"Cobalt instance {c_api} failed: {e}")
            continue
    return None

def build_ytdlp_strategies() -> List[dict]:
    """
    Returns ordered yt-dlp option overrides so stale cookies never block cookie-less
    PO-token / mobile InnerTube extraction, while keeping authenticated cookies as fallback.
    """
    strategies: List[dict] = [
        # 1. Fresh cookie-less extraction with Node JS runtime + bgutil PO Token HTTP provider (auto on :4416)
        {
            'label': 'pot-mweb-tv',
            'js_runtimes': {'node': {}},
            'extractor_args': {
                'youtube': {
                    'player_client': ['mweb', 'tv', 'web'],
                }
            },
        },
        # 2. Mobile InnerTube clients (Android / iOS) without cookies
        {
            'label': 'android-ios-innertube',
            'extractor_args': {
                'youtube': {
                    'player_client': ['android', 'ios', 'android_vr'],
                }
            },
        },
    ]

    cookie_file = find_cookie_file()
    if cookie_file:
        strategies.append({
            'label': 'authenticated-cookies',
            'cookiefile': cookie_file,
            'js_runtimes': {'node': {}},
            'extractor_args': {
                'youtube': {
                    'player_client': ['mweb', 'web'],
                }
            },
        })

    return strategies

def run_ytdlp_with_strategies(target_url: str, base_opts: dict, download: bool = False) -> tuple:
    """Executes yt-dlp across extraction strategies until one succeeds cleanly."""
    last_error: Optional[Exception] = None
    is_youtube = bool(extract_youtube_id(target_url)) or "youtube.com" in target_url or "youtu.be" in target_url

    if not is_youtube:
        opts = dict(base_opts)
        cookie_file = find_cookie_file()
        if cookie_file:
            opts['cookiefile'] = cookie_file
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(target_url, download=download)
            return info, (ydl.prepare_filename(info) if info else None)

    for strategy in build_ytdlp_strategies():
        opts = dict(base_opts)
        for key in ('cookiefile', 'js_runtimes', 'extractor_args'):
            if key in strategy:
                opts[key] = strategy[key]
        try:
            logger.info(f"Trying yt-dlp strategy '{strategy['label']}' for {target_url}")
            with yt_dlp.YoutubeDL(opts) as ydl:
                info = ydl.extract_info(target_url, download=download)
                if info:
                    return info, ydl.prepare_filename(info)
        except Exception as exc:
            last_error = exc
            logger.warning(f"Strategy '{strategy['label']}' failed: {str(exc)[:180]}")
            continue

    if last_error:
        raise last_error
    raise yt_dlp.utils.DownloadError("All YouTube extraction strategies failed.")

def fallback_youtube_innertube(video_id: str) -> Optional[ExtractResponse]:
    """Direct InnerTube fallback using ANDROID and IOS player endpoints."""
    clients = [
        (
            "ANDROID",
            "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip",
            {
                "client": {
                    "clientName": "ANDROID",
                    "clientVersion": "20.10.38",
                    "osName": "Android",
                    "osVersion": "14",
                    "androidSdkVersion": 34,
                    "hl": "en",
                    "gl": "US",
                }
            },
        ),
        (
            "IOS",
            "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
            {
                "client": {
                    "clientName": "IOS",
                    "clientVersion": "20.10.4",
                    "deviceMake": "Apple",
                    "deviceModel": "iPhone16,2",
                    "osName": "iPhone",
                    "osVersion": "18.3.2.22D82",
                    "hl": "en",
                    "gl": "US",
                }
            },
        ),
    ]

    for cname, ua, ctx in clients:
        try:
            payload = json.dumps({
                "videoId": video_id,
                "context": ctx,
                "contentCheckOk": True,
                "racyCheckOk": True,
            }).encode("utf-8")
            req = urllib.request.Request(
                "https://www.youtube.com/youtubei/v1/player?prettyPrint=false",
                data=payload,
                headers={"Content-Type": "application/json", "User-Agent": ua},
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            if (data.get("playabilityStatus") or {}).get("status") != "OK":
                continue

            details = data.get("videoDetails") or {}
            title = details.get("title") or "YouTube Video"
            thumbs = (details.get("thumbnail") or {}).get("thumbnails") or []
            thumb = thumbs[-1].get("url") if thumbs else f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg"
            duration = int(details.get("lengthSeconds") or 0) or None

            streaming = data.get("streamingData") or {}
            prog = streaming.get("formats") or []
            adap = streaming.get("adaptiveFormats") or []

            formats: List[FormatInfo] = []
            seen_heights = set()
            for item in prog:
                u = item.get("url")
                if not u:
                    continue
                h = item.get("height") or 360
                seen_heights.add(h)
                formats.append(
                    FormatInfo(
                        format_id=str(item.get("itag") or "18"),
                        format_note=f"{h}p MP4 (Video + Song)",
                        ext="mp4",
                        resolution=f"{h}p",
                        url=u,
                        download_url=f"/api/download?video_id={video_id}&quality={h}p&title={urllib.parse.quote(title)}",
                        has_video=True,
                        has_audio=True,
                    )
                )

            for item in adap:
                u = item.get("url")
                mime = item.get("mimeType") or ""
                if not u:
                    continue
                if mime.startswith("video/mp4"):
                    h = item.get("height") or 0
                    if h >= 360 and h not in seen_heights:
                        seen_heights.add(h)
                        formats.append(
                            FormatInfo(
                                format_id=str(item.get("itag") or ""),
                                format_note=f"{h}p HD (Video + Song MP4)",
                                ext="mp4",
                                resolution=f"{h}p",
                                url=u,
                                download_url=f"/api/download?video_id={video_id}&quality={h}p&title={urllib.parse.quote(title)}",
                                has_video=True,
                                has_audio=True,
                            )
                        )

            formats.sort(key=lambda x: int(re.sub(r'\D', '', x.resolution or '0') or 0), reverse=True)
            audio_items = [a for a in adap if a.get("url") and (a.get("mimeType") or "").startswith("audio/")]
            if audio_items:
                best_a = max(audio_items, key=lambda x: x.get("bitrate") or 0)
                formats.append(
                    FormatInfo(
                        format_id="audio",
                        format_note="MP3 Audio (High Quality)",
                        ext="mp3",
                        resolution="Audio",
                        url=best_a["url"],
                        download_url=f"/api/download?video_id={video_id}&quality=audio&title={urllib.parse.quote(title)}",
                        has_video=False,
                        has_audio=True,
                    )
                )

            if formats:
                return ExtractResponse(
                    success=True,
                    title=title,
                    thumbnail=thumb,
                    video_url=formats[0].url,
                    download_url=f"/api/download?video_id={video_id}&quality=1080p&title={urllib.parse.quote(title)}",
                    audio_url=formats[-1].url if audio_items else None,
                    duration=duration,
                    platform=f"YouTube ({cname} InnerTube)",
                    videoId=video_id,
                    formats=formats,
                )
        except Exception as e:
            logger.warning(f"InnerTube {cname} fallback failed: {e}")
            continue
    return None

def download_media_with_ytdlp(video_id_or_url: str, quality: str = "1080p", format_id: Optional[str] = None) -> dict:
    """
    Downloads YouTube video using multi-threaded concurrent fragments (8 parallel streams).
    Merges Video + Audio seamlessly into standard MP4 at full broadband line speed (20-50 MB/s).
    """
    cleanup_cache()

    yt_id = extract_youtube_id(video_id_or_url)
    target_url = f"https://www.youtube.com/watch?v={yt_id}" if yt_id else video_id_or_url
    media_id = yt_id or re.sub(r'[^a-zA-Z0-9]', '', video_id_or_url)[:20]

    q_lower = (quality or "").lower()
    is_audio = "audio" in q_lower or "mp3" in q_lower or "m4a" in q_lower or (format_id and "audio" in str(format_id).lower())

    if is_audio:
        fmt_choice = "ba/b"
        ext_target = "mp3"
        safe_tag = "audio"
    elif "4k" in q_lower or "2160" in q_lower:
        fmt_choice = "bv*[height<=2160]+ba/b[height<=2160]/best"
        ext_target = "mp4"
        safe_tag = "4k"
    elif "2k" in q_lower or "1440" in q_lower:
        fmt_choice = "bv*[height<=1440]+ba/b[height<=1440]/best"
        ext_target = "mp4"
        safe_tag = "1440p"
    elif "1080" in q_lower:
        fmt_choice = "bv*[height<=1080]+ba/b[height<=1080]/best"
        ext_target = "mp4"
        safe_tag = "1080p"
    elif "720" in q_lower:
        fmt_choice = "bv*[height<=720]+ba/b[height<=720]/best"
        ext_target = "mp4"
        safe_tag = "720p"
    elif "480" in q_lower:
        fmt_choice = "bv*[height<=480]+ba/b[height<=480]/best"
        ext_target = "mp4"
        safe_tag = "480p"
    elif "360" in q_lower:
        fmt_choice = "bv*[height<=360]+ba/b[height<=360]/best"
        ext_target = "mp4"
        safe_tag = "360p"
    elif format_id and str(format_id).isdigit():
        fmt_choice = f"{format_id}+ba/b/{format_id}"
        ext_target = "mp4"
        safe_tag = f"fmt_{format_id}"
    else:
        fmt_choice = "bv*[height<=1080]+ba/b/best"
        ext_target = "mp4"
        safe_tag = "best"

    out_base = os.path.join(CACHE_DIR, f"{media_id}_{safe_tag}")

    # Check if already cached!
    for cand_ext in ['mp4', 'mp3', 'm4a', 'webm', 'mkv']:
        candidate = f"{out_base}.{cand_ext}"
        if os.path.exists(candidate) and os.path.getsize(candidate) > 50000:
            logger.info(f"Serving already cached media: {candidate}")
            return {
                "file_path": candidate,
                "ext": cand_ext,
                "size": os.path.getsize(candidate),
                "from_cache": True
            }

    ydl_opts = {
        'outtmpl': f"{out_base}.%(ext)s",
        'format': fmt_choice,
        'merge_output_format': 'mp4' if not is_audio else None,
        'noplaylist': True,
        'quiet': True,
        'no_warnings': True,
        'concurrent_fragment_downloads': 8,
        'buffersize': 1024 * 1024,
        'http_chunk_size': 10485760,
        'retries': 3,
    }

    if is_audio:
        ydl_opts['postprocessors'] = [{
            'key': 'FFmpegExtractAudio',
            'preferredcodec': 'mp3',
            'preferredquality': '192',
        }]

    info, prep_file = run_ytdlp_with_strategies(target_url, ydl_opts, download=True)
    title = (info or {}).get('title') or "video"

    saved_file = None
    found_ext = ext_target
    for cand_ext in ['mp4', 'mp3', 'm4a', 'webm', 'mkv']:
        test_f = f"{out_base}.{cand_ext}"
        if os.path.exists(test_f) and os.path.getsize(test_f) > 0:
            saved_file = test_f
            found_ext = cand_ext
            break

    if not saved_file and prep_file and os.path.exists(prep_file):
        saved_file = prep_file
        found_ext = os.path.splitext(prep_file)[1].lstrip('.')

    if not saved_file or not os.path.exists(saved_file):
        raise Exception("Downloaded file could not be located on disk.")

    return {
        "file_path": saved_file,
        "title": title,
        "ext": found_ext,
        "size": os.path.getsize(saved_file),
        "from_cache": False
    }

def fallback_youtube_piped(video_id: str) -> Optional[ExtractResponse]:
    """Fallback resolver using Piped API instances."""
    piped_instances = [
        "https://pipedapi.kavin.rocks",
        "https://pipedapi.adminforge.de",
        "https://api.piped.private.coffee",
        "https://pipedapi.ducks.party",
    ]
    for instance in piped_instances:
        try:
            api_url = f"{instance}/streams/{video_id}"
            req = urllib.request.Request(
                api_url,
                headers={
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
                    'Accept': 'application/json'
                }
            )
            with urllib.request.urlopen(req, timeout=6) as resp:
                if resp.status == 200:
                    data = json.loads(resp.read().decode('utf-8'))
                    title = data.get("title") or "YouTube Video"
                    thumb = data.get("thumbnailUrl") or f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
                    duration = data.get("duration")

                    formats: List[FormatInfo] = []
                    for s in data.get("videoStreams") or []:
                        s_url = s.get("url")
                        quality = s.get("quality") or "HD"
                        if s_url and not s.get("videoOnly", False):
                            formats.append(
                                FormatInfo(
                                    format_id=s.get("format") or "prog",
                                    format_note=f"{quality} (Video + Song)",
                                    ext="mp4",
                                    resolution=quality,
                                    url=s_url,
                                    download_url=f"/api/download?video_id={video_id}&quality={quality}&title={urllib.parse.quote(title)}&url={urllib.parse.quote(s_url)}",
                                    has_video=True,
                                    has_audio=True
                                )
                            )
                    for a in data.get("audioStreams") or []:
                        a_url = a.get("url")
                        quality = a.get("quality") or "Audio"
                        if a_url:
                            formats.append(
                                FormatInfo(
                                    format_id="audio",
                                    format_note=f"MP3 Audio ({quality})",
                                    ext="mp3",
                                    resolution=quality,
                                    url=a_url,
                                    download_url=f"/api/download?video_id={video_id}&quality=audio&title={urllib.parse.quote(title)}&url={urllib.parse.quote(a_url)}",
                                    has_video=False,
                                    has_audio=True
                                )
                            )
                    if formats:
                        return ExtractResponse(
                            success=True,
                            title=title,
                            thumbnail=thumb,
                            video_url=formats[0].url,
                            download_url=formats[0].download_url,
                            audio_url=formats[-1].url if formats else None,
                            duration=duration,
                            platform="YouTube (Piped Gateway)",
                            videoId=video_id,
                            formats=formats
                        )
        except Exception as e:
            logger.warning(f"Piped instance {instance} failed: {e}")
            continue
    return None

def fallback_youtube_invidious(video_id: str) -> Optional[ExtractResponse]:
    """Fallback resolver using public Invidious instances."""
    instances = [
        "https://inv.nadeko.net",
        "https://yewtu.be",
        "https://invidious.drgns.space",
        "https://iv.ggtyler.dev",
        "https://invidious.projectsegfau.lt"
    ]
    for instance in instances:
        try:
            api_url = f"{instance}/api/v1/videos/{video_id}"
            req = urllib.request.Request(
                api_url,
                headers={
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                    'Accept': 'application/json'
                }
            )
            with urllib.request.urlopen(req, timeout=5) as resp:
                if resp.status == 200:
                    raw_data = resp.read().decode('utf-8')
                    data = json.loads(raw_data)
                    title = data.get("title") or "YouTube Video"
                    thumbnails = data.get("videoThumbnails") or []
                    thumb = thumbnails[-1].get("url") if thumbnails else f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
                    duration = data.get("lengthSeconds")

                    formats: List[FormatInfo] = []
                    for f in data.get("formatStreams") or []:
                        f_url = f.get("url")
                        if f_url:
                            quality = f.get("qualityLabel") or f.get("resolution") or "Standard"
                            formats.append(
                                FormatInfo(
                                    format_id=str(f.get("itag") or "prog"),
                                    format_note=quality,
                                    ext=f.get("container") or "mp4",
                                    resolution=quality,
                                    url=f_url,
                                    download_url=f"/api/download?video_id={video_id}&quality={quality}&title={urllib.parse.quote(title)}&url={urllib.parse.quote(f_url)}",
                                    has_video=True,
                                    has_audio=True
                                )
                            )
                    if formats:
                        return ExtractResponse(
                            success=True,
                            title=title,
                            thumbnail=thumb,
                            video_url=formats[0].url,
                            download_url=f"/api/download?video_id={video_id}&quality=1080p&title={urllib.parse.quote(title)}",
                            audio_url=None,
                            duration=duration,
                            platform="YouTube (Invidious Gateway)",
                            videoId=video_id,
                            formats=formats[:10]
                        )
        except Exception as e:
            logger.warning(f"Invidious instance {instance} failed: {e}")
            continue
    return None

@app.get("/")
def read_root():
    cookie_file = find_cookie_file()
    raw_cookie_env = os.environ.get("YOUTUBE_COOKIES") or os.environ.get("COOKIE_CONTENT") or ""
    has_empty_header = bool(raw_cookie_env and not cookie_file)
    return {
        "status": "online",
        "service": "ToolJinie Extractor API",
        "engine": "yt-dlp",
        "version": "2.3.0",
        "cookies_detected": bool(cookie_file),
        "pot_provider_active": os.path.exists("/opt/bgutil/build/main.js"),
        "gemini_configured": bool(os.environ.get("GEMINI_API_KEY", "").strip()),
        "cookie_warning": "YOUTUBE_COOKIES contains only comment header lines. Please export cookies while viewing youtube.com." if has_empty_header else None,
        "mode": "Full-Speed Multi-Threaded Extraction with PO-Token & InnerTube Strategies"
    }

@app.post("/api/prepare-download")
def prepare_download(payload: PrepareDownloadRequest):
    """
    Downloads the video locally via multi-threaded yt-dlp at full line speed (20-50 MB/s),
    merges video + audio with FFmpeg, and returns a fast browser download URL.
    Falls back to Cobalt Gateway automatically if datacenter IP challenge is met.
    """
    raw_url = payload.url.strip()
    if not raw_url:
        raise HTTPException(status_code=400, detail="URL is required.")

    yt_id = extract_youtube_id(raw_url)
    target_url = f"https://www.youtube.com/watch?v={yt_id}" if yt_id else raw_url
    is_audio = "audio" in (payload.quality or "").lower() or (payload.format_id and "audio" in str(payload.format_id).lower())

    start_time = time.time()
    try:
        result = download_media_with_ytdlp(target_url, payload.quality or "1080p", payload.format_id)
        elapsed = round(time.time() - start_time, 2)
        base_name = os.path.basename(result["file_path"])
        safe_title = re.sub(r'[\\/*?:"<>|]', "", payload.title or result.get("title") or "video").strip() or "video"
        filename = f"{safe_title[:60]}.{result['ext']}"

        return {
            "success": True,
            "title": result.get("title") or safe_title,
            "filename": filename,
            "size": result["size"],
            "duration": elapsed,
            "from_cache": result.get("from_cache", False),
            "download_url": f"/api/get-cached-file?file={base_name}&title={urllib.parse.quote(safe_title)}",
            "message": f"Ready in {elapsed}s at full broadband speed!"
        }
    except Exception as e:
        logger.warning(f"yt-dlp prepare download failed: {str(e)}. Attempting Cobalt fallback...")
        cobalt_url = fetch_cobalt_stream(target_url, is_audio=is_audio)
        if cobalt_url:
            elapsed = round(time.time() - start_time, 2)
            safe_title = re.sub(r'[\\/*?:"<>|]', "", payload.title or "video").strip() or "video"
            ext = "mp3" if is_audio else "mp4"
            return {
                "success": True,
                "title": safe_title,
                "filename": f"{safe_title[:60]}.{ext}",
                "size": 0,
                "duration": elapsed,
                "from_cache": False,
                "download_url": cobalt_url,
                "message": f"Ready via High-Speed Cloud Gateway in {elapsed}s!"
            }

        logger.error(f"Prepare download error: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail=f"Download preparation failed: {str(e)}"
        )

@app.get("/api/get-cached-file")
def get_cached_file(file: str, title: str = "video"):
    """Serves the prepared cached file directly to the browser at Gigabit transfer speed (>100 MB/s)."""
    clean_file = os.path.basename(file)
    fpath = os.path.join(CACHE_DIR, clean_file)
    if not os.path.exists(fpath):
        raise HTTPException(status_code=404, detail="File expired or not found. Please click download again.")

    ext = os.path.splitext(clean_file)[1].lstrip('.')
    safe_name = re.sub(r'[\\/*?:"<>|]', "", title).strip() or "video"
    filename = f"{safe_name[:60]}.{ext}"

    media_type = "video/mp4" if ext == "mp4" else ("audio/mpeg" if ext == "mp3" else "application/octet-stream")

    return FileResponse(
        path=fpath,
        filename=filename,
        media_type=media_type,
    )

@app.get("/api/download")
def download_media_stream(
    url: Optional[str] = None,
    video_id: Optional[str] = None,
    quality: Optional[str] = "1080p",
    format_id: Optional[str] = None,
    title: str = "video"
):
    """
    Direct browser download endpoint: downloads at full broadband speed with multi-threading
    and serves directly to the browser. Automatically redirects to Cobalt Gateway if YouTube bot gate is met.
    """
    target = video_id or url
    if not target:
        raise HTTPException(status_code=400, detail="Missing media parameter (url or video_id required).")

    safe_name = re.sub(r'[\\/*?:"<>|]', "", title).strip() or "video"

    yt_id = extract_youtube_id(target) if not video_id else video_id
    if yt_id or "youtube.com" in target or "youtu.be" in target or len(target) == 11:
        clean_yt_id = yt_id or extract_youtube_id(target) or target
        full_yt_url = f"https://www.youtube.com/watch?v={clean_yt_id}"
        is_audio = "audio" in (quality or "").lower() or (format_id and "audio" in str(format_id).lower())

        try:
            result = download_media_with_ytdlp(clean_yt_id, quality=quality or "1080p", format_id=format_id)
            media_type = "video/mp4" if result['ext'] == "mp4" else ("audio/mpeg" if result['ext'] == "mp3" else "application/octet-stream")
            return FileResponse(
                path=result["file_path"],
                filename=f"{safe_name[:60]}.{result['ext']}",
                media_type=media_type
            )
        except Exception as e:
            err_str = str(e)
            logger.warning(f"Full-speed yt-dlp download failed: {err_str}. Trying Cobalt Gateway fallback...")

            # Fallback 1: Cobalt Direct Stream Gateway (307 redirect directly to high-speed stream!)
            cobalt_stream_url = fetch_cobalt_stream(full_yt_url, is_audio=is_audio)
            if cobalt_stream_url:
                logger.info(f"Cobalt fallback succeeded! Redirecting browser: {cobalt_stream_url}")
                return RedirectResponse(url=cobalt_stream_url, status_code=307)

            # Fallback 2: Direct URL stream if passed
            if url and "googlevideo.com" in url:
                stream_url = url
            else:
                raise HTTPException(
                    status_code=400,
                    detail=f"Cloud download blocked by YouTube for this datacenter IP: {err_str}"
                )

    # Fallback for raw direct streams
    stream_url = url
    try:
        req = urllib.request.Request(
            stream_url,
            headers={
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
                'Accept': '*/*',
                'Range': 'bytes=0-',
                'Connection': 'keep-alive',
            }
        )
        remote_stream = urllib.request.urlopen(req, timeout=30)

        def iter_content():
            try:
                while True:
                    data = remote_stream.read(1024 * 1024)
                    if not data:
                        break
                    yield data
            finally:
                remote_stream.close()

        filename = f"{safe_name[:60]}.mp4"
        headers = {
            'Content-Disposition': f'attachment; filename="{filename}"',
            'Content-Type': remote_stream.headers.get('Content-Type') or 'video/mp4',
        }
        if remote_stream.headers.get('Content-Length'):
            headers['Content-Length'] = remote_stream.headers.get('Content-Length')

        return StreamingResponse(iter_content(), headers=headers)
    except Exception as e:
        logger.error(f"Download stream error: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to stream media: {str(e)}")

@app.post("/api/fast-download")
def fast_download_to_disk(payload: FastDownloadRequest):
    """Uses yt-dlp locally to download directly to Downloads folder at full broadband speed (10-50 MB/s)."""
    raw_url = payload.url.strip()
    if not raw_url:
        raise HTTPException(status_code=400, detail="URL is required")

    yt_id = extract_youtube_id(raw_url)
    target_url = f"https://www.youtube.com/watch?v={yt_id}" if yt_id else raw_url

    downloads_dir = os.path.join(os.path.expanduser("~"), "Downloads")
    out_tmpl = os.path.join(downloads_dir, "%(title)s.%(ext)s")

    fmt_choice = "bv*[height<=1080]+ba/b" if payload.quality == "1080p" else "b"

    ydl_opts = {
        'outtmpl': out_tmpl,
        'format': fmt_choice,
        'merge_output_format': 'mp4',
        'noplaylist': True,
        'quiet': True,
        'no_warnings': True,
        'concurrent_fragment_downloads': 8,
    }

    try:
        info, filename = run_ytdlp_with_strategies(target_url, ydl_opts, download=True)
        if filename and not filename.endswith('.mp4'):
            filename = os.path.splitext(filename)[0] + '.mp4'
        base_name = os.path.basename(filename or "video.mp4")

        return {
            "success": True,
            "title": (info or {}).get("title"),
            "filename": base_name,
            "saved_to": filename,
            "downloads_folder": downloads_dir,
            "message": f"Downloaded {base_name} at full broadband speed directly to your Downloads folder!"
        }
    except Exception as e:
        logger.error(f"Fast download error: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Fast download failed: {str(e)}")

@app.post("/api/extract", response_model=ExtractResponse)
def extract_media_url(payload: ExtractRequest):
    url = payload.url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL cannot be empty.")

    yt_id = extract_youtube_id(url)
    target_url = f"https://www.youtube.com/watch?v={yt_id}" if yt_id else url

    logger.info(f"Extracting direct media links for URL: {target_url}")

    cookie_file = find_cookie_file()
    if cookie_file:
        logger.info(f"Using cookies file: {cookie_file}")

    ydl_opts = {
        'skip_download': True,
        'quiet': True,
        'no_warnings': True,
        'extract_flat': False,
        'noplaylist': True,
        'format': 'bestvideo*+bestaudio/best',
        'http_headers': {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
        }
    }

    try:
        info, _ = run_ytdlp_with_strategies(target_url, ydl_opts, download=False)
        if info:
            if 'entries' in info and info['entries']:
                info = info['entries'][0]

            title = info.get('title') or "Extracted Media"
            thumbnail = info.get('thumbnail')
            duration = info.get('duration')
            extractor_key = info.get('extractor_key') or info.get('extractor')

            raw_formats = info.get('formats') or []
            
            combined_formats = []
            video_only_formats = []
            audio_only_formats = []

            best_progressive_video_url = None
            best_progressive_height = -1
            best_audio_url = None
            max_abr = -1

            safe_video_id = yt_id or "video"

            for f in raw_formats:
                f_url = f.get('url')
                if not f_url or not f_url.startswith('http'):
                    continue

                ext = f.get('ext') or ''
                fid = str(f.get('format_id') or '')
                protocol = (f.get('protocol') or '').lower()

                # Filter out storyboards, mhtml, and HLS manifest playlists
                if ext == 'mhtml' or fid.startswith('sb') or 'storyboard' in fid.lower():
                    continue
                if 'm3u8' in protocol or 'manifest.googlevideo.com' in f_url:
                    continue

                vcodec = f.get('vcodec') or 'none'
                acodec = f.get('acodec') or 'none'
                has_video = vcodec != 'none'
                has_audio = acodec != 'none'
                height = f.get('height') or 0
                abr = f.get('abr') or f.get('tbr') or 0

                # Quality Name Label Helper
                if height >= 2160:
                    quality_label = f"4K Ultra HD ({height}p)"
                    q_slug = "4k"
                elif height >= 1440:
                    quality_label = f"2K Quad HD ({height}p)"
                    q_slug = "1440p"
                elif height >= 1080:
                    quality_label = f"1080p Full HD"
                    q_slug = "1080p"
                elif height >= 720:
                    quality_label = f"720p HD"
                    q_slug = "720p"
                elif height >= 480:
                    quality_label = f"480p Standard"
                    q_slug = "480p"
                elif height >= 360:
                    quality_label = f"360p Medium"
                    q_slug = "360p"
                elif height >= 240:
                    quality_label = f"240p Low"
                    q_slug = "240p"
                elif height >= 144:
                    quality_label = f"144p Data Saver"
                    q_slug = "144p"
                else:
                    quality_label = f"{height}p"
                    q_slug = f"{height}p"

                dl_endpoint = f"/api/download?video_id={safe_video_id}&quality={q_slug}&format_id={fid}&title={urllib.parse.quote(title)}"

                # 1. Complete Video + Song combined (Progressive MP4)
                if has_video and has_audio:
                    note = f"{quality_label} (Video + Song)"
                    res = f"{height}p MP4"
                    fmt_obj = FormatInfo(
                        format_id=fid,
                        format_note=note,
                        ext=ext if ext in ['mp4', 'webm'] else 'mp4',
                        resolution=res,
                        url=f_url,
                        download_url=dl_endpoint,
                        filesize_approx=f.get('filesize') or f.get('filesize_approx'),
                        has_video=True,
                        has_audio=True
                    )
                    combined_formats.append((height, fmt_obj))
                    if height > best_progressive_height:
                        best_progressive_height = height
                        best_progressive_video_url = f_url

                # 2. Audio only (Songs)
                elif not has_video and has_audio:
                    note = f"Audio Song ({int(abr)} kbps)" if abr else "High Quality Audio"
                    audio_dl_endpoint = f"/api/download?video_id={safe_video_id}&quality=audio&title={urllib.parse.quote(title)}"
                    fmt_obj = FormatInfo(
                        format_id=fid,
                        format_note=note,
                        ext=ext if ext in ['m4a', 'mp3', 'webm'] else 'm4a',
                        resolution=f"{int(abr)}kbps" if abr else "Audio",
                        url=f_url,
                        download_url=audio_dl_endpoint,
                        filesize_approx=f.get('filesize') or f.get('filesize_approx'),
                        has_video=False,
                        has_audio=True
                    )
                    audio_only_formats.append((abr, fmt_obj))
                    if abr > max_abr or not best_audio_url:
                        max_abr = abr
                        best_audio_url = f_url

                # 3. High Definition Video Streams (1080p, 1440p, 4K, 480p, etc.)
                elif has_video and not has_audio:
                    if height >= 144:
                        note = f"{quality_label} (High-Def Video)"
                        fmt_obj = FormatInfo(
                            format_id=fid,
                            format_note=note,
                            ext=ext if ext in ['mp4', 'webm'] else 'mp4',
                            resolution=f"{height}p Video",
                            url=f_url,
                            download_url=dl_endpoint,
                            filesize_approx=f.get('filesize') or f.get('filesize_approx'),
                            has_video=True,
                            has_audio=True
                        )
                        video_only_formats.append((height, fmt_obj))

            unique_video_formats = {}
            for height, fmt in combined_formats:
                if height not in unique_video_formats:
                    unique_video_formats[height] = fmt

            for height, fmt in video_only_formats:
                if height not in unique_video_formats:
                    unique_video_formats[height] = fmt

            sorted_video = [
                unique_video_formats[h]
                for h in sorted(unique_video_formats.keys(), reverse=True)
            ]

            audio_only_formats.sort(key=lambda x: x[0], reverse=True)
            sorted_audio = [item[1] for item in audio_only_formats[:2]]

            sorted_formats = sorted_video + sorted_audio

            chosen_video_url = best_progressive_video_url or (sorted_formats[0].url if sorted_formats else None)

            if not chosen_video_url:
                raise HTTPException(
                    status_code=400,
                    detail="No direct streamable URL could be extracted for this video."
                )

            main_dl_url = f"/api/download?video_id={safe_video_id}&quality=1080p&title={urllib.parse.quote(title)}"
            main_audio_url = f"/api/download?video_id={safe_video_id}&quality=audio&title={urllib.parse.quote(title)}"

            return ExtractResponse(
                success=True,
                title=title,
                thumbnail=thumbnail,
                video_url=chosen_video_url,
                download_url=main_dl_url,
                audio_url=main_audio_url if best_audio_url else None,
                duration=duration,
                platform=extractor_key,
                videoId=safe_video_id,
                formats=sorted_formats
            )

        raise HTTPException(status_code=404, detail="Could not extract metadata for this URL.")

    except yt_dlp.utils.DownloadError as e:
        err_msg = str(e)
        logger.error(f"yt-dlp DownloadError: {err_msg}")

        yt_id = extract_youtube_id(url)
        if yt_id:
            logger.info(f"YouTube URL detected ({yt_id}). Attempting InnerTube, Piped & Invidious fallbacks...")
            innertube_res = fallback_youtube_innertube(yt_id)
            if innertube_res:
                logger.info("InnerTube fallback succeeded!")
                return innertube_res

            piped_res = fallback_youtube_piped(yt_id)
            if piped_res:
                logger.info("Piped fallback succeeded!")
                return piped_res

            invidious_res = fallback_youtube_invidious(yt_id)
            if invidious_res:
                logger.info("Invidious fallback succeeded!")
                return invidious_res

            cobalt_url = fetch_cobalt_stream(target_url)
            if cobalt_url:
                logger.info("Cobalt fallback stream extracted successfully!")
                return ExtractResponse(
                    success=True,
                    title="YouTube Video",
                    thumbnail=f"https://i.ytimg.com/vi/{yt_id}/hqdefault.jpg",
                    video_url=cobalt_url,
                    download_url=f"/api/download?video_id={yt_id}&quality=1080p&title=YouTube%20Video",
                    audio_url=None,
                    duration=None,
                    platform="YouTube (Cobalt Gateway)",
                    videoId=yt_id,
                    formats=[
                        FormatInfo(
                            format_id="cobalt_1080",
                            format_note="1080p Full HD (Video + Song)",
                            ext="mp4",
                            resolution="1080p",
                            url=cobalt_url,
                            download_url=f"/api/download?video_id={yt_id}&quality=1080p&title=YouTube%20Video",
                            has_video=True,
                            has_audio=True
                        )
                    ]
                )

        raise HTTPException(status_code=400, detail=f"Failed to extract URL: {err_msg}")

    except Exception as e:
        logger.error(f"Unexpected extraction error: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Internal extraction error: {str(e)}")

ALLOWED_GEMINI_MODELS = {"gemini-2.0-flash", "gemini-2.5-flash"}

@app.post("/api/gemini")
def generate_gemini_content(payload: GeminiRequest):
    """Proxy Gemini API calls securely using server-side GEMINI_API_KEY."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return JSONResponse(
            status_code=500,
            content={"error": "Gemini API key is not configured on the backend. Set GEMINI_API_KEY in Render environment variables."}
        )

    prompt = (payload.prompt or "").strip()
    if not prompt:
        return JSONResponse(status_code=400, content={"error": "A non-empty prompt string is required."})
    if len(prompt) > 10000:
        return JSONResponse(status_code=400, content={"error": "Prompt is too long. Maximum 10,000 characters."})

    selected_model = payload.model if payload.model in ALLOWED_GEMINI_MODELS else "gemini-2.0-flash"
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{selected_model}:generateContent"
    req_body = json.dumps({"contents": [{"parts": [{"text": prompt}]}]}).encode("utf-8")

    req = urllib.request.Request(
        endpoint,
        data=req_body,
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        candidates = data.get("candidates") or []
        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
        text = "".join(part.get("text", "") for part in parts if isinstance(part, dict))
        return {"result": text}
    except urllib.error.HTTPError as e:
        err_detail = f"HTTP {e.code}"
        try:
            err_json = json.loads(e.read().decode("utf-8"))
            err_detail = err_json.get("error", {}).get("message") or err_detail
        except Exception:
            pass
        logger.error(f"Gemini upstream HTTP error: {e.code}")
        return JSONResponse(status_code=500, content={"error": f"AI request failed: {err_detail}"})
    except Exception as e:
        logger.error("Gemini proxy request error occurred")
        return JSONResponse(status_code=500, content={"error": f"AI request failed: {str(e)}"})

if __name__ == "__main__":
    import uvicorn
    port_str = os.environ.get("SERVER_PORT") or os.environ.get("PORT") or "8000"
    port = int(port_str)
    print(f"Binding ToolJinie Extractor to 0.0.0.0:{port}")
    uvicorn.run(app, host="0.0.0.0", port=port)
