package main

import (
	"auth/internal/handler"
	"auth/internal/repository"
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
		log.Fatalf("Failed to connect to Auth DB: %v", err)
	}
	defer db.Close()

	repo := repository.NewAuthRepository(db)
	h := handler.NewAuthHandler(repo)

	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Heartbeat("/ping"))
	r.Use(sentryhttp.New(sentryhttp.Options{Repanic: true}).Handle)

	r.Route("/api/v1/auth", func(r chi.Router) {
		r.Post("/register", h.Register)
		r.Post("/login", h.Login)
	})

	r.Get("/api/v1/auth/debug-sentry", func(w http.ResponseWriter, r *http.Request) {
		sentry.CaptureMessage(fmt.Sprintf("test event from auth service at %s", time.Now()))
		w.WriteHeader(http.StatusOK)
	})

	r.Route("/internal", func(r chi.Router) {
		r.Get("/users/{id}", h.InternalGetUser)
	})

	log.Println("Auth Service starting on :8001...")
	if err := http.ListenAndServe(":8001", r); err != nil {
		log.Fatalf("Could not start server: %v", err)
	}
}
