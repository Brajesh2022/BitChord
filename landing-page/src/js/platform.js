export const PLATFORMS = {
  phone: {
    id: 'phone',
    name: 'Phone & Tablet',
    shortLabel: 'Android',
    buttonSuffix: '',
    compat: 'Android 8+',
    compatSub: 'Phone & Tablet',
    subtitle: 'Android 8.0+ · Universal APK',
  },
  tv: {
    id: 'tv',
    name: 'Android TV',
    shortLabel: 'Android TV',
    buttonSuffix: ' for TV',
    compat: 'Android TV 8+',
    compatSub: 'TV & Streaming Box',
    subtitle: 'Android TV 8.0+ · Universal APK',
  },
  wear: {
    id: 'wear',
    name: 'Wear OS',
    shortLabel: 'Wear OS',
    buttonSuffix: ' for Watch',
    compat: 'Wear OS 3+',
    compatSub: 'Watch Companion',
    subtitle: 'Wear OS 3.0+ · Companion APK',
  },
};

export const PLATFORM_ORDER = ['phone', 'tv', 'wear'];

/**
 * Detects whether the site is opened on an Android TV / Smart TV browser.
 * Supports `?platform=phone|tv|wear` query param for explicit testing or deep links.
 */
export function detectInitialPlatform() {
  try {
    const params = new URLSearchParams(window.location.search);
    const forced = (params.get('platform') || '').toLowerCase();
    if (forced === 'phone' || forced === 'tv' || forced === 'wear') {
      return forced;
    }
  } catch {
    // Ignore malformed query string
  }

  const ua = navigator.userAgent || '';

  // Wear OS watch browsers (rare, but clean to support)
  if (/\bWear OS\b|\bWatch\b.*Android/i.test(ua)) {
    return 'wear';
  }

  // Android TV, Google TV, Fire TV (AFT*), NVIDIA Shield, Sony Bravia, Mi Box, Smart TVs
  const tvPattern =
    /Android\s*TV|GoogleTV|SmartTV|SMART-TV|\bBRAVIA\b|\bMIBOX\b|\bSHIELD\b|\bAFT[A-Z0-9]+\b|CrKey|Web0S|Tizen|NetCast|Viera|HbbTV|TV\s+Safari|\bLarge\s+Screen\b/i;

  if (tvPattern.test(ua)) {
    return 'tv';
  }

  // Secondary Android heuristic: Android UA without "Mobile" on a landscape 16:9 coarse/no-hover viewport
  if (
    /Android/i.test(ua) &&
    !/Mobile/i.test(ua) &&
    window.innerWidth >= 960 &&
    window.matchMedia &&
    window.matchMedia('(hover: none)').matches &&
    !window.matchMedia('(pointer: coarse)').matches
  ) {
    return 'tv';
  }

  return 'phone';
}

export function getPlatformIconSvg(platform, size = 18) {
  switch (platform) {
    case 'tv':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 18v3"/></svg>`;
    case 'wear':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="3"/><path d="M9 6V3.5A1.5 1.5 0 0 1 10.5 2h3A1.5 1.5 0 0 1 15 3.5V6"/><path d="M9 18v2.5a1.5 1.5 0 0 0 1.5 1.5h3a1.5 1.5 0 0 0 1.5-1.5V18"/></svg>`;
    case 'tablet':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M12 18h.01"/></svg>`;
    case 'phone':
    default:
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M12 18h.01"/></svg>`;
  }
}

export function getSpinnerSvg(size = 17) {
  return `<svg class="spinner" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>`;
}

export function getCheckSvg(size = 17) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`;
}

export function formatBytes(bytes) {
  if (!bytes || !Number.isFinite(bytes)) return '--';
  const mb = bytes / (1024 * 1024);
  if (mb >= 100) return `${mb.toFixed(0)} MB`;
  return `${mb.toFixed(1)} MB`;
}
