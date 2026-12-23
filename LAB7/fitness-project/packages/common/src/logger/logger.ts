type LogLevel = 'info' | 'warn' | 'error' | 'debug';

function write(level: LogLevel, message: string, meta?: unknown): void {
  const payload = {
    level,
    message,
    timestamp: new Date().toISOString(),
    meta,
  };
  // JSON logs are easier to collect in Docker/Kubernetes.
  console[level === 'debug' ? 'log' : level](JSON.stringify(payload));
}

export const logger = {
  info: (message: string, meta?: unknown) => write('info', message, meta),
  warn: (message: string, meta?: unknown) => write('warn', message, meta),
  error: (message: string, meta?: unknown) => write('error', message, meta),
  debug: (message: string, meta?: unknown) => write('debug', message, meta),
};
