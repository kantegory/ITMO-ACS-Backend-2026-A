package main

import (
	"fmt"
	"log"
	"net/http"
	"os"
	"review/internal/client"
	"review/internal/handler"
	"review/internal/repository"
	"time"

	"github.com/getsentry/sentry-go"
	sentryhttp "github.com/getsentry/sentry-go/http"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
)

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

	db, err := sqlx.Connect("postgres", os.Getenv("DATABASE_URL"))
	if err != nil {
		log.Fatalf("Failed to connect to Review DB: %v", err)
	}
	defer db.Close()

	catalogURL := os.Getenv("CATALOG_SERVICE_URL")
	repo := repository.NewReviewRepository(db, catalogURL)
	authCli := client.NewAuthClient(os.Getenv("AUTH_SERVICE_URL"))
	h := handler.NewReviewHandler(repo, authCli)

	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Heartbeat("/ping"))
	r.Use(sentryhttp.New(sentryhttp.Options{Repanic: true}).Handle)

	r.Route("/api/v1", func(r chi.Router) {
		r.Get("/restaurants/{id}/reviews", h.GetByRestaurant)
		r.Post("/reviews", h.Create)
	})

	r.Get("/api/v1/debug-sentry", func(w http.ResponseWriter, r *http.Request) {
		sentry.CaptureMessage(fmt.Sprintf("test event from review service at %s", time.Now()))
		w.WriteHeader(http.StatusOK)
	})

	log.Println("Review Service starting on :8004...")
	http.ListenAndServe(":8004", r)
}
