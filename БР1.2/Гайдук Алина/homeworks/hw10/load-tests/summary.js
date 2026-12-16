import { metricKeys, slo } from './config.js';

function row(columns) {
  const widths = [13, 12, 9, 8, 10, 10, 11];
  return columns.map((value, i) => String(value).padEnd(widths[i] || 0)).join(' ');
}

function failed(metric) {
  return Object.entries(metric?.thresholds || {}).filter(([, result]) => !result.ok).map(([rule]) => rule);
}

export function summary({ metrics }, windows) {
  const lines = ['', row(['Этап', 'Операция', 'Запросы', 'RPS', 'p95 мс', 'p99 мс', 'Ошибки %', 'Пороги'])];
  for (const stage of windows) {
    const violations = [];
    for (const endpoint of [...Object.keys(slo), null]) {
      const keys = metricKeys(stage, endpoint);
      const count = metrics[keys.requests]?.values.count || 0;
      const latency = metrics[keys.latency]?.values;
      const rate = metrics[keys.errors]?.values.rate;
      const missed = Object.values(keys).flatMap(key => failed(metrics[key]));
      const label = endpoint || 'всего';
      const hasData = count > 0 && latency != null && rate != null;
      if (!hasData || missed.length) violations.push(label);
      // Встроенный rate счётчика k6 использует длительность всего прогона, включая разгон.
      lines.push(row([
        stage.name, label, count, (count / stage.seconds).toFixed(2),
        count ? (latency?.['p(95)']?.toFixed(2) ?? '—') : '—',
        count ? (latency?.['p(99)']?.toFixed(2) ?? '—') : '—',
        count && rate != null ? (100 * rate).toFixed(3) : '—',
        missed.join(', ') || (hasData ? 'OK' : 'нет данных'),
      ]));
    }
    if (stage.rps) {
      const dropped = metrics[`dropped_iterations{scenario:${stage.name}}`]?.values.count || 0;
      if (dropped) violations.push('dropped_iterations');
      lines.push(`Пропущено итераций: ${dropped}`);
    }
    lines.push(violations.length ? `Итог ${stage.name} — не пройдено (${violations.join(', ')})`
      : `Итог ${stage.name} — пройдено`);
    lines.push('');
  }
  return { stdout: lines.join('\n') + '\n' };
}
