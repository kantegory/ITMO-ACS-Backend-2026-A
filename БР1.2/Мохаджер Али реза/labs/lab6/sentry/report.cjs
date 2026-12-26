const Sentry = require('@sentry/node');
const service = process.env.CARPET_SERVICE;
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: 'lab6',
  serverName: service,
  sendDefaultPii: false,
  skipOpenTelemetrySetup: true,
  defaultIntegrations: false,
  beforeSend(event) {
    delete event.request;
    delete event.user;
    delete event.breadcrumbs;
    delete event.extra;
    for (const e of event.exception?.values || []) {
      if (!e.value?.startsWith('Lab6 verification: ')) e.value = 'Internal service error';
    }
    return event;
  }
});
Sentry.setTag('service',service);
function capture(error) {
  return Sentry.captureException(error,{fingerprint:[service,'{{ default }}']});
}
process.on('uncaughtExceptionMonitor', capture);
module.exports = {capture};
if (require.main === module) {
  const id = capture(new Error('Lab6 verification: '+service));
  Sentry.flush(10000).then(ok=>{console.log(service,id,ok); if(!ok) process.exitCode=1;});
}
