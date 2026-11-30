export const IS_STATIC_EXPORT = process.env.NEXT_PUBLIC_STATIC_EXPORT === 'true';

export const CLOUD_EXTRACT_URL =
  process.env.NEXT_PUBLIC_EXTRACTOR_URL || 'https://tooljinie-backend.onrender.com/api/extract';

export const CLOUD_API_BASE = CLOUD_EXTRACT_URL.replace(/\/api\/extract\/?$/, '');

/**
 * Calls the Gemini AI endpoint, using the built-in Next.js API route when
 * running on a Node server and automatically falling back to (or targeting)
 * the Render cloud backend when running as a static export on GitHub Pages.
 */
export async function requestGemini(prompt: string, model?: string): Promise<string> {
  const endpoints = IS_STATIC_EXPORT
    ? [`${CLOUD_API_BASE}/api/gemini`]
    : ['/api/gemini', `${CLOUD_API_BASE}/api/gemini`];

  const payload = JSON.stringify(model ? { prompt, model } : { prompt });
  let lastError = 'Failed to complete AI request';

  for (let i = 0; i < endpoints.length; i++) {
    const endpoint = endpoints[i];
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });

      const data = await response.json().catch(() => null);

      if (response.ok && data?.result !== undefined) {
        return data.result;
      }

      const msg = data?.error || data?.detail || `AI request failed (HTTP ${response.status})`;
      lastError = msg;

      // Retry on cloud backend only if local route doesn't exist or isn't configured.
      if (i === 0 && endpoints.length > 1 && (response.status === 404 || response.status === 405 || response.status >= 500)) {
        continue;
      }
      throw new Error(msg);
    } catch (err: unknown) {
      lastError = err instanceof Error ? err.message : 'Network error calling AI service';
      if (i < endpoints.length - 1) {
        continue;
      }
    }
  }

  throw new Error(lastError);
}
