# ShelfCast: every command runs inside the conda env `shelfcast` (no activation needed).
SHELL := /bin/bash
ENV   ?= shelfcast
RUN   := conda run --no-capture-output -n $(ENV)
PGBIN ?= $(HOME)/miniforge3/envs/$(ENV)/bin
PGPORT ?= 5433
NODES ?= 4
EVENTS ?= 5000000

.PHONY: setup db db-stop dev worker app seed engine-seed engine engine-fail bench readme test lint build verify

setup:          ## conda env + npm packages + local Postgres + schema
	conda env update -n $(ENV) -f environment.yml --prune || conda env create -f environment.yml
	$(RUN) npm install --no-audit --no-fund
	@test -f .env || (cp .env.example .env && echo "created .env: fill in the keys (see README)")
	$(MAKE) db
	$(RUN) npx prisma db push

db:             ## start local Postgres on :5433 (data in ./.pgdata)
	@test -d .pgdata || $(PGBIN)/initdb -D .pgdata -U shelfcast --auth=trust -E UTF8 >/dev/null
	@$(PGBIN)/pg_ctl -D .pgdata status >/dev/null 2>&1 || $(PGBIN)/pg_ctl -D .pgdata -o "-p $(PGPORT) -k /tmp" -l .pgdata/log.txt start
	@$(PGBIN)/createdb -h localhost -p $(PGPORT) -U shelfcast shelfcast 2>/dev/null || true

db-stop:
	$(PGBIN)/pg_ctl -D .pgdata stop

dev:            ## Next.js on :3000
	$(RUN) npm run dev

worker:         ## background scheduler + stats refresher + engine runner
	$(RUN) npm run worker

app: db         ## web + worker together (Ctrl-C stops both)
	trap 'kill 0' EXIT; $(RUN) npm run dev & $(RUN) npm run worker & wait

seed:           ## demo seller account with products, videos, posts
	$(RUN) npm run seed

engine-seed:    ## synthetic big-data events into the simulated DFS (make engine-seed EVENTS=5000000)
	$(RUN) npm run engine:seed -- --events $(EVENTS)

engine:         ## run the MapReduce job on NODES nodes
	$(RUN) npm run engine -- --nodes $(NODES)

engine-fail:    ## same job, but node 2 crashes mid-job (fault-tolerance demo)
	$(RUN) npm run engine -- --nodes $(NODES) --fail-node 2

bench:          ## speedup benchmark at 1/2/4/8 nodes, then refresh the README stats
	$(RUN) npm run engine:bench
	$(RUN) npx tsx scripts/readme-stats.ts

readme:         ## refresh README stats blocks from engine/bench/results.json
	$(RUN) npx tsx scripts/readme-stats.ts

test:
	$(RUN) npm test

lint:
	$(RUN) npm run lint
	$(RUN) npm run typecheck

build:
	$(RUN) npm run build

verify: lint test build
