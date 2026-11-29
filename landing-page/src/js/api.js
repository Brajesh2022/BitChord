const OWNER = 'Brajesh2022';
const REPO = 'BitChord';
const GITHUB_API = `https://api.github.com/repos/${OWNER}/${REPO}`;
export const RELEASES_PAGE_URL = `https://github.com/${OWNER}/${REPO}/releases`;

const ABI_PATTERNS = [
  { key: 'arm64-v8a', label: 'ARM64 (arm64-v8a)', note: 'Modern 64-bit devices' },
  { key: 'armeabi-v7a', label: 'ARMv7 (armeabi-v7a)', note: 'Older 32-bit devices' },
  { key: 'x86_64', label: 'x86_64', note: 'Emulators & x86 devices' },
];

function detectAbi(name) {
  for (const abi of ABI_PATTERNS) {
    if (name.includes(`_${abi.key}.apk`) || name.includes(`-${abi.key}.apk`)) {
      return abi;
    }
  }
  return null;
}

function normalizeReleaseClient(release, commitSha) {
  const tag = release.tag_name || '';
  const platforms = {
    phone: { universal: null, abis: [] },
    tv: { universal: null, abis: [] },
    wear: { universal: null, abis: [] },
  };
  let latestAssetUpdatedAt = '';

  for (const raw of release.assets || []) {
    if (!raw.name || !raw.name.endsWith('.apk')) continue;
    const updatedAt = raw.updated_at || raw.created_at || '';
    const digest = raw.digest || null;
    const asset = {
      name: raw.name,
      size: raw.size || 0,
      url: raw.browser_download_url,
      updatedAt,
      digest,
      fingerprint: digest || `${tag}:${updatedAt}:${raw.size || 0}`,
    };

    if (updatedAt > latestAssetUpdatedAt) {
      latestAssetUpdatedAt = updatedAt;
    }

    const lower = raw.name.toLowerCase();
    const abi = detectAbi(raw.name);

    if (lower.startsWith('bitchordwear')) {
      if (!platforms.wear.universal) platforms.wear.universal = asset;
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

  if (!platforms.phone.universal && platforms.phone.abis.length > 0) {
    platforms.phone.universal = platforms.phone.abis[0];
  }
  if (!platforms.tv.universal && platforms.tv.abis.length > 0) {
    platforms.tv.universal = platforms.tv.abis[0];
  }

  const effectiveUpdatedAt = latestAssetUpdatedAt || release.published_at || '';
  return {
    tag,
    name: release.name || `BitChord+ ${tag}`,
    publishedAt: release.published_at || '',
    updatedAt: effectiveUpdatedAt,
    commitSha: commitSha || null,
    shortSha: commitSha ? commitSha.slice(0, 7) : null,
    htmlUrl: release.html_url || `${RELEASES_PAGE_URL}/tag/${tag}`,
    body: release.body || '',
    platforms,
  };
}

async function fetchReleaseDirectFromGitHub() {
  const res = await fetch(`${GITHUB_API}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`GitHub release fetch failed (${res.status})`);
  const release = await res.json();

  let latestAssetUpdatedAt = release.published_at || '';
  for (const a of release.assets || []) {
    if (a.name?.endsWith('.apk') && a.updated_at && a.updated_at > latestAssetUpdatedAt) {
      latestAssetUpdatedAt = a.updated_at;
    }
  }

  let commitSha = null;
  try {
    const commitRes = await fetch(
      `${GITHUB_API}/commits?sha=main&until=${encodeURIComponent(latestAssetUpdatedAt)}&per_page=1`,
      { headers: { Accept: 'application/vnd.github+json' } }
    );
    if (commitRes.ok) {
      const commits = await commitRes.json();
      commitSha = commits?.[0]?.sha || null;
    }
  } catch {
    // Optional commit lookup
  }

  return normalizeReleaseClient(release, commitSha);
}

const RELEASE_CACHE_KEY = 'bitchord_release_cache_v1';
const RELEASE_CACHE_TTL_MS = 2 * 60 * 1000;

function readSessionCache() {
  try {
    const raw = window.sessionStorage.getItem(RELEASE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.data && Date.now() - parsed.ts < RELEASE_CACHE_TTL_MS) {
      return parsed.data;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function writeSessionCache(data) {
  try {
    window.sessionStorage.setItem(
      RELEASE_CACHE_KEY,
      JSON.stringify({ ts: Date.now(), data })
    );
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Fetches latest release data from the edge-cached Cloudflare Pages Function,
 * transparently falling back to direct GitHub REST API during local Vite dev.
 */
export async function fetchLatestRelease() {
  const cached = readSessionCache();
  if (cached) return cached;

  try {
    const res = await fetch('/api/release', {
      headers: { Accept: 'application/json' },
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      writeSessionCache(data);
      return data;
    }
  } catch {
    // Fallback below
  }

  const direct = await fetchReleaseDirectFromGitHub();
  writeSessionCache(direct);
  return direct;
}

function summarizeCommitsClient(rawCommits) {
  const mapped = (rawCommits || []).map((item) => {
    const lines = (item.commit?.message || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const first = lines[0] || '';
    const isMerge = first.startsWith('Merge pull request #') || first.startsWith('Merge branch ');
    return {
      sha: item.sha,
      shortSha: item.sha.slice(0, 7),
      title: isMerge && lines[1] ? lines[1] : first,
      isMerge,
      date: item.commit?.author?.date || '',
      author: item.author?.login || item.commit?.author?.name || '',
      url: item.html_url || `https://github.com/${OWNER}/${REPO}/commit/${item.sha}`,
    };
  });

  const nonMerge = mapped.filter((c) => !c.isMerge);
  const chosen = nonMerge.length > 0 ? nonMerge : mapped;
  return chosen.reverse().slice(0, 40).map(({ isMerge, ...rest }) => rest);
}

export async function fetchChangelogDiff(fromSha, toSha) {
  if (!fromSha || !toSha || fromSha.toLowerCase() === toSha.toLowerCase()) {
    return null;
  }

  try {
    const res = await fetch(
      `/api/changelog?from=${encodeURIComponent(fromSha)}&to=${encodeURIComponent(toSha)}`,
      { headers: { Accept: 'application/json' } }
    );
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      return await res.json();
    }
  } catch {
    // Fallback below
  }

  const ghRes = await fetch(
    `${GITHUB_API}/compare/${encodeURIComponent(fromSha)}...${encodeURIComponent(toSha)}`,
    { headers: { Accept: 'application/vnd.github+json' } }
  );
  if (!ghRes.ok) return null;
  const data = await ghRes.json();
  const commits = summarizeCommitsClient(data.commits);
  return {
    status: data.status || 'ahead',
    aheadBy: data.ahead_by || commits.length,
    compareUrl: data.html_url || `https://github.com/${OWNER}/${REPO}/compare/${fromSha.slice(0, 7)}...${toSha.slice(0, 7)}`,
    commits,
  };
}

/**
 * Safely renders GitHub release notes markdown into clean DOM elements (no innerHTML).
 */
export function renderReleaseNotes(container, markdown) {
  container.textContent = '';

  const text = (markdown || '').trim();
  if (!text) {
    const p = document.createElement('p');
    p.className = 'muted-note';
    p.textContent = 'Signed Android, Android TV, and Wear OS builds published on GitHub Releases.';
    container.appendChild(p);
    return;
  }

  const lines = text.split('\n');
  let currentList = null;

  const flushList = () => {
    if (currentList) {
      container.appendChild(currentList);
      currentList = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    // Skip GitHub's boilerplate "New Contributors" header & lines for cleaner store notes
    if (/^#{1,3}\s+New Contributors$/i.test(line)) {
      flushList();
      break;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flushList();
      const h3 = document.createElement('h3');
      h3.className = 'notes-heading';
      h3.textContent = headingMatch[1];
      container.appendChild(h3);
      continue;
    }

    const bulletMatch = line.match(/^[-*]\s+(.+)$/);
    if (bulletMatch) {
      if (!currentList) {
        currentList = document.createElement('ul');
        currentList.className = 'notes-list';
      }
      const li = document.createElement('li');
      appendFormattedInline(li, bulletMatch[1]);
      currentList.appendChild(li);
      continue;
    }

    flushList();
    const p = document.createElement('p');
    p.className = 'notes-paragraph';
    appendFormattedInline(p, line);
    container.appendChild(p);
  }

  flushList();
}

function appendFormattedInline(parent, text) {
  // Tokenize bold (**...**), inline code (`...`), markdown links [text](url), and bare https:// URLs
  const tokenRe =
    /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)]+\)|https?:\/\/[^\s)]+)/g;

  let lastIndex = 0;
  let match;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }

    const token = match[0];

    if (token.startsWith('**') && token.endsWith('**')) {
      const strong = document.createElement('strong');
      strong.textContent = token.slice(2, -2);
      parent.appendChild(strong);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      const code = document.createElement('code');
      code.textContent = token.slice(1, -1);
      parent.appendChild(code);
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (linkMatch) {
        parent.appendChild(createExternalLink(linkMatch[2], linkMatch[1]));
      } else {
        parent.appendChild(document.createTextNode(token));
      }
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      // Shorten GitHub PR/commit URLs into crisp #123 or commit labels
      const prMatch = token.match(/github\.com\/[^/]+\/[^/]+\/pull\/(\d+)/);
      const label = prMatch
        ? `#${prMatch[1]}`
        : token.replace(/^https?:\/\/github\.com\//, '');
      parent.appendChild(createExternalLink(token, label));
    }

    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function createExternalLink(href, label) {
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.className = 'inline-link';
  a.textContent = label;
  return a;
}
