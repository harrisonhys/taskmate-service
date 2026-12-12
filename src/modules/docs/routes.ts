import { Router, type Response } from 'express';
import openapiYaml from '../../../openapi.yaml' with { type: 'text' };

const SWAGGER_VERSION = '5.36.0';
const CDN = `https://cdn.jsdelivr.net/npm/swagger-ui-dist@${SWAGGER_VERSION}`;
// Hash SRI untuk file CDN versi di atas; ubah bersama SWAGGER_VERSION.
const CSS_SRI = 'sha384-z/AtSaOHGn5MJ5auAHXUypohywlIWLBZo1jeGmhdpVIbCnFhxAH92cwdV41oyINc';
const JS_SRI = 'sha384-fUpRgC19yPykTqzdrUbdAg8NTiu16NEKf9U12J+IJWCg8/1mEI8f2+PEIz60Wyd+';

const HTML = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Taskmate API</title>
  <link rel="stylesheet" href="${CDN}/swagger-ui.css" integrity="${CSS_SRI}" crossorigin="anonymous">
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="${CDN}/swagger-ui-bundle.js" integrity="${JS_SRI}" crossorigin="anonymous"></script>
  <script src="/docs/init.js"></script>
</body>
</html>`;

const INIT_JS = `window.ui = SwaggerUIBundle({
  url: '/docs/openapi.yaml',
  dom_id: '#swagger-ui',
  persistAuthorization: false,
  tryItOutEnabled: false,
});`;

/** CSP khusus halaman docs; sisa aplikasi tetap memakai CSP Helmet bawaan. */
function docsHeaders(res: Response): void {
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'none'",
      "script-src 'self' https://cdn.jsdelivr.net",
      "style-src 'self' https://cdn.jsdelivr.net 'unsafe-inline'",
      "img-src 'self' data: https:",
      "font-src 'self' https://cdn.jsdelivr.net data:",
      "connect-src 'self'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
    ].join('; '),
  );
  // Halaman ini statis dan tidak memuat data pengguna.
  res.setHeader('Cache-Control', 'public, max-age=300');
}

/** Dokumentasi interaktif (Swagger UI dari CDN; aset tidak dibundel ke binary). */
export function createDocsRouter(): Router {
  const r = Router();
  r.get('/docs', (_req, res) => {
    docsHeaders(res);
    res.type('html').send(HTML);
  });
  r.get('/docs/init.js', (_req, res) => {
    docsHeaders(res);
    res.type('js').send(INIT_JS);
  });
  r.get('/docs/openapi.yaml', (_req, res) => {
    docsHeaders(res);
    res.type('application/yaml').send(openapiYaml);
  });
  return r;
}
