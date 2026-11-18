# ToolJinie Extractor Backend (FastAPI + yt-dlp)

High-performance Python FastAPI service to extract direct CDN media URLs for YouTube and Instagram videos without downloading them to the server (Zero Server Bandwidth).

## 🚀 Quick Start

### 1. Install Dependencies
```bash
cd extractor-backend
pip install -r requirements.txt
```

### 2. Run the Extractor Server
```bash
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```
Or simply double-click `start.bat` on Windows!

The API will be live at:
- API URL: `http://localhost:8000/api/extract`
- Swagger Docs: `http://localhost:8000/docs`

## 📡 API Specification

### Endpoint: `POST /api/extract`

**Request Body:**
```json
{
  "url": "https://www.youtube.com/watch?v=..."
}
```

**Response Body:**
```json
{
  "success": true,
  "title": "Video Title",
  "thumbnail": "https://...",
  "video_url": "https://rr3---sn-....googlevideo.com/videoplayback?...",
  "audio_url": "https://...",
  "duration": 180,
  "platform": "Youtube",
  "formats": [ ... ]
}
```
The frontend uses the returned `video_url` directly as an `<a href="...">` download link, streaming directly from the origin CDN to the user's device.
