const fs = require('node:fs');
const path = require('node:path');
const newman = require('newman');

const [environmentName, scenario, input, ...extra] = process.argv.slice(2);
const folders = { public: 'Публичная проверка', booking: 'Сценарий бронирования' };

if (
  !['local', 'cloud'].includes(environmentName) ||
  !Object.hasOwn(folders, scenario) ||
  (scenario === 'booking' ? input !== '--password-stdin' : Boolean(input)) ||
  extra.length
) {
  console.error('Usage: npm run postman -- <local|cloud> public');
  console.error('       npm run postman -- <local|cloud> booking --password-stdin');
  process.exit(2);
}

const directory = path.join(__dirname, '..', 'postman');
const collection = path.join(directory, 'restaurant-booking.postman_collection.json');
const environment = JSON.parse(fs.readFileSync(path.join(directory, environmentName + '.postman_environment.json'), 'utf8'));

if (scenario === 'booking') {
  const password = fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  if (!password) {
    console.error('Введите пароль администратора через стандартный ввод.');
    process.exit(2);
  }
  environment.values.find(({ key }) => key === 'adminPassword').value = password;
}

console.log(`Newman ${require('newman/package.json').version} · ${folders[scenario]} · ${environmentName}`);
newman.run({
  collection,
  environment,
  folder: folders[scenario],
  reporters: [],
  timeoutRequest: 15000,
  timeout: 150000,
  bail: true,
}, (error, summary) => {
  if (error || !summary) {
    console.error('Newman не смог завершить прогон.');
    process.exitCode = 1;
    return;
  }
  const { requests, assertions } = summary.run.stats;
  const failures = summary.run.failures.length;
  console.log(`Запросов: ${requests.total}. Проверок: ${assertions.total}. Ошибок: ${failures}.`);
  process.exitCode = failures ? 1 : 0;
})
  .on('request', (error, args) => {
    console.log(`  ${args.item.name} | ${error ? 'нет ответа' : 'HTTP ' + args.response.code}`);
  })
  .on('assertion', (error, args) => {
    if (error) console.error(`  Проверка не пройдена: ${args.assertion}`);
  })
  .on('exception', () => {
    console.error('  Ошибка выполнения скрипта Postman.');
  });
