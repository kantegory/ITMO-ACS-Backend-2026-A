package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/segmentio/kafka-go"

	"github.com/borodin-maksim/restaurant-booking/shared/kafkaconfig"
	"github.com/borodin-maksim/restaurant-booking/shared/observability"
)

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	defer observability.InitSentry(log, "notification-service")()

	brokers := env("KAFKA_BROKERS", "kafka:9092")
	topic := env("KAFKA_TOPIC", "bookings")
	groupID := env("KAFKA_GROUP_ID", "notification-service")

	cfg, err := kafkaconfig.FromEnv(brokers)
	if err != nil {
		log.Error("configure kafka", "error", err)
		os.Exit(1)
	}
	reader := kafka.NewReader(kafka.ReaderConfig{
		Brokers:     cfg.Brokers,
		Dialer:      cfg.Dialer,
		Topic:       topic,
		GroupID:     groupID,
		StartOffset: kafka.FirstOffset,
	})
	defer reader.Close()

	log.Info("notification-service started", "brokers", brokers, "topic", topic, "group", groupID)

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	server := &http.Server{
		Addr:              env("SERVER_HOST", "0.0.0.0") + ":" + env("SERVER_PORT", "8084"),
		Handler:           observability.Handler(nil, cfg.Ping),
		ReadHeaderTimeout: 5 * time.Second,
	}
	defer server.Close()
	go func() {
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Error("monitoring server failed", "error", err)
			os.Exit(1)
		}
	}()

	for {
		msg, err := reader.ReadMessage(ctx)
		if err != nil {
			if ctx.Err() != nil {
				log.Info("shutting down")
				return
			}
			observability.RecordEvent(err)
			log.Error("read message failed", "error", err)
			continue
		}

		var evt map[string]any
		if err := json.Unmarshal(msg.Value, &evt); err != nil {
			observability.RecordEvent(err)
			log.Error("invalid event json", "error", err)
			continue
		}

		observability.RecordEvent(nil)
		log.Info("NOTIFICATION",
			"event", evt["event"],
			"booking_id", evt["booking_id"],
			"user_id", evt["user_id"],
			"table_id", evt["table_id"],
			"booked_date", evt["booked_date"],
			"partition", msg.Partition,
			"offset", msg.Offset,
		)
	}
}

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
