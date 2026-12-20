SERVICES := api-gateway auth-service restaurant-service booking-service notification-service
MODULES := shared $(SERVICES)

.PHONY: test build vet check up down logs

build: FLAGS = -o /dev/null

test build vet:
	@set -e; for module in $(MODULES); do \
		echo "==> $$module: go $@ $(FLAGS) ./..."; \
		(cd $$module && go $@ $(FLAGS) ./...); \
	done

check: test build vet

up:
	docker compose up --build

down:
	docker compose down

logs:
	docker compose logs -f
