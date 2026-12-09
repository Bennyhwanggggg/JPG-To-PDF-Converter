.DEFAULT_GOAL := dev
.PHONY: dev start preview build cli test test-mobile lint help

ARGS ?=

dev:
	node scripts/run-web.mjs dev $(ARGS)

start: dev

preview:
	node scripts/run-web.mjs preview $(ARGS)

build:
	node scripts/run-web.mjs build $(ARGS)

cli:
	./start.sh cli $(ARGS)

test:
	node scripts/run-web.mjs test $(ARGS)

test-mobile:
	node scripts/run-web.mjs test:mobile $(ARGS)

lint:
	node scripts/run-web.mjs lint $(ARGS)

help:
	./start.sh --help
