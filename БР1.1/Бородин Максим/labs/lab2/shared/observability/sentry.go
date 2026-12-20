package observability

import (
	"log/slog"
	"os"
	"path/filepath"
	"time"

	"github.com/getsentry/sentry-go"
)

type signal string

const (
	testEvent  signal = "Sentry test"
	httpError  signal = "HTTP 5xx"
	httpPanic  signal = "HTTP panic"
	kafkaError signal = "Kafka event processing failed"
)

func (s signal) Error() string { return string(s) }

// Only fixed messages and source locations can leave the service.
func sanitize(event *sentry.Event, hint *sentry.EventHint) *sentry.Event {
	if hint == nil || len(event.Exception) == 0 {
		return nil
	}
	message, ok := hint.OriginalException.(signal)
	if !ok {
		return nil
	}
	exception := sentry.Exception{Type: "ServiceError", Value: message.Error()}
	if stack := event.Exception[0].Stacktrace; stack != nil {
		exception.Stacktrace = &sentry.Stacktrace{}
		for _, frame := range stack.Frames {
			exception.Stacktrace.Frames = append(exception.Stacktrace.Frames, sentry.Frame{
				Function: frame.Function, Module: frame.Module, InApp: frame.InApp,
				Filename: filepath.Base(frame.Filename), Lineno: frame.Lineno,
			})
		}
	}
	return &sentry.Event{
		EventID: event.EventID, Timestamp: event.Timestamp, Level: event.Level, Platform: event.Platform,
		Release: event.Release, Environment: event.Environment, Tags: map[string]string{"service": event.Tags["service"]},
		Exception: []sentry.Exception{exception},
	}
}

func InitSentry(log *slog.Logger, service string) func() {
	if os.Getenv("SENTRY_DSN") == "" {
		return func() {}
	}
	err := sentry.Init(sentry.ClientOptions{
		Dsn:              os.Getenv("SENTRY_DSN"),
		Environment:      os.Getenv("SENTRY_ENVIRONMENT"),
		Release:          os.Getenv("SENTRY_RELEASE"),
		AttachStacktrace: true,
		BeforeSend:       sanitize,
	})
	if err != nil {
		log.Error("failed to initialize Sentry, check SENTRY_DSN")
		return func() {}
	}
	sentry.ConfigureScope(func(scope *sentry.Scope) {
		scope.SetTag("service", service)
	})

	if os.Getenv("SENTRY_TEST") == "true" {
		if id := sentry.CaptureException(testEvent); id != nil {
			log.Info("Sentry test", "event_id", *id)
		}
	}
	return func() { sentry.Flush(2 * time.Second) }
}
