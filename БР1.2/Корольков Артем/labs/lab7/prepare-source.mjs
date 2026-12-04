import { readFileSync, writeFileSync } from 'node:fs';

const services = ['auth', 'restaurant', 'reservation'];
const pending = [];

for (const name of services) {
  const filename = `services/${name}-service/src/config/db.ts`;
  const source = readFileSync(filename, 'utf8');
  if (!source.includes(`data/${name}.sqlite`)) {
    throw new Error(`Не найден исходный SQLite в ${filename}`);
  }
  if (source.includes('process.env.DATABASE_URL')) continue;
  const updated = source.replace(
    'const sequelize = new Sequelize({',
    "const url = process.env.DATABASE_URL;\n\nconst sequelize = url\n  ? new Sequelize(url, { dialect: 'postgres', logging: false })\n  : new Sequelize({"
  ).replace(/^  dialect: 'sqlite',\r?\n  storage: (.+)\r?\n  logging: false\r?\n\}\);/m,
    "      dialect: 'sqlite',\n      storage: $1\n      logging: false\n    });");
  if (updated === source || !updated.includes("dialect: 'postgres'")) {
    throw new Error(`Не совпала структура ${filename}`);
  }
  pending.push([filename, updated]);
}

const spec = 'docs/openapi.yaml';
const openapi = readFileSync(spec, 'utf8');
const swagger = openapi.replace(/^servers:\r?\n[\s\S]+?(?=^tags:)/m, "servers:\n  - url: /\n");
if (!swagger.includes('  - url: /')) throw new Error('Не найден раздел servers в OpenAPI');
if (swagger !== openapi) pending.push([spec, swagger]);

const gateway = 'services/api-gateway/src/app.ts';
const gatewayCode = readFileSync(gateway, 'utf8');
const gatewayUpdated = gatewayCode.replace(
  /^const servers = openApiDoc\.servers[^\n]*\r?\nif \(servers\?\.length\) \{[\s\S]+?^\}\r?\n\r?\n/m, ''
);
if (gatewayUpdated !== gatewayCode) pending.push([gateway, gatewayUpdated]);

const broker = 'services/shared/src/rabbitmq.ts';
const brokerCode = readFileSync(broker, 'utf8');
const channelLine = '  channel = await connection.createChannel();';
if (!brokerCode.includes(channelLine)) throw new Error('Не найдено создание AMQP-канала');
if (!brokerCode.includes('function restartOnDisconnect')) {
  const updated = brokerCode.replace(
    'export async function getRabbitChannel(): Promise<Channel> {',
    "function restartOnDisconnect(kind: string, error?: unknown): never {\n  console.error(`RabbitMQ ${kind} closed`, error ?? '');\n  process.exit(1);\n}\n\nexport async function getRabbitChannel(): Promise<Channel> {"
  ).replace(channelLine, [
    "  connection.once('error', error => restartOnDisconnect('connection', error));",
    "  connection.once('close', () => restartOnDisconnect('connection'));",
    channelLine,
    "  channel.once('error', error => restartOnDisconnect('channel', error));",
    "  channel.once('close', () => restartOnDisconnect('channel'));"
  ].join('\n'));
  pending.push([broker, updated]);
}

for (const [filename, value] of pending) {
  writeFileSync(filename, value, 'utf8');
  console.log(filename);
}