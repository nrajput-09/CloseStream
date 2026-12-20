.PHONY: up down logs migrate seed reset-db test lint typecheck

up:
	docker compose up -d --build

up-livekit:
	docker compose --profile livekit up -d --build

down:
	docker compose down

logs:
	docker compose logs -f api worker

migrate:
	alembic upgrade head

seed:
	python -m app.db.seed

reset-db:
	alembic downgrade base
	alembic upgrade head
	python -m app.db.seed

test:
	pytest --cov=app --cov-report=term-missing

lint:
	ruff check app tests

typecheck:
	mypy app
