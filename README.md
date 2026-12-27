# เจ้าเก๊ก ตอน Hello, World!

**การ์ตูนสั้นเล่าเรื่องความยาว 1:58 นาที ที่ทุกพิกเซลและทุกเสียงสร้างจากโค้ด 25 ภาษา**
ไม่มีการวาดมือ ไม่ใช้ไฟล์เสียงสำเร็จรูป และไม่ใช้โปรแกรมตัดต่อ: `make film` แล้วได้ไฟล์หนังออกมาเลย

*Kek — "Hello, World!": a two-minute cartoon in which every pixel and every sound is produced by code written in 25 languages ([English below](#english)).*

![ภาพจากหนัง](docs/stills/hero.jpg)

| | |
|---|---|
| **ดูหนัง** | [`release/kek_hello_world_1080p.mp4`](release/kek_hello_world_1080p.mp4) |
| ภาพ | 1920×1080, 30 fps, H.264 · 3,549 เฟรม |
| เสียง | 48 kHz สเตอริโอ: ดนตรี + เสียงประกอบ + เสียงพูดแบบ "บี๊บ" ตามวรรณยุกต์ไทย |
| ซับไตเติล | ไทย / อังกฤษ (ฝังใน MP4 เปิดปิดได้จากเครื่องเล่น) |
| พิมพ์เขียวตัวละคร | [`reference/blueprint.jpg`](reference/blueprint.jpg) |
| แผนการผลิตฉบับเต็ม | [`PLAN.md`](PLAN.md) |

## เรื่องย่อ

1. **บูตเครื่อง**: จอเทอร์มินัลพิมพ์ `make world` แล้ว log จริงจากการ build โปรเจกต์นี้ก็ไหลขึ้นจอ ตามด้วยโปรแกรม Brainfuck ที่พิมพ์ว่า `Hello, World!`
2. **กำเนิด**: ตัวอักษรโค้ดหมุนวนประกอบร่างเป็น **เจ้าเก๊ก** เขาทักทายว่า *"Hello, World!"* แต่รอบตัวว่างเปล่า… *"ช่างเถอะ เขียนเองก็ได้"*
3. **สร้างโลก**: ดีดนิ้ว 4 ครั้ง ได้ท้องฟ้ายามเย็น เนินเขา ต้นไม้ fractal และกลีบดอกไม้ปลิว *"ง่ายจะตาย"*
4. **บั๊กมาเยือน**: ด้วงแดงลาย `</>` คลานออกมาแทะโลกจนเพี้ยน
5. **ไล่จับ**: วิ่งไล่ เบรกเลยจุด กระโดด พุ่งจับ… แล้วหน้าคะมำ
6. **ไอเดีย**: หลอดไฟติด พิมพ์ `try { } catch (bug)` วงเล็บปีกกายักษ์บินไปขังเจ้าบั๊ก
7. **ไม่ใช่บั๊ก แต่เป็นฟีเจอร์**: พิมพ์ `delete bug;` แล้วลังเล… ลบทิ้ง พิมพ์ `bug.isFeature = true;` แทน บั๊กกลายเป็นหิ่งห้อย โลกกลับมาสวยเหมือนเดิม
8. **ลายพิณใต้แสงหิ่งห้อย**: กลางคืน เจ้าเก๊กดีด **พิณ** ลายใหญ่ หิ่งห้อยกะพริบตามโน้ตแล้วเรียงเป็นรูปหัวใจ ปิดฉากด้วยท่าเท้าสะเอวหน้าเก๊กตามภาพต้นแบบ
9. **จบ**: เครดิตไล่รายชื่อ 25 ภาษาพร้อมจำนวนบรรทัดโค้ดจริง รายงานการผลิตจาก COBOL แล้ว `$ exit`

![contact sheet](docs/stills/contact_sheet.jpg)

## 25 ภาษา ทำงานจริงทุกภาษา

ทุกภาษามีหน้าที่ใน pipeline จริง ไม่ได้ใส่ไว้ประดับ และภาษาที่สร้างฉากไหนก็ "ออกกล้อง" ในฉากนั้น
(จำนวนบรรทัดนับโดย Perl ตัวเดียวกับที่ทำเครดิตท้ายเรื่อง ไม่รวมคอมเมนต์และบรรทัดว่าง)

| ภาษา | ไฟล์ | หน้าที่ | บรรทัด |
|---|---|---|---:|
| SQL | `story/storyboard.sql` | ฐานข้อมูลสตอรี่บอร์ด: ฉาก จังหวะ บทพูด เสียงประกอบ โค้ดบนจอ เป็นแหล่งความจริงเดียวของเวลาทั้งเรื่อง | 411 |
| Python | `src/python/` | คอมไพล์ฐานข้อมูลเป็นไทม์ไลน์ และทำ contact sheet ไว้ตรวจงาน | 227 |
| TypeScript | `src/ts/rig.ts` | rig ตัวละคร: IK, หันหน้า 2.5D, squash & stretch, สีหน้า 10 แบบ, ปากขยับตามพยางค์ | 762 |
| JavaScript | `src/js/` | เอนจินแอนิเมชัน กล้อง ท่าทางทุกฉาก UI และ render farm (Node + Playwright) | 3,105 |
| GLSL | `src/glsl/` | ท้องฟ้า ดาว เมฆ glitch คลื่นแสงซ่อมโลก iris เกรนฟิล์ม | 209 |
| HTML | (เขียนโดย PHP) | โครงหน้าเว็บเพลเยอร์ | 54 |
| CSS | `src/web/style.css` | หน้าตาเว็บเพลเยอร์ | 57 |
| PHP | `src/php/index.php` | template ประกอบหน้า HTML และฝัง shader | 41 |
| C | `src/c/particles.c` | ฟิสิกส์อนุภาค: กลีบดอก ฝุ่น ประกาย หิ่งห้อยที่กะพริบตามโน้ตพิณ | 310 |
| Assembly x86-64 | `src/asm/` | ตัวสุ่ม xorshift128+ ให้ C และเครื่องรัน Brainfuck ขนาดเล็กที่ไม่ใช้ libc | 158 |
| Brainfuck | `src/bf/hello.bf` | สร้างประโยคแรกของเจ้าเก๊ก "Hello, World!" | 14 |
| C++ | `src/cpp/turtle.cpp` | turtle graphics แปลง L-system เป็นกิ่งก้านพร้อมลำดับการงอก | 115 |
| Scheme | `src/scheme/lsystem.scm` | เขียนกฎ L-system ของต้นไม้ (symbolic rewriting) | 31 |
| Haskell | `src/haskell/Palette.hs` | พาเลตสีตามอารมณ์ฉาก ไล่สีในปริภูมิ OKLab | 107 |
| Fortran | `src/fortran/springs.f90` | สมการสปริง (RK4) สำหรับการเด้งดึ๋ง | 75 |
| Java | `src/java/ThaiTiming.java` | ตัดคำไทย จังหวะตัวอักษร และเส้นเสียงตามวรรณยุกต์ | 135 |
| Lua | `src/lua/score.lua` | DSL แต่งเพลงทั้งเรื่อง รวมลายพิณอีสาน (ลายใหญ่) | 434 |
| Rust | `src/rust/synth/` | ซินธิไซเซอร์: พิณ (Karplus–Strong), แคน, โปงลาง, ฉิ่งฉาบ, กลอง, chiptune, reverb | 509 |
| Go | `src/go/sfxmix/` | เสียงประกอบ 50 แบบ เสียงพูดบี๊บ และมิกซ์ (goroutine, ducking, limiter) | 1,139 |
| Ruby | `src/ruby/subtitles.rb` | ซับไตเติลไทย/อังกฤษ (SRT, WebVTT) | 45 |
| Perl | `src/perl/loc_credits.pl` | นับบรรทัดโค้ดของทุกภาษาไปขึ้นเครดิต | 88 |
| AWK | `src/awk/bootlog.awk` | กรอง log การ build จริงไปแสดงในฉากเปิด | 46 |
| Bash | `build.sh`, `scripts/` | ควบคุม pipeline ทั้งหมดและเก็บ log | 210 |
| Make | `Makefile` | กราฟความสัมพันธ์ของไฟล์ build ใหม่เฉพาะส่วนที่เปลี่ยน | 21 |
| COBOL | `src/cobol/report.cob` | "รายงานการผลิต" สไตล์เมนเฟรมในเครดิต | 89 |
| **รวม** | **41 ไฟล์** | | **8,392** |

## Pipeline

```
story/storyboard.sql ─SQLite─► storyboard.db ─Python─► timeline.json   (เวลาของทุกอย่างมาจากที่นี่ที่เดียว)
   timeline ─► Lua (โน้ต) ─► Rust (ดนตรี) ─┐
   timeline ─► Java (จังหวะคำพูด) ──────────┼─► Go (เสียงประกอบ + เสียงพูด + มิกซ์) ─► soundtrack.wav
   timeline ─► cues ──────────────────────┘                     └─► Ruby ─► ซับไทย/อังกฤษ
Scheme ─► C++ ─► ต้นไม้ · Haskell ─► สี · Fortran ─► สปริง · C + Assembly ─► อนุภาค · Brainfuck ─► "Hello, World!"
Perl ─► เครดิต · COBOL ─► รายงาน · build log ─AWK─► ฉากเทอร์มินัล · PHP ─► index.html
TypeScript + JavaScript + GLSL ─► เว็บเพลเยอร์ ─Node + Playwright + Chromium─► เฟรม ─ffmpeg─► MP4
ทั้งหมดเรียงลำดับด้วย Makefile และควบคุมด้วย build.sh
```

ทุกเฟรมเป็นฟังก์ชันของเวลา `t` อย่างเดียว ภาพจึงตรงกับเสียงและซับเสมอ และ render แบบขนานกี่ worker ก็ได้ผลเหมือนกัน

## วิธี build

ทดสอบบน Ubuntu 24.04 (เครื่องไม่มี GPU ก็ได้ Chromium ใช้ SwiftShader วาด WebGL)

```bash
./scripts/install-deps.sh   # คอมไพเลอร์ทั้ง 25 ภาษา + ffmpeg + Playwright/Chromium (apt + npm)
make world                  # ข้อมูล ดนตรี เสียง ซับ และเว็บเพลเยอร์ → build/web/  (~10 วินาที)
make preview                # ดูแบบ real-time พร้อมเสียงที่ http://localhost:8080
make check                  # วาดทุกเฟรมหนึ่งรอบ หาเฟรมที่ error (ไม่บันทึกภาพ)
make film                   # render 3,549 เฟรม → output/kek_hello_world.mp4 และ *_web.mp4
make showcase               # คลิป 24 วินาที: พิมพ์เขียว vs ตัวละครที่โค้ดวาด + ไฮไลต์ → output/kek_blueprint_showcase.mp4
make diorama                # คลิปแนวตั้ง 23 วินาที สไตล์ diorama 3D ลอย → output/kek_diorama_short.mp4
make gold                   # คลิปแนวตั้ง 111 วินาที "ซื้อทอง 80,000 แล้วไม่ขาย" (ดอยทองคำ = กราฟราคา) → output/kek_gold_80000.mp4
make gold-voice             # สร้างเสียงพากย์ไทย 30 บรรทัดด้วย gTTS (ออนไลน์) → assets/voice/gold/ (อัดเสียงเองชื่อเดียวกันวางทับได้)
make ep                      # ตอนใหม่ "บั๊กตัวสุดท้าย" 4 สไตล์ (ไดโอรามา 3D · กระดาษตัดแปะ · พิกเซลอาร์ต · การ์ตูนช่อง) → output/kek_bug_*.mp4
                             #   + output/kek_bug_vs.mp4 (4 สไตล์บนจอเดียว ไว้เลือกผู้ชนะ) และซับไทย output/kek_bug.srt
make ep-pixel                # เรนเดอร์สไตล์เดียว (ep-dio / ep-paper / ep-pixel / ep-comic), make ep-vs ทำวิดีโอเทียบใหม่
make ep-voice                # เสียงพากย์ 3 ตัวละคร (ผู้บรรยาย · เจ้าเก๊ก · บั๊ก) ด้วย gTTS → assets/voice/bug/ (อัดเสียงเองชื่อเดียวกันวางทับได้)
make qa                     # contact sheet 48 ภาพ → output/qa/contact_sheet.png
```

- `WORKERS=8 make film` กำหนดจำนวนเบราว์เซอร์ที่ render ขนานกัน (ค่าเริ่มต้น 4) บน CPU 4 คอร์ใช้เวลาราว 6–8 นาที
- render farm แบ่งงานเป็นช่วงละ 150 เฟรม ถ้าหยุดกลางคันแล้วสั่งใหม่จะทำต่อจากเดิม และถ้าเฟรมไหน error จะบอกเลขเฟรมกับเวลา
- `./build.sh` ใช้แทน make ได้: `./build.sh world|check|film|qa|all|clean`
- ไฟล์หนังมี 2 แบบ: master (CRF 16 คุณภาพสูงสุด ขนาดใหญ่) และ `_web` (two-pass ~40 MB ไว้แชร์ ตัวเดียวกับที่อยู่ใน `release/`)

## โครงสร้างโปรเจกต์

```
story/storyboard.sql     สตอรี่บอร์ด (ฉาก จังหวะ บทพูด เสียง กล้อง)
src/<ภาษา>/              โค้ดของแต่ละภาษา
web/fonts/               ฟอนต์ OFL ที่ฝังไว้ (ไทย + ละติน)
reference/               ภาพต้นแบบตัวละคร
build.sh · Makefile      pipeline
scripts/install-deps.sh  ติดตั้งเครื่องมือ
release/                 หนังที่ render แล้ว + ซับ
docs/stills/             ภาพนิ่งสำหรับ README
build/ · output/         ไฟล์ที่ build ได้ (ไม่เก็บใน git)
```

## ไข่อีสเตอร์

ใน log ตอนเปิดเรื่องจะเห็น `warning: unused variable 'bug'` จาก `src/c/particles.c`
นี่คือคำเตือนจริงของ gcc ที่ตั้งใจปล่อยไว้ เป็นการปูเรื่องว่าบั๊กอยู่ในโค้ดมาตั้งแต่ต้น
ห้ามแก้นะ มันไม่ใช่บั๊ก มันเป็นฟีเจอร์

## เครดิต

- ตัวละครเจ้าเก๊กออกแบบตามภาพต้นแบบใน `reference/`
- ฟอนต์ Kanit, Mali, Chakra Petch และ JetBrains Mono ใช้สัญญาอนุญาต SIL Open Font License 1.1 (`web/fonts/OFL.txt`)
- ดนตรีและเสียงทั้งหมดสังเคราะห์จากโค้ดในโปรเจกต์นี้ ไม่มีไฟล์เสียงสำเร็จรูป

---

## English

**Kek — "Hello, World!"** is a 1:58 cartoon (1920×1080, 30 fps, 48 kHz stereo, Thai and English subtitles)
in which every frame and every sound comes from code in 25 languages. A green-shirted, smug little coder is born
from a build log, writes his own world, meets a bug, chases it, cages it in a giant `try { } catch (bug)`, and then
decides it is not a bug but a feature: it turns into a firefly that dances to his *phin*, the Isan lute.

- **Watch:** [`release/kek_hello_world_1080p.mp4`](release/kek_hello_world_1080p.mp4)
- **Build:** `./scripts/install-deps.sh && make film` (Ubuntu 24.04; no GPU needed). `make preview` plays it live in a browser.
- **How:** SQL holds the storyboard; Python compiles it into one timeline that drives the pictures, the music and the subtitles.
  Scheme + C++ grow the tree, Haskell mixes the palettes in OKLab, Fortran solves the springs, C + x86-64 assembly run the
  particles, Brainfuck says the first line, TypeScript rigs the character, JavaScript + GLSL animate everything, Lua writes the
  score, Rust synthesises the phin, khaen and drums, Go makes the sound effects and voices and mixes them, Java times the Thai
  syllables to their tones, Ruby writes the subtitles, Perl counts the lines for the credits, COBOL prints the production report,
  AWK filters the real build log that the opening scene shows, PHP writes the page, and Bash + Make run it all.
  Headless Chromium (Playwright) renders the frames and ffmpeg encodes them.
