package main

import (
	"booking/internal/client"
	"booking/internal/handler"
	"booking/internal/repository"
	"fmt"
	"log"
	"net/http"
	"os"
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
		log.Fatalf("Failed to connect to Booking DB: %v", err)
	}
	defer db.Close()

	repo := repository.NewBookingRepository(db)
	catalogCli := &client.CatalogClient{BaseURL: os.Getenv("CATALOG_SERVICE_URL")}
	h := handler.NewBookingHandler(repo, catalogCli)

	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Heartbeat("/ping"))
	r.Use(sentryhttp.New(sentryhttp.Options{Repanic: true}).Handle)

	r.Post("/api/v1/bookings", h.Create)
	r.Get("/api/v1/bookings", h.Get)
	r.Get("/internal/restaurants/{id}/busy-tables", h.GetInternalBusyTables)

	r.Get("/api/v1/bookings/debug-sentry", func(w http.ResponseWriter, r *http.Request) {
		sentry.CaptureMessage(fmt.Sprintf("test event from booking service at %s", time.Now()))
		w.WriteHeader(http.StatusOK)
	})

	log.Println("Catalog Service starting on :8003...")
	if err := http.ListenAndServe(":8003", r); err != nil {
		log.Fatalf("Could not start server: %v", err)
	}
}
