package observability

import (
	"net/http"
	"strconv"
	"time"

	"github.com/getsentry/sentry-go"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"
)

var (
	requests = promauto.NewCounterVec(prometheus.CounterOpts{
		Name: "app_http_requests_total",
		Help: "Completed API requests.",
	}, []string{"method", "route", "status"})
	duration = promauto.NewHistogramVec(prometheus.HistogramOpts{
		Name:    "app_http_request_duration_seconds",
		Help:    "API request latency in seconds.",
		Buckets: []float64{.005, .01, .025, .05, .1, .2, .3, .5, 1, 2, 5, 10},
	}, []string{"method", "route"})
	events = promauto.NewCounterVec(prometheus.CounterOpts{
		Name: "app_kafka_events_total",
		Help: "Kafka processing attempts by result.",
	}, []string{"result"})
)

// HTTP runs inside the existing recovery middleware so the original panic stack is available.
func HTTP(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rw := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		defer func() {
			rec := recover()
			status := rw.Status()
			if rec != nil {
				status = http.StatusInternalServerError
			} else if status == 0 {
				status = http.StatusOK
			}
			route := chi.RouteContext(r.Context()).RoutePattern()
			if route == "" {
				route = "unmatched"
			}
			method := r.Method
			if method != http.MethodGet && method != http.MethodPost {
				method = "other"
			}
			requests.WithLabelValues(method, route, strconv.Itoa(status)).Inc()
			duration.WithLabelValues(method, route).Observe(time.Since(start).Seconds())

			if rec != nil {
				sentry.CaptureException(httpPanic)
				panic(rec)
			}
			if status >= 500 {
				sentry.CaptureException(httpError)
			}
		}()
		next.ServeHTTP(rw, r)
	})
}

func RecordEvent(err error) {
	if err != nil {
		events.WithLabelValues("error").Inc()
		sentry.CaptureException(kafkaError)
		return
	}
	events.WithLabelValues("ok").Inc()
}
