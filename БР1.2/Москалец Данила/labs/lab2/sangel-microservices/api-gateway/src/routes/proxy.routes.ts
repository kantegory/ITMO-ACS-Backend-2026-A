import { Router } from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { settings } from '../config/settings';
import { rateLimiter } from '../middleware/rate-limit.middleware';

const router = Router();

function proxy(path: RegExp, target: string, rewrite?: (pathname: string) => string) {
  return createProxyMiddleware({
    pathFilter: (pathname) => path.test(pathname),
    target,
    changeOrigin: true,
    proxyTimeout: 15000,
    pathRewrite: rewrite,
    on: {
      error(error, _req, res) {
        console.error('Upstream request failed:', error.message);
        if (!('writeHead' in res) || res.headersSent) {
          res.end();
          return;
        }
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { code: 502, message: 'Upstream service unavailable' } }));
      },
    },
  });
}

router.use(rateLimiter);
router.use(proxy(/^\/api\/v1\/users\/profile(?:\/|$)/i, settings.services.user,
  (pathname) => pathname.replace(/^\/api\/v1\/users/i, '/api/v1'),
));
router.use(proxy(/^\/api\/v1\/(?:auth|profile)(?:\/|$)/i, settings.services.user));
router.use(proxy(/^\/api\/v1\/(?:services\/[^/]+\/(?:requests|reviews)|companies\/[^/]+\/(?:requests|reviews)|requests|reviews|favorites|me\/(?:requests|reviews|favorites))(?:\/|$)/i, settings.services.order));
router.use(proxy(/^\/api\/v1\/(?:companies|services|categories|me\/company)(?:\/|$)/i, settings.services.company));
router.use(proxy(/^\/api\/v1\/admin(?:\/|$)/i, settings.services.analytics));

export default router;
