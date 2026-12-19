DCOMP =			./docker-compose.yml

ENV_FILE = .env
ENV_SECRET_FILE = .env.secrets

COMPOSE = docker compose -f $(DCOMP) \
	--env-file $(ENV_FILE) \
	--env-file $(ENV_SECRET_FILE)

# Development: Vite dev server behind the proxy, backend with reload and the
# source bind-mounted. Also used by the backend lint and check targets, so they
# see the working tree rather than the code copied into the image.
COMPOSE_DEV = $(COMPOSE) -f docker-compose.dev.yml

CADDY_ROOT_CERT = /data/caddy/pki/authorities/local/root.crt

# Default target: `make` alone creates the env files, builds the images,
# starts the application in production mode (frontend built and served by the
# proxy, backend without reload) and exports the local CA certificate. The steps are
# sub-makes rather than prerequisites, so they keep this order under `make -j`.
all:
	$(MAKE) setup
	$(MAKE) up
	$(MAKE) cert
	@echo "Application running at $$(grep '^PUBLIC_ORIGIN=' $(ENV_FILE) | cut -d= -f2-)"
	@echo "Import caddy-root.crt as a trusted root CA to avoid certificate warnings."

ensure-env:
	./scripts/env.sh ensure

rotate-2fa-key:
	./scripts/env.sh rotate-2fa-key

setup: ensure-env
	$(MAKE) build

# --profile dev: also rebuilds the Vite image, which the frontend test and
# check targets run in even when the stack is in production mode.
build: ensure-env
	$(COMPOSE) --profile dev build

# Copy the proxy's local CA certificate out, to import it into a browser.
# Starts only the proxy if it is not running (Caddy creates its CA on startup,
# without needing the other services), and retries while the CA is created.
# The certificate goes through a temporary file, so a failed or empty copy
# never replaces a good one. An existing proxy container, running or stopped,
# is reused as it is, so this doesn't switch a `make dev` stack to production.
cert: ensure-env
	@if $(COMPOSE) ps --all --quiet proxy | grep -q .; then \
		$(COMPOSE) start proxy; \
	else \
		$(COMPOSE) up -d --no-deps proxy; \
	fi
	@for i in $$(seq 1 30); do \
		$(COMPOSE) cp proxy:$(CADDY_ROOT_CERT) caddy-root.crt.tmp >/dev/null 2>&1 \
			&& test -s caddy-root.crt.tmp \
			&& mv caddy-root.crt.tmp caddy-root.crt \
			&& echo "Wrote caddy-root.crt" && exit 0; \
		sleep 1; \
	done; \
	rm -f caddy-root.crt.tmp; \
	echo "Could not read Caddy's root certificate" >&2; exit 1

check-frontend: ensure-env
	$(COMPOSE) run --rm frontend npm run build

lint-backend: ensure-env
	$(COMPOSE_DEV) run --rm backend \
		python -m ruff check app tests

lint-backend-fix: ensure-env
	$(COMPOSE_DEV) run --rm backend \
		python -m ruff check app tests --fix

check-backend: ensure-env
	$(COMPOSE_DEV) run --rm backend \
		python -m compileall -q /app/app
	$(COMPOSE_DEV) run --rm backend \
		python -c "import app.main"
	$(MAKE) lint-backend

check: ensure-env check-frontend check-backend

dead-code: ensure-env
	$(COMPOSE_DEV) run --rm backend \
		python -m vulture app tests --min-confidence 100

migrate-db: ensure-env
	./scripts/db.sh migrate

check-users-table: ensure-env
	./scripts/db.sh check-users

check-2fa-migration: ensure-env
	./scripts/db.sh check-2fa

# Production mode. Removes the Vite dev server if `make dev` started it, and
# rebuilds the images so the served frontend and backend match the working tree.
up: ensure-env
	@$(COMPOSE) --profile dev rm --stop --force frontend >/dev/null 2>&1 || true
	$(COMPOSE) up -d --build

# Development mode with hot reload, on the same https://localhost:8443.
# `make up` switches back to production.
dev: ensure-env
	$(COMPOSE_DEV) up -d --build
	$(MAKE) cert

# --profile dev: also covers the Vite dev server when `make dev` started it.
# start and restart reuse the existing containers, so they keep whichever
# mode (production or development) the stack was last brought up in.
down:
	$(COMPOSE) --profile dev down

start: ensure-env
	$(COMPOSE) --profile dev start

stop:
	$(COMPOSE) --profile dev stop

test-all: test test-frontend

test:
	./scripts/test.sh all

test-auth:
	./scripts/test.sh auth

test-security:
	./scripts/test.sh security

test-2fa:
	./scripts/test.sh two-factor

test-lobby:
	./scripts/test.sh lobby

test-friends:
	./scripts/test.sh friends

test-game:
	./scripts/test.sh game

test-websocket:
	./scripts/test.sh websocket

test-validation:
	./scripts/test.sh validation

test-presence:
	./scripts/test.sh presence

test-combat:
	./scripts/test.sh combat

test-frontend: ensure-env
	$(COMPOSE) run --rm frontend npm test

test-frontend-contexts: ensure-env
	$(COMPOSE) run --rm frontend npm test -- test/contexts

test-frontend-components: ensure-env
	$(COMPOSE) run --rm frontend npm test -- test/components

test-frontend-pages: ensure-env
	$(COMPOSE) run --rm frontend npm test -- test/pages

test-frontend-utils: ensure-env
	$(COMPOSE) run --rm frontend npm test -- test/utils

# Deletes the database volume of this compose project, found by compose's own
# labels, so it doesn't depend on the project (folder) name.
reset-db: ensure-env
	$(MAKE) down || true
	@project=$$($(COMPOSE) config | sed -n 's/^name: //p'); \
	volumes=$$(docker volume ls --quiet \
		--filter label=com.docker.compose.project=$$project \
		--filter label=com.docker.compose.volume=postgres_data); \
	if [ -n "$$volumes" ]; then docker volume rm $$volumes; fi
	$(MAKE) up

restart: ensure-env
	$(COMPOSE) --profile dev restart

re: ensure-env
	$(MAKE) down || true
	$(MAKE) build
	$(MAKE) check
	$(MAKE) up

clean:
	$(MAKE) down || true

# The containers write root-owned files into the bind-mounted source
# (node_modules, dist, __pycache__). Delete them from a throwaway container,
# which runs as root, so no sudo is needed. This must not be the frontend
# service: its anonymous node_modules volume hides the host folder.
fclean:
	$(COMPOSE) --profile dev down -v || true
	docker run --rm -v "$(CURDIR)/services:/services" alpine sh -c '\
		rm -rf /services/frontend/app/node_modules /services/frontend/app/dist && \
		find /services/backend -name __pycache__ -type d -prune -exec rm -rf {} +'

fre: fclean setup check up

.PHONY: all ensure-env rotate-2fa-key cert \
	setup build check check-frontend check-backend \
	lint-backend lint-backend-fix dead-code \
	test test-auth test-security test-2fa test-lobby \
	test-frontend-pages test-frontend-utils\
	test-validation test-presence test-combat test-game\
	test-friends test-websocket test-frontend-components test-frontend-pages\
	test-frontend test-frontend-contexts test-all \
	migrate-db check-users-table check-2fa-migration \
	up dev down start stop restart reset-db re clean fclean fre
