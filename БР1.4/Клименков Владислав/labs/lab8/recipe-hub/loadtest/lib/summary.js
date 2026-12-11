/**
 * Формирование артефактов прогона.
 *
 * k6 вызывает handleSummary(data) в конце теста и записывает файлы, которые
 * вернула функция, в текущий каталог (run.sh заранее переходит в каталог
 * результатов). Получается четыре файла:
 *
 *   summary.json  — машиночитаемые метрики (без JWT из setup_data);
 *   summary.md    — те же цифры таблицами, удобно вставлять в отчёт;
 *   metrics.csv   — по эндпоинтам, для анализа и построения графиков;
 *   report.html   — самодостаточный отчёт с SVG-графиком p95.
 *
 * Скриншоты не нужны: отчёт генерируется из данных, а не снимается с экрана.
 */
import { BASE_URL, PROFILE, RUN_ID, SCENARIO } from './config.js';
import { ENDPOINT_KIND, ENDPOINT_NAMES } from './metrics.js';
import { SLO } from './slo.js';

function metricValues(data, name) {
    const metric = data.metrics[name];
    return metric && metric.values ? metric.values : null;
}

function stat(data, name, key) {
    const values = metricValues(data, name);
    return values && values[key] !== undefined ? values[key] : null;
}

function fmt(value, digits = 1) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
        return '—';
    }
    return Number(value).toFixed(digits);
}

function pct(value, digits = 2) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
        return '—';
    }
    return `${(Number(value) * 100).toFixed(digits)} %`;
}

function esc(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/** JWT из setup_data не должны попадать в артефакты. */
function sanitize(data) {
    const setup = data.setup_data || {};
    return {
        ...data,
        setup_data: setup.counts
            ? {
                  runId: setup.runId,
                  startedAt: setup.startedAt,
                  setupFinishedAt: setup.setupFinishedAt,
                  counts: setup.counts,
              }
            : undefined,
    };
}

function collect(data) {
    // k6 включает setup в testRunDurationMs, поэтому чистую длительность
    // нагрузки считаем от момента окончания подготовки данных.
    const setupFinishedAt = data.setup_data && data.setup_data.setupFinishedAt;
    const seconds = setupFinishedAt
        ? Math.max(0.001, (Date.now() - setupFinishedAt) / 1000)
        : data.state && data.state.testRunDurationMs
          ? data.state.testRunDurationMs / 1000
          : 0;

    const endpoints = ENDPOINT_NAMES.map((name) => {
        const count = stat(data, `epcount_${name}`, 'count');
        const values = metricValues(data, `ep_${name}`);
        if (!count || !values) {
            return null;
        }
        const failed = metricValues(data, `epfail_${name}`);
        return {
            name,
            kind: ENDPOINT_KIND[name],
            count,
            rps: seconds > 0 ? count / seconds : 0,
            p50: values.med,
            p95: values['p(95)'],
            p99: values['p(99)'],
            avg: values.avg,
            max: values.max,
            errorRate: failed ? failed.rate : 0,
        };
    }).filter(Boolean).sort((a, b) => b.count - a.count);

    const kinds = ['read', 'write', 'auth', 'health']
        .map((kind) => {
            const values = metricValues(data, `duration_${kind}`);
            const kindEndpoints = endpoints.filter((endpoint) => endpoint.kind === kind);
            if (!values || kindEndpoints.length === 0) {
                return null;
            }
            const count = kindEndpoints.reduce((sum, endpoint) => sum + endpoint.count, 0);
            const failed = metricValues(data, `failed_${kind}`);
            return {
                kind,
                count,
                rps: seconds > 0 ? count / seconds : 0,
                p50: values.med,
                p95: values['p(95)'],
                p99: values['p(99)'],
                errorRate: failed ? failed.rate : 0,
            };
        })
        .filter(Boolean);

    const thresholds = [];
    for (const [metric, value] of Object.entries(data.metrics)) {
        if (!value.thresholds) {
            continue;
        }
        for (const [expression, result] of Object.entries(value.thresholds)) {
            thresholds.push({ metric, expression, ok: result.ok !== false });
        }
    }

    const totalRequests = stat(data, 'lt_requests', 'count') || 0;

    return {
        seconds,
        endpoints,
        kinds,
        thresholds,
        rps: seconds > 0 ? totalRequests / seconds : 0,
        totalRequests,
        overallP95: stat(data, 'http_req_duration', 'p(95)'),
        overallP99: stat(data, 'http_req_duration', 'p(99)'),
        overallErrorRate: stat(data, 'http_req_failed', 'rate'),
        checksRate: stat(data, 'checks', 'rate'),
        thresholdsOk: thresholds.every((threshold) => threshold.ok),
    };
}

function markdown(data, summary) {
    const lines = [];
    const push = (line = '') => lines.push(line);

    push('# Нагрузочный тест RecipeHub');
    push();
    push('| Параметр | Значение |');
    push('| --- | --- |');
    push(`| Профиль | \`${PROFILE}\` |`);
    push(`| Сценарий | \`${SCENARIO}\` |`);
    push(`| База | ${BASE_URL} |`);
    push(`| Идентификатор прогона | \`${RUN_ID}\` |`);
    push(`| Длительность | ${fmt(summary.seconds, 1)} с |`);
    if (data.setup_data && data.setup_data.counts) {
        const counts = data.setup_data.counts;
        push(
            `| Подготовлено данных | ${counts.users} пользователей, ${counts.recipes} рецептов, ` +
                `${counts.comments} комментариев |`
        );
    }
    push();

    push('## Ключевые показатели');
    push();
    push('| Показатель | Значение | SLO |');
    push('| --- | ---: | --- |');
    push(`| Запросов всего | ${fmt(summary.totalRequests, 0)} | — |`);
    push(`| RPS | ${fmt(summary.rps, 1)} | ≥ 10 |`);
    push(`| p95, все запросы | ${fmt(summary.overallP95, 1)} мс | — |`);
    push(`| p99, все запросы | ${fmt(summary.overallP99, 1)} мс | — |`);
    push(`| Доля ошибок | ${pct(summary.overallErrorRate)} | < 1 % |`);
    push(`| Успешных проверок | ${pct(summary.checksRate)} | > 99 % |`);
    push();

    if (summary.kinds.length > 0) {
        push('## По классам операций');
        push();
        push('| Класс | Запросов | RPS | p50, мс | p95, мс | p99, мс | Ошибки |');
        push('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
        for (const kind of summary.kinds) {
            push(
                `| ${kind.kind} | ${fmt(kind.count, 0)} | ${fmt(kind.rps, 1)} | ${fmt(kind.p50)} | ` +
                    `${fmt(kind.p95)} | ${fmt(kind.p99)} | ${pct(kind.errorRate)} |`
            );
        }
        push();
    }

    if (summary.endpoints.length > 0) {
        push('## По эндпоинтам');
        push();
        push('| Эндпоинт | Класс | Запросов | RPS | p50, мс | p95, мс | p99, мс | Ошибки |');
        push('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |');
        for (const endpoint of summary.endpoints) {
            push(
                `| \`${endpoint.name}\` | ${endpoint.kind} | ${fmt(endpoint.count, 0)} | ` +
                    `${fmt(endpoint.rps, 1)} | ${fmt(endpoint.p50)} | ${fmt(endpoint.p95)} | ` +
                    `${fmt(endpoint.p99)} | ${pct(endpoint.errorRate)} |`
            );
        }
        push();
    }

    if (summary.thresholds.length > 0) {
        push('## Пороги');
        push();
        push('| Метрика | Порог | Результат |');
        push('| --- | --- | --- |');
        for (const threshold of summary.thresholds) {
            push(
                `| \`${threshold.metric}\` | \`${threshold.expression}\` | ` +
                    `${threshold.ok ? 'пройден' : 'провален'} |`
            );
        }
        push();
    }

    push('---');
    push();
    push(
        'Файл сгенерирован k6 (`handleSummary`). Полные временные ряды и графики ' +
            'ресурсов — в Prometheus/Grafana (см. отчёт ЛР8).'
    );

    return `${lines.join('\n')}\n`;
}

function csv(summary) {
    const lines = [
        'endpoint,kind,requests,rps,p50_ms,p95_ms,p99_ms,avg_ms,max_ms,error_rate',
    ];
    for (const endpoint of summary.endpoints) {
        lines.push(
            [
                endpoint.name,
                endpoint.kind,
                Math.round(endpoint.count),
                fmt(endpoint.rps, 2),
                fmt(endpoint.p50, 2),
                fmt(endpoint.p95, 2),
                fmt(endpoint.p99, 2),
                fmt(endpoint.avg, 2),
                fmt(endpoint.max, 2),
                fmt(endpoint.errorRate, 4),
            ].join(',')
        );
    }
    return `${lines.join('\n')}\n`;
}

function svgChart(endpoints) {
    if (endpoints.length === 0) {
        return '';
    }

    const width = 960;
    const labelWidth = 210;
    const valueWidth = 80;
    const rowHeight = 26;
    const chartWidth = width - labelWidth - valueWidth;
    const height = endpoints.length * rowHeight + 30;
    const maxValue = Math.max(
        SLO.readP95Ms,
        SLO.writeP95Ms,
        ...endpoints.map((endpoint) => endpoint.p95 || 0),
        1
    );

    const bars = endpoints.map((endpoint, index) => {
        const y = 24 + index * rowHeight;
        const barWidth = Math.max(2, ((endpoint.p95 || 0) / maxValue) * chartWidth);
        const slo = SLO[`${endpoint.kind}P95Ms`];
        const ok = slo === undefined || (endpoint.p95 || 0) <= slo;
        const color = ok ? '#2e7d32' : '#c62828';
        const sloLine = slo === undefined
            ? ''
            : `<line x1="${labelWidth + (slo / maxValue) * chartWidth}" y1="${y - 2}" ` +
              `x2="${labelWidth + (slo / maxValue) * chartWidth}" y2="${y + rowHeight - 6}" ` +
              `stroke="#9e9e9e" stroke-dasharray="3 2" />`;

        return (
            `<text x="0" y="${y + 12}" font-size="12" fill="#333">${esc(endpoint.name)}</text>` +
            `<rect x="${labelWidth}" y="${y}" width="${barWidth.toFixed(1)}" height="${rowHeight - 8}" ` +
            `fill="${color}" rx="2" />` +
            `<text x="${labelWidth + barWidth + 6}" y="${y + 12}" font-size="12" fill="#333">` +
            `${fmt(endpoint.p95)} мс</text>` +
            sloLine
        );
    }).join('');

    return (
        `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img" ` +
        `aria-label="p95 по эндпоинтам">` +
        `<text x="0" y="12" font-size="13" fill="#555">p95 по эндпоинтам, мс ` +
        `(пунктир — целевой SLO для класса)</text>` +
        bars +
        `</svg>`
    );
}

function html(data, summary) {
    const status = summary.thresholdsOk ? 'пройдены' : 'не пройдены';
    const statusColor = summary.thresholdsOk ? '#2e7d32' : '#c62828';

    const thresholdRows = summary.thresholds
        .map(
            (threshold) =>
                `<tr><td><code>${esc(threshold.metric)}</code></td>` +
                `<td><code>${esc(threshold.expression)}</code></td>` +
                `<td class="${threshold.ok ? 'ok' : 'bad'}">` +
                `${threshold.ok ? 'пройден' : 'провален'}</td></tr>`
        )
        .join('');

    const endpointRows = summary.endpoints
        .map(
            (endpoint) =>
                `<tr><td><code>${esc(endpoint.name)}</code></td><td>${endpoint.kind}</td>` +
                `<td>${fmt(endpoint.count, 0)}</td><td>${fmt(endpoint.rps, 1)}</td>` +
                `<td>${fmt(endpoint.p50)}</td><td>${fmt(endpoint.p95)}</td>` +
                `<td>${fmt(endpoint.p99)}</td><td>${pct(endpoint.errorRate)}</td></tr>`
        )
        .join('');

    const kindRows = summary.kinds
        .map(
            (kind) =>
                `<tr><td>${kind.kind}</td><td>${fmt(kind.count, 0)}</td>` +
                `<td>${fmt(kind.rps, 1)}</td><td>${fmt(kind.p50)}</td>` +
                `<td>${fmt(kind.p95)}</td><td>${fmt(kind.p99)}</td>` +
                `<td>${pct(kind.errorRate)}</td></tr>`
        )
        .join('');

    return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>Нагрузочный тест RecipeHub — ${esc(PROFILE)} / ${esc(SCENARIO)}</title>
<style>
  body { font-family: -apple-system, Segoe UI, Roboto, sans-serif; margin: 32px; color: #222; }
  h1 { font-size: 24px; margin-bottom: 4px; }
  h2 { font-size: 18px; margin-top: 28px; }
  table { border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #ddd; padding: 6px 10px; font-size: 13px; text-align: left; }
  th { background: #f5f5f5; }
  td.ok { color: #2e7d32; font-weight: 600; }
  td.bad { color: #c62828; font-weight: 600; }
  .meta { color: #555; font-size: 13px; }
  .cards { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 12px; }
  .card { border: 1px solid #e0e0e0; border-radius: 8px; padding: 12px 16px; min-width: 150px; }
  .card .value { font-size: 22px; font-weight: 700; }
  .card .label { font-size: 12px; color: #666; }
  .note { margin-top: 24px; font-size: 12px; color: #666; }
</style>
</head>
<body>
<h1>Нагрузочный тест RecipeHub</h1>
<p class="meta">
  Профиль <b>${esc(PROFILE)}</b>, сценарий <b>${esc(SCENARIO)}</b>,
  база <code>${esc(BASE_URL)}</code>, прогон <code>${esc(RUN_ID)}</code>,
  длительность ${fmt(summary.seconds, 1)} с.
  Пороги: <b style="color:${statusColor}">${status}</b>.
</p>

<div class="cards">
  <div class="card"><div class="value">${fmt(summary.rps, 1)}</div><div class="label">RPS</div></div>
  <div class="card"><div class="value">${fmt(summary.overallP95, 1)} мс</div><div class="label">p95, все запросы</div></div>
  <div class="card"><div class="value">${fmt(summary.overallP99, 1)} мс</div><div class="label">p99, все запросы</div></div>
  <div class="card"><div class="value">${pct(summary.overallErrorRate)}</div><div class="label">доля ошибок</div></div>
  <div class="card"><div class="value">${pct(summary.checksRate)}</div><div class="label">успешных проверок</div></div>
</div>

<h2>p95 по эндпоинтам</h2>
${svgChart(summary.endpoints)}

<h2>По классам операций</h2>
<table>
  <tr><th>Класс</th><th>Запросов</th><th>RPS</th><th>p50, мс</th><th>p95, мс</th><th>p99, мс</th><th>Ошибки</th></tr>
  ${kindRows}
</table>

<h2>По эндпоинтам</h2>
<table>
  <tr><th>Эндпоинт</th><th>Класс</th><th>Запросов</th><th>RPS</th><th>p50, мс</th><th>p95, мс</th><th>p99, мс</th><th>Ошибки</th></tr>
  ${endpointRows}
</table>

<h2>Пороги</h2>
<table>
  <tr><th>Метрика</th><th>Порог</th><th>Результат</th></tr>
  ${thresholdRows}
</table>

<p class="note">
  Отчёт сгенерирован k6 из сырых метрик прогона. Временные ряды и графики
  ресурсов кластера — в Prometheus/Grafana (см. отчёт ЛР8).
</p>
</body>
</html>
`;
}

export function handleSummary(data) {
    const summary = collect(data);

    return {
        'summary.json': JSON.stringify(sanitize(data), null, 2),
        'summary.md': markdown(data, summary),
        'metrics.csv': csv(summary),
        'report.html': html(data, summary),
    };
}
