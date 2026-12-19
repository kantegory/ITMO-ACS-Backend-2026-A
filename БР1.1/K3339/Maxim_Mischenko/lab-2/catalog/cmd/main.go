package main

import (
	"catalog/internal/client"
	"catalog/internal/handler"
	"catalog/internal/repository"
	"catalog/internal/service"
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
		log.Fatalf("Failed to connect to Catalog DB: %v", err)
	}
	defer db.Close()

	repo := repository.NewCatalogRepository(db)
	go service.StartRatingWorker(repo)
	bookingCli := &client.BookingClient{BaseURL: os.Getenv("BOOKING_SERVICE_URL")}
	h := handler.NewCatalogHandler(repo, bookingCli)

	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Heartbeat("/ping"))
	r.Use(sentryhttp.New(sentryhttp.Options{Repanic: true}).Handle)

	r.Route("/api/v1/catalog", func(r chi.Router) {
		r.Get("/restaurants", h.ListRestaurants)
		r.Get("/restaurants/{id}", h.GetRestaurant)
		r.Get("/restaurants/{id}/menu", h.GetRestaurantMenu)
		r.Get("/restaurants/{id}/tables", h.GetRestaurantTables)
	})

	r.Get("/api/v1/catalog/debug-sentry", func(w http.ResponseWriter, r *http.Request) {
		sentry.CaptureMessage(fmt.Sprintf("test event from catalog service at %s", time.Now()))
		w.WriteHeader(http.StatusOK)
	})

	r.Route("/internal", func(r chi.Router) {
		r.Get("/tables/{id}", h.InternalGetTable)
		r.Post("/restaurants/{id}/rating", h.InternalUpdateRestaurantRating)
	})

	log.Println("Catalog Service starting on :8002...")
	if err := http.ListenAndServe(":8002", r); err != nil {
		log.Fatalf("Could not start server: %v", err)
	}
}
