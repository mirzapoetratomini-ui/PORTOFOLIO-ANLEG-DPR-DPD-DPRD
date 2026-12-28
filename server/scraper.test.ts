import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeHtmlEntities,
  isPrivateIpAddress,
  normalizeAndValidateUrlSyntax,
  parseArticleMetaFromHtml,
} from './scraper.ts';

test('SSRF guard blocks private, loopback, metadata, and link-local IP ranges', () => {
  assert.equal(isPrivateIpAddress('127.0.0.1'), true);
  assert.equal(isPrivateIpAddress('10.0.0.5'), true);
  assert.equal(isPrivateIpAddress('172.16.10.2'), true);
  assert.equal(isPrivateIpAddress('192.168.1.10'), true);
  assert.equal(isPrivateIpAddress('169.254.169.254'), true);
  assert.equal(isPrivateIpAddress('::1'), true);
  assert.equal(isPrivateIpAddress('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateIpAddress('fc00::1'), true);
  assert.equal(isPrivateIpAddress('fe80::1'), true);
  assert.equal(isPrivateIpAddress('103.41.207.12'), false);
  assert.equal(isPrivateIpAddress('8.8.8.8'), false);
});

test('URL validator rejects non-http protocols, credentials, localhost, and private IPs', () => {
  assert.throws(() => normalizeAndValidateUrlSyntax('file:///etc/passwd'));
  assert.throws(() => normalizeAndValidateUrlSyntax('ftp://example.com/news'));
  assert.throws(() => normalizeAndValidateUrlSyntax('http://user:pass@example.com/news'));
  assert.throws(() => normalizeAndValidateUrlSyntax('http://localhost:3000/api'));
  assert.throws(() => normalizeAndValidateUrlSyntax('http://127.0.0.1/secret'));
  assert.throws(() => normalizeAndValidateUrlSyntax('http://my-service.internal/'));
  const valid = normalizeAndValidateUrlSyntax('https://www.kompas.com/nasional/berita-terbaru');
  assert.equal(valid.hostname, 'www.kompas.com');
});

test('decodeHtmlEntities safely decodes common named and numeric entities', () => {
  assert.equal(
    decodeHtmlEntities('Pembangunan &amp; Perbaikan &ldquo;Jalan&rdquo; Desa &#39;Maju&#39;'),
    'Pembangunan & Perbaikan "Jalan" Desa \'Maju\''
  );
});

test('parseArticleMetaFromHtml extracts OpenGraph fields, resolves relative image, and strips HTML', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>Fallback Title</title>
        <meta property="og:title" content="Pembangunan Irigasi &amp; Jalan Desa Dimulai" />
        <meta property="og:description" content="Program peningkatan sarana pertanian nasional mulai dilaksanakan di sejumlah kabupaten." />
        <meta property="og:image" content="/assets/berita-utama.jpg" />
        <meta property="og:site_name" content="Berita Nasional" />
        <meta property="article:published_time" content="2026-12-20T08:30:00Z" />
      </head>
      <body>
        <script>alert('xss')</script>
        <p>Pemerintah daerah bersama masyarakat mulai melaksanakan perbaikan saluran irigasi untuk meningkatkan hasil panen tahun depan.</p>
      </body>
    </html>
  `;
  const parsed = parseArticleMetaFromHtml(html, 'https://www.beritanasional.example/artikel-1');
  assert.equal(parsed.title, 'Pembangunan Irigasi & Jalan Desa Dimulai');
  assert.equal(parsed.excerpt, 'Program peningkatan sarana pertanian nasional mulai dilaksanakan di sejumlah kabupaten.');
  assert.equal(parsed.imageUrl, 'https://www.beritanasional.example/assets/berita-utama.jpg');
  assert.equal(parsed.sourceName, 'Berita Nasional');
  assert.equal(parsed.publishedAt, '2026-12-20');
  assert.equal(parsed.body.includes('alert('), false);
});
