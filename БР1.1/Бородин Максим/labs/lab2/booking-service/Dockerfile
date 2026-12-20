FROM golang:1.22-alpine AS builder
WORKDIR /src/booking-service
COPY shared/go.mod shared/go.sum ../shared/
COPY booking-service/go.mod booking-service/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY shared/ ../shared/
COPY booking-service/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build CGO_ENABLED=0 go build -o /booking-service ./cmd/server

FROM alpine:3.22
RUN apk add --no-cache ca-certificates
WORKDIR /app
COPY --from=builder /booking-service .
USER 65532:65532
EXPOSE 8083
ENTRYPOINT ["/app/booking-service"]
