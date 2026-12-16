package docs_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"gopkg.in/yaml.v3"

	"recipehub/internal/config"
	"recipehub/internal/transport/http/blog"
	"recipehub/internal/transport/http/catalog"
	"recipehub/internal/transport/http/engagement"
	"recipehub/internal/transport/http/gateway"
	"recipehub/internal/transport/http/identity"
	"recipehub/internal/transport/http/recipe"
)

func get(t *testing.T, handler http.Handler, path, contentType string) []byte {
	t.Helper()
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
	if w.Code != http.StatusOK || !strings.HasPrefix(w.Header().Get("Content-Type"), contentType) || w.Body.Len() == 0 {
		t.Fatalf("GET %s: status %d, type %q, bytes %d", path, w.Code, w.Header().Get("Content-Type"), w.Body.Len())
	}
	return w.Body.Bytes()
}

func TestSwaggerUI(t *testing.T) {
	r := gateway.NewRouter(config.ServiceConfig{})
	for _, path := range []string{"/api-docs", "/api-docs/"} {
		page := string(get(t, r, path, "text/html"))
		for _, want := range []string{"SwaggerUIBundle", "/openapi.yaml", "/api-docs/swagger-ui.css", "/api-docs/swagger-ui-bundle.js"} {
			if !strings.Contains(page, want) {
				t.Errorf("%s is missing %q", path, want)
			}
		}
	}
	get(t, r, "/api-docs/swagger-ui.css", "text/css")
	get(t, r, "/api-docs/swagger-ui-bundle.js", "text/javascript")
	for _, path := range []string{"/internal/v1/users/1", "/services/unknown.yaml", "/api-docs/docs.go"} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		if w.Code != http.StatusNotFound {
			t.Errorf("GET %s: got %d, want 404", path, w.Code)
		}
	}
}

type paths map[string]map[string]yaml.Node

func readSpec(t *testing.T, r http.Handler, url string) paths {
	t.Helper()
	var doc struct {
		OpenAPI string
		Paths   paths
	}
	if err := yaml.Unmarshal(get(t, r, url, "application/yaml"), &doc); err != nil {
		t.Fatal(err)
	}
	if doc.OpenAPI != "3.1.0" {
		t.Fatalf("%s: unexpected OpenAPI version %q", url, doc.OpenAPI)
	}
	return doc.Paths
}

// Walk the actual chi routes without running handlers or connecting to a database.
func TestContractsMatchRouters(t *testing.T) {
	cfg := config.ServiceConfig{}
	r := gateway.NewRouter(cfg)
	public := readSpec(t, r, "/openapi.yaml")
	if _, ok := public["/healthz"]["get"]; !ok {
		t.Error("missing Gateway health check")
	}
	delete(public, "/healthz")
	services := map[string]http.Handler{
		"identity":   identity.NewRouter(cfg, nil),
		"catalog":    catalog.NewRouter(cfg, nil),
		"recipe":     recipe.NewRouter(cfg, nil),
		"blog":       blog.NewRouter(cfg, nil),
		"engagement": engagement.NewRouter(cfg, nil),
	}
	for name, handler := range services {
		t.Run(name, func(t *testing.T) {
			spec := readSpec(t, r, "/services/"+name+".yaml")
			// Each service shares its public Path Items with the Gateway.
			for path, item := range spec {
				if !strings.HasPrefix(path, "/api/v1/") {
					continue
				}
				want := "../openapi.yaml#/paths/" + strings.ReplaceAll(path, "/", "~1")
				if item["$ref"].Value != want || public[path] == nil {
					t.Fatalf("%s: expected reference to %s", path, want)
				}
				spec[path] = public[path]
				delete(public, path)
			}
			err := chi.Walk(handler.(chi.Routes), func(method, path string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
				key := strings.ToLower(method)
				op, ok := spec[path][key]
				if !ok {
					t.Errorf("missing operation %s %s", method, path)
					return nil
				}
				if strings.HasPrefix(path, "/internal/") {
					var operation struct{ Security []map[string][]string }
					if err := op.Decode(&operation); err != nil || len(operation.Security) != 1 || operation.Security[0]["ServiceToken"] == nil {
						t.Errorf("%s %s must require ServiceToken", method, path)
					}
				}
				delete(spec[path], key)
				return nil
			})
			if err != nil {
				t.Fatal(err)
			}
			for path, methods := range spec {
				for key := range methods {
					t.Errorf("undelivered operation %s %s", key, path)
				}
			}
		})
	}
	for path := range public {
		t.Errorf("no service owns %s", path)
	}
}
