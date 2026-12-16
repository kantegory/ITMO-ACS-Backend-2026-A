// Package docs serves the API contracts and a self-contained Swagger UI.
package docs

import (
	"embed"
	"io/fs"
	"net/http"

	"github.com/go-chi/chi/v5"
	swaggerFiles "github.com/swaggo/files/v2"
)

//go:embed index.html openapi.yaml services/*.yaml
var files embed.FS

// Mount exposes documentation only. Service requests still go through the public gateway routes.
func Mount(r chi.Router) {
	page := asset(files, "index.html", "text/html; charset=utf-8")
	r.Get("/api-docs", page)
	r.Get("/api-docs/", page)
	r.Get("/api-docs/swagger-ui.css", asset(swaggerFiles.FS, "swagger-ui.css", "text/css; charset=utf-8"))
	r.Get("/api-docs/swagger-ui-bundle.js", asset(swaggerFiles.FS, "swagger-ui-bundle.js", "text/javascript; charset=utf-8"))
	r.Get("/openapi.yaml", asset(files, "openapi.yaml", "application/yaml; charset=utf-8"))
	for _, name := range []string{"identity", "catalog", "recipe", "blog", "engagement"} {
		r.Get("/services/"+name+".yaml", asset(files, "services/"+name+".yaml", "application/yaml; charset=utf-8"))
	}
}

func asset(source fs.FS, name, contentType string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", contentType)
		http.ServeFileFS(w, r, source, name)
	}
}
