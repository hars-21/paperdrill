
.PHONY: setup test

setup:
	@echo "Setting up the project..."
	bun install

	@echo "Setting up database..."
	docker compose up -d --wait

	bun run db:generate
	bun run db:migrate
	bun run db:seed

	@echo "Starting the application..."
	bun run dev

test:
	@echo "Setting up test environment..."
	bun run test:env

	@echo "Running unit tests..."
	bun run test

	@echo "Running integration tests..."
	bun run test:integration
