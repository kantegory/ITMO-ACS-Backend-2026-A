package gateway

import (
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httputil"
	"net/url"

	"github.com/getsentry/sentry-go"

	"recipehub/internal/transport/http/response"
)

func newReverseProxy(name, rawURL string) http.Handler {
	target, err := url.Parse(rawURL)
	if err != nil || target.Scheme == "" || target.Host == "" {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			response.RespondError(w, http.StatusBadGateway, "bad_gateway", "upstream is not configured")
		})
	}

	proxy := httputil.NewSingleHostReverseProxy(target)
	director := proxy.Director
	proxy.Director = func(r *http.Request) {
		forwardedHost := r.Host
		forwardedProto := "http"
		if r.TLS != nil {
			forwardedProto = "https"
		}

		director(r)
		r.Host = target.Host
		r.Header.Set("X-Forwarded-Host", forwardedHost)
		r.Header.Set("X-Forwarded-Proto", forwardedProto)
	}
	proxy.ErrorHandler = func(w http.ResponseWriter, r *http.Request, err error) {
		sentry.CaptureException(fmt.Errorf("RecipeHub gateway could not reach %s: %w", name, err))
		slog.Warn("gateway upstream error", "upstream", name, "path", r.URL.Path, "error", err)
		response.RespondError(w, http.StatusBadGateway, "bad_gateway", "upstream is unavailable")
	}

	return proxy
}
