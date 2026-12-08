# =============================================================================
#  Makefile · Make — the dependency graph of the film.
#  `make world` rebuilds the web player only when a source changed;
#  `make film` re-renders the MP4 only when the world changed.
#  `make preview` plays the film live in a browser (PHP's built-in server);
#  `make check` draws every frame once and reports any frame that throws.
# =============================================================================
SOURCES := $(shell find src story web -type f) build.sh
WEB     := build/web/index.html
FILM    := output/kek_hello_world.mp4

PORT    ?= 8080

.PHONY: world check film showcase diorama gold gold-voice qa preview all clean
world: $(WEB)

$(WEB): $(SOURCES)
	./build.sh world

$(FILM): $(WEB)
	./build.sh film

film: $(FILM)

diorama: $(WEB)
	./build.sh diorama

gold: $(WEB)
	./build.sh gold

# a synthetic Thai voice-over (gTTS, online) for the gold short; recorded takes with the same names win
gold-voice:
	python3 src/python/gold_tts.py src/data/gold_narration.tsv assets/voice/gold

showcase: $(WEB)
	./build.sh showcase

check: $(WEB)
	./build.sh check

preview: $(WEB)
	@echo "เจ้าเก๊ก ตอน Hello, World! → http://localhost:$(PORT)/  (Ctrl+C to stop)"
	php -S 127.0.0.1:$(PORT) -t build/web

qa: $(FILM)
	./build.sh qa

all: qa

clean:
	./build.sh clean
