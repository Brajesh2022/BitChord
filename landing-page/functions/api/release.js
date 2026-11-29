const OWNER = 'Brajesh2022';
const REPO = 'BitChord';
const API_BASE = `https://api.github.com/repos/${OWNER}/${REPO}`;

const ABI_PATTERNS = [
  { key: 'arm64-v8a', label: 'ARM64 (arm64-v8a)', note: 'Modern 64-bit devices' },
  { key: 'armeabi-v7a', label: 'ARMv7 (armeabi-v7a)', note: 'Older 32-bit devices' },
  { key: 'x86_64', label: 'x86_64', note: 'Emulators & x86 devices' },
];

function buildHeaders(env) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'BitChordPlus-Landing/1.0',
  };
  if (env && env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  }
  return headers;
}

function normalizeAsset(asset, tag) {
  const updatedAt = asset.updated_at || asset.created_at || '';
  const digest = asset.digest || null;
  return {
    name: asset.name,
    size: asset.size || 0,
    url: asset.browser_download_url,
    updatedAt,
    digest,
    fingerprint: digest || `${tag}:${updatedAt}:${asset.size || 0}`,
  };
}

function detectAbi(name) {
  for (const abi of ABI_PATTERNS) {
    if (name.includes(`_${abi.key}.apk`) || name.includes(`-${abi.key}.apk`)) {
      return abi;
    }
  }
  return null;
}

export function parseReleaseAssets(rawAssets, tag) {
  const platforms = {
    phone: { universal: null, abis: [] },
    tv: { universal: null, abis: [] },
    wear: { universal: null, abis: [] },
  };

  let latestAssetUpdatedAt = '';

  for (const raw of rawAssets || []) {
    if (!raw.name || !raw.name.endsWith('.apk')) continue;
    const asset = normalizeAsset(raw, tag);

    if (asset.updatedAt && asset.updatedAt > latestAssetUpdatedAt) {
      latestAssetUpdatedAt = asset.updatedAt;
    }

    const lower = raw.name.toLowerCase();
    const abi = detectAbi(raw.name);

    if (lower.startsWith('bitchordwear')) {
      if (!platforms.wear.universal) {
        platforms.wear.universal = asset;
      }
    } else if (lower.startsWith('bitchordtv')) {
      if (abi) {
        platforms.tv.abis.push({ ...asset, abi: abi.key, abiLabel: abi.label, abiNote: abi.note });
      } else {
        platforms.tv.universal = asset;
      }
    } else if (lower.startsWith('bitchord')) {
      if (abi) {
        platforms.phone.abis.push({ ...asset, abi: abi.key, abiLabel: abi.label, abiNote: abi.note });
      } else {
        platforms.phone.universal = asset;
      }
    }
  }

  // Fallback to first ABI build if universal is ever absent
  if (!platforms.phone.universal && platforms.phone.abis.length > 0) {
    platforms.phone.universal = platforms.phone.abis[0];
  }
  if (!platforms.tv.universal && platforms.tv.abis.length > 0) {
    platforms.tv.universal = platforms.tv.abis[0];
  }

  return { platforms, latestAssetUpdatedAt };
}

async function resolveCommitSha(headers, tag, latestAssetUpdatedAt) {
  // Prefer latest commit on main at or before the newest APK upload timestamp so
  // same-tag --clobber rebuilds resolve to the actual commit that built them.
  if (latestAssetUpdatedAt) {
    try {
      const url = `${API_BASE}/commits?sha=main&until=${encodeURIComponent(latestAssetUpdatedAt)}&per_page=1`;
      const res = await fetch(url, { headers });
      if (res.ok) {
        const commits = await res.json();
        if (Array.isArray(commits) && commits[0]?.sha) {
          return {
            sha: commits[0].sha,
            commitDate: commits[0].commit?.committer?.date || latestAssetUpdatedAt,
          };
        }
      }
    } catch {
      // Fall through to tag lookup
    }
  }

  try {
    const tagRes = await fetch(`${API_BASE}/git/ref/tags/${encodeURIComponent(tag)}`, { headers });
    if (tagRes.ok) {
      const ref = await tagRes.json();
      if (ref?.object?.type === 'tag' && ref.object.url) {
        const objRes = await fetch(ref.object.url, { headers });
        if (objRes.ok) {
          const obj = await objRes.json();
          if (obj?.object?.sha) {
            return { sha: obj.object.sha, commitDate: latestAssetUpdatedAt };
          }
        }
      }
      if (ref?.object?.sha) {
        return { sha: ref.object.sha, commitDate: latestAssetUpdatedAt };
      }
    }
  } catch {
    // Ignore fallback failure
  }

  return { sha: null, commitDate: latestAssetUpdatedAt };
}

export async function onRequestGet(context) {
  const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  const cacheKey = context?.request ? new Request(context.request.url, { method: 'GET' }) : null;

  if (cache && cacheKey) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }

  const headers = buildHeaders(context?.env);

  try {
    const relRes = await fetch(`${API_BASE}/releases/latest`, { headers });
    if (!relRes.ok) {
      return new Response(
        JSON.stringify({ error: `GitHub API returned ${relRes.status}` }),
        {
          status: relRes.status === 403 ? 503 : relRes.status,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    const release = await relRes.json();
    const tag = release.tag_name || '';
    const { platforms, latestAssetUpdatedAt } = parseReleaseAssets(release.assets, tag);
    const effectiveUpdatedAt = latestAssetUpdatedAt || release.published_at || release.created_at || '';
    const { sha, commitDate } = await resolveCommitSha(headers, tag, effectiveUpdatedAt);

    const payload = {
      tag,
      name: release.name || `BitChord+ ${tag}`,
      publishedAt: release.published_at || '',
      updatedAt: effectiveUpdatedAt,
      commitSha: sha,
      shortSha: sha ? sha.slice(0, 7) : null,
      commitDate,
      htmlUrl: release.html_url || `https://github.com/${OWNER}/${REPO}/releases/tag/${tag}`,
      body: release.body || '',
      platforms,
    };

    const response = new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
      },
    });

    if (cache && cacheKey) {
      const putPromise = cache.put(cacheKey, response.clone());
      if (typeof context.waitUntil === 'function') {
        context.waitUntil(putPromise);
      } else {
        await putPromise;
      }
    }

    return response;
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || 'Failed to fetch release metadata' }),
      {
        status: 502,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }
    );
  }
}
