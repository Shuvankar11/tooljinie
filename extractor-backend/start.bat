@echo off
title ToolJinie Extractor Backend (FastAPI + yt-dlp)
echo ========================================================
echo  ToolJinie Media Extractor API (Zero Server Bandwidth)
echo ========================================================
echo.
cd /d "%~dp0"

echo [1/2] Checking for uv engine...
where uv >nul 2>&1
if %errorlevel% equ 0 (
    echo Starting local extractor via uv on http://localhost:8000 ...
    echo (Residential IP mode: Zero bot checks, full 1080p speed)
    echo.
    uv run --with fastapi --with uvicorn --with yt-dlp --with pydantic python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
    pause
    exit /b
)

echo [2/2] Checking for Python...
python -m pip install -r requirements.txt
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
pause
