#!/usr/bin/env bash
# =============================================================================
#  build.sh · Bash — the production pipeline of "เจ้าเก๊ก ตอน Hello, World!".
#  Runs every language in dependency order. Each tool's messages are tagged
#  "[lang] …" and collected in build/logs/build.log — the very log that the
#  film's opening scene prints on its terminal (filtered by AWK).
#
#  usage: ./build.sh [world|check|film|showcase|diorama|gold|ep|ep-STYLE|ep-vs|qa|all|clean]   (default: world)
#    showcase  the blueprint beside the code-drawn character + film highlights
#    diorama   a 9:16 short: floating 3D diorama, 6 layers, one change per Moment
#    ep        "เจ้าเก๊ก ตอน บั๊กตัวสุดท้าย" in four looks (dio · paper · pixel · comic) + a side-by-side contest
#    ep-STYLE  one look only (ep-dio, ep-paper, ep-pixel, ep-comic); ep-vs the contest video from them
#    world  all data, audio, subtitles and the web player   → build/web
#    check  draw every frame once, record nothing, report any frame that throws
#    film   render every frame and encode the MP4           → output/
#           (a master at CRF 16, and a two-pass ~40 MB copy for sharing: *_web.mp4)
#    qa     contact sheets of the finished film             → output/qa/
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")"

B=build
D=$B/data
LOG=$B/logs/build.log
WEB=$B/web
OUT=output
FILM=$OUT/kek_hello_world.mp4
SHARE=$OUT/kek_hello_world_web.mp4
mkdir -p "$B/bin" "$B/obj/java" "$B/obj/hs" "$B/obj/rust" "$D" "$B/audio" "$B/logs" "$WEB" "$OUT"

# --- logging -----------------------------------------------------------------
# (JVM "Picked up …" notices describe this machine, not the film: they are dropped)
retag() { grep --line-buffered -v '^Picked up ' | sed -u -E "s/^\[[a-z0-9+]+\] //; s/^/[$1] /"; }
log()   { local tag=$1; shift; printf '[%s] %s\n' "$tag" "$*" | tee -a "$LOG" >&2; }
# run TAG cmd…      : everything the command prints is tagged and logged
run() {
  local tag=$1; shift
  local tmp; tmp=$(mktemp)
  local rc=0
  "$@" >"$tmp" 2>&1 || rc=$?
  retag "$tag" <"$tmp" | grep -v '^\[[a-z0-9+]*\] *$' | tee -a "$LOG" >&2 || true
  rm -f "$tmp"
  return $rc
}
# gen TAG OUT cmd…  : stdout is the product (written to OUT), stderr is logged
gen() {
  local tag=$1 out=$2; shift 2
  local tmp; tmp=$(mktemp)
  local rc=0
  "$@" >"$out" 2>"$tmp" || rc=$?
  retag "$tag" <"$tmp" | grep -v '^\[[a-z0-9+]*\] *$' | tee -a "$LOG" >&2 || true
  rm -f "$tmp"
  return $rc
}
stage() { printf '\n\033[1;32m== %s\033[0m\n' "$*" >&2; }

# --- เจ้าเก๊ก ตอน บั๊กตัวสุดท้าย: one episode, four looks -------------------------
EP_STYLES=(dio paper pixel comic)
ep_prep() {
  [ -f "$WEB/index.html" ] || world
  mkdir -p "$B/audio" "$B/ep"
  if [ src/ts/rig.ts -nt "$WEB/js/rig.js" ]; then
    if command -v tsc >/dev/null; then run ts tsc -p src/ts/tsconfig.json; else run ts npx -y -p typescript@5 tsc -p src/ts/tsconfig.json; fi
  fi
  cp src/web/ep_*.html "$WEB/"; cp src/js/ep/*.js "$WEB/js/"                  # never render a stale copy
  stage "Python: the voices (gTTS, only for missing takes), the beats fitted to them, lip sync"
  python3 src/python/ep_tts.py src/data/bug_episode.json assets/voice/bug 2>&1 | retag python >&2
  python3 src/python/ep_timing.py src/data/bug_episode.json assets/voice/bug "$WEB/ep_timing.json" "$OUT/kek_bug.srt" 2>&1 | retag python >&2
}
ep_style() {          # ep_style STYLE: the soundtrack, the frames and the finished file of one look
  local st=$1 dur frames
  dur=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["duration"])' "$WEB/ep_timing.json")
  frames=$(python3 -c 'import sys; print(round(float(sys.argv[1]) * 30))' "$dur")
  stage "Python (numpy): the $st score, effects and voice mix"
  python3 src/python/ep_score.py "$st" "$WEB/ep_timing.json" "$B/audio/ep_$st.wav" 2>&1 | retag python >&2
  stage "JavaScript + ffmpeg: the $st look (9:16)"
  node src/js/render/capture.mjs --web "$WEB" --page "ep_$st.html" --w 1080 --h 1920 --from 0 --to "$frames" --workers "${WORKERS:-4}" \
    --chunk 90 --tmp "$B/frames_ep_$st" --out "$B/ep/$st.mp4" 2>&1 | retag node >&2
  ffmpeg -v error -y -i "$B/ep/$st.mp4" -i "$B/audio/ep_$st.wav" -map 0:v -map 1:a -af "loudnorm=I=-14:TP=-1.5:LRA=11" -ar 48000 \
    -c:v libx264 -preset slow -crf 20 -tune animation -pix_fmt yuv420p -c:a aac -b:a 192k -t "$dur" -movflags +faststart "$OUT/kek_bug_$st.mp4"
  log ffmpeg "kek_bug_$st.mp4 · ${dur} s · $(du -m "$OUT/kek_bug_$st.mp4" | cut -f1) MB"
}
ep_vs() {             # the contest: all four side by side, with the voices alone
  local dur; dur=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["duration"])' "$WEB/ep_timing.json")
  stage "ffmpeg: four looks, one screen (A·B·C·D)"
  python3 src/python/ep_score.py voice "$WEB/ep_timing.json" "$B/audio/ep_voice.wav" 2>&1 | retag python >&2
  node src/js/render/label.mjs --web "$WEB" --w 1080 --h 1920 --html src/web/ep_vs_labels.html --out "$B/ep/labels.png" 2>&1 | retag node >&2
  ffmpeg -v error -y -i "$B/ep/dio.mp4" -i "$B/ep/paper.mp4" -i "$B/ep/pixel.mp4" -i "$B/ep/comic.mp4" -i "$B/ep/labels.png" -i "$B/audio/ep_voice.wav" \
    -filter_complex "[0:v]scale=540:960[a];[1:v]scale=540:960[b];[2:v]scale=540:960[c];[3:v]scale=540:960[d];[a][b][c][d]xstack=inputs=4:layout=0_0|540_0|0_960|540_960[g];[g][4:v]overlay=0:0[v];[5:a]loudnorm=I=-14:TP=-1.5:LRA=11[au]" \
    -map "[v]" -map "[au]" -ar 48000 -c:v libx264 -preset slow -crf 21 -tune animation -pix_fmt yuv420p -c:a aac -b:a 160k -t "$dur" -movflags +faststart "$OUT/kek_bug_vs.mp4"
  log ffmpeg "kek_bug_vs.mp4 · $(du -m "$OUT/kek_bug_vs.mp4" | cut -f1) MB"
}
ep() {                # all four looks and the contest video
  ep_prep
  for st in "${EP_STYLES[@]}"; do ep_style "$st"; done
  ep_vs
}

# --- the world ---------------------------------------------------------------
world() {
  : >"$LOG"
  log make "make world — เจ้าเก๊ก ตอน Hello, World!"

  stage "SQL: the storyboard"
  rm -f "$D/storyboard.db"
  run sql sqlite3 "$D/storyboard.db" ".read story/storyboard.sql"
  log sql "storyboard: $(sqlite3 "$D/storyboard.db" "SELECT (SELECT count(*) FROM scenes)||' scenes, '||(SELECT count(*) FROM beats)||' beats, '||(SELECT count(*) FROM sfx)||' sound cues'")"

  stage "Assembly + Brainfuck: Hello, World!"
  run asm nasm -f elf64 src/asm/bfvm.asm -o "$B/obj/bfvm.o"
  run asm ld -o "$B/bin/bfvm" "$B/obj/bfvm.o"
  run asm nasm -f elf64 src/asm/xorshift.asm -o "$B/obj/xorshift.o"
  log asm "bfvm: $(stat -c %s "$B/bin/bfvm") byte static ELF, no libc · xorshift128+ for C"
  gen bf "$D/hello.txt" "$B/bin/bfvm" src/bf/hello.bf
  log bf "$(cat "$D/hello.txt")"

  stage "Python: compile the timeline"
  run py python3 src/python/compile_timeline.py "$D/storyboard.db" "$D" "$D/hello.txt"

  stage "Scheme + C++: grow the tree"
  gen scm "$D/lsystem.txt" guile --no-auto-compile src/scheme/lsystem.scm
  run cpp g++ -O2 -std=c++17 -Wall -o "$B/bin/turtle" src/cpp/turtle.cpp
  gen cpp "$D/tree.json" "$B/bin/turtle" <"$D/lsystem.txt"

  stage "Haskell: OKLab palettes"
  run hs ghc -O1 -v0 -outputdir "$B/obj/hs" -o "$B/bin/palette" src/haskell/Palette.hs
  gen hs "$D/palettes.json" "$B/bin/palette"

  stage "Fortran: spring physics"
  run f90 gfortran -O2 -Wall -J "$B/obj" -o "$B/bin/springs" src/fortran/springs.f90
  gen f90 "$D/springs.json" "$B/bin/springs"

  stage "Java: Thai word timing"
  run java env -u JAVA_TOOL_OPTIONS -u _JAVA_OPTIONS javac -d "$B/obj/java" src/java/ThaiTiming.java
  run java env -u JAVA_TOOL_OPTIONS -u _JAVA_OPTIONS java -cp "$B/obj/java" ThaiTiming "$D/dialogue.tsv" "$D/dialogue_timing.json"

  stage "Lua: the score"
  run lua lua5.4 src/lua/score.lua "$D/timeline.lua" "$D/hello.txt" "$D/notes.txt"

  stage "C: particles (fireflies follow the phin)"
  run c gcc -O2 -Wall -o "$B/bin/particles" src/c/particles.c "$B/obj/xorshift.o" -lm
  run c "$B/bin/particles" "$D/particles.cfg" "$D/notes.txt" "$D/particles.bin" "$D/particles.json"

  stage "Rust: the synthesiser"
  run rust env CARGO_TARGET_DIR="$PWD/$B/obj/rust" cargo build --release --quiet --manifest-path src/rust/synth/Cargo.toml
  run rust "$B/obj/rust/release/synth" "$D/notes.txt" "$B/audio/music.wav" "$(python3 -c "import json;print(json.load(open('$D/timeline.json'))['duration'])")"

  stage "Go: sound effects, voices and the mix"
  run go go build -C src/go/sfxmix -o "$PWD/$B/bin/sfxmix" .
  run go "$B/bin/sfxmix" "$D/cues.json" "$D/dialogue_timing.json" "$B/audio/music.wav" "$B/audio/soundtrack.wav"

  stage "Ruby: subtitles"
  run rb ruby src/ruby/subtitles.rb "$D/cues.json" "$D/dialogue_timing.json" "$D/timeline.json" "$B/audio"

  stage "TypeScript: the character rig"
  if command -v tsc >/dev/null; then run ts tsc -p src/ts/tsconfig.json
  else run ts npx -y -p typescript@5 tsc -p src/ts/tsconfig.json; fi
  log ts "rig.ts → $(wc -l <"$WEB/js/rig.js") lines of JavaScript"

  stage "Perl: lines of code for the credits"
  gen perl "$D/loc.json" perl src/perl/loc_credits.pl .

  stage "COBOL: the production report"
  # GnuCOBOL's default C flags re-define _FORTIFY_SOURCE that gcc already sets
  run cobol env COB_CFLAGS="-finline-functions -O1" cobc -x -free -o "$B/bin/report" src/cobol/report.cob
  python3 - "$D" >"$B/obj/stats.dat" <<'PY'
import json, sys
d = sys.argv[1]
tl = json.load(open(f"{d}/timeline.json")); loc = json.load(open(f"{d}/loc.json"))
pm = json.load(open(f"{d}/particles.json")); dl = json.load(open(f"{d}/dialogue_timing.json"))
notes = sum(1 for l in open(f"{d}/notes.txt") if l.strip() and not l.startswith("#"))
cues = len(json.load(open(f"{d}/cues.json"))["cues"])
segs = len(json.load(open(f"{d}/tree.json")).get("segments", []))
stats = {"FRAMES": tl["frames"], "FPS": tl["meta"]["fps"], "SECONDS": round(tl["duration"]), "LANGS": len(tl["languages"]),
         "LOC": loc["total_code"], "NOTES": notes, "CUES": cues, "PARTS": sum(s["count"] for s in pm["systems"]),
         "SEGS": segs, "WORDS": sum(len(l["words"]) for l in dl)}
for k, v in stats.items(): print(f"{k:<10}{v:09d}")
PY
  gen cobol "$D/report.txt" "$B/bin/report" <"$B/obj/stats.dat"
  log cobol "report: $(grep -c . "$D/report.txt") lines on green-bar paper"

  stage "PHP + the web player"
  rm -rf "$WEB/data" "$WEB/js/engine" "$WEB/fonts" "$WEB/audio"
  mkdir -p "$WEB/data" "$WEB/js/engine" "$WEB/fonts" "$WEB/audio"
  cp src/js/engine/*.js "$WEB/js/engine/"
  cp src/web/style.css src/web/showcase.html src/web/diorama.html reference/blueprint.jpg "$WEB/"
  cp src/js/showcase/showcase.js src/js/diorama/diorama.js "$WEB/js/"
  cp web/fonts/*.woff2 web/fonts/OFL.txt "$WEB/fonts/"
  cp "$D"/{timeline,palettes,springs,tree,particles,dialogue_timing,loc}.json "$D"/{report.txt,notes.txt} "$WEB/data/"
  base64 -w0 "$D/particles.bin" >"$WEB/data/particles.b64.txt"     # binary frames as text: any web host serves .txt
  run web ffmpeg -y -loglevel error -i "$B/audio/soundtrack.wav" -codec:a libmp3lame -b:a 192k "$WEB/audio/soundtrack.mp3"
  cp "$B/audio"/subs.*.vtt "$WEB/audio/"
  log web "soundtrack.mp3 $(du -k "$WEB/audio/soundtrack.mp3" | cut -f1) KB · subtitles TH/EN"

  stage "AWK: the boot log the film shows"
  gen awk "$D/bootlog.json" awk -f src/awk/bootlog.awk "$LOG"
  cp "$D/bootlog.json" "$WEB/data/"
  gen php "$WEB/index.html" php src/php/index.php "$D/timeline.json" "$D/loc.json" src/glsl
  log php "index.html: $(wc -c <"$WEB/index.html") bytes"
  printf '\n\033[1;32mworld ready → %s/index.html\033[0m\n' "$WEB" >&2
}

check() {
  [ -f "$WEB/index.html" ] || world
  stage "JavaScript (Node + Playwright): draw every frame once, looking for errors"
  node src/js/render/capture.mjs --web "$WEB" --check 1 --workers "${WORKERS:-4}" --tmp "$B/frames" \
    2>&1 | retag node | tee "$B/logs/check.log" >&2
}

film() {
  [ -f "$WEB/index.html" ] || world
  stage "JavaScript (Node + Playwright): render every frame, ffmpeg: encode"
  node src/js/render/capture.mjs --web "$WEB" --out "$FILM" --audio "$B/audio/soundtrack.wav" --subs "$B/audio" \
    --workers "${WORKERS:-4}" --tmp "$B/frames" 2>&1 | retag node | tee "$B/logs/film.log" >&2

  stage "ffmpeg: a lighter copy for sharing (two-pass H.264, film grain smoothed)"
  # 2.6 Mbit/s of video + the master's AAC and subtitle tracks ≈ 40 MB for two minutes
  local x264=(-c:v libx264 -preset slow -tune animation -b:v 2600k -maxrate 6000k -bufsize 12000k -pix_fmt yuv420p
              -passlogfile "$B/obj/x264pass")
  ffmpeg -v error -y -i "$FILM" -map 0:v "${x264[@]}" -pass 1 -an -sn -f null /dev/null
  ffmpeg -v error -y -i "$FILM" -map 0 "${x264[@]}" -pass 2 -c:a copy -c:s copy -movflags +faststart "$SHARE"
  rm -f "$B/obj"/x264pass*
  log ffmpeg "$(basename "$FILM") $(du -m "$FILM" | cut -f1) MB · $(basename "$SHARE") $(du -m "$SHARE" | cut -f1) MB"
}

# the "blueprint → code" card (showcase.html) followed by six moments of the film
showcase() {
  [ -f "$WEB/index.html" ] || world
  stage "JavaScript + ffmpeg: blueprint → code showcase"
  cp src/web/showcase.html "$WEB/"; cp src/js/showcase/showcase.js "$WEB/js/"   # never render a stale copy
  local R=(node src/js/render/capture.mjs --web "$WEB" --workers "${WORKERS:-4}" --chunk 30 --tmp "$B/frames_sc")
  mkdir -p "$B/showcase"
  "${R[@]}" --page showcase.html --from 0 --to 360 --out "$B/showcase/intro.mp4" 2>&1 | retag node >&2
  local clips=("270 9" "1020 34" "1872 62.4" "2205 73.5" "2895 96.5" "3138 104.6") ins=(-i "$B/showcase/intro.mp4" -ss 22.5 -t 12 -i "$B/audio/music.wav")
  local fc="[1:a]afade=t=in:d=0.3,afade=t=out:st=11.4:d=0.6[a0];" cat="[0:v][a0]" i=0
  for c in "${clips[@]}"; do
    set -- $c; i=$((i + 1))
    "${R[@]}" --from "$1" --to $(($1 + 60)) --out "$B/showcase/clip$i.mp4" 2>&1 | retag node >&2
    ins+=(-i "$B/showcase/clip$i.mp4" -ss "$2" -t 2 -i "$B/audio/soundtrack.wav")
    fc+="[$((2 * i + 1)):a]afade=t=in:d=0.08,afade=t=out:st=1.85:d=0.15[a$i];"; cat+="[$((2 * i)):v][a$i]"
  done
  ffmpeg -v error -y "${ins[@]}" -filter_complex "${fc}${cat}concat=n=7:v=1:a=1[v][a]" -map "[v]" -map "[a]" \
    -c:v libx264 -preset slow -crf 20 -tune animation -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart "$OUT/kek_blueprint_showcase.mp4"
  log ffmpeg "kek_blueprint_showcase.mp4 $(du -m "$OUT/kek_blueprint_showcase.mp4" | cut -f1) MB"
}

# a vertical short in the floating-diorama style (WebGL world + the same 2D rig), one layer per Moment
diorama() {
  [ -f "$WEB/index.html" ] || world
  stage "JavaScript + WebGL2 + ffmpeg: the diorama short (9:16)"
  cp src/web/diorama.html "$WEB/"; cp src/js/diorama/diorama.js "$WEB/js/"     # never render a stale copy
  mkdir -p "$B/showcase"
  node src/js/render/capture.mjs --web "$WEB" --page diorama.html --w 1080 --h 1920 --from 0 --to 690 --workers "${WORKERS:-4}" \
    --chunk 60 --tmp "$B/frames_dio" --out "$B/showcase/diorama_video.mp4" 2>&1 | retag node >&2
  local M=$B/audio/music.wav S=$B/audio/soundtrack.wav
  ffmpeg -v error -y -i "$B/showcase/diorama_video.mp4" -ss 44.5 -t 7.3 -i "$M" -ss 70.5 -t 4.3 -i "$M" -ss 77.0 -t 6.3 -i "$M" \
    -ss 91.0 -t 6.3 -i "$M" -ss 50.05 -t 0.6 -i "$S" -ss 50.85 -t 0.6 -i "$S" -ss 73.35 -t 0.9 -i "$S" -ss 84.85 -t 1.8 -i "$S" \
    -filter_complex "[1:a][2:a]acrossfade=d=0.3[m1];[m1][3:a]acrossfade=d=0.3[m2];[m2][4:a]acrossfade=d=0.3,afade=t=out:st=22.2:d=0.8,volume=0.85[mus];[5:a]adelay=1550|1550[s1];[6:a]adelay=2450|2450[s2];[7:a]adelay=9350|9350[s3];[8:a]adelay=16950|16950[s4];[mus][s1][s2][s3][s4]amix=inputs=5:normalize=0:duration=first,alimiter=limit=0.89[a]" \
    -map 0:v -map "[a]" -c:v libx264 -preset slow -crf 20 -tune animation -pix_fmt yuv420p -c:a aac -b:a 192k -t 23 \
    -movflags +faststart "$OUT/kek_diorama_short.mp4"
  log ffmpeg "kek_diorama_short.mp4 $(du -m "$OUT/kek_diorama_short.mp4" | cut -f1) MB"
}

# the gold short: "ซื้อทอง 80,000 แล้วไม่ขาย" in the diorama style, its own score in Python.
# Voice-over takes in assets/voice/gold/<id>.wav (lines in src/data/gold_narration.tsv)
# stretch the picture to fit them; with none, the short runs on its own 111.5 s clock.
gold() {
  [ -f "$WEB/index.html" ] || world
  mkdir -p "$B/audio" "$B/showcase"
  stage "Python: fit the picture to the voice-over"
  cp src/web/gold.html "$WEB/"; cp src/js/gold/gold.js "$WEB/js/"           # never render a stale copy
  python3 src/python/gold_timing.py src/data/gold_narration.tsv assets/voice/gold "$WEB/gold_timing.json" 2>&1 | retag python >&2
  local dur; dur=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["duration"])' "$WEB/gold_timing.json")
  stage "Python (numpy): the gold short's score, effects and voice mix"
  python3 src/python/gold_score.py "$B/audio/gold.wav" "$WEB/gold_timing.json" 2>&1 | retag python >&2
  stage "JavaScript + WebGL2 + ffmpeg: the gold short (9:16)"
  local frames; frames=$(python3 -c 'import sys; print(round(float(sys.argv[1]) * 30))' "$dur")
  node src/js/render/capture.mjs --web "$WEB" --page gold.html --w 1080 --h 1920 --from 0 --to "$frames" --workers "${WORKERS:-4}" \
    --chunk 90 --tmp "$B/frames_gold" --out "$B/showcase/gold_video.mp4" 2>&1 | retag node >&2
  # loudness for phones and social feeds: -14 LUFS, peaks under -1.5 dBTP
  ffmpeg -v error -y -i "$B/showcase/gold_video.mp4" -i "$B/audio/gold.wav" -map 0:v -map 1:a \
    -af "loudnorm=I=-14:TP=-1.5:LRA=11" -ar 48000 \
    -c:v libx264 -preset slow -crf 20 -tune animation -pix_fmt yuv420p -c:a aac -b:a 192k -t "$dur" \
    -movflags +faststart "$OUT/kek_gold_80000.mp4"
  log ffmpeg "kek_gold_80000.mp4 · ${dur} s · $(du -m "$OUT/kek_gold_80000.mp4" | cut -f1) MB"
}

qa() {
  stage "Python: QA contact sheets"
  mkdir -p "$OUT/qa" "$B/qa"
  local dur; dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$FILM")
  rm -f "$B/qa"/*.png
  python3 - "$dur" <<'PY' | while read -r t; do ffmpeg -v error -y -ss "$t" -i "$FILM" -frames:v 1 "$B/qa/f_$t.png"; done
import sys
d = float(sys.argv[1]); n = 48
for i in range(n): print(f"{(i + 0.5) * d / n:.2f}")
PY
  python3 src/python/contact_sheet.py "$OUT/qa/contact_sheet.png" 6 400 $(ls "$B"/qa/f_*.png | sort -t_ -k2 -g)
}

case "${1:-world}" in
  world) world ;;
  check) check ;;
  showcase) showcase ;;
  diorama) diorama ;;
  gold)  gold ;;
  ep)    ep ;;
  ep-dio|ep-paper|ep-pixel|ep-comic) ep_prep; ep_style "${1#ep-}" ;;
  ep-vs) ep_vs ;;
  film)  film ;;
  qa)    qa ;;
  all)   world; film; qa ;;
  clean) rm -rf "$B" "$OUT" ;;
  *) echo "usage: $0 [world|check|film|showcase|diorama|gold|ep|ep-STYLE|ep-vs|qa|all|clean]" >&2; exit 2 ;;
esac
