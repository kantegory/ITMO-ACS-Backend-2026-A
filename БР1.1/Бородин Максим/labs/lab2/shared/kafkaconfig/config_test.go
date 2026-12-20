package kafkaconfig

import (
	"context"
	"testing"
)

func TestFromEnv(t *testing.T) {
	for _, k := range []string{"KAFKA_USERNAME", "KAFKA_PASSWORD", "KAFKA_CA_FILE", "KAFKA_BROKERS"} {
		t.Setenv(k, "")
	}
	cfg, err := FromEnv("one:9092, two:9092")
	if err != nil || len(cfg.Brokers) != 2 || cfg.Brokers[1] != "two:9092" || cfg.Dialer.TLS != nil {
		t.Fatalf("local config: %v, %v", cfg, err)
	}
	if err := Ping(context.Background()); err != nil {
		t.Fatal(err)
	}
	t.Setenv("KAFKA_USERNAME", "booking")
	if _, err := FromEnv("one:9091"); err == nil {
		t.Fatal("accepted partial credentials")
	}
	if _, err := FromEnv(" , "); err == nil {
		t.Fatal("accepted empty brokers")
	}
}
