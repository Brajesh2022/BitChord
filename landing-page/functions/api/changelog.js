const OWNER = 'Brajesh2022';
const REPO = 'BitChord';
const API_BASE = `https://api.github.com/repos/${OWNER}/${REPO}`;
const SHA_RE = /^[0-9a-f]{7,40}$/i;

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

function summarizeCommits(rawCommits) {
  const mapped = (rawCommits || []).map((item) => {
    const fullMessage = item.commit?.message || '';
    const lines = fullMessage
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const firstLine = lines[0] || '';
    const isMerge =
      firstLine.startsWith('Merge pull request #') ||
      firstLine.startsWith('Merge branch ');
    const title = isMerge && lines[1] ? lines[1] : firstLine;

    return {
      sha: item.sha,
      shortSha: item.sha.slice(0, 7),
      title,
      isMerge,
      date: item.commit?.author?.date || item.commit?.committer?.date || '',
      author: item.author?.login || item.commit?.author?.name || '',
      url: item.html_url || `https://github.com/${OWNER}/${REPO}/commit/${item.sha}`,
    };
  });

  const nonMerge = mapped.filter((c) => !c.isMerge);
  const chosen = nonMerge.length > 0 ? nonMerge : mapped;
  return chosen.reverse().slice(0, 40).map(({ isMerge, ...rest }) => rest);
}

export async function onRequestGet(context) {
  const reqUrl = new URL(context.request.url);
  const from = (reqUrl.searchParams.get('from') || '').trim();
  const to = (reqUrl.searchParams.get('to') || '').trim();

  if (!SHA_RE.test(from) || !SHA_RE.test(to)) {
    return new Response(
      JSON.stringify({ error: 'Invalid commit SHA parameters.' }),
      {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  if (from.toLowerCase() === to.toLowerCase()) {
    return new Response(
      JSON.stringify({ aheadBy: 0, compareUrl: null, commits: [] }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300, s-maxage=600',
        },
      }
    );
  }

  const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  const cacheKey = new Request(reqUrl.toString(), { method: 'GET' });
  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }

  const headers = buildHeaders(context?.env);

  try {
    const compareApiUrl = `${API_BASE}/compare/${encodeURIComponent(from)}...${encodeURIComponent(to)}`;
    const res = await fetch(compareApiUrl, { headers });

    if (!res.ok) {
      return new Response(
        JSON.stringify({ error: `GitHub compare API returned ${res.status}` }),
        {
          status: res.status === 403 ? 503 : res.status,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    const data = await res.json();
    const commits = summarizeCommits(data.commits);

    const response = new Response(
      JSON.stringify({
        status: data.status || 'ahead',
        aheadBy: data.ahead_by || commits.length,
        compareUrl:
          data.html_url ||
          `https://github.com/${OWNER}/${REPO}/compare/${from.slice(0, 7)}...${to.slice(0, 7)}`,
        commits,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300, s-maxage=600, stale-while-revalidate=1200',
        },
      }
    );

    if (cache) {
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
      JSON.stringify({ error: err?.message || 'Failed to fetch changelog diff' }),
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
