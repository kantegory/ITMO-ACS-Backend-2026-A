package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/segmentio/kafka-go"
)

func getEnv(key, fallback string) string {
	if value, exists := os.LookupEnv(key); exists {
		return value
	}
	return fallback
}

func main() {
	broker := getEnv("KAFKA_BROKER", "kafka:9092")
	healthPort := getEnv("HEALTH_PORT", "8085")
	topics := []string{"user-events", "job-events"}

	log.Printf("Сервис уведомлений запускается... Брокер: %s", broker)

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		conn, err := net.DialTimeout("tcp", broker, 2*time.Second)
		if err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"status":"error","kafka":"down"}`))
			return
		}
		_ = conn.Close()
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":"ok","kafka":"up"}`))
	})

	srv := &http.Server{
		Addr:    ":" + healthPort,
		Handler: mux,
	}
	go func() {
		log.Printf("Healthcheck HTTP сервер запущен на порту %s", healthPort)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Printf("Ошибка HTTP сервера healthcheck: %v", err)
		}
	}()

	sigs := make(chan os.Signal, 1)
	signal.Notify(sigs, syscall.SIGINT, syscall.SIGTERM)
	go func() {
		<-sigs
		log.Println("Завершение работы...")
		cancel()
	}()

	for _, topic := range topics {
		go consumeTopic(ctx, broker, topic)
	}

	<-ctx.Done()
	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer shutdownCancel()
	_ = srv.Shutdown(shutdownCtx)
}

func consumeTopic(ctx context.Context, broker, topic string) {
	r := kafka.NewReader(kafka.ReaderConfig{
		Brokers: []string{broker},
		Topic:   topic,
		GroupID: "notification-service-group",
	})

	defer r.Close()

	log.Printf("Начато прослушивание топика: %s", topic)

	for {
		m, err := r.ReadMessage(ctx)
		if err != nil {
			if ctx.Err() != nil {
				return
			}
			log.Printf("Ошибка чтения сообщения из топика %s: %v", topic, err)
			continue
		}

		handleMessage(m)
	}
}

func handleMessage(m kafka.Message) {
	var payload map[string]interface{}
	if err := json.Unmarshal(m.Value, &payload); err != nil {
		log.Printf("Не удалось распарсить сообщение из топика %s: %v", m.Topic, err)
		return
	}

	eventType, _ := payload["event_type"].(string)

	switch eventType {
	case "UserRegistered":
		email, _ := payload["email"].(string)
		role, _ := payload["role"].(string)
		fmt.Printf("[NOTIFICATION] Отправка приветственного письма для %s (Роль: %s)\n", email, role)

	case "ApplicationSubmitted":
		jobID, _ := payload["job_id"].(string)
		resumeID, _ := payload["resume_id"].(string)
		employerID, _ := payload["employer_id"].(string) // from job
		fmt.Printf("[NOTIFICATION] Работодатель %s: Новый отклик на вакансию %s с резюме %s\n", employerID, jobID, resumeID)

	case "ApplicationStatusChanged":
		appID, _ := payload["application_id"].(string)
		status, _ := payload["status"].(string)
		jobSeekerID, _ := payload["job_seeker_id"].(string)
		fmt.Printf("[NOTIFICATION] Соискатель %s: Статус вашего отклика %s изменен на %s\n", jobSeekerID, appID, status)

	default:
		log.Printf("Неизвестный тип события: %s", eventType)
	}
}
