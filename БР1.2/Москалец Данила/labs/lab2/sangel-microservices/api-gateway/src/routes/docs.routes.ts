import { Router, static as serveStatic } from 'express';
import { dirname, resolve } from 'node:path';

const router = Router();
const swaggerUi = dirname(require.resolve('swagger-ui-dist/package.json'));
const specification = resolve(__dirname, '../../openapi.yaml');

router.get('/openapi.yaml', (_req, res) => {
  res.type('application/yaml').sendFile(specification);
});

router.get('/swagger-initializer.js', (_req, res) => {
  res.type('application/javascript').send(`
    window.addEventListener('load', function () {
      window.ui = SwaggerUIBundle({
        url: './openapi.yaml',
        dom_id: '#swagger-ui',
        deepLinking: true,
        validatorUrl: null,
        presets: [SwaggerUIBundle.presets.apis]
      });
    });
  `);
});

router.use(serveStatic(swaggerUi));

export default router;
