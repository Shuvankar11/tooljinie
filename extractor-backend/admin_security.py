import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import tempfile
import threading
import time
import urllib.error
import urllib.request
from typing import Any, Dict, Optional, Set, Tuple

from fastapi import HTTPException, Request

logger = logging.getLogger("extractor-backend.admin")

ALLOWED_TOOL_IDS: Set[str] = {
    "age-calculator",
    "date-calculator",
    "emi-calculator",
    "gst-calculator",
    "tax-calculator",
    "investment-calculator",
    "calendar-maker",
    "certificate-maker",
    "banner-maker",
    "text-to-handwriting",
    "image-compressor",
    "merge-pdf",
    "split-pdf",
    "pdf-converter",
    "prompt-generator",
    "writing-assistant",
    "code-assistant",
    "yt-video-downloader",
    "yt-thumbnail-downloader",
    "insta-reel-downloader",
    "insta-caption-generator",
}

ALLOWED_CATEGORY_IDS: Set[str] = {"financial", "design", "media", "ai", "social"}
DOWNLOADER_TOOL_IDS: Tuple[str, ...] = (
    "yt-video-downloader",
    "yt-thumbnail-downloader",
    "insta-reel-downloader",
)

FLAGS_FILE_PATH = os.path.join(tempfile.gettempdir(), "tooljinie_feature_flags.json")
SECRET_FILE_PATH = os.path.join(tempfile.gettempdir(), "tj_admin_secret.key")
PUBLIC_FLAGS_URL = "https://tooljinie.de5.net/feature-flags.json"
DEFAULT_GITHUB_REPO = "Shuvankar11/tooljinie"

_LOCK = threading.Lock()
_RATE_BUCKETS: Dict[str, list] = {}
_REVOKED_JTIS: Dict[str, float] = {}
_EPHEMERAL_KEY: Optional[bytes] = None
_FLAGS_CACHE: Optional[Dict[str, Any]] = None

_BOOT_SALT = secrets.token_bytes(16)
_EXPECTED_HASH: Optional[bytes] = None


def _hash_with_boot_salt(password: str) -> bytes:
    return hashlib.scrypt(password.encode("utf-8"), salt=_BOOT_SALT, n=16384, r=8, p=1)


def _init_admin_password_digest() -> None:
    global _EXPECTED_HASH
    raw_pw = os.environ.get("ADMIN_PASSWORD", "")
    if raw_pw:
        _EXPECTED_HASH = _hash_with_boot_salt(raw_pw)


_init_admin_password_digest()


def is_admin_configured() -> bool:
    return bool(os.environ.get("ADMIN_PASSWORD", "") or os.environ.get("ADMIN_PASSWORD_HASH", ""))


def is_admin_username_configured() -> bool:
    return bool(os.environ.get("ADMIN_USERNAME", "").strip())


def verify_admin_username(candidate: Optional[str]) -> bool:
    expected = os.environ.get("ADMIN_USERNAME", "").strip()
    if not expected:
        # Backward-compatible when ADMIN_USERNAME has not been set yet
        return True
    if not candidate or len(candidate) > 128:
        return False
    return hmac.compare_digest(
        candidate.strip().lower().encode("utf-8"),
        expected.lower().encode("utf-8"),
    )


def verify_admin_password(candidate: str) -> bool:
    if not candidate or len(candidate) > 256:
        return False

    pw_hash_env = os.environ.get("ADMIN_PASSWORD_HASH", "").strip()
    if pw_hash_env.startswith("scrypt:"):
        try:
            _, salt_hex, expected_hex = pw_hash_env.split(":", 2)
            derived = hashlib.scrypt(
                candidate.encode("utf-8"),
                salt=bytes.fromhex(salt_hex),
                n=16384,
                r=8,
                p=1,
            )
            return hmac.compare_digest(derived, bytes.fromhex(expected_hex))
        except Exception:
            return False

    raw_pw = os.environ.get("ADMIN_PASSWORD", "")
    if not raw_pw:
        return False

    expected = _EXPECTED_HASH or _hash_with_boot_salt(raw_pw)
    candidate_digest = _hash_with_boot_salt(candidate)
    return hmac.compare_digest(candidate_digest, expected)


def _get_signing_key() -> bytes:
    global _EPHEMERAL_KEY
    env_secret = os.environ.get("ADMIN_SESSION_SECRET", "").strip()
    if env_secret:
        return hashlib.sha256(env_secret.encode("utf-8")).digest()

    if os.path.exists(SECRET_FILE_PATH):
        try:
            with open(SECRET_FILE_PATH, "rb") as f:
                raw = f.read().strip()
                if len(raw) >= 32:
                    return raw[:32]
        except Exception:
            pass

    if _EPHEMERAL_KEY is None:
        logger.warning(
            "ADMIN_SESSION_SECRET is not set; generating ephemeral instance-isolated signing key."
        )
        _EPHEMERAL_KEY = secrets.token_bytes(32)
        try:
            with open(SECRET_FILE_PATH, "wb") as f:
                f.write(_EPHEMERAL_KEY)
        except Exception:
            pass
    return _EPHEMERAL_KEY


def _b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64u_decode(text: str) -> bytes:
    pad = "=" * ((4 - len(text) % 4) % 4)
    return base64.urlsafe_b64decode((text + pad).encode("ascii"))


def create_admin_session_token(ttl_seconds: int = 7200) -> Tuple[str, str]:
    now = int(time.time())
    csrf_token = secrets.token_urlsafe(32)
    jti = secrets.token_hex(16)
    header = _b64u_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    payload = _b64u_encode(
        json.dumps(
            {
                "sub": "admin",
                "role": "admin",
                "iat": now,
                "exp": now + ttl_seconds,
                "jti": jti,
                "csrf": csrf_token,
            },
            separators=(",", ":"),
        ).encode("utf-8")
    )
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = hmac.new(_get_signing_key(), signing_input, hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64u_encode(sig)}", csrf_token


def verify_admin_session_token(token: Optional[str]) -> Optional[Dict[str, Any]]:
    if not token or not isinstance(token, str):
        return None
    parts = token.split(".")
    if len(parts) != 3:
        return None
    header_b64, payload_b64, sig_b64 = parts
    try:
        header = json.loads(_b64u_decode(header_b64).decode("utf-8"))
        # Reject 'none' or mismatched algorithms explicitly
        if not isinstance(header, dict) or header.get("alg") != "HS256":
            return None

        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(_get_signing_key(), signing_input, hashlib.sha256).digest()
        provided_sig = _b64u_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return None

        payload = json.loads(_b64u_decode(payload_b64).decode("utf-8"))
        if not isinstance(payload, dict) or payload.get("role") != "admin":
            return None
        now = time.time()
        exp = float(payload.get("exp") or 0)
        if exp <= now:
            return None

        jti = str(payload.get("jti") or "")
        with _LOCK:
            expired_jtis = [k for k, t in _REVOKED_JTIS.items() if t <= now]
            for k in expired_jtis:
                _REVOKED_JTIS.pop(k, None)
            if jti in _REVOKED_JTIS:
                return None
        return payload
    except Exception:
        return None


def revoke_session_jti(payload: Dict[str, Any]) -> None:
    jti = str(payload.get("jti") or "")
    exp = float(payload.get("exp") or (time.time() + 7200))
    if jti:
        with _LOCK:
            _REVOKED_JTIS[jti] = exp


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if forwarded:
        return forwarded[:64]
    return (request.client.host if request.client else "unknown")[:64]


def enforce_rate_limit(request: Request, bucket: str, max_hits: int, window_seconds: int) -> None:
    ip = get_client_ip(request)
    key = f"{bucket}:{ip}"
    now = time.time()
    with _LOCK:
        hits = [t for t in _RATE_BUCKETS.get(key, []) if now - t < window_seconds]
        if len(hits) >= max_hits:
            raise HTTPException(
                status_code=429,
                detail="Too many requests. Please wait a moment and try again.",
            )
        hits.append(now)
        _RATE_BUCKETS[key] = hits


def is_https_request(request: Request) -> bool:
    proto = request.headers.get("x-forwarded-proto", "").lower().strip()
    return proto == "https" or request.url.scheme == "https"


def get_cookie_name(request: Request) -> str:
    return "__Host-tj_admin" if is_https_request(request) else "tj_admin"


def get_authenticated_admin(request: Request) -> Dict[str, Any]:
    token = (
        request.cookies.get("__Host-tj_admin")
        or request.cookies.get("tj_admin")
    )
    payload = verify_admin_session_token(token)
    if not payload:
        raise HTTPException(status_code=401, detail="Admin authentication required.")
    return payload


def verify_admin_csrf(request: Request, session_payload: Dict[str, Any]) -> None:
    header_token = request.headers.get("x-csrf-token", "").strip()
    expected_token = str(session_payload.get("csrf") or "")
    if not header_token or not expected_token or not hmac.compare_digest(header_token, expected_token):
        raise HTTPException(status_code=403, detail="Invalid or missing CSRF token.")


def sanitize_flags_config(raw: Any) -> Dict[str, Any]:
    default_msg = "This tool is temporarily paused for maintenance and policy compliance review."
    if not isinstance(raw, dict):
        raw = {}

    disabled_tools: Dict[str, bool] = {}
    raw_tools = raw.get("disabledTools")
    if isinstance(raw_tools, dict):
        for tool_id, flag in raw_tools.items():
            if tool_id in ALLOWED_TOOL_IDS and flag is True:
                disabled_tools[tool_id] = True

    disabled_categories: Dict[str, bool] = {}
    raw_cats = raw.get("disabledCategories")
    if isinstance(raw_cats, dict):
        for cat_id, flag in raw_cats.items():
            if cat_id in ALLOWED_CATEGORY_IDS and flag is True:
                disabled_categories[cat_id] = True

    adsense_safe = bool(raw.get("adsenseSafeMode"))
    if adsense_safe:
        for dl_id in DOWNLOADER_TOOL_IDS:
            disabled_tools[dl_id] = True

    msg = str(raw.get("maintenanceMessage") or "").strip()[:300] or default_msg
    return {
        "disabledTools": disabled_tools,
        "disabledCategories": disabled_categories,
        "adsenseSafeMode": adsense_safe,
        "maintenanceMessage": msg,
        "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


def _sync_flags_to_github(config: Dict[str, Any]) -> Tuple[bool, str]:
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if not token:
        return False, "GITHUB_TOKEN not set; saved in active Render server memory."

    repo = os.environ.get("GITHUB_REPO", DEFAULT_GITHUB_REPO).strip()
    api_url = f"https://api.github.com/repos/{repo}/contents/public/feature-flags.json"
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "ToolJinie-Admin-Sync",
        "X-GitHub-Api-Version": "2022-11-28",
    }

    existing_sha: Optional[str] = None
    try:
        req = urllib.request.Request(api_url, headers=headers, method="GET")
        with urllib.request.urlopen(req, timeout=8) as resp:
            if resp.status == 200:
                existing = json.loads(resp.read().decode("utf-8"))
                existing_sha = existing.get("sha")
    except urllib.error.HTTPError as e:
        if e.code != 404:
            logger.warning(f"GitHub read flags check returned HTTP {e.code}")
            return False, f"GitHub sync failed (HTTP {e.code})."
    except Exception as e:
        logger.warning(f"GitHub read flags check failed: {e}")
        return False, "GitHub sync unreachable right now."

    content_bytes = (json.dumps(config, indent=2) + "\n").encode("utf-8")
    body: Dict[str, Any] = {
        "message": "Update feature-flags.json via ToolJinie Admin Panel",
        "content": base64.b64encode(content_bytes).decode("ascii"),
        "branch": "main",
    }
    if existing_sha:
        body["sha"] = existing_sha

    try:
        put_req = urllib.request.Request(
            api_url,
            data=json.dumps(body).encode("utf-8"),
            headers={**headers, "Content-Type": "application/json"},
            method="PUT",
        )
        with urllib.request.urlopen(put_req, timeout=12) as resp:
            if resp.status in (200, 201):
                return True, "Saved and committed to GitHub Pages (public/feature-flags.json)."
    except Exception as e:
        logger.warning(f"GitHub commit flags failed: {e}")

    return False, "Saved live on Render, but GitHub commit failed."


def get_feature_flags_config() -> Dict[str, Any]:
    global _FLAGS_CACHE
    with _LOCK:
        if _FLAGS_CACHE is not None:
            return _FLAGS_CACHE

        if os.path.exists(FLAGS_FILE_PATH):
            try:
                with open(FLAGS_FILE_PATH, "r", encoding="utf-8") as f:
                    _FLAGS_CACHE = sanitize_flags_config(json.load(f))
                    return _FLAGS_CACHE
            except Exception:
                pass

    # Bootstrap from published static feature-flags.json on startup if local cache empty
    loaded: Optional[Dict[str, Any]] = None
    try:
        req = urllib.request.Request(PUBLIC_FLAGS_URL, headers={"User-Agent": "ToolJinie-Backend"})
        with urllib.request.urlopen(req, timeout=4) as resp:
            if resp.status == 200:
                loaded = sanitize_flags_config(json.loads(resp.read().decode("utf-8")))
    except Exception:
        loaded = sanitize_flags_config({})

    with _LOCK:
        _FLAGS_CACHE = loaded or sanitize_flags_config({})
        return _FLAGS_CACHE


def update_feature_flags_config(raw_config: Any) -> Tuple[Dict[str, Any], bool, str]:
    global _FLAGS_CACHE
    clean = sanitize_flags_config(raw_config)
    with _LOCK:
        _FLAGS_CACHE = clean
        try:
            with open(FLAGS_FILE_PATH, "w", encoding="utf-8") as f:
                json.dump(clean, f, indent=2)
        except Exception as e:
            logger.warning(f"Could not write local feature flags file: {e}")

    synced, sync_note = _sync_flags_to_github(clean)
    return clean, synced, sync_note


def is_tool_enabled(tool_id: str, category_slug: Optional[str] = None) -> bool:
    cfg = get_feature_flags_config()
    if cfg.get("adsenseSafeMode") and tool_id in DOWNLOADER_TOOL_IDS:
        return False
    if category_slug and (cfg.get("disabledCategories") or {}).get(category_slug):
        return False
    if (cfg.get("disabledTools") or {}).get(tool_id):
        return False
    return True
