import dns from 'node:dns/promises';
import net from 'node:net';

export interface ScrapedArticleMeta {
  title: string;
  excerpt: string;
  body: string;
  imageUrl: string | null;
  publishedAt: string;
  sourceName: string;
  sourceUrl: string;
}

const MAX_RESPONSE_BYTES = 1024 * 1024; // 1 MB cap
const SCRAPE_TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

export function isPrivateIpAddress(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (!normalized) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) {
      return isPrivateIpAddress(mapped);
    }
  }

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map((p) => Number(p));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true; // link-local
    }
    return false;
  }

  return true;
}

export function normalizeAndValidateUrlSyntax(rawUrl: string): URL {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('URL berita tidak boleh kosong.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Format URL tidak valid. Sertakan awalan https:// atau http://.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Hanya tautan http:// dan https:// yang diperbolehkan.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URL tidak boleh menyertakan kredensial.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Domain lokal atau internal tidak diizinkan.');
  }
  if (net.isIP(hostname) && isPrivateIpAddress(hostname)) {
    throw new Error('Alamat IP privat tidak diizinkan.');
  }
  return parsed;
}

async function assertPublicDnsResolution(hostname: string): Promise<void> {
  if (net.isIP(hostname)) {
    if (isPrivateIpAddress(hostname)) {
      throw new Error('Alamat IP tujuan termasuk jaringan privat.');
    }
    return;
  }
  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Domain berita tidak dapat ditemukan.');
  }
  for (const rec of records) {
    if (isPrivateIpAddress(rec.address)) {
      throw new Error('Domain mengarah ke alamat jaringan privat dan ditolak demi keamanan.');
    }
  }
}

export function decodeHtmlEntities(input: string): string {
  return String(input || '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&lsquo;|&rsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    });
}

function stripTagsAndNormalize(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaContent(html: string, attrName: string, attrValue: string): string {
  const escapedVal = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern1 = new RegExp(
    `<meta[^>]*\\b${attrName}\\s*=\\s*["']${escapedVal}["'][^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*>`,
    'i'
  );
  const m1 = html.match(pattern1);
  if (m1?.[1]) return stripTagsAndNormalize(m1[1]);

  const pattern2 = new RegExp(
    `<meta[^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*\\b${attrName}\\s*=\\s*["']${escapedVal}["'][^>]*>`,
    'i'
  );
  const m2 = html.match(pattern2);
  if (m2?.[1]) return stripTagsAndNormalize(m2[1]);

  return '';
}

function safeResolveImageUrl(rawImg: string, baseUrl: string): string | null {
  const trimmed = rawImg.trim();
  if (!trimmed) return null;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null;
    if (net.isIP(resolved.hostname) && isPrivateIpAddress(resolved.hostname)) return null;
    return resolved.toString().slice(0, 500);
  } catch {
    return null;
  }
}

export function parseArticleMetaFromHtml(html: string, sourceUrl: string): ScrapedArticleMeta {
  const parsedUrl = new URL(sourceUrl);
  const defaultSourceName = parsedUrl.hostname.replace(/^www\./i, '');

  const ogTitle = extractMetaContent(html, 'property', 'og:title');
  const twTitle = extractMetaContent(html, 'name', 'twitter:title');
  const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const tagTitle = titleTagMatch?.[1] ? stripTagsAndNormalize(titleTagMatch[1]) : '';
  const title = (ogTitle || twTitle || tagTitle || defaultSourceName).slice(0, 200);

  const ogDesc = extractMetaContent(html, 'property', 'og:description');
  const twDesc = extractMetaContent(html, 'name', 'twitter:description');
  const metaDesc = extractMetaContent(html, 'name', 'description');

  // Extract first readable <p> paragraph as fallback excerpt/body
  const cleanedHtml = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');
  const paragraphs: string[] = [];
  const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let match: RegExpExecArray | null;
  while ((match = pRegex.exec(cleanedHtml)) !== null && paragraphs.length < 4) {
    const text = stripTagsAndNormalize(match[1]);
    if (text.length >= 60) {
      paragraphs.push(text);
    }
  }

  const excerptRaw =
    ogDesc || twDesc || metaDesc || paragraphs[0] || `Ringkasan berita dari ${defaultSourceName}.`;
  const excerpt = excerptRaw.slice(0, 380);

  const body =
    paragraphs.length > 0
      ? paragraphs.join('\n\n').slice(0, 2500)
      : `${excerpt}\n\nBaca selengkapnya langsung di sumber resmi ${defaultSourceName}.`;

  const ogImage = extractMetaContent(html, 'property', 'og:image');
  const twImage = extractMetaContent(html, 'name', 'twitter:image');
  const imageUrl = safeResolveImageUrl(ogImage || twImage, sourceUrl);

  const rawDate =
    extractMetaContent(html, 'property', 'article:published_time') ||
    extractMetaContent(html, 'name', 'article:published_time') ||
    extractMetaContent(html, 'name', 'pubdate') ||
    extractMetaContent(html, 'name', 'date');
  let publishedAt = new Date().toISOString().slice(0, 10);
  if (rawDate) {
    const parsedDate = new Date(rawDate);
    if (!Number.isNaN(parsedDate.getTime())) {
      publishedAt = parsedDate.toISOString().slice(0, 10);
    }
  }

  const ogSiteName = extractMetaContent(html, 'property', 'og:site_name');
  const sourceName = (ogSiteName || defaultSourceName).slice(0, 80);

  return {
    title,
    excerpt,
    body,
    imageUrl,
    publishedAt,
    sourceName,
    sourceUrl: parsedUrl.toString().slice(0, 500),
  };
}

export async function scrapeArticleMetadata(rawUrl: string): Promise<ScrapedArticleMeta> {
  let currentUrl = normalizeAndValidateUrlSyntax(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertPublicDnsResolution(currentUrl.hostname);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SCRAPE_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; PortalAspirasiNewsBot/1.0)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'id-ID,id;q=0.9,en;q=0.7',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      const isAbort = err instanceof Error && err.name === 'AbortError';
      throw new Error(
        isAbort
          ? 'Waktu mengambil tautan berita habis (timeout 8 detik).'
          : 'Tidak dapat terhubung ke situs berita tujuan.'
      );
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error('Tautan berita mengembalikan pengalihan tanpa alamat tujuan.');
      }
      currentUrl = normalizeAndValidateUrlSyntax(new URL(location, currentUrl).toString());
      continue;
    }

    if (!response.ok) {
      throw new Error(`Situs berita menolak akses (HTTP ${response.status}).`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (contentType && !/text\/html|application\/xhtml\+xml/i.test(contentType)) {
      throw new Error('Tautan yang dimasukkan bukan halaman artikel HTML.');
    }

    // Read body up to MAX_RESPONSE_BYTES
    const reader = response.body?.getReader();
    let totalBytes = 0;
    const chunks: Uint8Array[] = [];
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > MAX_RESPONSE_BYTES) {
          chunks.push(value.slice(0, value.byteLength - (totalBytes - MAX_RESPONSE_BYTES)));
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
    }
    const decoder = new TextDecoder('utf-8');
    const html = chunks.map((c) => decoder.decode(c, { stream: true })).join('') + decoder.decode();

    if (!html.trim()) {
      throw new Error('Halaman berita kosong atau tidak dapat dibaca.');
    }

    return parseArticleMetaFromHtml(html, currentUrl.toString());
  }

  throw new Error('Terlalu banyak pengalihan (redirect) pada tautan berita.');
}
