
.PHONY: up down restart logs logs-api shell db-shell generate migrate seed install setup test-integration bench

# Docker
up:
	docker compose up -d

down:
	docker compose down

restart:
	docker compose restart

logs:
	docker compose logs -f

logs-api:
	docker compose logs -f api

# Shell access
shell:
	docker compose exec api sh

db-shell:
	docker compose exec db sh -c 'psql -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"'

# Bun / Prisma
install:
	docker compose exec api bun install

generate:
	docker compose exec api bun db:generate

migrate:
	docker compose exec api bun db:migrate

seed:
	docker compose exec api bun db:seed

# Tests
test-integration:
	docker compose exec api bun run test:integration

# Benchmarks
bench:
	docker compose exec api bun run bench

# Setup
setup: up install generate migrate seed
