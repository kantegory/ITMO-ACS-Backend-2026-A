const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const assets = path.join(root, 'docs', 'assets');
const swagger = path.dirname(require.resolve('swagger-ui-dist/package.json'));
const mermaid = path.join(root, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js');
const postman = path.join(assets, 'postman');

fs.mkdirSync(postman, { recursive: true });

for (const name of ['swagger-ui.css', 'swagger-ui-bundle.js']) {
  fs.copyFileSync(path.join(swagger, name), path.join(assets, name));
}
fs.copyFileSync(mermaid, path.join(assets, 'mermaid.min.js'));
for (const name of [
  'restaurant-booking.postman_collection.json',
  'local.postman_environment.json',
  'cloud.postman_environment.json',
]) {
  fs.copyFileSync(path.join(root, 'postman', name), path.join(postman, name));
}
