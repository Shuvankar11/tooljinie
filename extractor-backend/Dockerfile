FROM brainicism/bgutil-ytdlp-pot-provider:latest AS pot_server

FROM python:3.11-slim-bookworm

WORKDIR /app

# Install ffmpeg, wgcf + wireproxy (userspace WARP HTTP/SOCKS proxy), and Cairo/Pango libs for bgutil
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    curl \
    ca-certificates \
    libatomic1 \
    libpixman-1-0 \
    libcairo2 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libjpeg62-turbo \
    libgif7 \
    && curl -fsSL https://github.com/ViRb3/wgcf/releases/download/v2.3.1/wgcf_2.3.1_linux_amd64 -o /usr/local/bin/wgcf \
    && chmod +x /usr/local/bin/wgcf \
    && curl -fsSL https://github.com/windtf/wireproxy/releases/download/v1.1.3/wireproxy_linux_amd64.tar.gz -o /tmp/wireproxy.tar.gz \
    && mkdir -p /tmp/wireproxy_extract \
    && tar -xzf /tmp/wireproxy.tar.gz -C /tmp/wireproxy_extract \
    && find /tmp/wireproxy_extract -name wireproxy -type f -exec mv {} /usr/local/bin/wireproxy \; \
    && chmod +x /usr/local/bin/wireproxy \
    && rm -rf /tmp/wireproxy.tar.gz /tmp/wireproxy_extract \
    && rm -rf /var/lib/apt/lists/*

# Copy Node.js runtime & prebuilt bgutil PO Token provider
COPY --from=pot_server /usr/local/bin/node /usr/local/bin/node
COPY --from=pot_server /app /opt/bgutil

# Install python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade -r requirements.txt

# Copy source code and ensure Unix line endings on startup script
COPY . .
RUN sed -i 's/\r$//' /app/start.sh && chmod +x /app/start.sh

# Expose default port
EXPOSE 8000

# Start bgutil PO Token HTTP provider, userspace WARP wireproxy, and uvicorn server
CMD ["/bin/sh", "/app/start.sh"]
