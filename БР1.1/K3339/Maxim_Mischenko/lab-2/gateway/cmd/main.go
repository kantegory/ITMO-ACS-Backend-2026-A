package main

import (
	"fmt"
	"gateway/internal/middleware"
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"time"

	"github.com/getsentry/sentry-go"
	sentryhttp "github.com/getsentry/sentry-go/http"
	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"
)

func proxyHandler(proxy *httputil.ReverseProxy) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		reqID := chimiddleware.GetReqID(r.Context())
		r.Header.Set("X-Request-Id", reqID)
		proxy.ServeHTTP(w, r)
	}
}

func main() {
	if dsn := os.Getenv("SENTRY_DSN"); dsn != "" {
		if err := sentry.Init(sentry.ClientOptions{
			Dsn:              dsn,
			Environment:      os.Getenv("APP_ENV"),
			TracesSampleRate: 1.0,
		}); err != nil {
			log.Printf("[sentry] init error: %v", err)
		} else {
			defer sentry.Flush(2 * time.Second)
			log.Println("[sentry] initialized")
		}
	}

	r := chi.NewRouter()

	r.Use(chimiddleware.RequestID)
	r.Use(chimiddleware.Logger)
	r.Use(chimiddleware.Recoverer)
	r.Use(chimiddleware.Heartbeat("/ping"))
	r.Use(sentryhttp.New(sentryhttp.Options{Repanic: true}).Handle)

	authURL, _ := url.Parse("http://auth-service:8001")
	catalogURL, _ := url.Parse("http://catalog-service:8002")
	bookingURL, _ := url.Parse("http://booking-service:8003")
	reviewURL, _ := url.Parse("http://review-service:8004")

	authProxy := httputil.NewSingleHostReverseProxy(authURL)
	catalogProxy := httputil.NewSingleHostReverseProxy(catalogURL)
	bookingProxy := httputil.NewSingleHostReverseProxy(bookingURL)
	reviewProxy := httputil.NewSingleHostReverseProxy(reviewURL)

	r.Handle("/api/v1/auth/*", proxyHandler(authProxy))
	r.Handle("/api/v1/restaurants/{id}/reviews", proxyHandler(reviewProxy))
	r.Handle("/api/v1/catalog/*", proxyHandler(catalogProxy))

	r.Route("/api/v1/bookings", func(r chi.Router) {
		r.Use(middleware.AuthMiddleware)
		r.HandleFunc("/*", proxyHandler(bookingProxy))
	})

	r.Route("/api/v1/reviews", func(r chi.Router) {
		r.Use(middleware.AuthMiddleware)
		r.Post("/", proxyHandler(reviewProxy))
	})

	r.Get("/api/v1/debug-sentry", func(w http.ResponseWriter, r *http.Request) {
		sentry.CaptureMessage(fmt.Sprintf("test event from gateway at %s", time.Now()))
		w.WriteHeader(http.StatusOK)
	})

	log.Println("API Gateway starting on :8080...")
	http.ListenAndServe(":8080", r)
}
