export interface FeatureFlagsConfig {
  disabledTools: Record<string, boolean>;
  disabledCategories: Record<string, boolean>;
  adsenseSafeMode: boolean;
  maintenanceMessage: string;
  updatedAt: string;
}

export const DOWNLOADER_TOOL_IDS = [
  'yt-video-downloader',
  'yt-thumbnail-downloader',
  'insta-reel-downloader',
] as const;

export const DEFAULT_FEATURE_FLAGS: FeatureFlagsConfig = {
  disabledTools: {},
  disabledCategories: {},
  adsenseSafeMode: false,
  maintenanceMessage:
    'This tool is temporarily paused for maintenance and policy compliance review.',
  updatedAt: '2026-12-17T10:30:00Z',
};

export function sanitizeFeatureFlags(raw: unknown): FeatureFlagsConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_FEATURE_FLAGS };
  }
  const obj = raw as Record<string, unknown>;
  const disabledTools: Record<string, boolean> = {};
  const disabledCategories: Record<string, boolean> = {};

  if (obj.disabledTools && typeof obj.disabledTools === 'object') {
    for (const [k, v] of Object.entries(obj.disabledTools as Record<string, unknown>)) {
      if (typeof k === 'string' && v === true) {
        disabledTools[k] = true;
      }
    }
  }

  if (obj.disabledCategories && typeof obj.disabledCategories === 'object') {
    for (const [k, v] of Object.entries(obj.disabledCategories as Record<string, unknown>)) {
      if (typeof k === 'string' && v === true) {
        disabledCategories[k] = true;
      }
    }
  }

  const adsenseSafeMode = Boolean(obj.adsenseSafeMode);
  if (adsenseSafeMode) {
    for (const dlId of DOWNLOADER_TOOL_IDS) {
      disabledTools[dlId] = true;
    }
  }

  const maintenanceMessage =
    typeof obj.maintenanceMessage === 'string' && obj.maintenanceMessage.trim()
      ? obj.maintenanceMessage.trim().slice(0, 300)
      : DEFAULT_FEATURE_FLAGS.maintenanceMessage;

  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
      ? obj.updatedAt
      : DEFAULT_FEATURE_FLAGS.updatedAt;

  return {
    disabledTools,
    disabledCategories,
    adsenseSafeMode,
    maintenanceMessage,
    updatedAt,
  };
}

export function isToolEnabled(
  config: FeatureFlagsConfig,
  toolId: string,
  categorySlug?: string
): boolean {
  if (config.adsenseSafeMode && (DOWNLOADER_TOOL_IDS as readonly string[]).includes(toolId)) {
    return false;
  }
  if (categorySlug && config.disabledCategories[categorySlug]) {
    return false;
  }
  if (config.disabledTools[toolId]) {
    return false;
  }
  return true;
}
