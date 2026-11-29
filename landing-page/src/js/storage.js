const COOKIE_NAME = 'bitchord_dl';
const STORAGE_KEY = 'bitchord_dl';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 365; // 1 year

function readCookieRaw(name) {
  const cookies = document.cookie ? document.cookie.split('; ') : [];
  const prefix = `${name}=`;
  for (const part of cookies) {
    if (part.startsWith(prefix)) {
      return decodeURIComponent(part.slice(prefix.length));
    }
  }
  return null;
}

function writeCookieRaw(name, value, maxAgeSeconds) {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${encodeURIComponent(value)}; max-age=${maxAgeSeconds}; path=/; SameSite=Lax${secure}`;
}

function parseState(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;

    // Support both flat legacy shape and per-platform record shape
    if (parsed.byPlatform && typeof parsed.byPlatform === 'object') {
      return parsed;
    }
    if (parsed.fingerprint || parsed.commitSha || parsed.tag) {
      const platform = parsed.platform || 'phone';
      return {
        lastPlatform: platform,
        byPlatform: { [platform]: parsed },
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function getSavedState() {
  const fromCookie = parseState(readCookieRaw(COOKIE_NAME));
  if (fromCookie) return fromCookie;

  try {
    const fromStorage = parseState(window.localStorage.getItem(STORAGE_KEY));
    if (fromStorage) {
      // Re-sync cookie if localStorage survived
      writeCookieRaw(COOKIE_NAME, JSON.stringify(fromStorage), MAX_AGE_SECONDS);
      return fromStorage;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return null;
}

export function hasAnySavedDownload() {
  const state = getSavedState();
  return Boolean(state && state.byPlatform && Object.keys(state.byPlatform).length > 0);
}

/**
 * Returns the saved record for the active platform if available, otherwise falls
 * back to the most recently downloaded platform record so returning users still
 * see update awareness across platforms.
 */
export function getSavedRecord(platform) {
  const state = getSavedState();
  if (!state || !state.byPlatform) return null;
  if (state.byPlatform[platform]) {
    return { ...state.byPlatform[platform], exactPlatform: true };
  }
  const fallbackPlatform = state.lastPlatform;
  if (fallbackPlatform && state.byPlatform[fallbackPlatform]) {
    return { ...state.byPlatform[fallbackPlatform], exactPlatform: false };
  }
  const firstKey = Object.keys(state.byPlatform)[0];
  return firstKey ? { ...state.byPlatform[firstKey], exactPlatform: false } : null;
}

export function saveDownloadRecord({
  platform,
  tag,
  commitSha,
  fingerprint,
  updatedAt,
  assetName,
}) {
  const existing = getSavedState() || { lastPlatform: platform, byPlatform: {} };
  const record = {
    platform,
    tag: tag || '',
    commitSha: commitSha || null,
    fingerprint: fingerprint || '',
    updatedAt: updatedAt || '',
    assetName: assetName || '',
    downloadedAt: new Date().toISOString(),
  };

  const next = {
    lastPlatform: platform,
    byPlatform: {
      ...existing.byPlatform,
      [platform]: record,
    },
  };

  const serialized = JSON.stringify(next);
  writeCookieRaw(COOKIE_NAME, serialized, MAX_AGE_SECONDS);
  try {
    window.localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // Ignore quota/privacy mode errors
  }
  return next;
}

export function clearSavedDownloads() {
  writeCookieRaw(COOKIE_NAME, '', 0);
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}
