FROM golang:1.22-alpine AS builder
WORKDIR /src/restaurant-service
COPY shared/go.mod shared/go.sum ../shared/
COPY restaurant-service/go.mod restaurant-service/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY shared/ ../shared/
COPY restaurant-service/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build CGO_ENABLED=0 go build -o /restaurant-service ./cmd/server

FROM alpine:3.22
RUN apk add --no-cache ca-certificates
WORKDIR /app
COPY --from=builder /restaurant-service .
USER 65532:65532
EXPOSE 8082
ENTRYPOINT ["/app/restaurant-service"]
