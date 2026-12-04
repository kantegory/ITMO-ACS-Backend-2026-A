package docs

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func serve(path string) *httptest.ResponseRecorder {
	mux := http.NewServeMux()
	Register(mux)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	return rec
}

func TestSpecIsServed(t *testing.T) {
	rec := serve("/openapi.yaml")
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d", rec.Code)
	}
	if !strings.HasPrefix(rec.Body.String(), "openapi: 3.1.0") {
		t.Fatalf("unexpected body start")
	}
	if !strings.HasPrefix(rec.Header().Get("Content-Type"), "application/yaml") {
		t.Fatalf("unexpected content type %q", rec.Header().Get("Content-Type"))
	}
}

func TestUIIsServed(t *testing.T) {
	rec := serve("/api-docs")
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d", rec.Code)
	}
	body := rec.Body.String()
	if !strings.Contains(body, "SwaggerUIBundle") || !strings.Contains(body, "/openapi.yaml") {
		t.Fatalf("swagger ui page is incomplete")
	}
	if !strings.HasPrefix(rec.Header().Get("Content-Type"), "text/html") {
		t.Fatalf("unexpected content type %q", rec.Header().Get("Content-Type"))
	}
}

func TestSpecDescribesAllRoutes(t *testing.T) {
	body := string(spec)
	paths := []string{
		"/api/v1/auth/register",
		"/api/v1/auth/login",
		"/api/v1/categories",
		"/api/v1/vacancies:",
		"/api/v1/vacancies/{id}",
		"/api/v1/resumes:",
		"/api/v1/resumes/{id}",
		"/api/v1/applications:",
		"/api/v1/employer/applications",
		"/api/v1/applications/{id}/status",
		"/api/v1/profile",
	}
	for _, p := range paths {
		if !strings.Contains(body, p) {
			t.Errorf("path %s is missing in spec", p)
		}
	}
}
