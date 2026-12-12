import { Router, type Response } from 'express';
import html from './index.html' with { type: 'text' };
import css from './style.css.txt' with { type: 'text' };
import js from './app.js.txt' with { type: 'text' };

function webHeaders(res: Response): void {
  res.setHeader('Content-Security-Policy', [
    "default-src 'none'",
    "script-src 'self' https://accounts.google.com/gsi/client",
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "img-src 'self' data: https://accounts.google.com",
    "connect-src 'self' https://accounts.google.com/gsi/",
    "frame-src https://accounts.google.com/gsi/",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '));
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
}

export function createWebRouter(googleClientId: string): Router {
  const r = Router();
  r.get('/', (_req, res) => { webHeaders(res); res.type('html').send(html); });
  r.get('/web/style.css', (_req, res) => { res.type('css').send(css); });
  r.get('/web/app.js', (_req, res) => { res.type('js').send(js); });
  r.get('/web/config', (_req, res) => { res.json({ google_client_id: googleClientId }); });
  return r;
}
