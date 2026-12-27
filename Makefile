.PHONY: build run dev generate check-generated migrate-up migrate-down docker-up docker-down tidy frontend test format lint openapi-lint seed clean

GOPATH := $(shell go env GOPATH)
SQLC := $(GOPATH)/bin/sqlc
VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
COMMIT ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo unknown)
BUILD_TIME ?= $(shell date -u +"%Y-%m-%dT%H:%M:%SZ")
LDFLAGS := -X github.com/atbeta/picfast/internal/version.Version=$(VERSION) -X github.com/atbeta/picfast/internal/version.Commit=$(COMMIT) -X github.com/atbeta/picfast/internal/version.BuildTime=$(BUILD_TIME)

## Development

dev:
	@echo "Starting development environment..."
	@echo "1. Ensure Postgres is running (make docker-up or use local Postgres)"
	@echo "2. Migrations run automatically when the backend starts"
	@echo "3. Optional: seed development data (make seed)"
	@echo "4. Start backend:  go run ./cmd/picfast"
	@echo "5. Start frontend: cd web && pnpm dev"

seed:
	go run ./cmd/seed

## Build

frontend:
	cd web && pnpm build

build:
	go build -ldflags "$(LDFLAGS)" -o ./bin/picfast ./cmd/picfast

build-slim:
	CGO_ENABLED=0 go build -tags novips -ldflags "$(LDFLAGS)" -o ./bin/picfast-slim ./cmd/picfast

build-full: frontend build

run: build
	./bin/picfast

## Code generation

generate: $(SQLC)
	$(SQLC) generate
	go run ./scripts/gen-skin-contract

check-generated: generate
	git diff --exit-code -- internal/sqlc
	go run ./scripts/gen-skin-contract -check

SQLC_VERSION ?= v1.31.1

$(SQLC):
	go install github.com/sqlc-dev/sqlc/cmd/sqlc@$(SQLC_VERSION)

## Database

migrate-up:
	migrate -path migrations -database "postgres://picfast:picfast@localhost:5432/picfast?sslmode=disable" up

migrate-down:
	migrate -path migrations -database "postgres://picfast:picfast@localhost:5432/picfast?sslmode=disable" down 1

## Quality

format:
	gofmt -w ./internal ./cmd
	cd web && pnpm exec eslint . --fix

lint:
	go vet ./...
	cd web && pnpm lint
	cd web && pnpm exec tsc -b --pretty false

openapi-lint:
	pnpm --package=@redocly/cli@2.59.0 dlx redocly lint --config .redocly.yaml api/openapi.yaml

## Dependencies

tidy:
	go mod tidy

## Docker

docker-up:
	docker compose -f docker/docker-compose.dev.yml up --build -d

docker-down:
	docker compose -f docker/docker-compose.dev.yml down

docker-logs:
	docker compose -f docker/docker-compose.dev.yml logs -f app

image-slim:
	docker build -f docker/Dockerfile.slim -t picfast:slim-local .

## Testing

test:
	go test -v -count=1 ./...

test-slim:
	CGO_ENABLED=0 go test -tags novips -count=1 ./internal/service/... ./internal/handler/... ./cmd/picfast/...

docker-test-db:
	docker run -d --name picfast-test-db -e POSTGRES_USER=picfast -e POSTGRES_PASSWORD=picfast -e POSTGRES_DB=picfast_test -p 5433:5432 postgres:16-alpine

## Cleanup

clean:
	rm -rf bin/ data/ web-dist/ web/dist/
