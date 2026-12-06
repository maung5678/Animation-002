#!/usr/bin/env bash
# =============================================================================
#  install-deps.sh · Bash — installs every compiler, interpreter and tool that
#  "พิณเขียว ตอน Hello, World!" is built with (Debian / Ubuntu, tested on 24.04).
#  Safe to run again: apt and npm skip what is already installed.
#
#  usage: ./scripts/install-deps.sh            install everything
#         ./scripts/install-deps.sh --check    only report what is missing
#         ./scripts/install-deps.sh --no-browser   skip Playwright + Chromium
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

# tool → apt package (one line per language of the film)
TOOLS=(
  "make:make"                 # Make
  "sqlite3:sqlite3"           # SQL
  "nasm:nasm" "ld:binutils"   # x86-64 Assembly (and the Brainfuck VM written in it)
  "gcc:gcc" "g++:g++"         # C, C++
  "gfortran:gfortran"         # Fortran
  "ghc:ghc"                   # Haskell
  "guile:guile-3.0"           # Scheme
  "javac:default-jdk-headless" # Java
  "lua5.4:lua5.4"             # Lua
  "cargo:cargo"               # Rust
  "go:golang-go"              # Go
  "ruby:ruby"                 # Ruby
  "perl:perl"                 # Perl
  "awk:mawk"                  # AWK
  "php:php-cli"               # PHP (+ the HTML it writes)
  "python3:python3"           # Python
  "node:nodejs" "npm:npm"     # JavaScript, TypeScript (via npx), the render farm
  "ffmpeg:ffmpeg"             # encoding
  "cobc:gnucobol3"            # COBOL (Debian names it "gnucobol")
)

missing=()
for pair in "${TOOLS[@]}"; do
  tool=${pair%%:*} pkg=${pair#*:}
  command -v "$tool" >/dev/null 2>&1 || missing+=("$pkg")
done
python3 -c 'import PIL' 2>/dev/null || missing+=(python3-pil)

# Playwright is found the way capture.mjs finds it: ./node_modules, $PLAYWRIGHT_PATH,
# or a shared install; it counts only if its Chromium has been downloaded too.
playwright_ok() {
  command -v node >/dev/null 2>&1 && node -e '
    const req = require("module").createRequire(process.cwd() + "/");
    for (const p of ["playwright", process.env.PLAYWRIGHT_PATH, "/opt/node-tools/node_modules/playwright"]) {
      try { if (p && require("fs").existsSync(req(p).chromium.executablePath())) process.exit(0); } catch {}
    }
    process.exit(1);' 2>/dev/null
}

if [ "${1:-}" = "--check" ]; then
  if [ ${#missing[@]} -eq 0 ]; then echo "all tools present"; else echo "missing packages: ${missing[*]}"; fi
  if playwright_ok; then echo "playwright + chromium: ok"; else echo "playwright + chromium: missing"; fi
  exit 0
fi

if [ ${#missing[@]} -gt 0 ]; then
  SUDO=""; [ "$(id -u)" -eq 0 ] || SUDO="sudo"
  $SUDO apt-get update
  # GnuCOBOL: Ubuntu ≥ 22.04 ships "gnucobol3", Debian ships "gnucobol"
  if [[ " ${missing[*]} " == *" gnucobol3 "* ]] && ! apt-cache show gnucobol3 >/dev/null 2>&1; then
    missing=("${missing[@]/gnucobol3/gnucobol}")
  fi
  echo "installing: ${missing[*]}"
  $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "${missing[@]}"
fi

# Playwright drives headless Chromium for the render farm (src/js/render/capture.mjs).
# TypeScript needs no install: build.sh falls back to `npx typescript@5`.
if [ "${1:-}" != "--no-browser" ] && ! playwright_ok; then
  npm install --no-save --no-package-lock --no-audit --no-fund playwright@1
  npx --no-install playwright install --with-deps chromium
fi

echo "ready: make world  (web player)  ·  make film  (MP4)  ·  make qa  (contact sheet)"
