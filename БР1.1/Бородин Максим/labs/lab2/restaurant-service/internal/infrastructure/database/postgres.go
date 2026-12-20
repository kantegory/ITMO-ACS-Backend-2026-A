package database

import (
	"database/sql"
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"time"

	_ "github.com/lib/pq"
)

const (
	maxOpenConns    = 25
	maxIdleConns    = 5
	connMaxLifetime = 5 * time.Minute
)

type PostgresDB struct {
	db *sql.DB
}

func NewPostgresDB(host string, port int, user, password, dbName, sslMode string) (*PostgresDB, error) {
	u := url.URL{Scheme: "postgres", Host: net.JoinHostPort(host, strconv.Itoa(port)), User: url.UserPassword(user, password), Path: "/" + dbName}
	query := url.Values{"sslmode": {sslMode}}
	if ca := os.Getenv("DB_SSLROOTCERT"); ca != "" {
		query.Set("sslrootcert", ca)
	}
	u.RawQuery = query.Encode()
	dsn := u.String()

	db, err := sql.Open("postgres", dsn)
	if err != nil {
		return nil, fmt.Errorf("open postgres: %w", err)
	}

	db.SetMaxOpenConns(maxOpenConns)
	db.SetMaxIdleConns(maxIdleConns)
	db.SetConnMaxLifetime(connMaxLifetime)

	if err := db.Ping(); err != nil {
		return nil, fmt.Errorf("ping postgres: %w", err)
	}

	return &PostgresDB{db: db}, nil
}

func (p *PostgresDB) DB() *sql.DB {
	return p.db
}

func (p *PostgresDB) Close() error {
	return p.db.Close()
}
