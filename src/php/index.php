<?php
// =============================================================================
//  index.php · PHP — the page template, rendered once at build time.
//  Stitches the GLSL sources into one fragment shader, writes the chapter list
//  and the 25-language legend from the SQL-compiled timeline, and emits the
//  HTML page that hosts the film (player + capture mode).
//
//  usage: php index.php <timeline.json> <loc.json> <glsl_dir> > index.html
// =============================================================================
declare(strict_types=1);

[$_, $timelinePath, $locPath, $glslDir] = $argv + [null, null, null, null];
if (!$timelinePath || !$glslDir) {
    fwrite(STDERR, "usage: php index.php <timeline.json> <loc.json> <glsl_dir>\n");
    exit(1);
}
$tl  = json_decode(file_get_contents($timelinePath), true, 512, JSON_THROW_ON_ERROR);
$loc = $locPath && is_file($locPath) ? json_decode(file_get_contents($locPath), true) : ['languages' => []];
$e   = fn(string $s): string => htmlspecialchars($s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
$src = fn(string $f): string => rtrim(file_get_contents("$glslDir/$f")) . "\n";

// GLSL ES 3.0: one header, then the shared noise, the sky, and the compositor
$frag = "#version 300 es\nprecision highp float;\n\n"
      . $src('noise.glsl') . "\n" . $src('sky.frag') . "\n" . $src('composite.frag');
$vert = $src('fullscreen.vert');

// fonts: Thai + Latin subsets of four OFL families
$thai  = 'U+0E01-0E5B, U+200C-200D, U+25CC';
$latin = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
$faces = [
    ['Mali', 'mali', [500, 700]],
    ['Kanit', 'kanit', [700, 800]],
    ['Chakra Petch', 'chakra-petch', [500, 600]],
    ['JetBrains Mono', 'jetbrains-mono', [500, 700]],
];
$fontCss = '';
foreach ($faces as [$family, $file, $weights]) {
    foreach ($weights as $w) {
        foreach (['thai' => $thai, 'latin' => $latin] as $subset => $range) {
            $path = "fonts/$file-$subset-$w-normal.woff2";
            if (!is_file(__DIR__ . "/../../web/$path")) continue;
            $fontCss .= "@font-face{font-family:'$family';font-style:normal;font-weight:$w;font-display:block;"
                      . "src:url($path) format('woff2');unicode-range:$range}\n";
        }
    }
}

$meta = $tl['meta'];
$fmt  = fn(float $s): string => sprintf('%d:%02d', intdiv((int)$s, 60), ((int)$s) % 60);
?>
<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= $e($meta['title_th'] . ' ' . $meta['episode_th']) ?></title>
<style>
<?= $fontCss ?>
</style>
<link rel="stylesheet" href="style.css">
<script id="vert" type="x-shader/x-vertex"><?= $vert ?></script>
<script id="frag" type="x-shader/x-fragment"><?= $frag ?></script>
</head>
<body>
<main class="stage">
  <header class="masthead">
    <h1><span class="name"><?= $e($meta['title_th']) ?></span> <span class="ep"><?= $e($meta['episode_th']) ?></span></h1>
    <p class="sub">การ์ตูนสั้นที่ทุกเฟรมและทุกเสียงสร้างจากโค้ด <?= count($tl['languages']) ?> ภาษา · <?= $e($meta['title_en']) ?></p>
  </header>

  <div class="screen-wrap">
    <canvas id="screen" width="<?= (int)$meta['width'] ?>" height="<?= (int)$meta['height'] ?>" aria-label="<?= $e($meta['title_en']) ?>"></canvas>
    <div class="loading">กำลังโหลด… loading</div>
  </div>

  <div class="controls">
    <button id="play" type="button" aria-label="Play">▶</button>
    <input id="scrub" type="range" min="0" max="<?= $tl['duration'] ?>" step="0.001" value="0" aria-label="Seek">
    <span id="clock">0:00 / <?= $fmt((float)$tl['duration']) ?></span>
  </div>
  <audio id="soundtrack" src="audio/soundtrack.mp3" preload="auto"></audio>

  <nav id="chapters" aria-label="Chapters">
<?php foreach ($tl['scenes'] as $i => $s): ?>
    <button type="button" data-t="<?= $s['start'] ?>" data-code="<?= $e($s['code']) ?>">
      <b><?= $i + 1 ?></b> <?= $e($s['title_th']) ?> <small><?= $fmt((float)$s['start']) ?></small>
    </button>
<?php endforeach; ?>
  </nav>

  <section class="langs">
    <h2>ภาษาที่ใช้สร้าง <small>languages in this film</small></h2>
    <ol>
<?php foreach ($tl['languages'] as $l):
        $n = $loc['languages'][$l['name']]['code'] ?? null; ?>
      <li style="--c: <?= $e($l['color']) ?>">
        <span class="lname"><?= $e($l['name']) ?></span>
        <span class="role"><?= $e($l['role_th']) ?></span>
        <span class="loc"><?= $n !== null ? number_format((int)$n) . ' loc' : '' ?></span>
      </li>
<?php endforeach; ?>
    </ol>
  </section>
</main>
<script type="module">
  import { boot } from "./js/engine/main.js";
  boot().catch((err) => {
    document.querySelector(".loading").textContent = "Error: " + err.message;
    console.error(err);
  });
</script>
</body>
</html>
