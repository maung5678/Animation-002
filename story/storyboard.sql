-- ============================================================================
--  storyboard.sql  ·  SQL (SQLite)
--  พิณเขียว ตอน Hello, World!  —  the production database.
--
--  This file is the single source of truth for *time* in the film.
--  Scenes have absolute start times; everything else (beats, dialogue, sound
--  cues, code panels, particle emitters) is placed relative to a named beat,
--  so re-timing a scene moves picture, sound and subtitles together.
--
--  Build:  sqlite3 build/data/storyboard.db < story/storyboard.sql
-- ============================================================================
PRAGMA foreign_keys = ON;

CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO meta VALUES
  ('title_th', 'พิณเขียว'),
  ('episode_th', 'ตอน Hello, World!'),
  ('title_en', 'Pin Khiao — Hello, World!'),
  ('width', '1920'), ('height', '1080'), ('fps', '30'),
  ('sample_rate', '48000');

-- ---------------------------------------------------------------- scenes ---
CREATE TABLE scenes (
  id        INTEGER PRIMARY KEY,
  code      TEXT UNIQUE NOT NULL,
  title_th  TEXT NOT NULL,
  title_en  TEXT NOT NULL,
  start     REAL NOT NULL,          -- absolute seconds
  duration  REAL NOT NULL,
  mood      TEXT NOT NULL,          -- palette key (see Palette.hs)
  music     TEXT                    -- music section key (see score.lua)
);
INSERT INTO scenes VALUES
  (1, 's1_boot',   'บูตเครื่อง',            'Boot',              0.0,  7.0,  'terminal', NULL),
  (2, 's2_birth',  'กำเนิดพิณเขียว',        'Birth',             7.0, 15.5,  'void',     'intro'),
  (3, 's3_build',  'สร้างโลก',              'Building the World', 22.5, 22.0, 'sunset',   'build'),
  (4, 's4_bug',    'บั๊กมาเยือน',            'The Bug',          44.5, 12.0,  'sunset',   'sneak'),
  (5, 's5_chase',  'ไล่จับ',                'The Chase',        56.5, 10.0,  'sunset',   'chase'),
  (6, 's6_idea',   'ไอเดีย',                'The Idea',         66.5, 10.0,  'sunset',   'idea'),
  (7, 's7_heart',  'ไม่ใช่บั๊ก แต่เป็นฟีเจอร์', 'A Feature',        76.5, 13.0,  'dusk',     'heart'),
  (8, 's8_finale', 'ลายพิณใต้แสงหิ่งห้อย',   'Firefly Phin',     89.5, 14.4,  'night',    'finale'),
  (9, 's9_end',    'จบ',                    'The End',         103.9, 14.4,  'night',    'credits');

-- ----------------------------------------------------------------- beats ---
-- Named key moments, in seconds relative to the scene start.
CREATE TABLE beats (
  scene TEXT NOT NULL REFERENCES scenes(code),
  name  TEXT NOT NULL,
  t     REAL NOT NULL,
  note  TEXT,
  PRIMARY KEY (scene, name)
);
INSERT INTO beats VALUES
  -- S1 · terminal
  ('s1_boot','prompt',      0.30, 'prompt + cursor'),
  ('s1_boot','type_make',   0.60, 'types: make world'),
  ('s1_boot','log_start',   1.45, 'real build log scrolls (AWK)'),
  ('s1_boot','log_ok',      3.40, 'build summary line'),
  ('s1_boot','type_bf',     3.80, 'types: ./bfvm hello.bf'),
  ('s1_boot','bf_out',      4.90, 'Brainfuck output'),
  ('s1_boot','type_run',    5.45, 'types: ./pinkhiao'),
  ('s1_boot','crt_off',     6.25, 'CRT collapses to a dot'),
  -- S2 · birth
  ('s2_birth','dot',        0.00, 'single bright pixel'),
  ('s2_birth','glyphs_in',  0.40, 'code glyphs spiral in'),
  ('s2_birth','head_draw',  2.20, 'head outline draws itself'),
  ('s2_birth','head_fill',  3.00, 'head fills white (spring pop)'),
  ('s2_birth','body_draw',  3.20, 'torso + limbs draw on'),
  ('s2_birth','land',       4.40, 'drops onto the void floor'),
  ('s2_birth','eyes_open',  5.20, 'eyes pop open — smug'),
  ('s2_birth','blink',      5.85, 'first blink'),
  ('s2_birth','look_l',     6.20, 'looks left'),
  ('s2_birth','look_r',     6.80, 'looks right'),
  ('s2_birth','look_cam',   7.30, 'looks at camera'),
  ('s2_birth','brow',       7.60, 'eyebrow up, smirk'),
  ('s2_birth','wave',       8.00, 'waves: Hello, World!'),
  ('s2_birth','look_around',10.00,'where is the world?'),
  ('s2_birth','shrug',     12.20, 'shrugs'),
  ('s2_birth','pose',      13.10, 'hands on hips — the reference pose'),
  ('s2_birth','title_in',  13.40, 'title card'),
  ('s2_birth','title_out', 15.10, 'title leaves'),
  -- S3 · building the world (120 BPM, bar = 2 s)
  ('s3_build','crack',      0.00, 'cracks knuckles'),
  ('s3_build','panel1',     2.00, 'GLSL panel'),
  ('s3_build','snap1',      4.00, 'snap: sky'),
  ('s3_build','panel2',     6.00, 'Haskell panel'),
  ('s3_build','snap2',      8.00, 'snap: hills rise'),
  ('s3_build','panel3',    10.00, 'Scheme panel'),
  ('s3_build','snap3',     12.00, 'snap: tree grows'),
  ('s3_build','panel4',    16.00, 'C panel'),
  ('s3_build','snap4',     18.00, 'snap: flowers + petals'),
  ('s3_build','walk',      18.80, 'walks to the tree'),
  ('s3_build','lean',      19.90, 'leans on the tree, smug'),
  ('s3_build','easy',      20.30, '"too easy"'),
  ('s3_build','rustle',    21.30, 'something red flickers in the grass'),
  -- S4 · the bug
  ('s4_bug','bug_enter',    0.00, 'bug crawls in from the right'),
  ('s4_bug','bite_flower',  2.20, 'nom: flower glitches away'),
  ('s4_bug','to_tree',      3.00, 'crawls to the tree'),
  ('s4_bug','climb',        4.40, 'climbs the trunk'),
  ('s4_bug','bite_branch',  5.60, 'nom: branch glitches'),
  ('s4_bug','bonk',         6.40, 'twig falls on Pin Khiao'),
  ('s4_bug','look_up',      6.90, 'looks up'),
  ('s4_bug','shock',        7.20, 'HEY!!'),
  ('s4_bug','blep',         8.50, 'bug sticks its tongue out'),
  ('s4_bug','point',        9.40, 'stop right there!'),
  ('s4_bug','flee',        10.90, 'bug drops and runs'),
  -- S5 · chase (144 BPM)
  ('s5_chase','go',         0.00, 'anticipation, then run'),
  ('s5_chase','bug_stop',   2.00, 'bug stops dead'),
  ('s5_chase','skid',       2.10, 'Pin Khiao overshoots, skids'),
  ('s5_chase','turn',       2.90, 'turns around'),
  ('s5_chase','back',       3.30, 'chase back to the left'),
  ('s5_chase','jump',       4.90, 'leaps over the rock'),
  ('s5_chase','dive',       5.70, 'dives'),
  ('s5_chase','faceplant',  6.10, 'THUD'),
  ('s5_chase','dizzy',      6.60, 'spiral eyes, orbiting stars'),
  ('s5_chase','shake',      8.70, 'shakes it off'),
  -- S6 · idea (120 BPM)
  ('s6_idea','think',       0.00, 'sits on the rock, thinking'),
  ('s6_idea','bulb',        2.60, 'lightbulb!'),
  ('s6_idea','stand',       3.10, 'stands up'),
  ('s6_idea','panel5',      3.50, 'JavaScript try/catch'),
  ('s6_idea','throw',       6.00, 'braces fly'),
  ('s6_idea','clamp',       6.90, 'braces clamp the bug'),
  ('s6_idea','gotcha',      8.10, 'fist pump: gotcha!'),
  -- S7 · change of heart
  ('s7_heart','cage',       0.00, 'close-up: the bug, trembling'),
  ('s7_heart','panel6',     2.40, 'delete bug;'),
  ('s7_heart','hesitate',   3.60, 'finger hovers over Enter'),
  ('s7_heart','soften',     5.40, 'expression softens'),
  ('s7_heart','erase',      6.30, 'backspace...'),
  ('s7_heart','retype',     7.10, 'bug.isFeature = true;'),
  ('s7_heart','transform',  8.40, 'bug becomes a firefly'),
  ('s7_heart','heal',       9.80, 'healing wave, night falls'),
  ('s7_heart','feature',   10.50, '"not a bug — a feature"'),
  -- S8 · finale (100 BPM, bar = 2.4 s)
  ('s8_finale','night',     0.00, 'night, fireflies multiply'),
  ('s8_finale','sit',       0.60, 'walks to the tree and sits'),
  ('s8_finale','summon',    2.40, 'summons a phin made of code'),
  ('s8_finale','play',      3.60, 'plays (melody synced to fireflies)'),
  ('s8_finale','heart',     7.20, 'fireflies form a heart'),
  ('s8_finale','rise',     10.20, 'stands up'),
  ('s8_finale','pose',     11.80, 'hands on hips, smug'),
  ('s8_finale','wink',     12.60, 'wink'),
  ('s8_finale','iris',     13.00, 'iris-out'),
  -- S9 · the end + credits
  ('s9_end','the_end',      0.30, 'จบ'),
  ('s9_end','roll',         2.70, 'credits roll'),
  ('s9_end','exit',        13.00, '$ exit');

-- -------------------------------------------------------------- dialogue ---
-- hold = seconds the bubble stays after the text has fully appeared.
CREATE TABLE dialogue (
  id       INTEGER PRIMARY KEY,
  scene    TEXT NOT NULL,
  beat     TEXT NOT NULL,
  offset   REAL NOT NULL DEFAULT 0,
  speaker  TEXT NOT NULL CHECK (speaker IN ('pinkhiao','bug')),
  emotion  TEXT NOT NULL,
  text_th  TEXT NOT NULL,
  text_en  TEXT NOT NULL,
  hold     REAL NOT NULL DEFAULT 1.0,
  FOREIGN KEY (scene, beat) REFERENCES beats(scene, name)
);
-- text_th = '@BF' means: use the output of src/bf/hello.bf (run by the ASM VM)
INSERT INTO dialogue VALUES
  ( 1, 's2_birth', 'wave',        0.10, 'pinkhiao', 'smug',    '@BF',                               'Hello, World!',                        1.00),
  ( 2, 's2_birth', 'look_around', 0.25, 'pinkhiao', 'puzzled', '...เอ๊ะ แล้วโลกอยู่ไหนล่ะ?',          '...wait, where is the world?',         0.70),
  ( 3, 's2_birth', 'shrug',       0.10, 'pinkhiao', 'smug',    'ช่างเถอะ เขียนเองก็ได้',              'Whatever. I''ll just code one.',       0.80),
  ( 4, 's3_build', 'easy',        0.00, 'pinkhiao', 'smug',    'ง่ายจะตาย',                          'Too easy.',                            0.90),
  ( 5, 's4_bug',   'bite_flower', 0.10, 'bug',      'mischief','แง้บ ๆ',                             '*nom nom*',                            0.40),
  ( 6, 's4_bug',   'shock',       0.10, 'pinkhiao', 'shock',   'เฮ้ย!!',                             'HEY!!',                                0.60),
  ( 7, 's4_bug',   'blep',        0.30, 'bug',      'mischief','คิกคิก',                              '*giggle*',                             0.30),
  ( 8, 's4_bug',   'point',       0.10, 'pinkhiao', 'angry',   'หยุดนะ เจ้าบั๊ก!',                    'Stop right there, you bug!',           0.50),
  ( 9, 's5_chase', 'dizzy',       0.20, 'pinkhiao', 'dizzy',   'โอ๊ยยย...',                          'Owww...',                              0.70),
  (10, 's6_idea',  'gotcha',      0.15, 'pinkhiao', 'smug',    'จับได้แล้ว!',                          'Gotcha!',                              0.90),
  (11, 's7_heart', 'cage',        0.60, 'bug',      'sad',     '...',                                '...',                                  0.80),
  (12, 's7_heart', 'feature',     0.00, 'pinkhiao', 'gentle',  'ไม่ใช่บั๊กหรอก... เป็นฟีเจอร์ต่างหาก',   'You''re not a bug... you''re a feature.', 1.10);

-- ------------------------------------------------------------ code panels ---
-- Floating holographic code windows. erase = beat at which the code is
-- backspaced; a following row in the same group is typed into the same panel.
CREATE TABLE code_panels (
  id     INTEGER PRIMARY KEY,
  grp    TEXT NOT NULL,
  scene  TEXT NOT NULL,
  beat   TEXT NOT NULL,
  offset REAL NOT NULL DEFAULT 0,
  lang   TEXT NOT NULL,
  file   TEXT NOT NULL,
  code   TEXT NOT NULL,
  cps    REAL NOT NULL DEFAULT 30,
  close_beat TEXT NOT NULL,
  close_offset REAL NOT NULL DEFAULT 0,
  erase_beat TEXT,
  anchor TEXT NOT NULL DEFAULT 'hand'   -- where the panel floats
);
INSERT INTO code_panels VALUES
  (1, 'p1', 's3_build', 'panel1', 0.05, 'GLSL',    'sky.frag',
   'vec3 c = skyGradient(uv.y, uMood);' || char(10) ||
   'c += sunDisc(uv - uSun, 0.06);'     || char(10) ||
   'fragColor = vec4(c, 1.0);',
   58, 'snap1', 0.45, NULL, 'hand'),
  (2, 'p2', 's3_build', 'panel2', 0.05, 'Haskell', 'Palette.hs',
   'hills = [ lerpOklab dusk grass t'   || char(10) ||
   '        | t <- [0.2, 0.5, 0.8] ]',
   48, 'snap2', 0.45, NULL, 'hand'),
  (3, 'p3', 's3_build', 'panel3', 0.05, 'Scheme',  'lsystem.scm',
   '(define rules ''((#\X .'            || char(10) ||
   '  ("F[+X][-X]" "F[+X]F[-X]"))))'    || char(10) ||
   '(grow "FFX" 7)',
   44, 'snap3', 0.45, NULL, 'hand'),
  (4, 'p4', 's3_build', 'panel4', 0.05, 'C',       'particles.c',
   'for (int i = 0; i < 70; i++)'       || char(10) ||
   '  emit(&petal[i], xorshift128p(&rng));',
   52, 'snap4', 0.45, NULL, 'hand'),
  (5, 'p5', 's6_idea',  'panel5', 0.10, 'JavaScript', 'catch.js',
   'try { world.run(); }'               || char(10) ||
   'catch (bug) { hold(bug); }',
   22, 'throw', 0.35, NULL, 'hand'),
  (6, 'p6', 's7_heart', 'panel6', 0.10, 'TypeScript', 'bug.ts',
   'delete bug;',
   12, 'transform', 0.30, 'erase', 'hand'),
  (7, 'p6', 's7_heart', 'retype', 0.00, 'TypeScript', 'bug.ts',
   'bug.isFeature = true;',
   18, 'transform', 0.30, NULL, 'hand'),
  (8, 'p7', 's8_finale','summon', -0.10, 'Lua',    'score.lua',
   'phin:play { lai = "yai", bpm = 100 }',
   40, 'play', 0.20, NULL, 'hand');

-- --------------------------------------------------------------- terminal ---
CREATE TABLE terminal (
  id     INTEGER PRIMARY KEY,
  beat   TEXT NOT NULL,                -- beats of s1_boot
  kind   TEXT NOT NULL CHECK (kind IN ('type','out','log')),
  text   TEXT NOT NULL,
  cps    REAL NOT NULL DEFAULT 16
);
INSERT INTO terminal VALUES
  (1, 'type_make', 'type', 'make world',        15),
  (2, 'log_start', 'log',  '@BOOTLOG',           0),   -- AWK output, 24 lines
  (3, 'log_ok',    'out',  '@SUMMARY',           0),
  (4, 'type_bf',   'type', './bfvm hello.bf',   17),
  (5, 'bf_out',    'out',  '@BF',               40),
  (6, 'type_run',  'type', './pinkhiao',        18);

-- ------------------------------------------------------------------- sfx ---
CREATE TABLE sfx (
  id     INTEGER PRIMARY KEY,
  scene  TEXT NOT NULL,
  beat   TEXT NOT NULL,
  offset REAL NOT NULL DEFAULT 0,
  kind   TEXT NOT NULL,
  gain   REAL NOT NULL DEFAULT 1.0,
  pan    REAL NOT NULL DEFAULT 0.0,      -- -1 left … +1 right
  dur    REAL NOT NULL DEFAULT 0.0,      -- for sustained kinds
  FOREIGN KEY (scene, beat) REFERENCES beats(scene, name)
);
INSERT INTO sfx (scene, beat, offset, kind, gain, pan, dur) VALUES
  ('s1_boot','prompt',      0.00, 'crt_hum',   0.35, 0.0, 5.95),
  ('s1_boot','crt_off',     0.00, 'crt_off',   0.90, 0.0, 0.0),
  ('s2_birth','glyphs_in',  0.00, 'shimmer',   0.70, 0.0, 2.2),
  ('s2_birth','head_draw',  0.00, 'scribble',  0.55, 0.0, 0.8),
  ('s2_birth','head_fill',  0.00, 'pop',       0.90, 0.0, 0.0),
  ('s2_birth','body_draw',  0.00, 'scribble',  0.45, 0.0, 1.1),
  ('s2_birth','land',       0.00, 'thud_soft', 0.80, 0.0, 0.0),
  ('s2_birth','eyes_open',  0.00, 'pop_eyes',  0.80, 0.0, 0.0),
  ('s2_birth','blink',      0.00, 'blink',     0.35, 0.0, 0.0),
  ('s2_birth','look_l',     0.00, 'swish',     0.30,-0.4, 0.0),
  ('s2_birth','look_r',     0.00, 'swish',     0.30, 0.4, 0.0),
  ('s2_birth','brow',       0.00, 'boing',     0.45, 0.0, 0.0),
  ('s2_birth','pose',       0.00, 'swish',     0.45, 0.0, 0.0),
  ('s3_build','crack',      0.45, 'crack',     0.80, 0.0, 0.0),
  ('s3_build','crack',      0.75, 'crack',     0.60, 0.0, 0.0),
  ('s3_build','snap1',      0.00, 'snap',      0.95, 0.2, 0.0),
  ('s3_build','snap1',      0.05, 'sky_whoosh',0.70, 0.0, 1.6),
  ('s3_build','snap2',      0.00, 'snap',      0.95, 0.2, 0.0),
  ('s3_build','snap2',      0.10, 'rumble',    0.80, 0.0, 1.4),
  ('s3_build','snap2',      0.55, 'boing',     0.55,-0.3, 0.0),
  ('s3_build','snap2',      0.85, 'boing',     0.55, 0.3, 0.0),
  ('s3_build','snap3',      0.00, 'snap',      0.95, 0.2, 0.0),
  ('s3_build','snap3',      0.10, 'drop',      0.60, 0.3, 0.0),
  ('s3_build','snap3',      0.55, 'grow',      0.60, 0.3, 3.0),
  ('s3_build','snap4',      0.00, 'snap',      0.95, 0.2, 0.0),
  ('s3_build','snap4',      0.15, 'pops',      0.60, 0.0, 1.0),
  ('s3_build','snap4',      0.30, 'wind',      0.40, 0.0, 6.0),
  ('s3_build','walk',       0.00, 'steps',     0.45, 0.2, 1.0),
  ('s3_build','rustle',     0.00, 'rustle',    0.50, 0.7, 0.6),
  ('s3_build','rustle',     0.30, 'glitch',    0.25, 0.7, 0.2),
  ('s4_bug','bug_enter',    0.00, 'crawl',     0.45, 0.8, 2.0),
  ('s4_bug','bite_flower',  0.00, 'glitch',    0.70, 0.5, 0.6),
  ('s4_bug','to_tree',      0.00, 'crawl',     0.40, 0.4, 2.4),
  ('s4_bug','bite_branch',  0.00, 'glitch',    0.90, 0.3, 0.8),
  ('s4_bug','bite_branch',  0.25, 'fall',      0.55, 0.1, 0.6),
  ('s4_bug','bonk',         0.00, 'bonk',      0.90, 0.0, 0.0),
  ('s4_bug','shock',        0.00, 'shock',     0.90, 0.0, 0.0),
  ('s4_bug','blep',         0.00, 'blep',      0.60, 0.3, 0.0),
  ('s4_bug','point',        0.00, 'swish',     0.60, 0.0, 0.0),
  ('s4_bug','flee',         0.00, 'zip',       0.60, 0.5, 0.0),
  ('s5_chase','go',         0.35, 'zip',       0.80, 0.0, 0.0),
  ('s5_chase','go',         0.45, 'steps_fast',0.55, 0.3, 1.6),
  ('s5_chase','skid',       0.00, 'skid',      0.80, 0.6, 0.7),
  ('s5_chase','turn',       0.00, 'swish',     0.50, 0.6, 0.0),
  ('s5_chase','back',       0.10, 'steps_fast',0.55,-0.2, 1.5),
  ('s5_chase','jump',       0.00, 'jump',      0.70,-0.3, 0.0),
  ('s5_chase','jump',       0.50, 'land',      0.60,-0.4, 0.0),
  ('s5_chase','dive',       0.00, 'whoosh',    0.80,-0.5, 0.0),
  ('s5_chase','faceplant',  0.00, 'thud',      1.00,-0.5, 0.0),
  ('s5_chase','dizzy',      0.00, 'tweet',     0.45,-0.4, 2.0),
  ('s5_chase','shake',      0.00, 'shake',     0.60,-0.4, 0.6),
  ('s6_idea','think',       0.30, 'tick',      0.35, 0.0, 2.2),
  ('s6_idea','bulb',        0.00, 'ding',      0.85, 0.0, 0.0),
  ('s6_idea','throw',       0.00, 'swoosh',    0.85, 0.3, 0.0),
  ('s6_idea','clamp',       0.00, 'clang',     0.90, 0.4, 0.0),
  ('s6_idea','clamp',       0.05, 'sparkle',   0.60, 0.4, 0.8),
  ('s6_idea','clamp',       0.95, 'land',      0.50, 0.0, 0.0),
  ('s6_idea','gotcha',      0.00, 'swish',     0.50, 0.0, 0.0),
  ('s7_heart','cage',       1.60, 'sniffle',   0.50, 0.0, 0.0),
  ('s7_heart','hesitate',   1.30, 'sniffle',   0.55, 0.2, 0.0),
  ('s7_heart','transform',  0.00, 'enter',     0.70, 0.0, 0.0),
  ('s7_heart','transform',  0.15, 'chime',     0.85, 0.0, 1.6),
  ('s7_heart','transform',  0.60, 'sparkle',   0.70, 0.0, 1.2),
  ('s7_heart','heal',       0.00, 'heal',      0.75, 0.0, 2.2),
  ('s8_finale','night',     0.40, 'crickets',  0.30, 0.0, 14.0),
  ('s8_finale','summon',    0.00, 'snap',      0.80, 0.0, 0.0),
  ('s8_finale','summon',    0.05, 'shimmer',   0.55, 0.0, 1.2),
  ('s8_finale','rise',      0.70, 'swish',     0.40, 0.0, 0.0),
  ('s8_finale','wink',      0.00, 'twinkle',   0.70, 0.0, 0.0),
  ('s8_finale','iris',      0.00, 'iris',      0.70, 0.0, 1.0),
  ('s9_end','the_end',      0.00, 'pop',       0.70, 0.0, 0.0),
  ('s9_end','exit',         0.05, 'key',       0.42, 0.0, 0.0),
  ('s9_end','exit',         0.12, 'key',       0.42, 0.0, 0.0),
  ('s9_end','exit',         0.19, 'key',       0.42, 0.0, 0.0),
  ('s9_end','exit',         0.26, 'key',       0.42, 0.0, 0.0),
  ('s9_end','exit',         0.42, 'enter',     0.45, 0.0, 0.0),
  ('s9_end','exit',         0.85, 'crt_off',   0.90, 0.0, 0.0);

-- ------------------------------------------------------- music sections ---
CREATE TABLE music_sections (
  name   TEXT PRIMARY KEY,
  scene  TEXT NOT NULL REFERENCES scenes(code),
  bpm    REAL NOT NULL,
  mood   TEXT NOT NULL
);
INSERT INTO music_sections VALUES
  ('intro',   's2_birth',  90,  'magic'),
  ('build',   's3_build',  120, 'playful'),
  ('sneak',   's4_bug',    100, 'sneaky'),
  ('chase',   's5_chase',  144, 'frantic'),
  ('idea',    's6_idea',   120, 'clever'),
  ('heart',   's7_heart',  72,  'tender'),
  ('finale',  's8_finale', 100, 'isan_night'),
  ('credits', 's9_end',    100, 'outro');

-- ------------------------------------------------------------ world layout ---
-- Ground profile shared by the JS renderer and the C particle simulator:
-- y(x) = anchor_y + Σ amp·(sin(freq·x + phase) − sin(freq·anchor_x + phase))
CREATE TABLE ground_layers (
  layer TEXT PRIMARY KEY, depth INTEGER, parallax REAL, anchor_x REAL, anchor_y REAL
);
INSERT INTO ground_layers VALUES
  ('far',  0, 0.35, 960, 700),
  ('mid',  1, 0.60, 960, 790),
  ('near', 2, 1.00, 960, 880);
CREATE TABLE ground_terms (layer TEXT REFERENCES ground_layers(layer), amp REAL, freq REAL, phase REAL);
INSERT INTO ground_terms VALUES
  ('far',  42, 0.0031, 0.8), ('far',  20, 0.0083, 2.2), ('far', 7, 0.019, 1.0),
  ('mid',  30, 0.0040, 2.6), ('mid',  14, 0.0102, 0.3), ('mid', 5, 0.023, 1.7),
  ('near', 24, 0.0029, 4.3), ('near', 12, 0.0071, 1.4), ('near', 4, 0.026, 0.2);

CREATE TABLE places (name TEXT PRIMARY KEY, x REAL NOT NULL, y REAL, note TEXT);
-- y NULL → standing on the near ground at x
INSERT INTO places VALUES
  ('pk_home',    960, NULL, 'where Pin Khiao is born / stands'),
  ('tree',      1390, NULL, 'L-system tree root'),
  ('lean',      1322, NULL, 'leaning spot left of the trunk'),
  ('bug_branch',1350, 470,  'branch the bug nibbles (and gets caught on)'),
  ('rock',       760, NULL, 'rock he jumps over and sits on'),
  ('flower_bit',1640, NULL, 'the flower the bug eats'),
  ('skid_end',  2080, NULL, 'end of the overshoot skid'),
  ('faceplant',  470, NULL, 'where he lands face first'),
  ('cage',      1000, NULL, 'where the brace-cage lands'),
  ('sit',       1300, NULL, 'sits under the tree at night');

-- ---------------------------------------------------------------- emitters ---
-- Particle systems simulated by src/c/particles.c (+ ASM RNG).
-- Position = place + (dx, dy).  params: key=value pairs; a value written as
-- @scene.beat(+offset) is resolved to absolute seconds by the Python compiler.
CREATE TABLE emitters (
  name     TEXT PRIMARY KEY,
  scene    TEXT NOT NULL,
  beat     TEXT NOT NULL,
  offset   REAL NOT NULL DEFAULT 0,
  duration REAL NOT NULL,
  kind     TEXT NOT NULL,
  count    INTEGER NOT NULL,
  place    TEXT NOT NULL REFERENCES places(name),
  dx       REAL NOT NULL DEFAULT 0,
  dy       REAL NOT NULL DEFAULT 0,
  params   TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (scene, beat) REFERENCES beats(scene, name)
);
INSERT INTO emitters VALUES
  ('petals',        's3_build', 'snap4',     0.25, 18.0, 'petals',    64, 'tree',        0, -330, 'radius=190 wind=26 gravity=16'),
  ('dust_skid',     's5_chase', 'skid',      0.00,  1.6, 'dust',      34, 'skid_end',    0,   -4, 'spread=1.0 dir=-1 speed=210'),
  ('dust_land',     's5_chase', 'jump',      0.50,  1.2, 'dust',      18, 'rock',      -95,   -4, 'spread=0.7 dir=0 speed=150'),
  ('dust_face',     's5_chase', 'faceplant', 0.00,  2.0, 'dust',      56, 'faceplant',   0,   -6, 'spread=1.6 dir=0 speed=300'),
  ('sparkle_clamp', 's6_idea',  'clamp',     0.00,  1.4, 'sparkle',   42, 'bug_branch',  0,    0, 'speed=420'),
  ('sparkle_morph', 's7_heart', 'transform', 0.55,  2.2, 'sparkle',   96, 'cage',        0, -120, 'speed=560'),
  ('fireflies',     's7_heart', 'transform', 1.20, 20.6, 'fireflies', 44, 'cage',        0, -150,
     'home_x=1000 home_y=640 home2_x=1180 home2_y=520 home2_at=@s8_finale.night range=520 heart_on=@s8_finale.heart heart_off=@s8_finale.heart+3.6 heart_x=780 heart_y=250 heart_s=10 spawn_until=@s8_finale.night+2.0');

-- -------------------------------------------------------------- languages ---
CREATE TABLE languages (
  ord     INTEGER PRIMARY KEY,
  name    TEXT NOT NULL,
  tag     TEXT NOT NULL,
  color   TEXT NOT NULL,
  role_th TEXT NOT NULL,
  role_en TEXT NOT NULL
);
INSERT INTO languages VALUES
  ( 1, 'SQL',          'sql',  '#f0a030', 'ฐานข้อมูลสตอรี่บอร์ด จังหวะเวลาทั้งเรื่อง',       'storyboard database, all timing'),
  ( 2, 'Python',       'py',   '#4b8bbe', 'คอมไพล์ไทม์ไลน์ + contact sheet',               'timeline compiler, QA sheets'),
  ( 3, 'TypeScript',   'ts',   '#3d8fe0', 'rig ตัวละคร พิณเขียว และบั๊ก',                  'character rigs'),
  ( 4, 'JavaScript',   'js',   '#f1e05a', 'เอนจินแอนิเมชัน กล้อง ท่าทาง ตัวจับเฟรม',          'animation engine, choreography, capture'),
  ( 5, 'GLSL',         'glsl', '#6fb3d9', 'ท้องฟ้า, glitch, iris, film grain',              'sky, glitch, iris, grain shaders'),
  ( 6, 'HTML',         'html', '#e96b4c', 'โครงหน้าเว็บเพลเยอร์',                         'player page'),
  ( 7, 'CSS',          'css',  '#a77bd6', 'หน้าตาเว็บเพลเยอร์',                           'player styling'),
  ( 8, 'PHP',          'php',  '#8892bf', 'template ประกอบหน้าเว็บ + ฝัง shader',            'page templating'),
  ( 9, 'C',            'c',    '#a8b9cc', 'ฟิสิกส์อนุภาค กลีบดอก ฝุ่น หิ่งห้อย',            'particle physics'),
  (10, 'Assembly',     'asm',  '#d0a060', 'ตัวสุ่ม xorshift128+ และ VM รัน Brainfuck',      'xorshift RNG, Brainfuck VM'),
  (11, 'Brainfuck',    'bf',   '#d4a5ff', 'ประโยคแรก "Hello, World!"',                     'the first line of dialogue'),
  (12, 'C++',          'cpp',  '#f34b7d', 'turtle graphics ปลูกต้นไม้',                     'L-system turtle → tree'),
  (13, 'Scheme',       'scm',  '#7aa2ff', 'เขียนกฎ L-system ซ้ำ',                         'L-system rewriting'),
  (14, 'Haskell',      'hs',   '#a48fe0', 'พาเลตสีใน OKLab',                              'OKLab colour palettes'),
  (15, 'Fortran',      'f90',  '#8c82e6', 'สปริง RK4 ให้ท่าเด้งดึ๋ง',                        'RK4 spring curves'),
  (16, 'Java',         'java', '#e0913a', 'ตัดคำไทย + จังหวะเสียงพูดตามวรรณยุกต์',          'Thai segmentation, tone-aware voice timing'),
  (17, 'Lua',          'lua',  '#5c7cfa', 'แต่งเพลง: ลายพิณ เบส กลอง',                     'music score DSL'),
  (18, 'Rust',         'rs',   '#dea584', 'ซินธ์: พิณ Karplus-Strong, แคน, chiptune',        'synthesizer'),
  (19, 'Go',           'go',   '#00add8', 'เสียงประกอบ + เสียงพูด + มิกซ์',                  'SFX, voices, mixdown'),
  (20, 'Ruby',         'rb',   '#e0115f', 'ซับไตเติล ไทย/อังกฤษ',                          'subtitles'),
  (21, 'Perl',         'pl',   '#39a7d6', 'นับบรรทัดโค้ดทำเครดิต',                          'lines-of-code credits'),
  (22, 'AWK',          'awk',  '#d65cc0', 'กรอง build log ไปฉากเปิด',                      'boot-log filter'),
  (23, 'Bash',         'sh',   '#89e051', 'ควบคุม pipeline',                               'pipeline orchestration'),
  (24, 'Make',         'make', '#7fbf3f', 'กราฟการ build',                                 'build graph'),
  (25, 'COBOL',        'cob',  '#b8c4b8', 'รายงานการผลิตแบบเมนเฟรม',                        'mainframe production report');

-- ------------------------------------------------------------------ views ---
CREATE VIEW v_beats_abs AS
  SELECT b.scene, b.name, s.start + b.t AS t_abs, b.note
  FROM beats b JOIN scenes s ON s.code = b.scene
  ORDER BY t_abs;

CREATE VIEW v_dialogue_abs AS
  SELECT d.id, d.speaker, d.emotion, s.start + b.t + d.offset AS t_abs, d.text_th, d.text_en, d.hold
  FROM dialogue d
  JOIN beats b  ON b.scene = d.scene AND b.name = d.beat
  JOIN scenes s ON s.code = d.scene
  ORDER BY t_abs;

CREATE VIEW v_sfx_abs AS
  SELECT x.id, x.kind, s.start + b.t + x.offset AS t_abs, x.gain, x.pan, x.dur
  FROM sfx x
  JOIN beats b  ON b.scene = x.scene AND b.name = x.beat
  JOIN scenes s ON s.code = x.scene
  ORDER BY t_abs;
