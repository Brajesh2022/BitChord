/**
 * Cloudflare Pages Middleware:
 * Ensures Open Graph / Twitter Card image & URL meta tags resolve to absolute
 * URLs (matching both *.pages.dev preview URLs and custom domains) so WhatsApp,
 * Telegram, Discord, iMessage, and X always render the BitChord Banner preview.
 */
export async function onRequest(context) {
  const response = await context.next();
  const contentType = response.headers.get('content-type') || '';

  if (!contentType.includes('text/html') || typeof HTMLRewriter === 'undefined') {
    return response;
  }

  const reqUrl = new URL(context.request.url);
  const absoluteBanner = `${reqUrl.origin}/assets/og-banner.jpg`;
  const absolutePage = `${reqUrl.origin}${reqUrl.pathname}`;

  return new HTMLRewriter()
    .on('meta[property="og:image"], meta[name="twitter:image"]', {
      element(el) {
        el.setAttribute('content', absoluteBanner);
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute('content', absolutePage);
      },
    })
    .transform(response);
}
