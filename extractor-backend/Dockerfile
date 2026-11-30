FROM brainicism/bgutil-ytdlp-pot-provider:latest AS pot_server

FROM python:3.11-slim-bookworm

WORKDIR /app

# Install ffmpeg and lightweight Cairo/Pango runtime libs needed by canvas/bgutil
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    curl \
    libatomic1 \
    libpixman-1-0 \
    libcairo2 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libjpeg62-turbo \
    libgif7 \
    && rm -rf /var/lib/apt/lists/*

# Copy Node.js runtime & prebuilt bgutil PO Token provider
COPY --from=pot_server /usr/local/bin/node /usr/local/bin/node
COPY --from=pot_server /app /opt/bgutil

# Install python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade -r requirements.txt

# Copy source code
COPY . .

# Expose default port
EXPOSE 8000

# Start local bgutil PO Token HTTP provider alongside uvicorn server
CMD ["sh", "-c", "if [ -f /opt/bgutil/build/main.js ]; then node /opt/bgutil/build/main.js --port 4416 >/tmp/bgutil.log 2>&1 & fi; exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
