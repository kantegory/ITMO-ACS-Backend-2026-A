FROM node:22-alpine AS docs
RUN npm install --prefix /ui --ignore-scripts --no-fund --no-audit swagger-ui-dist@5.36.0

FROM golang:1.22-alpine AS builder
WORKDIR /src/api-gateway
COPY labs/lab2/shared/go.mod labs/lab2/shared/go.sum ../shared/
COPY labs/lab2/api-gateway/go.mod labs/lab2/api-gateway/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY labs/lab2/shared/ ../shared/
COPY labs/lab2/api-gateway/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build CGO_ENABLED=0 go build -o /api-gateway ./cmd/server

FROM alpine:3.22
RUN apk add --no-cache ca-certificates
WORKDIR /app
COPY --from=builder /api-gateway .
COPY --from=docs /ui/node_modules/swagger-ui-dist/swagger-ui.css /ui/node_modules/swagger-ui-dist/swagger-ui-bundle.js ./swagger/
COPY labs/lab2/api-gateway/docs/index.html homeworks/hw9/docs/openapi.yaml ./swagger/
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/app/api-gateway"]
