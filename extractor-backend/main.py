from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, FileResponse, RedirectResponse, JSONResponse
from pydantic import BaseModel
from typing import Any, Dict, Optional, List, Tuple
import yt_dlp
import logging
import os
import re
import gc
import json
import time
import uuid
import socket
import threading
import subprocess
import concurrent.futures
import tempfile
import urllib.request
import urllib.error
import urllib.parse

from admin_security import (
    enforce_rate_limit,
    get_authenticated_admin,
    get_cookie_name,
    get_feature_flags_config,
    is_admin_configured,
    is_admin_username_configured,
    is_https_request,
    is_tool_enabled,
    create_admin_session_token,
    revoke_session_jti,
    update_feature_flags_config,
    verify_admin_csrf,
    verify_admin_password,
    verify_admin_username,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("extractor-backend")

app = FastAPI(
    title="ToolJinie Media Extractor API",
    description="Full-Speed Direct Media Extraction and Downloader engine using yt-dlp with auto-fallbacks.",
    version="2.14.0"
)

# Strict CORS origin allowlist supporting credentialed admin cookies
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://tooljinie.de5.net",
        "https://shuvankar11.github.io",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_origin_regex=r"^http://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-CSRF-Token"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if request.url.path.startswith("/api/admin"):
        response.headers["Cache-Control"] = "no-store"
    return response

# Local Temporary Cache for Ultra-Fast Multi-Threaded Downloads
CACHE_DIR = os.path.join(tempfile.gettempdir(), "tooljinie_media_cache")
os.makedirs(CACHE_DIR, exist_ok=True)
_MEDIA_MUX_CACHE = {}


def ensure_pot_server_running() -> None:
    """Starts the local bgutil PO-Token provider if present and not yet listening on :4416."""
    script_path = "/opt/bgutil/build/main.js"
    if not os.path.exists(script_path):
        return
    try:
        with socket.create_connection(("127.0.0.1", 4416), timeout=0.3):
            return
    except OSError:
        pass
    try:
        log_file = open("/tmp/bgutil.log", "ab")
        subprocess.Popen(
            ["node", "--max-old-space-size=96", script_path, "--port", "4416"],
            cwd="/opt/bgutil",
            stdout=log_file,
            stderr=log_file,
            start_new_session=True,
        )
        logger.info("Started bgutil PO-Token HTTP provider on 127.0.0.1:4416")
    except Exception as e:
        logger.warning(f"Failed to start bgutil PO-Token provider: {e}")


@app.on_event("startup")
def on_startup():
    ensure_pot_server_running()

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
    proxy_url: Optional[str] = None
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
    audio_proxy_url: Optional[str] = None
    audio_webm_proxy_url: Optional[str] = None
    duration: Optional[int] = None
    platform: Optional[str] = None
    videoId: Optional[str] = None
    formats: List[FormatInfo] = []

class PrepareDownloadRequest(BaseModel):
    url: str
    quality: Optional[str] = "1080p"
    format_id: Optional[str] = None
    title: Optional[str] = None
    video_stream_url: Optional[str] = None
    audio_stream_url: Optional[str] = None
    v_itag: Optional[str] = None
    a_itag: Optional[str] = None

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
    PO-token / embedded / mobile InnerTube extraction, while keeping authenticated cookies as fallback.
    """
    strategies: List[dict] = [
        # 1. Embedded players (proven cookie-less bypass over WARP/PO-token on Topic & standard tracks)
        {
            'label': 'pot-embedded',
            'js_runtimes': {'node': {}},
            'extractor_args': {
                'youtube': {
                    'player_client': ['tv_embedded', 'web_embedded'],
                }
            },
        },
        # 2. Fresh cookie-less extraction with Node JS runtime + bgutil PO Token HTTP provider (auto on :4416)
        {
            'label': 'pot-mweb-tv',
            'js_runtimes': {'node': {}},
            'extractor_args': {
                'youtube': {
                    'player_client': ['mweb', 'tv', 'web'],
                }
            },
        },
        # 3. Mobile InnerTube clients (Android / iOS / VR) without cookies
        {
            'label': 'android-ios-innertube',
            'extractor_args': {
                'youtube': {
                    'player_client': ['android_vr', 'android', 'ios'],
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


_WARP_PROBE_CACHE = {"ts": 0.0, "proxy": None}


def get_configured_proxy() -> Optional[str]:
    proxy = (
        os.environ.get("YOUTUBE_PROXY")
        or os.environ.get("HTTPS_PROXY")
        or os.environ.get("HTTP_PROXY")
        or ""
    ).strip()
    return proxy or None


def is_warp_proxy_listening() -> bool:
    try:
        with socket.create_connection(("127.0.0.1", 40001), timeout=0.3):
            return True
    except OSError:
        return False


def get_warp_proxy() -> Optional[str]:
    """Returns local Cloudflare WARP HTTP proxy if wireproxy is active and passes an egress check."""
    now = time.time()
    if now - _WARP_PROBE_CACHE["ts"] < 180 and _WARP_PROBE_CACHE["ts"] > 0:
        return _WARP_PROBE_CACHE["proxy"]

    if not is_warp_proxy_listening():
        _WARP_PROBE_CACHE.update({"ts": now - 165, "proxy": None})
        return None

    proxy_url = "http://127.0.0.1:40001"
    try:
        opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({"http": proxy_url, "https": proxy_url})
        )
        req = urllib.request.Request(
            "https://www.youtube.com/generate_204",
            headers={"User-Agent": "Mozilla/5.0"},
        )
        with opener.open(req, timeout=5.0) as resp:
            if resp.status in (200, 204):
                _WARP_PROBE_CACHE.update({"ts": now, "proxy": proxy_url})
                return proxy_url
    except Exception as e:
        logger.debug(f"WARP egress probe failed: {e}")

    # Only negative-cache briefly so a slow initial handshake recovers within 15s
    _WARP_PROBE_CACHE.update({"ts": now - 165, "proxy": None})
    return None


def get_proxy_candidates() -> List[Optional[str]]:
    """Ordered unique proxy list: explicit env proxy -> healthy WARP -> direct."""
    candidates: List[Optional[str]] = []
    explicit = get_configured_proxy()
    if explicit:
        candidates.append(explicit)
    warp = get_warp_proxy()
    if warp and warp not in candidates:
        candidates.append(warp)
    candidates.append(None)
    return candidates


_YTDLP_SEMAPHORE = threading.Semaphore(1)


def _run_ytdlp_unlocked(target_url: str, base_opts: dict, download: bool = False) -> tuple:
    """Executes yt-dlp across proxy and extraction strategies until one succeeds cleanly."""
    last_error: Optional[Exception] = None
    is_youtube = bool(extract_youtube_id(target_url)) or "youtube.com" in target_url or "youtu.be" in target_url
    proxy_candidates = get_proxy_candidates()

    if not is_youtube:
        opts = dict(base_opts)
        if proxy_candidates[0]:
            opts['proxy'] = proxy_candidates[0]
        cookie_file = find_cookie_file()
        if cookie_file:
            opts['cookiefile'] = cookie_file
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(target_url, download=download)
            return info, (ydl.prepare_filename(info) if info else None)

    strategies = build_ytdlp_strategies()
    cookieless = [s for s in strategies if s['label'] != 'authenticated-cookies']
    cookie_strats = [s for s in strategies if s['label'] == 'authenticated-cookies']

    attempt_plan = [(p, s) for p in proxy_candidates for s in cookieless]
    attempt_plan.extend((p, s) for p in proxy_candidates for s in cookie_strats)

    for proxy_url, strategy in attempt_plan:
        opts = dict(base_opts)
        if proxy_url:
            opts['proxy'] = proxy_url
        for key in ('cookiefile', 'js_runtimes', 'extractor_args'):
            if key in strategy:
                opts[key] = strategy[key]
        try:
            proxy_tag = "warp" if proxy_url == "http://127.0.0.1:40001" else ("proxy" if proxy_url else "direct")
            logger.info(f"Trying yt-dlp strategy '{strategy['label']}' ({proxy_tag}) for {target_url}")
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


def run_ytdlp_with_strategies(target_url: str, base_opts: dict, download: bool = False) -> tuple:
    """Serializes heavy yt-dlp + Node JS runtime invocations to prevent 512MB container OOM."""
    with _YTDLP_SEMAPHORE:
        try:
            return _run_ytdlp_unlocked(target_url, base_opts, download=download)
        finally:
            gc.collect()

def _probe_innertube_player(video_id: str, ua: str, ctx: dict, opener) -> Optional[dict]:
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
    with opener.open(req, timeout=8) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    if (data.get("playabilityStatus") or {}).get("status") != "OK":
        return None
    return data


def _build_innertube_response(video_id: str, cname: str, data: dict) -> Optional[ExtractResponse]:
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

    if not formats:
        return None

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


def fallback_youtube_innertube(video_id: str) -> Optional[ExtractResponse]:
    """Direct InnerTube fallback using embedded, Android, and iOS player endpoints."""
    clients = [
        (
            "TV_EMBEDDED",
            "Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version",
            {
                "client": {
                    "clientName": "TVHTML5_SIMPLY_EMBEDDED_PLAYER",
                    "clientVersion": "2.0",
                    "hl": "en",
                    "gl": "US",
                },
                "thirdParty": {
                    "embedUrl": "https://www.youtube.com/",
                },
            },
        ),
        (
            "WEB_EMBEDDED",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            {
                "client": {
                    "clientName": "WEB_EMBEDDED_PLAYER",
                    "clientVersion": "1.20250101.00.00",
                    "hl": "en",
                    "gl": "US",
                },
                "thirdParty": {
                    "embedUrl": "https://www.youtube.com/",
                },
            },
        ),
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

    for proxy_url in get_proxy_candidates():
        opener = (
            urllib.request.build_opener(urllib.request.ProxyHandler({"http": proxy_url, "https": proxy_url}))
            if proxy_url
            else urllib.request.build_opener()
        )
        for cname, ua, ctx in clients:
            try:
                data = _probe_innertube_player(video_id, ua, ctx, opener)
                if not data:
                    continue
                result = _build_innertube_response(video_id, cname, data)
                if result:
                    return result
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
        'concurrent_fragment_downloads': 3,
        'buffersize': 256 * 1024,
        'http_chunk_size': 2097152,
        'socket_timeout': 12,
        'retries': 3,
    }

    if is_audio:
        ydl_opts['postprocessors'] = [{
            'key': 'FFmpegExtractAudio',
            'preferredcodec': 'mp3',
            'preferredquality': '192',
        }]

    try:
        info, prep_file = run_ytdlp_with_strategies(target_url, ydl_opts, download=True)
    except Exception as ytdlp_err:
        if yt_id:
            logger.warning(f"yt-dlp download failed for {yt_id}, falling back to Invidious/FFmpeg: {ytdlp_err}")
            inv_res = download_via_invidious(yt_id, quality, out_base, is_audio)
            if inv_res:
                return inv_res
        raise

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

_INVIDIOUS_INSTANCES_CACHE = {"ts": 0.0, "urls": []}
_INVIDIOUS_VIDEO_CACHE = {}


def get_invidious_instances() -> List[str]:
    """Returns prioritized Invidious HTTPS instances, refreshing from api.invidious.io every 15m."""
    base_list = [
        "https://yt.chocolatemoo53.com",
        "https://inv.nadeko.net",
        "https://invidious.nerdvpn.de",
        "https://invidious.tiekoetter.com",
    ]
    now = time.time()
    if now - _INVIDIOUS_INSTANCES_CACHE["ts"] < 900 and _INVIDIOUS_INSTANCES_CACHE["urls"]:
        merged = list(dict.fromkeys(base_list + _INVIDIOUS_INSTANCES_CACHE["urls"]))
        return merged

    discovered: List[str] = []
    try:
        req = urllib.request.Request(
            "https://api.invidious.io/instances.json",
            headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=4) as resp:
            if resp.status == 200:
                entries = json.loads(resp.read().decode("utf-8"))
                for item in entries:
                    if isinstance(item, list) and len(item) >= 2 and isinstance(item[1], dict):
                        meta = item[1]
                        uri = meta.get("uri")
                        if uri and meta.get("type") == "https":
                            discovered.append(uri.rstrip("/"))
                _INVIDIOUS_INSTANCES_CACHE["ts"] = now
                _INVIDIOUS_INSTANCES_CACHE["urls"] = discovered[:8]
    except Exception as e:
        logger.warning(f"Could not refresh api.invidious.io instances: {e}")

    return list(dict.fromkeys(base_list + _INVIDIOUS_INSTANCES_CACHE["urls"]))


def parse_invidious_height(item: dict) -> int:
    ql = str(item.get("qualityLabel") or item.get("resolution") or "")
    m = re.search(r"(\d{3,4})p", ql)
    if m:
        return int(m.group(1))
    res = str(item.get("resolution") or "")
    m2 = re.search(r"x(\d{3,4})", res)
    return int(m2.group(1)) if m2 else 0


def _probe_single_invidious(instance: str, video_id: str) -> Optional[dict]:
    api_url = f"{instance}/api/v1/videos/{video_id}"
    attempts = 3 if "chocolatemoo53.com" in instance else 1
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
        "Accept": "application/json",
    }
    for proxy_url in get_proxy_candidates():
        opener = (
            urllib.request.build_opener(urllib.request.ProxyHandler({"http": proxy_url, "https": proxy_url}))
            if proxy_url
            else urllib.request.build_opener()
        )
        for attempt in range(attempts):
            try:
                req = urllib.request.Request(api_url, headers=headers)
                with opener.open(req, timeout=12) as resp:
                    if resp.status == 200:
                        data = json.loads(resp.read().decode("utf-8"))
                        if (data.get("formatStreams") or data.get("adaptiveFormats")) and not data.get("error"):
                            return data
            except Exception:
                break
            if attempt + 1 < attempts:
                time.sleep(0.3)
    return None


def fetch_invidious_raw(video_id: str) -> Optional[dict]:
    """Fetches and caches raw video metadata + stream URLs concurrently from working Invidious instances."""
    cached = _INVIDIOUS_VIDEO_CACHE.get(video_id)
    if cached and (time.time() - cached["ts"] < 600):
        return cached["data"]

    instances = get_invidious_instances()[:6]
    if not instances:
        return None

    ex = concurrent.futures.ThreadPoolExecutor(max_workers=len(instances))
    future_map = {ex.submit(_probe_single_invidious, inst, video_id): inst for inst in instances}
    try:
        for future in concurrent.futures.as_completed(future_map, timeout=16):
            inst = future_map[future]
            try:
                data = future.result()
                if data:
                    _INVIDIOUS_VIDEO_CACHE[video_id] = {"ts": time.time(), "data": data}
                    logger.info(f"Invidious instance succeeded: {inst}")
                    return data
            except Exception as e:
                logger.warning(f"Invidious instance {inst} failed: {e}")
    except concurrent.futures.TimeoutError:
        logger.warning("Timed out waiting for Invidious instances.")
    finally:
        ex.shutdown(wait=False, cancel_futures=True)
    return None


_PREPARE_JOBS: Dict[str, Dict[str, Any]] = {}
_PREPARE_JOBS_LOCK = threading.Lock()


def _update_job(job_id: Optional[str], **fields: Any) -> None:
    if not job_id:
        return
    with _PREPARE_JOBS_LOCK:
        job = _PREPARE_JOBS.get(job_id)
        if job:
            job.update(fields)


def _build_urllib_opener(proxy_url: Optional[str] = None):
    if proxy_url:
        return urllib.request.build_opener(
            urllib.request.ProxyHandler({"http": proxy_url, "https": proxy_url})
        )
    return urllib.request.build_opener()


def _download_single_stream(
    url: str,
    dest_path: str,
    progress_cb=None,
    proxy_url: Optional[str] = None,
) -> None:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            "Accept": "*/*",
            "Accept-Language": "en-US,en;q=0.9",
        },
    )
    opener = _build_urllib_opener(proxy_url)
    with opener.open(req, timeout=60) as resp, open(dest_path, "wb") as out_f:
        total = int(resp.headers.get("Content-Length") or 0)
        done = 0
        while True:
            chunk = resp.read(256 * 1024)
            if not chunk:
                break
            out_f.write(chunk)
            done += len(chunk)
            if progress_cb:
                progress_cb(done, total)


def _download_range_part(
    url: str,
    start: int,
    end: int,
    part_path: str,
    on_bytes=None,
    proxy_url: Optional[str] = None,
) -> None:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            "Accept": "*/*",
            "Range": f"bytes={start}-{end}",
        },
    )
    opener = _build_urllib_opener(proxy_url)
    with opener.open(req, timeout=22) as resp, open(part_path, "wb") as out_f:
        if resp.status not in (200, 206):
            raise RuntimeError(f"Unexpected range HTTP {resp.status}")
        expected_len = end - start + 1
        written = 0
        while True:
            chunk = resp.read(128 * 1024)
            if not chunk:
                break
            out_f.write(chunk)
            written += len(chunk)
            if on_bytes:
                on_bytes(len(chunk))
        if resp.status == 206 and written < expected_len:
            raise RuntimeError(f"Truncated range part ({written}/{expected_len})")


def _probe_mirror_range(
    url: str,
    timeout_sec: float = 4.5,
    proxy_url: Optional[str] = None,
    errors_out: Optional[List[str]] = None,
) -> Tuple[Optional[str], int, bool, float]:
    t0 = time.time()
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
                "Range": "bytes=0-0",
            },
        )
        opener = _build_urllib_opener(proxy_url)
        with opener.open(req, timeout=timeout_sec) as resp:
            if resp.status not in (200, 206):
                if errors_out is not None:
                    errors_out.append(f"HTTP {resp.status}")
                return (None, 0, False, 999.0)
            cr = resp.headers.get("Content-Range") or ""
            m = re.search(r"/(\d+)$", cr)
            if m:
                return (url, int(m.group(1)), True, time.time() - t0)
            cl = int(resp.headers.get("Content-Length") or 0)
            ar = "bytes" in (resp.headers.get("Accept-Ranges") or "").lower()
            return (url, cl, ar, time.time() - t0)
    except Exception as exc:
        if errors_out is not None:
            host = urllib.parse.urlparse(url).hostname or "mirror"
            errors_out.append(f"{host}:{type(exc).__name__}:{str(exc)[:60]}")
        return (None, 0, False, 999.0)


def _rank_healthy_mirrors(
    candidate_urls: List[str],
    proxy_url: Optional[str] = None,
    errors_out: Optional[List[str]] = None,
) -> Tuple[List[str], int, bool]:
    unique_urls = list(dict.fromkeys([u for u in candidate_urls if u]))
    if not unique_urls:
        return ([], 0, False)
    if len(unique_urls) == 1:
        u, sz, sr, _ = _probe_mirror_range(unique_urls[0], timeout_sec=6.0, proxy_url=proxy_url, errors_out=errors_out)
        return ([u] if u else unique_urls, sz, sr)

    results = []
    ex = concurrent.futures.ThreadPoolExecutor(max_workers=min(len(unique_urls), 4 if proxy_url else 6))
    probe_timeout = 6.5 if proxy_url else 4.5
    wait_timeout = 8.0 if proxy_url else 5.5
    futs = [ex.submit(_probe_mirror_range, u, probe_timeout, proxy_url, errors_out) for u in unique_urls]
    try:
        for f in concurrent.futures.as_completed(futs, timeout=wait_timeout):
            u, sz, sr, latency = f.result()
            if u:
                results.append((latency, u, sz, sr))
                # Stop waiting for dead/slow mirrors once we have 3+ fast confirmed mirrors
                if len(results) >= 3 and any(r[2] > 0 for r in results):
                    break
    except concurrent.futures.TimeoutError:
        pass
    finally:
        ex.shutdown(wait=False, cancel_futures=True)

    if not results:
        return ([], 0, False)
    results.sort(key=lambda x: x[0])
    healthy_urls = [r[1] for r in results]
    # Keep only mirrors reporting matching non-zero total size when available
    best_size = next((r[2] for r in results if r[2] > 0), 0)
    best_range = any(r[3] for r in results)
    if best_size > 0:
        matching = [r[1] for r in results if r[2] in (0, best_size)]
        if matching:
            healthy_urls = matching
    return (healthy_urls, best_size, best_range)


def _download_via_proxy(
    candidates: List[str],
    fallback_url: str,
    dest_path: str,
    progress_cb=None,
    proxy_url: Optional[str] = None,
) -> None:
    probe_errors: List[str] = []
    healthy_mirrors, total_size, supports_range = _rank_healthy_mirrors(
        candidates,
        proxy_url=proxy_url,
        errors_out=probe_errors,
    )
    if not healthy_mirrors:
        raise RuntimeError(
            f"No healthy mirrors via {'proxy' if proxy_url else 'direct'} ({'; '.join(probe_errors[:2]) or 'probe failed'})"
        )
    primary_url = healthy_mirrors[0] if healthy_mirrors else fallback_url

    if total_size >= 2_500_000 and supports_range:
        # Use ~4 MB chunks (4..24 chunks) so fast mirrors pull more work and slow mirrors never stall the tail
        chunk_target = 4 * 1024 * 1024
        num_parts = max(4, min(24, (total_size + chunk_target - 1) // chunk_target))
        part_size = (total_size + num_parts - 1) // num_parts
        ranges = [
            (i * part_size, min(total_size - 1, (i + 1) * part_size - 1))
            for i in range(num_parts)
            if i * part_size <= total_size - 1
        ]
        part_paths = [f"{dest_path}.part{i}" for i in range(len(ranges))]
        max_w = 4 if proxy_url else 6
        worker_count = min(max(len(healthy_mirrors), 2), max_w, len(ranges))

        started_at = time.time()
        done_lock = threading.Lock()
        done_counter = [0]

        def report_delta(delta: int) -> None:
            if not progress_cb:
                return
            with done_lock:
                done_counter[0] = min(total_size, done_counter[0] + delta)
                elapsed = max(0.1, time.time() - started_at)
                progress_cb(done_counter[0], total_size, done_counter[0] / elapsed)

        if progress_cb:
            progress_cb(0, total_size, 0.0)

        import queue
        work_q: "queue.Queue[Tuple[int, int, int, str]]" = queue.Queue()
        for idx, ((s, e), p) in enumerate(zip(ranges, part_paths)):
            work_q.put((idx, s, e, p))

        fatal_err: List[Exception] = []
        stop_event = threading.Event()

        def worker(worker_idx: int) -> None:
            while not stop_event.is_set():
                try:
                    idx, s, e, p = work_q.get_nowait()
                except queue.Empty:
                    return
                last_exc: Optional[Exception] = None
                succeeded = False
                for attempt in range(3):
                    mirror = healthy_mirrors[(worker_idx + idx + attempt) % len(healthy_mirrors)]
                    part_written = [0]

                    def on_chunk(n: int) -> None:
                        part_written[0] += n
                        report_delta(n)

                    try:
                        _download_range_part(mirror, s, e, p, on_bytes=on_chunk, proxy_url=proxy_url)
                        succeeded = True
                        break
                    except Exception as exc:
                        last_exc = exc
                        # Roll back partial bytes reported from failed attempt so progress stays accurate
                        if part_written[0] > 0:
                            with done_lock:
                                done_counter[0] = max(0, done_counter[0] - part_written[0])
                        continue
                if not succeeded:
                    fatal_err.append(last_exc or RuntimeError(f"Chunk {idx} failed"))
                    stop_event.set()
                    return

        try:
            with concurrent.futures.ThreadPoolExecutor(max_workers=worker_count) as ex:
                futs = [ex.submit(worker, wi) for wi in range(worker_count)]
                for f in futs:
                    f.result()
            if fatal_err:
                raise fatal_err[0]
            with open(dest_path, "wb") as out_f:
                for p in part_paths:
                    with open(p, "rb") as pf:
                        while True:
                            buf = pf.read(256 * 1024)
                            if not buf:
                                break
                            out_f.write(buf)
            return
        except Exception as range_err:
            logger.debug(f"Dynamic multi-mirror fetch fallback to single stream: {range_err}")
        finally:
            for p in part_paths:
                if os.path.exists(p):
                    try:
                        os.remove(p)
                    except Exception:
                        pass

    _download_single_stream(
        primary_url,
        dest_path,
        progress_cb=lambda d, t: progress_cb(d, t, 0.0) if progress_cb else None,
        proxy_url=proxy_url,
    )


def download_stream_to_file(
    url: str,
    dest_path: str,
    progress_cb=None,
    companion_urls: Optional[List[str]] = None,
) -> None:
    """Downloads a media stream using a dynamic work-queue across all healthy mirrors (WARP-first for companions)."""
    candidates = companion_urls if companion_urls else [url]
    is_companion = bool(companion_urls) or any("chocolatemoo53.com" in (u or "") for u in candidates)
    proxy_list: List[Optional[str]] = get_proxy_candidates() if is_companion else [None]

    last_exc: Optional[Exception] = None
    for proxy_url in proxy_list:
        route_label = "proxy" if proxy_url else "direct"
        try:
            _download_via_proxy(candidates, url, dest_path, progress_cb=progress_cb, proxy_url=proxy_url)
            return
        except Exception as exc:
            last_exc = exc
            logger.info(f"Stream download route '{route_label}' failed: {exc}")
            continue
    raise last_exc or RuntimeError("All mirror download routes failed.")


def download_via_invidious(video_id: str, quality: str, out_base: str, is_audio: bool) -> Optional[dict]:
    """Downloads adaptive streams via Invidious and merges/transcodes locally with FFmpeg."""
    data = fetch_invidious_raw(video_id)
    if not data:
        return None

    title = data.get("title") or "YouTube Video"
    adap = [a for a in (data.get("adaptiveFormats") or []) if a.get("url")]
    prog = [p for p in (data.get("formatStreams") or []) if p.get("url")]

    audio_candidates = [a for a in adap if "audio/" in (a.get("type") or "").lower()]
    audio_candidates.sort(
        key=lambda a: (
            1 if "audio/mp4" in (a.get("type") or "").lower() else 0,
            int(a.get("bitrate") or 0),
        ),
        reverse=True,
    )

    tmp_video = f"{out_base}_v.tmp"
    tmp_audio = f"{out_base}_a.tmp"
    try:
        if is_audio:
            if not audio_candidates:
                return None
            _download_with_invidious_proxy_fallback(audio_candidates[0]["url"], tmp_audio, video_id)
            final_mp3 = f"{out_base}.mp3"
            subprocess.run(
                ["ffmpeg", "-y", "-i", tmp_audio, "-vn", "-c:a", "libmp3lame", "-b:a", "192k", final_mp3],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
            )
            return {
                "file_path": final_mp3,
                "title": title,
                "ext": "mp3",
                "size": os.path.getsize(final_mp3),
                "from_cache": False,
            }

        target_match = re.search(r"(\d{3,4})", quality or "")
        target_h = 2160 if "4k" in (quality or "").lower() else (int(target_match.group(1)) if target_match else 1080)

        video_candidates = [v for v in adap if "video/" in (v.get("type") or "").lower()]
        eligible = [v for v in video_candidates if 0 < parse_invidious_height(v) <= target_h]
        pool = eligible or video_candidates
        pool.sort(
            key=lambda v: (
                parse_invidious_height(v),
                1 if "video/mp4" in (v.get("type") or "").lower() else 0,
                int(v.get("bitrate") or 0),
            ),
            reverse=True,
        )

        final_mp4 = f"{out_base}.mp4"
        if pool and audio_candidates:
            chosen_v = pool[0]
            chosen_a = audio_candidates[0]
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
                fv = ex.submit(_download_with_invidious_proxy_fallback, chosen_v["url"], tmp_video, video_id)
                fa = ex.submit(_download_with_invidious_proxy_fallback, chosen_a["url"], tmp_audio, video_id)
                fv.result()
                fa.result()

            is_mp4_v = "video/mp4" in (chosen_v.get("type") or "").lower()
            vcodec_args = ["-c:v", "copy"] if is_mp4_v else ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20"]
            subprocess.run(
                ["ffmpeg", "-y", "-i", tmp_video, "-i", tmp_audio, *vcodec_args, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", final_mp4],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
            )
            return {
                "file_path": final_mp4,
                "title": title,
                "ext": "mp4",
                "size": os.path.getsize(final_mp4),
                "from_cache": False,
            }

        if prog:
            download_stream_to_file(prog[0]["url"], final_mp4)
            return {
                "file_path": final_mp4,
                "title": title,
                "ext": "mp4",
                "size": os.path.getsize(final_mp4),
                "from_cache": False,
            }
    except Exception as e:
        logger.warning(f"Invidious download/mux failed for {video_id}: {e}")
    finally:
        for p in (tmp_video, tmp_audio):
            if os.path.exists(p):
                try:
                    os.remove(p)
                except Exception:
                    pass
    return None


def _extract_issuer_host(stream_url: Optional[str]) -> Optional[str]:
    if not stream_url:
        return None
    try:
        parsed = urllib.parse.urlparse(stream_url)
        qs = urllib.parse.parse_qs(parsed.query)
        issuer = (qs.get("issuer") or [None])[0]
        if issuer and re.fullmatch(r"yt-comp\d+\.chocolatemoo53\.com", issuer.lower()):
            return issuer.lower()
        host = (parsed.hostname or "").lower()
        if re.fullmatch(r"yt-comp\d+\.chocolatemoo53\.com", host):
            return host
    except Exception:
        pass
    return None


def _build_invidious_companion_proxy(video_id: str, itag: Optional[str], stream_url: Optional[str] = None) -> Optional[str]:
    clean_itag = str(itag or "").strip()
    if not re.fullmatch(r"\d{1,4}", clean_itag):
        return None
    issuer = _extract_issuer_host(stream_url) or "yt-comp4.chocolatemoo53.com"
    return f"https://{issuer}/companion/latest_version?id={video_id}&itag={clean_itag}&local=true"


def fallback_youtube_invidious(video_id: str) -> Optional[ExtractResponse]:
    """Fallback resolver using live Invidious instances (supports both progressive & adaptive HD)."""
    data = fetch_invidious_raw(video_id)
    if not data:
        return None

    title = data.get("title") or "YouTube Video"
    thumbnails = data.get("videoThumbnails") or []
    thumb = thumbnails[-1].get("url") if thumbnails else f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg"
    duration = data.get("lengthSeconds")

    by_height = {}
    for f in data.get("formatStreams") or []:
        f_url = f.get("url")
        if not f_url:
            continue
        h = parse_invidious_height(f) or 360
        quality = f.get("qualityLabel") or f"{h}p"
        by_height[h] = FormatInfo(
            format_id=str(f.get("itag") or "prog"),
            format_note=f"{quality} (Video + Song)",
            ext=f.get("container") or "mp4",
            resolution=f"{h}p MP4",
            url=f_url,
            proxy_url=_build_invidious_companion_proxy(video_id, f.get("itag"), f_url),
            download_url=f"/api/download?video_id={video_id}&quality={h}p&title={urllib.parse.quote(title)}",
            has_video=True,
            has_audio=True,
        )

    for a in data.get("adaptiveFormats") or []:
        f_url = a.get("url")
        mime = (a.get("type") or "").lower()
        if not f_url or "video/" not in mime:
            continue
        h = parse_invidious_height(a)
        if h < 240:
            continue
        is_mp4 = "video/mp4" in mime
        if h not in by_height or (is_mp4 and by_height[h].ext != "mp4"):
            by_height[h] = FormatInfo(
                format_id=str(a.get("itag") or ""),
                format_note=f"{h}p {'Full HD ' if h >= 1080 else ''}(Video + Audio MP4)",
                ext="mp4" if is_mp4 else "webm",
                resolution=f"{h}p",
                url=f_url,
                proxy_url=_build_invidious_companion_proxy(video_id, a.get("itag"), f_url),
                download_url=f"/api/download?video_id={video_id}&quality={h}p&title={urllib.parse.quote(title)}",
                has_video=True,
                has_audio=True,
            )

    formats: List[FormatInfo] = [by_height[h] for h in sorted(by_height.keys(), reverse=True)]

    audio_streams = [
        a for a in (data.get("adaptiveFormats") or [])
        if a.get("url") and "audio/" in (a.get("type") or "").lower()
    ]
    audio_streams.sort(
        key=lambda a: (1 if "audio/mp4" in (a.get("type") or "").lower() else 0, int(a.get("bitrate") or 0)),
        reverse=True,
    )
    best_audio = audio_streams[0] if audio_streams else None
    best_webm_audio = next((a for a in audio_streams if "audio/webm" in (a.get("type") or "").lower()), None)
    audio_proxy = _build_invidious_companion_proxy(video_id, best_audio.get("itag"), best_audio.get("url")) if best_audio else None
    audio_webm_proxy = _build_invidious_companion_proxy(video_id, best_webm_audio.get("itag"), best_webm_audio.get("url")) if best_webm_audio else None
    if best_audio:
        formats.append(
            FormatInfo(
                format_id="audio",
                format_note="MP3 Audio (High Quality)",
                ext="mp3",
                resolution="Audio",
                url=best_audio["url"],
                proxy_url=audio_proxy,
                download_url=f"/api/download?video_id={video_id}&quality=audio&title={urllib.parse.quote(title)}",
                has_video=False,
                has_audio=True,
            )
        )

    if not formats:
        return None

    return ExtractResponse(
        success=True,
        title=title,
        thumbnail=thumb,
        video_url=formats[0].url,
        download_url=f"/api/download?video_id={video_id}&quality=1080p&title={urllib.parse.quote(title)}",
        audio_url=best_audio["url"] if best_audio else None,
        audio_proxy_url=audio_proxy,
        audio_webm_proxy_url=audio_webm_proxy,
        duration=duration,
        platform="YouTube (Invidious Gateway)",
        videoId=video_id,
        formats=formats[:10],
    )

def is_allowed_googlevideo_url(raw_url: Optional[str]) -> bool:
    if not raw_url or not isinstance(raw_url, str):
        return False
    try:
        parsed = urllib.parse.urlparse(raw_url.strip())
        host = (parsed.hostname or "").lower()
        return parsed.scheme == "https" and (
            host == "googlevideo.com"
            or host.endswith(".googlevideo.com")
            or bool(re.fullmatch(r"yt-comp\d+\.chocolatemoo53\.com", host))
        )
    except Exception:
        return False


def _extract_itag(stream_url: Optional[str]) -> Optional[str]:
    if not stream_url:
        return None
    try:
        qs = urllib.parse.parse_qs(urllib.parse.urlparse(stream_url).query)
        itag = (qs.get("itag") or [None])[0]
        if itag and re.fullmatch(r"\d{1,4}", str(itag)):
            return str(itag)
    except Exception:
        pass
    return None


def _download_with_invidious_proxy_fallback(
    stream_url: str,
    dest_path: str,
    video_id: str,
    progress_cb=None,
) -> None:
    issuer = _extract_issuer_host(stream_url)
    itag = _extract_itag(stream_url)
    is_companion_url = "chocolatemoo53.com/companion/" in (stream_url or "")

    # Skip guaranteed 403 direct googlevideo hop when stream URL carries an issuer companion lock
    if not issuer and not is_companion_url:
        try:
            download_stream_to_file(stream_url, dest_path, progress_cb=progress_cb)
            return
        except Exception as first_err:
            logger.info(f"Direct googlevideo fetch failed ({first_err}); falling back to companion mirrors")

    if itag and re.fullmatch(r"[\w-]{11}", video_id):
        hosts = [
            *([issuer] if issuer else []),
            "yt-comp4.chocolatemoo53.com",
            "yt-comp2.chocolatemoo53.com",
            "yt-comp6.chocolatemoo53.com",
            "yt-comp1.chocolatemoo53.com",
            "yt-comp3.chocolatemoo53.com",
            "yt-comp5.chocolatemoo53.com",
        ]
        proxy_candidates = [
            f"https://{h}/companion/latest_version?id={video_id}&itag={itag}&local=true"
            for h in list(dict.fromkeys(hosts))
        ]
        download_stream_to_file(
            proxy_candidates[0],
            dest_path,
            progress_cb=progress_cb,
            companion_urls=proxy_candidates,
        )
        return

    download_stream_to_file(stream_url, dest_path, progress_cb=progress_cb)


def mux_direct_streams(
    media_id: str,
    safe_tag: str,
    title: str,
    video_stream_url: Optional[str],
    audio_stream_url: Optional[str],
    is_audio: bool,
    v_itag: Optional[str] = None,
    a_itag: Optional[str] = None,
    job_id: Optional[str] = None,
    error_out: Optional[Dict[str, str]] = None,
) -> Optional[dict]:
    """Downloads pre-extracted googlevideo/companion streams and muxes cleanly via FFmpeg."""
    out_base = os.path.join(CACHE_DIR, f"{media_id}_{safe_tag}")
    tmp_video = f"{out_base}_dv.tmp"
    tmp_audio = f"{out_base}_da.tmp"
    if (
        not is_allowed_googlevideo_url(video_stream_url)
        and re.fullmatch(r"[\w-]{11}", media_id)
        and v_itag
        and re.fullmatch(r"\d{1,4}", str(v_itag).strip())
    ):
        video_stream_url = f"https://yt-comp4.chocolatemoo53.com/companion/latest_version?id={media_id}&itag={str(v_itag).strip()}&local=true"
    if (
        not is_allowed_googlevideo_url(audio_stream_url)
        and re.fullmatch(r"[\w-]{11}", media_id)
        and a_itag
        and re.fullmatch(r"\d{1,4}", str(a_itag).strip())
    ):
        audio_stream_url = f"https://yt-comp4.chocolatemoo53.com/companion/latest_version?id={media_id}&itag={str(a_itag).strip()}&local=true"
    try:
        if is_audio:
            if not is_allowed_googlevideo_url(audio_stream_url):
                return None
            final_mp3 = f"{out_base}.mp3"
            if os.path.exists(final_mp3) and os.path.getsize(final_mp3) > 50000:
                _update_job(job_id, percent=100, stage="ready", detail="Cached audio ready!")
                return {"file_path": final_mp3, "title": title, "ext": "mp3", "size": os.path.getsize(final_mp3), "from_cache": True}

            def on_aud(done: int, total: int, speed_bps: float = 0.0) -> None:
                pct = min(80, max(10, int((done / total) * 80))) if total > 0 else 40
                _update_job(job_id, percent=pct, stage="downloading", downloaded_bytes=done, total_bytes=total, speed_bps=round(speed_bps), detail="Fetching audio stream...")

            _download_with_invidious_proxy_fallback(audio_stream_url, tmp_audio, media_id, progress_cb=on_aud)
            _update_job(job_id, percent=88, stage="merging", detail="Converting MP3...")
            subprocess.run(
                ["ffmpeg", "-y", "-i", tmp_audio, "-vn", "-c:a", "libmp3lame", "-b:a", "192k", final_mp3],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
            )
            return {"file_path": final_mp3, "title": title, "ext": "mp3", "size": os.path.getsize(final_mp3), "from_cache": False}

        if not is_allowed_googlevideo_url(video_stream_url):
            return None
        final_mp4 = f"{out_base}.mp4"
        if os.path.exists(final_mp4) and os.path.getsize(final_mp4) > 50000:
            _update_job(job_id, percent=100, stage="ready", detail="Cached MP4 ready!")
            return {"file_path": final_mp4, "title": title, "ext": "mp4", "size": os.path.getsize(final_mp4), "from_cache": True}

        if is_allowed_googlevideo_url(audio_stream_url) and audio_stream_url != video_stream_url:
            combo_lock = threading.Lock()
            combo = {"v_done": 0, "v_total": 0, "a_done": 0, "a_total": 0, "v_spd": 0.0, "a_spd": 0.0}

            def emit_combo() -> None:
                done = combo["v_done"] + combo["a_done"]
                total = combo["v_total"] + combo["a_total"]
                spd = combo["v_spd"] + combo["a_spd"]
                if combo["v_total"] > 0 and combo["a_total"] > 0:
                    pct = min(88, max(8, int((done / total) * 85)))
                elif total > 0:
                    pct = min(82, max(8, int((done / total) * 76)))
                else:
                    pct = 25
                _update_job(
                    job_id,
                    percent=pct,
                    stage="downloading",
                    downloaded_bytes=done,
                    total_bytes=total,
                    speed_bps=round(spd),
                    detail="Downloading HD video + audio...",
                )

            def on_vid(done: int, total: int, speed_bps: float = 0.0) -> None:
                with combo_lock:
                    combo["v_done"] = done
                    if total > 0:
                        combo["v_total"] = total
                    combo["v_spd"] = speed_bps
                    emit_combo()

            def on_aud_combo(done: int, total: int, speed_bps: float = 0.0) -> None:
                with combo_lock:
                    combo["a_done"] = done
                    if total > 0:
                        combo["a_total"] = total
                    combo["a_spd"] = speed_bps
                    emit_combo()

            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
                fv = ex.submit(_download_with_invidious_proxy_fallback, video_stream_url, tmp_video, media_id, on_vid)
                fa = ex.submit(_download_with_invidious_proxy_fallback, audio_stream_url, tmp_audio, media_id, on_aud_combo)
                fv.result()
                fa.result()
            _update_job(job_id, percent=92, stage="merging", detail="Merging Video + Audio (+faststart MP4)...")
            subprocess.run(
                ["ffmpeg", "-y", "-i", tmp_video, "-i", tmp_audio, "-c:v", "copy", "-c:a", "copy", "-movflags", "+faststart", final_mp4],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
            )
        else:
            def on_prog(done: int, total: int, speed_bps: float = 0.0) -> None:
                pct = min(90, max(10, int((done / total) * 90))) if total > 0 else 45
                _update_job(job_id, percent=pct, stage="downloading", downloaded_bytes=done, total_bytes=total, speed_bps=round(speed_bps), detail="Downloading MP4 stream...")
            _download_with_invidious_proxy_fallback(video_stream_url, final_mp4, media_id, progress_cb=on_prog)

        return {"file_path": final_mp4, "title": title, "ext": "mp4", "size": os.path.getsize(final_mp4), "from_cache": False}
    except Exception as e:
        logger.warning(f"Direct stream muxing failed for {media_id}: {e}")
        if error_out is not None:
            error_out["reason"] = f"{type(e).__name__}: {str(e)[:180]}"
        return None
    finally:
        for p in (tmp_video, tmp_audio):
            if os.path.exists(p):
                try:
                    os.remove(p)
                except Exception:
                    pass


def is_pot_server_listening() -> bool:
    try:
        with socket.create_connection(("127.0.0.1", 4416), timeout=0.4):
            return True
    except OSError:
        return False


@app.get("/")
def read_root():
    cookie_file = find_cookie_file()
    raw_cookie_env = os.environ.get("YOUTUBE_COOKIES") or os.environ.get("COOKIE_CONTENT") or ""
    has_empty_header = bool(raw_cookie_env and not cookie_file)
    bgutil_log = None
    if os.path.exists("/tmp/bgutil.log"):
        try:
            with open("/tmp/bgutil.log", "r", encoding="utf-8", errors="ignore") as f:
                bgutil_log = f.read()[-300:].strip()
        except Exception:
            pass
    return {
        "status": "online",
        "service": "ToolJinie Extractor API",
        "engine": "yt-dlp",
        "version": "2.22.0",
        "cookies_detected": bool(cookie_file),
        "proxy_configured": bool(get_configured_proxy()),
        "warp_proxy_listening": is_warp_proxy_listening(),
        "warp_tunnel_healthy": bool(get_warp_proxy()),
        "pot_provider_active": is_pot_server_listening(),
        "pot_script_present": os.path.exists("/opt/bgutil/build/main.js"),
        "pot_log_tail": bgutil_log,
        "gemini_configured": bool(os.environ.get("GEMINI_API_KEY", "").strip()),
        "cookie_warning": "YOUTUBE_COOKIES contains only comment header lines. Please export cookies while viewing youtube.com." if has_empty_header else None,
        "mode": "Full-Speed Multi-Threaded Extraction with WARP, PO-Token, Direct Mux & Invidious Strategies"
    }

def _execute_prepare_payload(payload: PrepareDownloadRequest, job_id: Optional[str] = None) -> dict:
    raw_url = payload.url.strip()
    if not raw_url:
        raise HTTPException(status_code=400, detail="URL is required.")

    yt_id = extract_youtube_id(raw_url)
    if yt_id and not is_tool_enabled("yt-video-downloader", "social"):
        raise HTTPException(status_code=403, detail="This downloader is currently paused by administrator.")
    if "instagram.com" in raw_url.lower() and not is_tool_enabled("insta-reel-downloader", "social"):
        raise HTTPException(status_code=403, detail="This downloader is currently paused by administrator.")
    target_url = f"https://www.youtube.com/watch?v={yt_id}" if yt_id else raw_url
    is_audio = "audio" in (payload.quality or "").lower() or (payload.format_id and "audio" in str(payload.format_id).lower())

    start_time = time.time()
    try:
        result = None
        mux_err: Dict[str, str] = {}
        if payload.video_stream_url or payload.audio_stream_url or payload.v_itag or payload.a_itag:
            media_id = yt_id or re.sub(r'[^a-zA-Z0-9]', '', raw_url)[:20]
            q_slug = re.sub(r'[^a-zA-Z0-9]', '', (payload.quality or "1080p").lower())[:12] or "best"
            result = mux_direct_streams(
                media_id=media_id,
                safe_tag=q_slug,
                title=payload.title or "YouTube Video",
                video_stream_url=payload.video_stream_url,
                audio_stream_url=payload.audio_stream_url,
                is_audio=is_audio,
                v_itag=payload.v_itag,
                a_itag=payload.a_itag,
                job_id=job_id,
                error_out=mux_err,
            )

        if not result:
            if payload.video_stream_url or payload.audio_stream_url or payload.v_itag or payload.a_itag:
                reason = mux_err.get("reason")
                detail = (
                    f"High-speed mirror merge could not complete ({reason}); switching to direct browser mode."
                    if reason
                    else "High-speed mirror merge could not complete right now; switching to direct browser mode."
                )
                raise HTTPException(
                    status_code=502,
                    detail=detail,
                )
            _update_job(job_id, percent=25, stage="downloading", detail="Fetching video via backup extractor...")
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
    except HTTPException:
        raise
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


@app.post("/api/prepare-start")
def prepare_download_start(payload: PrepareDownloadRequest, request: Request):
    """Starts background fast-merge job and returns job_id for instant live MB/% progress updates."""
    enforce_rate_limit(request, "prepare", 40, 60)
    raw_url = (payload.url or "").strip()
    if not raw_url:
        raise HTTPException(status_code=400, detail="URL is required.")

    yt_id = extract_youtube_id(raw_url)
    if yt_id and not is_tool_enabled("yt-video-downloader", "social"):
        raise HTTPException(status_code=403, detail="This downloader is currently paused by administrator.")
    if "instagram.com" in raw_url.lower() and not is_tool_enabled("insta-reel-downloader", "social"):
        raise HTTPException(status_code=403, detail="This downloader is currently paused by administrator.")

    job_id = uuid.uuid4().hex
    now = time.time()
    with _PREPARE_JOBS_LOCK:
        stale = [k for k, v in _PREPARE_JOBS.items() if now - float(v.get("ts", 0)) > 1800]
        for k in stale:
            _PREPARE_JOBS.pop(k, None)
        _PREPARE_JOBS[job_id] = {
            "ts": now,
            "job_id": job_id,
            "stage": "downloading",
            "percent": 5,
            "downloaded_bytes": 0,
            "total_bytes": 0,
            "detail": "Connecting to media mirrors...",
            "result": None,
            "error": None,
        }

    def runner():
        try:
            res = _execute_prepare_payload(payload, job_id=job_id)
            _update_job(
                job_id,
                stage="ready",
                percent=100,
                detail="Ready! Starting Chrome download...",
                result=res,
            )
        except HTTPException as he:
            _update_job(job_id, stage="error", detail=str(he.detail), error=str(he.detail))
        except Exception as exc:
            _update_job(job_id, stage="error", detail=str(exc), error=str(exc))

    threading.Thread(target=runner, daemon=True).start()
    return {"job_id": job_id}


@app.get("/api/prepare-status/{job_id}")
def get_prepare_status(job_id: str, request: Request):
    enforce_rate_limit(request, "prepare-status", 240, 60)
    if not re.fullmatch(r"[a-f0-9]{32}", (job_id or "").strip()):
        raise HTTPException(status_code=400, detail="Invalid job_id.")
    with _PREPARE_JOBS_LOCK:
        job = _PREPARE_JOBS.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job expired or not found.")
        return dict(job)


@app.post("/api/prepare-download")
def prepare_download(payload: PrepareDownloadRequest, request: Request):
    """Prepares merged MP4/MP3 and returns cached download URL with exact Content-Length."""
    enforce_rate_limit(request, "prepare", 40, 60)
    return _execute_prepare_payload(payload)

@app.api_route("/api/get-cached-file", methods=["GET", "HEAD"])
def get_cached_file(file: str, title: str = "video"):
    """Serves the prepared cached file with exact Content-Length & Accept-Ranges resume support."""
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


@app.get("/api/stream-mux")
def stream_mux_direct(
    request: Request,
    video_id: str,
    v_itag: Optional[str] = None,
    a_itag: str = "140",
    mode: str = "mp4",
    title: str = "video",
    host: Optional[str] = None,
):
    """
    Streams live FFmpeg-muxed HD Video + Audio (or MP3 Audio) directly to Chrome's
    native Downloads bar as bytes arrive — eliminating full-file webpage buffering.
    """
    enforce_rate_limit(request, "stream-mux", 40, 60)
    if not is_tool_enabled("yt-video-downloader", "social"):
        raise HTTPException(status_code=403, detail="YouTube Downloader is currently paused by administrator.")
    clean_vid = (video_id or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{11}", clean_vid):
        raise HTTPException(status_code=400, detail="Invalid YouTube video_id.")

    clean_mode = mode.lower().strip()
    if clean_mode not in ("mp4", "webm", "mkv", "mp3"):
        raise HTTPException(status_code=400, detail="Unsupported output mode.")

    if not re.fullmatch(r"\d{1,4}", (a_itag or "").strip()):
        raise HTTPException(status_code=400, detail="Invalid audio itag.")
    clean_a_itag = a_itag.strip()

    clean_v_itag = None
    if clean_mode != "mp3":
        if not v_itag or not re.fullmatch(r"\d{1,4}", v_itag.strip()):
            raise HTTPException(status_code=400, detail="Invalid video itag.")
        clean_v_itag = v_itag.strip()

    clean_host = (host or "").strip().lower()
    preferred_host = (
        [clean_host]
        if re.fullmatch(r"yt-comp\d+\.chocolatemoo53\.com", clean_host)
        else []
    )
    ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
    hosts = list(
        dict.fromkeys([
            *preferred_host,
            "yt-comp4.chocolatemoo53.com",
            "yt-comp2.chocolatemoo53.com",
            "yt-comp6.chocolatemoo53.com",
            "yt-comp1.chocolatemoo53.com",
            "yt-comp3.chocolatemoo53.com",
            "yt-comp5.chocolatemoo53.com",
        ])
    )

    proc = None
    first_chunk = b""
    last_stderr = ""

    proxy_list = get_proxy_candidates()
    # Avoid guaranteed AWS 403 fallback noise when a healthy WARP/configured proxy is present
    active_proxies = [p for p in proxy_list if p] or [None]
    for proxy_url in active_proxies:
        proxy_args = ["-http_proxy", proxy_url] if proxy_url else []
        for comp_host in hosts:
            a_url = f"https://{comp_host}/companion/latest_version?id={clean_vid}&itag={clean_a_itag}&local=true"
            if clean_mode == "mp3":
                cmd = [
                    "ffmpeg", "-loglevel", "error",
                    *proxy_args, "-user_agent", ua, "-i", a_url,
                    "-vn", "-c:a", "libmp3lame", "-b:a", "192k", "-f", "mp3", "pipe:1",
                ]
            else:
                v_url = f"https://{comp_host}/companion/latest_version?id={clean_vid}&itag={clean_v_itag}&local=true"
                fmt_flags = (
                    ["-f", "mp4", "-movflags", "frag_keyframe+empty_moov+default_base_moof"]
                    if clean_mode == "mp4"
                    else (["-f", "webm"] if clean_mode == "webm" else ["-f", "matroska"])
                )
                cmd = [
                    "ffmpeg", "-loglevel", "error",
                    *proxy_args, "-user_agent", ua, "-i", v_url,
                    *proxy_args, "-user_agent", ua, "-i", a_url,
                    "-c:v", "copy", "-c:a", "copy",
                    *fmt_flags, "pipe:1",
                ]

            candidate_proc = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
            chunk = candidate_proc.stdout.read(32768) if candidate_proc.stdout else b""
            if chunk:
                proc = candidate_proc
                first_chunk = chunk
                break

            try:
                candidate_proc.kill()
                _, err_b = candidate_proc.communicate(timeout=2)
                if err_b:
                    last_stderr = err_b.decode("utf-8", errors="ignore").strip()[-180:]
            except Exception:
                pass
        if proc and first_chunk:
            break

    if not proc or not first_chunk:
        detail = (
            f"Unable to stream-mux from companion gateways ({last_stderr})."
            if last_stderr
            else "Unable to stream-mux from companion gateways."
        )
        raise HTTPException(status_code=502, detail=detail)

    safe_title = re.sub(r'[\\/*?:"<>|]', "", title or "video").strip()[:60] or "video"
    ascii_title = re.sub(r"[^\x20-\x7E]", "_", safe_title).strip() or "video"
    filename_ascii = f"{ascii_title}.{clean_mode}"
    filename_utf8 = urllib.parse.quote(f"{safe_title}.{clean_mode}")

    media_types = {
        "mp4": "video/mp4",
        "webm": "video/webm",
        "mkv": "video/x-matroska",
        "mp3": "audio/mpeg",
    }

    def iter_ffmpeg_stdout():
        try:
            yield first_chunk
            while True:
                data = proc.stdout.read(65536)
                if not data:
                    break
                yield data
        finally:
            try:
                if proc.poll() is None:
                    proc.kill()
                proc.wait(timeout=2)
            except Exception:
                pass

    return StreamingResponse(
        iter_ffmpeg_stdout(),
        media_type=media_types[clean_mode],
        headers={
            "Content-Disposition": f'attachment; filename="{filename_ascii}"; filename*=UTF-8\'\'{filename_utf8}',
            "Cache-Control": "no-store",
        },
    )


@app.get("/api/media-stream/{token}")
def stream_cached_media_mux(token: str):
    """
    Streams non-YouTube extracted media (such as Instagram Reels with separate
    DASH video + audio) directly to Chrome with audio merged cleanly into MP4.
    """
    if not re.fullmatch(r"[a-f0-9]{32}", (token or "").strip()):
        raise HTTPException(status_code=400, detail="Invalid stream token.")

    now = time.time()
    expired = [k for k, v in list(_MEDIA_MUX_CACHE.items()) if now - v.get("ts", 0) > 3600]
    for k in expired:
        _MEDIA_MUX_CACHE.pop(k, None)

    entry = _MEDIA_MUX_CACHE.get(token)
    if not entry:
        raise HTTPException(status_code=404, detail="Stream link expired. Please extract the link again.")

    title = entry.get("title") or "instagram_reel"
    safe_title = re.sub(r'[\\/*?:"<>|]', "", title).strip()[:60] or "instagram_reel"
    ascii_title = re.sub(r"[^\x20-\x7E]", "_", safe_title).strip() or "instagram_reel"
    filename_ascii = f"{ascii_title}.mp4"
    filename_utf8 = urllib.parse.quote(f"{safe_title}.mp4")
    cd_header = f'attachment; filename="{filename_ascii}"; filename*=UTF-8\'\'{filename_utf8}'

    ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"

    progressive_url = entry.get("progressive_url")
    if progressive_url and not (entry.get("video_url") and entry.get("audio_url")):
        try:
            req = urllib.request.Request(progressive_url, headers={"User-Agent": ua, "Accept": "*/*"})
            remote = urllib.request.urlopen(req, timeout=30)

            def iter_prog():
                try:
                    while True:
                        chunk = remote.read(128 * 1024)
                        if not chunk:
                            break
                        yield chunk
                finally:
                    remote.close()

            resp_headers = {"Content-Disposition": cd_header, "Cache-Control": "no-store"}
            if remote.headers.get("Content-Length"):
                resp_headers["Content-Length"] = remote.headers.get("Content-Length")
            return StreamingResponse(iter_prog(), media_type="video/mp4", headers=resp_headers)
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Failed to stream reel: {exc}")

    video_url = entry.get("video_url")
    audio_url = entry.get("audio_url")
    if not video_url:
        raise HTTPException(status_code=404, detail="Missing video stream.")

    cached_ig = os.path.join(CACHE_DIR, f"ig_{token}.mp4")
    if os.path.exists(cached_ig) and os.path.getsize(cached_ig) > 20000:
        return FileResponse(path=cached_ig, filename=f"{safe_title}.mp4", media_type="video/mp4")

    tmp_v = os.path.join(CACHE_DIR, f"ig_{token}_v.tmp")
    tmp_a = os.path.join(CACHE_DIR, f"ig_{token}_a.tmp")
    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
            fv = ex.submit(download_stream_to_file, video_url, tmp_v)
            fa = ex.submit(download_stream_to_file, audio_url, tmp_a) if audio_url else None
            fv.result()
            if fa:
                fa.result()

        codec_attempts = (
            ["-c:v", "copy", "-c:a", "copy"],
            ["-c:v", "copy", "-c:a", "aac", "-b:a", "192k"],
        )
        mux_ok = False
        for codec_args in codec_attempts:
            cmd = [
                "ffmpeg", "-y", "-loglevel", "error",
                "-i", tmp_v,
                *(["-i", tmp_a] if audio_url else []),
                *codec_args,
                "-movflags", "+faststart",
                cached_ig,
            ]
            try:
                subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
                if os.path.exists(cached_ig) and os.path.getsize(cached_ig) > 10000:
                    mux_ok = True
                    break
            except Exception:
                continue

        if not mux_ok:
            raise HTTPException(status_code=502, detail="Could not mux Instagram Reel video + audio.")

        return FileResponse(path=cached_ig, filename=f"{safe_title}.mp4", media_type="video/mp4")
    finally:
        for p in (tmp_v, tmp_a):
            if os.path.exists(p):
                try:
                    os.remove(p)
                except Exception:
                    pass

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
def extract_media_url(payload: ExtractRequest, request: Request):
    enforce_rate_limit(request, "extract", 40, 60)
    url = payload.url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL cannot be empty.")

    yt_id = extract_youtube_id(url)
    if yt_id and not is_tool_enabled("yt-video-downloader", "social"):
        raise HTTPException(status_code=403, detail="YouTube Downloader is temporarily paused by administrator.")
    if "instagram.com" in url.lower() and not is_tool_enabled("insta-reel-downloader", "social"):
        raise HTTPException(status_code=403, detail="Instagram Reel Downloader is temporarily paused by administrator.")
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
        'socket_timeout': 8,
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
            best_video_only_url = None
            best_video_only_height = -1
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
                            has_audio=False
                        )
                        video_only_formats.append((height, fmt_obj))
                        if height > best_video_only_height or not best_video_only_url:
                            best_video_only_height = height
                            best_video_only_url = f_url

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

            if yt_id:
                main_dl_url = f"/api/download?video_id={safe_video_id}&quality=1080p&title={urllib.parse.quote(title)}"
                main_audio_url = f"/api/download?video_id={safe_video_id}&quality=audio&title={urllib.parse.quote(title)}"
            else:
                token = uuid.uuid4().hex
                if best_video_only_url and best_audio_url and (not best_progressive_video_url or best_video_only_height > best_progressive_height):
                    _MEDIA_MUX_CACHE[token] = {
                        "video_url": best_video_only_url,
                        "audio_url": best_audio_url,
                        "title": title,
                        "ts": time.time(),
                    }
                    main_dl_url = f"/api/media-stream/{token}"
                elif best_progressive_video_url:
                    _MEDIA_MUX_CACHE[token] = {
                        "progressive_url": best_progressive_video_url,
                        "title": title,
                        "ts": time.time(),
                    }
                    main_dl_url = f"/api/media-stream/{token}"
                else:
                    main_dl_url = chosen_video_url
                main_audio_url = best_audio_url

            return ExtractResponse(
                success=True,
                title=title,
                thumbnail=thumbnail,
                video_url=chosen_video_url,
                download_url=main_dl_url,
                audio_url=main_audio_url,
                duration=duration,
                platform=extractor_key,
                videoId=safe_video_id,
                formats=sorted_formats
            )

        raise HTTPException(status_code=404, detail="Could not extract metadata for this URL.")

    except HTTPException:
        raise
    except Exception as e:
        err_msg = str(e)
        logger.error(f"Extraction error: {err_msg}")

        yt_id = extract_youtube_id(url)
        if yt_id:
            logger.info(f"YouTube URL detected ({yt_id}). Attempting Invidious, InnerTube & Piped fallbacks...")
            invidious_res = fallback_youtube_invidious(yt_id)
            if invidious_res:
                logger.info("Invidious fallback succeeded!")
                return invidious_res

            innertube_res = fallback_youtube_innertube(yt_id)
            if innertube_res:
                logger.info("InnerTube fallback succeeded!")
                return innertube_res

            piped_res = fallback_youtube_piped(yt_id)
            if piped_res:
                logger.info("Piped fallback succeeded!")
                return piped_res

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

        status = 400 if isinstance(e, yt_dlp.utils.DownloadError) else 500
        raise HTTPException(status_code=status, detail=f"Failed to extract URL: {err_msg}")

GEMINI_MODEL_CANDIDATES = [
    "gemini-3-flash-preview",
    "gemini-3.1-flash-lite",
    "gemini-3.8-flash",
    "gemini-flash-latest",
]


@app.post("/api/gemini")
def generate_gemini_content(payload: GeminiRequest, request: Request):
    """Proxy Gemini API calls securely using server-side GEMINI_API_KEY with model fallback."""
    enforce_rate_limit(request, "gemini", 40, 60)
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

    models_to_try = list(GEMINI_MODEL_CANDIDATES)
    if payload.model in GEMINI_MODEL_CANDIDATES:
        models_to_try.remove(payload.model)
        models_to_try.insert(0, payload.model)

    req_body = json.dumps({"contents": [{"parts": [{"text": prompt}]}]}).encode("utf-8")
    last_err = "AI request failed"

    for selected_model in models_to_try:
        endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{selected_model}:generateContent"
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
            last_err = f"AI request failed: {err_detail}"
            logger.warning(f"Gemini model {selected_model} failed ({e.code}); trying fallback if retryable")
            if e.code in (404, 429, 500, 503):
                continue
            return JSONResponse(status_code=500, content={"error": last_err})
        except Exception as e:
            last_err = f"AI request failed: {str(e)}"
            logger.error("Gemini proxy request error occurred")
            continue

    return JSONResponse(status_code=500, content={"error": last_err})


class AdminLoginRequest(BaseModel):
    username: Optional[str] = None
    password: str


class AdminConfigRequest(BaseModel):
    config: Dict[str, Any]


@app.get("/api/config")
def get_public_feature_flags(request: Request):
    enforce_rate_limit(request, "public-config", 120, 60)
    return {"config": get_feature_flags_config()}


@app.get("/api/admin/status")
def get_admin_status(request: Request):
    enforce_rate_limit(request, "admin-status", 40, 60)
    github_sync = bool(os.environ.get("GITHUB_TOKEN", "").strip())
    token = request.cookies.get("__Host-tj_admin") or request.cookies.get("tj_admin")
    from admin_security import verify_admin_session_token
    payload = verify_admin_session_token(token)
    if not payload:
        return {
            "authenticated": False,
            "admin_configured": is_admin_configured(),
            "username_required": is_admin_username_configured(),
            "github_sync_configured": github_sync,
        }
    return {
        "authenticated": True,
        "admin_configured": True,
        "username_required": is_admin_username_configured(),
        "github_sync_configured": github_sync,
        "csrf_token": payload.get("csrf"),
        "config": get_feature_flags_config(),
    }


@app.post("/api/admin/login")
def admin_login(payload: AdminLoginRequest, request: Request):
    enforce_rate_limit(request, "admin-login", 5, 300)
    if not is_admin_configured():
        raise HTTPException(
            status_code=503,
            detail="Administrator sign-in is not yet configured.",
        )

    username_ok = verify_admin_username(payload.username)
    password_ok = verify_admin_password(payload.password)
    if not (username_ok and password_ok):
        raise HTTPException(status_code=401, detail="Invalid credentials.")

    token, csrf_token = create_admin_session_token(ttl_seconds=7200)
    https_mode = is_https_request(request)
    cookie_name = get_cookie_name(request)

    resp = JSONResponse(
        content={
            "authenticated": True,
            "csrf_token": csrf_token,
            "github_sync_configured": bool(os.environ.get("GITHUB_TOKEN", "").strip()),
            "config": get_feature_flags_config(),
        }
    )
    resp.set_cookie(
        key=cookie_name,
        value=token,
        max_age=7200,
        httponly=True,
        secure=https_mode,
        samesite="none" if https_mode else "lax",
        path="/",
    )
    return resp


@app.post("/api/admin/config")
def admin_update_config(payload: AdminConfigRequest, request: Request):
    enforce_rate_limit(request, "admin-config", 30, 60)
    session_payload = get_authenticated_admin(request)
    verify_admin_csrf(request, session_payload)

    clean_cfg, synced, sync_note = update_feature_flags_config(payload.config)
    return {
        "success": True,
        "config": clean_cfg,
        "github_synced": synced,
        "sync_note": sync_note,
    }


@app.post("/api/admin/logout")
def admin_logout(request: Request):
    enforce_rate_limit(request, "admin-logout", 30, 60)
    session_payload = get_authenticated_admin(request)
    verify_admin_csrf(request, session_payload)
    revoke_session_jti(session_payload)

    resp = JSONResponse(content={"authenticated": False})
    https_mode = is_https_request(request)
    for cname in ("__Host-tj_admin", "tj_admin"):
        resp.delete_cookie(
            key=cname,
            path="/",
            secure=https_mode,
            samesite="none" if https_mode else "lax",
        )
    return resp


if __name__ == "__main__":
    import uvicorn
    port_str = os.environ.get("SERVER_PORT") or os.environ.get("PORT") or "8000"
    port = int(port_str)
    print(f"Binding ToolJinie Extractor to 0.0.0.0:{port}")
    uvicorn.run(app, host="0.0.0.0", port=port)
