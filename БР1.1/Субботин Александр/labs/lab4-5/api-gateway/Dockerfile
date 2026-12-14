# сборка всегда на платформе сборщика, Go кросс-компилирует под целевую
# (например, на Mac arm64 → сервер linux/amd64 без эмуляции)
FROM --platform=$BUILDPLATFORM golang:1.25-alpine AS builder

ARG TARGETOS=linux
ARG TARGETARCH
# версия сборки (git sha в CI, тег образа в kind) — отдаётся в /health
ARG APP_VERSION=dev
ENV GOTOOLCHAIN=local

WORKDIR /build

COPY go.mod go.sum ./
RUN go mod download

COPY . .

RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w -X main.version=${APP_VERSION}" -o /app ./src/service

FROM alpine:3.20

# привязка пакета GHCR к репозиторию: без неё GITHUB_TOKEN может создать пакет,
# но не может перезаписать его при следующем деплое (permission_denied: write_package)
LABEL org.opencontainers.image.source="https://github.com/ZZISST/ITMO-ACS-Backend-2026-A" \
      org.opencontainers.image.title="rental-api-gateway" \
      org.opencontainers.image.description="Сервис аренды недвижимости: api-gateway"

# ca-certificates — для HTTPS до Sentry, tzdata — корректное время в логах
RUN apk add --no-cache ca-certificates tzdata \
    && adduser -D -H -u 10001 app

WORKDIR /app

COPY --from=builder /app ./server

USER app

EXPOSE 8080

CMD ["./server"]
