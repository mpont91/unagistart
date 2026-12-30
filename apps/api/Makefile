-include .env

POSTGRES_PORT ?= 5432
# The suite truncates between tests, so it gets its own database next to the
# development one, never the development one itself.
TEST_DATABASE_URL = postgresql://$(POSTGRES_USER):$(POSTGRES_PASSWORD)@localhost:$(POSTGRES_PORT)/$(POSTGRES_DB)_test?schema=public
# The end-to-end suite empties its own as well.
E2E_DATABASE_URL = postgresql://$(POSTGRES_USER):$(POSTGRES_PASSWORD)@localhost:$(POSTGRES_PORT)/$(POSTGRES_DB)_e2e?schema=public
PSQL = docker compose exec -T db psql -U $(POSTGRES_USER) -v ON_ERROR_STOP=1

.PHONY: dev check test e2e-server database build down logs deploy ssh grant-admin revoke-admin \
	backup restore use-restored pull-db

dev:
	docker compose up -d --wait db
	npx prisma migrate deploy
	npx tsx watch src/index.ts

check:
	npx tsc --noEmit

test:
	@$(MAKE) --no-print-directory database NAME=$(POSTGRES_DB)_test
	@DATABASE_URL="$(TEST_DATABASE_URL)" npx prisma migrate deploy
	@TEST_DATABASE_URL="$(TEST_DATABASE_URL)" node --import tsx --test \
		--test-concurrency=1 'tests/**/*.test.ts'

# The API the end-to-end suite runs against (tests/e2e/server.ts), on
# E2E_API_PORT; Playwright starts it. Its services are faked, so their keys
# are stand-ins and no real one is needed.
e2e-server:
	@$(MAKE) --no-print-directory database NAME=$(POSTGRES_DB)_e2e
	@DATABASE_URL="$(E2E_DATABASE_URL)" npx prisma migrate deploy
	@DATABASE_URL="$(E2E_DATABASE_URL)" PORT=$(E2E_API_PORT) \
		CORS_ORIGINS=$(E2E_WEB_URL) FRONTEND_URL=$(E2E_WEB_URL) \
		JWT_SECRET=e2e RESEND_API_KEY=e2e GOOGLE_CLIENT_ID=e2e SENTRY_DSN= \
		npx tsx tests/e2e/server.ts

database:
	docker compose up -d --wait db
	@$(PSQL) -d postgres -tAc "SELECT 1 FROM pg_database \
		WHERE datname = '$(NAME)'" | grep -q 1 \
		|| docker compose exec -T db createdb -U $(POSTGRES_USER) $(NAME)

build:
	docker compose up -d --build --force-recreate \
		$$(docker compose config --services | grep -vx db)

down:
	docker compose down

logs:
	docker compose logs -f

# One backup now, the same the server takes every night. Needs the BACKUP_*
# keys in .env.
backup:
	docker compose run --rm --build backup once

# Downloads an off-site backup (the latest daily one, or FILE=daily/… or
# weekly/…), asks for the owner's private age key and restores it into
# <POSTGRES_DB>_restore, never the live database. Needs the BACKUP_B2_* key in
# .env.
restore:
	docker compose run --rm --build backup restore $(FILE)

# The database `restore` left, in place of the live one, after asking. The live
# one is kept as <POSTGRES_DB>_replaced.
use-restored:
	@NODE_ENV='$(NODE_ENV)' ./use-restored.sh '$(POSTGRES_DB)'

deploy:
	ssh $(SERVER_SSH) " \
		cd $(SERVER_PATH)/apps/api && \
		git pull && \
		docker compose run --rm --build migrate && \
		make build"

ssh:
	ssh $(SERVER_SSH) -t "cd $(SERVER_PATH) && bash"

# Production's database in place of the local one, straight from the server:
# restored into <POSTGRES_DB>_pull, then swapped in, so a failed copy leaves
# the local one as it was. Never written to disk; never run on the server.
pull-db:
ifeq ($(NODE_ENV),production)
	$(error pull-db replaces the local database: run it on your machine)
endif
	docker compose up -d --wait db
	@$(PSQL) -d postgres -c 'DROP DATABASE IF EXISTS "$(POSTGRES_DB)_pull"' \
		-c 'CREATE DATABASE "$(POSTGRES_DB)_pull"'
	ssh $(SERVER_SSH) "cd $(SERVER_PATH)/apps/api && docker compose exec -T db \
		sh -c 'pg_dump -U \"\$$POSTGRES_USER\" -Fc \"\$$POSTGRES_DB\"'" \
		| docker compose exec -T db pg_restore -U $(POSTGRES_USER) \
		--no-owner --no-acl --exit-on-error -d $(POSTGRES_DB)_pull
	@$(PSQL) -d postgres \
		-c 'DROP DATABASE IF EXISTS "$(POSTGRES_DB)" WITH (FORCE)' \
		-c 'ALTER DATABASE "$(POSTGRES_DB)_pull" RENAME TO "$(POSTGRES_DB)"'

# The only way to change a role: the app never sets one, so nobody can promote
# themselves. Runs against whichever machine's database you're on (locally, or
# on the server after `make ssh`). Prints UPDATE 1, or UPDATE 0 if no account
# has that email. The email goes in as a psql variable, never into the SQL.
grant-admin:
	@test -n "$(EMAIL)" || (echo "Usage: make api/grant-admin EMAIL=…" && exit 1)
	@echo "UPDATE \"User\" SET role = 'ADMIN' WHERE email = :'email';" \
		| $(PSQL) -d $(POSTGRES_DB) -v email="$(EMAIL)"

revoke-admin:
	@test -n "$(EMAIL)" || (echo "Usage: make api/revoke-admin EMAIL=…" && exit 1)
	@echo "UPDATE \"User\" SET role = 'USER' WHERE email = :'email';" \
		| $(PSQL) -d $(POSTGRES_DB) -v email="$(EMAIL)"
