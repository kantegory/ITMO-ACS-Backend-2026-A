package docs

import _ "embed"

// SwaggerJSON — спецификация, сгенерированная protoc-gen-openapiv2 (gRPC-часть API).
//
//go:embed swagger.swagger.json
var SwaggerJSON []byte

// OpenAPIYAML — полная спецификация публичного API (OpenAPI 3.0, ДЗ9):
// homeworks/hw9/docs/openapi/rental-api.yaml.
//
//go:embed openapi.yaml
var OpenAPIYAML []byte
