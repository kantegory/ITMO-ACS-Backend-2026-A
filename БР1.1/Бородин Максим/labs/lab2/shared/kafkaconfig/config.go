package kafkaconfig

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/segmentio/kafka-go"
	"github.com/segmentio/kafka-go/sasl/scram"
)

type Config struct {
	Brokers []string
	Dialer  *kafka.Dialer
}

func FromEnv(brokers string) (Config, error) {
	d := &kafka.Dialer{Timeout: 5 * time.Second}
	cfg := Config{Dialer: d}
	for _, addr := range strings.Split(brokers, ",") {
		if addr = strings.TrimSpace(addr); addr != "" {
			cfg.Brokers = append(cfg.Brokers, addr)
		}
	}
	if len(cfg.Brokers) == 0 {
		return Config{}, errors.New("empty KAFKA_BROKERS")
	}
	user, pass, ca := os.Getenv("KAFKA_USERNAME"), os.Getenv("KAFKA_PASSWORD"), os.Getenv("KAFKA_CA_FILE")
	if user == "" && pass == "" && ca == "" {
		return cfg, nil
	}
	if user == "" || pass == "" || ca == "" {
		return Config{}, errors.New("set KAFKA_USERNAME, KAFKA_PASSWORD and KAFKA_CA_FILE together")
	}
	data, err := os.ReadFile(ca)
	if err != nil {
		return Config{}, fmt.Errorf("read kafka CA: %w", err)
	}
	roots := x509.NewCertPool()
	if !roots.AppendCertsFromPEM(data) {
		return Config{}, errors.New("invalid kafka CA")
	}
	d.TLS = &tls.Config{RootCAs: roots, MinVersion: tls.VersionTLS12}
	d.SASLMechanism, err = scram.Mechanism(scram.SHA512, user, pass)
	if err != nil {
		return Config{}, err
	}
	return cfg, nil
}

func (c Config) Ping(ctx context.Context) error {
	var last error
	for _, addr := range c.Brokers {
		conn, err := c.Dialer.DialContext(ctx, "tcp", addr)
		if err == nil {
			return conn.Close()
		}
		last = err
		if ctx.Err() != nil {
			return ctx.Err()
		}
	}
	return last
}

func Ping(ctx context.Context) error {
	brokers := os.Getenv("KAFKA_BROKERS")
	if brokers == "" {
		return nil
	}
	cfg, err := FromEnv(brokers)
	if err != nil {
		return err
	}
	return cfg.Ping(ctx)
}
