'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { CLOUD_API_BASE } from '@/lib/backend-config';
import {
  DEFAULT_FEATURE_FLAGS,
  isToolEnabled,
  sanitizeFeatureFlags,
  type FeatureFlagsConfig,
} from '@/lib/feature-flags';

interface FeatureFlagsContextValue {
  config: FeatureFlagsConfig;
  loaded: boolean;
  setLiveConfig: (next: FeatureFlagsConfig) => void;
  refreshFlags: () => Promise<void>;
  checkToolEnabled: (toolId: string, categorySlug?: string) => boolean;
}

const FeatureFlagsContext = createContext<FeatureFlagsContextValue>({
  config: DEFAULT_FEATURE_FLAGS,
  loaded: false,
  setLiveConfig: () => {},
  refreshFlags: async () => {},
  checkToolEnabled: () => true,
});

export function FeatureFlagsProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<FeatureFlagsConfig>(DEFAULT_FEATURE_FLAGS);
  const [loaded, setLoaded] = useState(false);

  const refreshFlags = useCallback(async () => {
    try {
      const staticRes = await fetch('/feature-flags.json', { cache: 'no-store' });
      if (staticRes.ok) {
        const staticJson = await staticRes.json();
        setConfig(sanitizeFeatureFlags(staticJson));
      }
    } catch {
      // Keep default flags if static file is unreachable
    } finally {
      setLoaded(true);
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const liveRes = await fetch(`${CLOUD_API_BASE}/api/config`, {
        cache: 'no-store',
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (liveRes.ok) {
        const liveJson = await liveRes.json();
        if (liveJson && liveJson.config) {
          setConfig(sanitizeFeatureFlags(liveJson.config));
        }
      }
    } catch {
      // Keep static flags cleanly if Render backend is asleep or offline
    }
  }, []);

  useEffect(() => {
    void refreshFlags();
  }, [refreshFlags]);

  const setLiveConfig = useCallback((next: FeatureFlagsConfig) => {
    setConfig(sanitizeFeatureFlags(next));
  }, []);

  const checkToolEnabled = useCallback(
    (toolId: string, categorySlug?: string) => isToolEnabled(config, toolId, categorySlug),
    [config]
  );

  return (
    <FeatureFlagsContext.Provider
      value={{
        config,
        loaded,
        setLiveConfig,
        refreshFlags,
        checkToolEnabled,
      }}
    >
      {children}
    </FeatureFlagsContext.Provider>
  );
}

export function useFeatureFlags() {
  return useContext(FeatureFlagsContext);
}
