package observability

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/getsentry/sentry-go"
	"github.com/go-chi/chi/v5"
)

func get(h http.Handler, path string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
	return w
}

func TestHealth(t *testing.T) {
	var failure error
	h := Handler(nil, func(ctx context.Context) error {
		if _, ok := ctx.Deadline(); !ok {
			t.Fatal("check has no timeout")
		}
		return failure
	})
	if w := get(h, "/health"); w.Code != 200 || strings.TrimSpace(w.Body.String()) != `{"status":"ok"}` {
		t.Fatalf("health: %d %s", w.Code, w.Body)
	}
	if !strings.Contains(get(h, "/metrics").Body.String(), "app_health 1\n") {
		t.Fatal("missing app_health 1")
	}

	failure = errors.New("database unreachable")
	if w := get(h, "/health"); w.Code != 503 || strings.TrimSpace(w.Body.String()) != `{"status":"error"}` {
		t.Fatalf("health: %d %s", w.Code, w.Body)
	}
	if w := get(h, "/live"); w.Code != 200 {
		t.Fatalf("live: %d", w.Code)
	}
	if w := get(h, "/metrics"); w.Code != 200 || !strings.Contains(w.Body.String(), "app_health 0\n") {
		t.Fatal("degraded service should still expose app_health 0")
	}
}

func TestMetricsUseRoutePattern(t *testing.T) {
	r := chi.NewRouter()
	r.Use(HTTP)
	r.Get("/restaurants/{id}", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
	})
	h := Handler(r)
	get(h, "/restaurants/123?token=secret")
	get(h, "/health")
	body := get(h, "/metrics").Body.String()
	for _, want := range []string{
		`app_http_requests_total{method="GET",route="/restaurants/{id}",status="404"}`,
		`app_http_request_duration_seconds_count{method="GET",route="/restaurants/{id}"}`,
	} {
		if !strings.Contains(body, want) {
			t.Errorf("missing %s", want)
		}
	}
	for _, forbidden := range []string{"/restaurants/123", "token=secret", "/health", "/metrics"} {
		if strings.Contains(body, forbidden) {
			t.Errorf("unexpected label %s", forbidden)
		}
	}
}

func TestSentry(t *testing.T) {
	events := make(chan string, 6)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil {
			t.Error(err)
		}
		events <- string(body)
	}))
	defer server.Close()
	t.Setenv("SENTRY_DSN", strings.Replace(server.URL, "http://", "http://local@", 1)+"/1")
	t.Setenv("SENTRY_ENVIRONMENT", "test")
	t.Setenv("SENTRY_RELEASE", "v1")
	t.Setenv("SENTRY_TEST", "true")
	hub := sentry.CurrentHub()
	defer hub.BindClient(hub.Client())
	hub.PushScope()
	defer hub.PopScope()
	flush := InitSentry(slog.Default(), "test-service")
	r := chi.NewRouter()
	r.Use(HTTP)
	r.Get("/error/{id}", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	})
	token := "token=" + t.Name()
	get(r, "/error/123?"+token)
	get(r, "/unknown")
	RecordEvent(errors.New(token))
	sentry.CaptureException(errors.New(token))
	flush()
	if len(events) != 3 {
		t.Fatalf("expected test, HTTP and Kafka events, received %d", len(events))
	}
	for _, msg := range []string{"Sentry test", "HTTP 5xx", "Kafka event processing failed"} {
		event := <-events
		for _, want := range []string{msg, `"service":"test-service"`, `"environment":"test"`, `"release":"v1"`, `"stacktrace"`} {
			if !strings.Contains(event, want) {
				t.Errorf("missing %s", want)
			}
		}
		for _, field := range []string{token, "context_line", "abs_path", "/error/", "server_name", "breadcrumbs"} {
			if strings.Contains(event, field) {
				t.Errorf("unexpected Sentry field %q", field)
			}
		}
	}
}
