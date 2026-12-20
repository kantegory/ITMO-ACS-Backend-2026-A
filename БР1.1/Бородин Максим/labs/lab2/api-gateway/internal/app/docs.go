package app

import (
	"net/http"
	"os"

	"github.com/go-chi/chi/v5"
)

func docs(r chi.Router) {
	dir := os.Getenv("SWAGGER_DIR")
	if dir == "" {
		dir = "/app/swagger"
	}
	r.Get("/api-docs", func(w http.ResponseWriter, req *http.Request) {
		http.Redirect(w, req, "/api-docs/", http.StatusMovedPermanently)
	})
	r.Handle("/api-docs/*", http.StripPrefix("/api-docs/", http.FileServer(http.Dir(dir))))
}
