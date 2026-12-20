FROM golang:1.22-alpine AS builder
WORKDIR /src/auth-service
COPY shared/go.mod shared/go.sum ../shared/
COPY auth-service/go.mod auth-service/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY shared/ ../shared/
COPY auth-service/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build CGO_ENABLED=0 go build -o /auth-service ./cmd/server

FROM alpine:3.22
RUN apk add --no-cache ca-certificates
WORKDIR /app
COPY --from=builder /auth-service .
USER 65532:65532
EXPOSE 8081
ENTRYPOINT ["/app/auth-service"]
