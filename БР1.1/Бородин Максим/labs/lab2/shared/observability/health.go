package observability

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promhttp"
)

type Check func(context.Context) error

// Upstream checks a direct dependency without recursively probing the whole graph.
func Upstream(baseURL string) Check {
	return func(ctx context.Context) error {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+"/live", nil)
		if err != nil {
			return err
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			return err
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return fmt.Errorf("upstream status %d", resp.StatusCode)
		}
		return nil
	}
}

func healthy(ctx context.Context, checks []Check) bool {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()

	for _, check := range checks {
		if err := check(ctx); err != nil {
			return false
		}
	}
	return true
}

// Handler keeps probes and scrapes outside authentication and HTTP statistics.
func Handler(api http.Handler, checks ...Check) http.Handler {
	registry := prometheus.NewRegistry()
	registry.MustRegister(prometheus.NewGaugeFunc(prometheus.GaugeOpts{
		Name: "app_health",
		Help: "Whether the service can reach all required dependencies.",
	}, func() float64 {
		if healthy(context.Background(), checks) {
			return 1
		}
		return 0
	}))

	mux := http.NewServeMux()
	mux.Handle("GET /metrics", promhttp.HandlerFor(
		prometheus.Gatherers{prometheus.DefaultGatherer, registry}, promhttp.HandlerOpts{},
	))
	mux.HandleFunc("GET /live", func(w http.ResponseWriter, r *http.Request) {
		respond(w, true)
	})
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		respond(w, healthy(r.Context(), checks))
	})
	if api != nil {
		mux.Handle("/", api)
	}
	return mux
}

func respond(w http.ResponseWriter, ok bool) {
	w.Header().Set("Content-Type", "application/json")
	if !ok {
		w.WriteHeader(http.StatusServiceUnavailable)
		fmt.Fprintln(w, `{"status":"error"}`)
		return
	}
	fmt.Fprintln(w, `{"status":"ok"}`)
}
