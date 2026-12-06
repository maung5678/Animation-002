/* ============================================================================
 *  particles.c  ·  C (with an x86-64 Assembly RNG: src/asm/xorshift.asm)
 *
 *  Bakes every particle system of the film into a simulation cache that the
 *  JavaScript renderer plays back: falling blossom petals, dust clouds,
 *  sparkles, and the fireflies of the finale (whose glow pulses on the very
 *  notes of the phin melody written in Lua).
 *
 *  usage: particles <particles.cfg> <notes.txt> <out.bin> <out.json>
 *
 *  out.bin  : float32 little-endian, per system [frame][particle][6]
 *             (x, y, size, alpha, rot, extra)
 *  out.json : manifest {fps, systems:[{name,kind,t0,frames,count,offset}]}
 * ==========================================================================*/
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

extern uint64_t xorshift128p(uint64_t state[2]);   /* written in assembly */

#define MAXP      256
#define MAXKV     32
#define MAXSYS    32
#define MAXNOTES  8192
#define SUBSTEPS  8
#define STRIDE    6
#define TAU       6.283185307179586

/* ------------------------------------------------------------------ RNG -- */
typedef struct { uint64_t s[2]; } Rng;

static uint64_t splitmix64(uint64_t *x) {
    uint64_t z = (*x += 0x9E3779B97F4A7C15ULL);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
    return z ^ (z >> 31);
}
static void rng_seed(Rng *r, const char *name) {
    uint64_t h = 1469598103934665603ULL;               /* FNV-1a of the name */
    for (const char *c = name; *c; c++) h = (h ^ (uint8_t)*c) * 1099511628211ULL;
    r->s[0] = splitmix64(&h);
    r->s[1] = splitmix64(&h);
}
static double rnd(Rng *r) { return (double)(xorshift128p(r->s) >> 11) * 0x1.0p-53; }
static double rr(Rng *r, double a, double b) { return a + (b - a) * rnd(r); }

/* --------------------------------------------------------------- ground -- */
typedef struct { double ax, ay; int n; double amp[8], freq[8], phase[8]; } Ground;
static Ground g_near;

static double ground_y(const Ground *g, double x) {
    double y = g->ay;
    for (int i = 0; i < g->n; i++)
        y += g->amp[i] * (sin(g->freq[i] * x + g->phase[i]) - sin(g->freq[i] * g->ax + g->phase[i]));
    return y;
}

/* ------------------------------------------------------------- emitters -- */
typedef struct {
    char name[64], kind[32];
    double t0, dur, x, y;
    int count, nkv;
    char key[MAXKV][32];
    double val[MAXKV];
} Emitter;

static double param(const Emitter *e, const char *k, double def) {
    for (int i = 0; i < e->nkv; i++)
        if (strcmp(e->key[i], k) == 0) return e->val[i];
    return def;
}

typedef struct {
    double x, y, vx, vy, age, life, size, rot, vrot, born;
    double ph[6], fr[6], ax, ay, glow;
    int alive, landed;
    double land_t;
} P;

/* phin note onsets (from the Lua score, rendered by Rust) */
static double note_t[MAXNOTES];
static int note_p[MAXNOTES], n_notes;

static double smooth(double e0, double e1, double x) {
    double t = (x - e0) / (e1 - e0);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
}

/* classic heart curve, unit-ish size, y pointing down */
static void heart_point(double th, double *hx, double *hy) {
    double s = sin(th);
    *hx = 16 * s * s * s;
    *hy = -(13 * cos(th) - 5 * cos(2 * th) - 2 * cos(3 * th) - cos(4 * th));
}

/* --------------------------------------------------------- simulations -- */
static void spawn(const Emitter *e, P *p, int i, Rng *r) {
    memset(p, 0, sizeof *p);
    for (int k = 0; k < 6; k++) { p->ph[k] = rr(r, 0, TAU); p->fr[k] = rr(r, 0.15, 0.6); }
    if (!strcmp(e->kind, "petals")) {
        double R = param(e, "radius", 180), th = rr(r, 0, TAU), u = sqrt(rnd(r));
        p->born = e->t0 + (e->dur * 0.72) * (i + rr(r, 0, 1)) / e->count;
        p->x = e->x + R * u * cos(th);
        p->y = e->y + R * 0.55 * u * sin(th);
        p->vx = rr(r, -20, 20);
        p->vy = rr(r, -8, 12);
        p->size = rr(r, 7, 12);
        p->rot = rr(r, 0, TAU);
        p->vrot = rr(r, -2.2, 2.2);
        p->life = rr(r, 6.0, 9.0);
    } else if (!strcmp(e->kind, "dust")) {
        double spread = param(e, "spread", 1.0), dir = param(e, "dir", 0), sp = param(e, "speed", 200);
        double a;
        if (dir < 0)      a = M_PI + rr(r, 0.05, 0.85);
        else if (dir > 0) a = -rr(r, 0.05, 0.85);
        else              a = -M_PI / 2 + rr(r, -1, 1) * spread;
        double v = sp * rr(r, 0.3, 1.0);
        p->born = e->t0 + rr(r, 0, 0.12);
        p->x = e->x + rr(r, -14, 14);
        p->y = e->y + rr(r, -4, 4);
        p->vx = cos(a) * v;
        p->vy = sin(a) * v;
        p->size = rr(r, 9, 16);
        p->life = rr(r, 0.55, 1.0) * e->dur;
        p->rot = rr(r, 0, 1);            /* shade variation */
    } else if (!strcmp(e->kind, "sparkle")) {
        double a = rr(r, 0, TAU), v = param(e, "speed", 400) * rr(r, 0.25, 1.0);
        p->born = e->t0 + rr(r, 0, 0.08);
        p->x = e->x + rr(r, -6, 6);
        p->y = e->y + rr(r, -6, 6);
        p->vx = cos(a) * v;
        p->vy = sin(a) * v - rr(r, 40, 160);
        p->size = rr(r, 4, 10);
        p->life = rr(r, 0.55, 1.0) * e->dur;
        p->rot = rr(r, 0, TAU);
        p->vrot = rr(r, -6, 6);
    } else if (!strcmp(e->kind, "fireflies")) {
        double range = param(e, "range", 400);
        double until = param(e, "spawn_until", e->t0 + 3);
        p->born = e->t0 + (until - e->t0) * (i + rr(r, 0, 0.8)) / e->count;
        double hx = param(e, "home_x", e->x);
        p->x = hx + rr(r, -range, range);
        p->y = ground_y(&g_near, p->x) - rr(r, 4, 30);
        p->vx = rr(r, -15, 15);
        p->vy = rr(r, -60, -25);
        p->ax = rr(r, -1, 1) * range * 0.55;          /* personal anchor */
        p->ay = rr(r, -1, 1) * range * 0.28;
        p->size = rr(r, 9, 15);
        p->life = 1e9;
    }
}

static void step(const Emitter *e, P *p, double t, double dt, int i, double *heart_w) {
    if (t < p->born) return;
    if (!p->alive) { p->alive = 1; p->age = 0; }
    p->age += dt;

    if (!strcmp(e->kind, "petals")) {
        if (p->landed) return;
        double g = param(e, "gravity", 16), wind = param(e, "wind", 24);
        double wx = wind * (0.55 + 0.45 * sin(0.37 * t + p->ph[0])) + 14 * sin(1.1 * t + p->ph[1]);
        double flutter = 34 * sin(TAU * (1.2 + p->fr[2]) * p->age + p->ph[2]);
        double tx = wx + flutter, ty = 34 + 10 * sin(TAU * 0.9 * p->age + p->ph[3]);
        p->vx += (tx - p->vx) * 1.6 * dt;
        p->vy += (ty - p->vy) * 1.2 * dt + g * dt * 0.1;
        p->x += p->vx * dt;
        p->y += p->vy * dt;
        p->rot += p->vrot * dt;
        if (p->y >= ground_y(&g_near, p->x) - 3) { p->landed = 1; p->land_t = t; }
    } else if (!strcmp(e->kind, "dust")) {
        double drag = exp(-3.8 * dt);
        p->vx *= drag; p->vy *= drag;
        p->vy -= 26 * dt;
        p->x += p->vx * dt; p->y += p->vy * dt;
    } else if (!strcmp(e->kind, "sparkle")) {
        double drag = exp(-2.6 * dt);
        p->vx *= drag; p->vy *= drag;
        p->vy += 260 * dt;
        p->x += p->vx * dt; p->y += p->vy * dt;
        p->rot += p->vrot * dt;
    } else if (!strcmp(e->kind, "fireflies")) {
        double h2 = param(e, "home2_at", 1e9);
        double w2 = smooth(h2 - 0.5, h2 + 2.5, t);
        double hx = (1 - w2) * param(e, "home_x", e->x) + w2 * param(e, "home2_x", e->x);
        double hy = (1 - w2) * param(e, "home_y", e->y) + w2 * param(e, "home2_y", e->y);
        double wx = 0, wy = 0;                                    /* lazy wander */
        for (int k = 0; k < 3; k++) {
            wx += 46 * sin(TAU * p->fr[k] * t + p->ph[k]) / (k + 1);
            wy += 30 * sin(TAU * p->fr[k + 3] * t + p->ph[k + 3]) / (k + 1);
        }
        double dx = hx + p->ax + wx, dy = hy + p->ay + wy;
        double on = param(e, "heart_on", 1e9), off = param(e, "heart_off", 1e9);
        double hw = smooth(on - 0.2, on + 0.7, t) * (1 - smooth(off - 0.3, off + 0.8, t));
        if (hw > 0) {
            double hx2, hy2, s = param(e, "heart_s", 10);
            heart_point(TAU * (i + 0.5) / e->count, &hx2, &hy2);
            double jx = 3 * sin(TAU * 0.8 * t + p->ph[0]), jy = 3 * cos(TAU * 0.7 * t + p->ph[1]);
            dx = (1 - hw) * dx + hw * (param(e, "heart_x", hx) + hx2 * s + jx);
            dy = (1 - hw) * dy + hw * (param(e, "heart_y", hy) + hy2 * s + jy);
        }
        *heart_w = hw;
        double k = 1.6 + 15.0 * hw, c = 1.9 + 5.2 * hw;      /* stiffer while holding the heart */
        p->vx += (k * (dx - p->x) - c * p->vx) * dt;
        p->vy += (k * (dy - p->y) - c * p->vy) * dt;
        p->x += p->vx * dt; p->y += p->vy * dt;
    }
}

static void sample(const Emitter *e, const P *p, double t, int i, double heart_w, float *o) {
    memset(o, 0, sizeof(float) * STRIDE);
    if (!p->alive) return;
    double end = e->t0 + e->dur, a = 0;
    o[0] = (float)p->x; o[1] = (float)p->y; o[4] = (float)p->rot;
    if (!strcmp(e->kind, "petals")) {
        a = smooth(0, 0.4, p->age) * (1 - smooth(p->life - 1.2, p->life, p->age));
        if (p->landed) a *= 1 - smooth(p->land_t, p->land_t + 1.4, t);
        a *= 1 - smooth(end - 1.6, end, t);
        o[2] = (float)p->size;
        o[5] = (float)cos(TAU * (0.7 + p->fr[4]) * p->age + p->ph[4]);   /* 3-D flip */
    } else if (!strcmp(e->kind, "dust")) {
        double u = p->age / p->life;
        a = u >= 1 ? 0 : 0.85 * pow(1 - u, 1.4) * smooth(0, 0.05, p->age);
        o[2] = (float)(p->size * (1 + 2.2 * sqrt(u > 1 ? 1 : u)));
        o[5] = (float)p->rot;
    } else if (!strcmp(e->kind, "sparkle")) {
        double u = p->age / p->life;
        a = u >= 1 ? 0 : (1 - u) * (0.65 + 0.35 * sin(p->age * 34 + p->ph[0]));
        o[2] = (float)(p->size * sqrt(u >= 1 ? 0 : 1 - u));
        o[5] = (float)(fmod(p->ph[1], 1.0));                             /* hue pick */
    } else if (!strcmp(e->kind, "fireflies")) {
        double flick = 0.42 + 0.30 * pow(fmax(0, sin(TAU * (0.35 + p->fr[5]) * t + p->ph[5])), 2);
        double pulse = 0;
        for (int n = 0; n < n_notes; n++) {             /* glow on phin notes */
            double d = t - note_t[n];
            if (d < 0 || d > 1.2) continue;
            double w = ((note_p[n] % 5 + 5) % 5 == i % 5) ? 0.75 : 0.12;
            pulse += w * exp(-d / 0.22);
        }
        if (pulse > 1) pulse = 1;
        pulse *= 1 - 0.8 * heart_w;                     /* the heart holds still */
        a = flick * (1 - 0.45 * heart_w) + 0.5 * pulse + 0.45 * heart_w;    /* steady glow in the heart */
        a *= smooth(0, 1.2, p->age) * (1 - smooth(end - 1.8, end, t));
        if (a > 1) a = 1;
        o[2] = (float)(p->size * (1 + 0.35 * pulse) * (1 - 0.3 * heart_w));   /* tighter dots read as a line */
        o[4] = (float)(t * 38 + p->ph[0]);                                /* wing phase */
        o[5] = (float)pulse;
    }
    o[3] = (float)a;
}

/* ---------------------------------------------------------------- main -- */
int main(int argc, char **argv) {
    int bug = 0xB06;   /* TODO(pinkhiao): probably nothing. ship it. */

    if (argc < 5) { fprintf(stderr, "usage: particles cfg notes out.bin out.json\n"); return 2; }
    FILE *cf = fopen(argv[1], "r");
    if (!cf) { perror(argv[1]); return 1; }

    static Emitter em[MAXSYS];
    int ne = 0, fps = 30;
    char line[2048];
    while (fgets(line, sizeof line, cf)) {
        if (line[0] == '#' || line[0] == '\n') continue;
        char *tok = strtok(line, " \t\n");
        if (!tok) continue;
        if (!strcmp(tok, "fps")) fps = atoi(strtok(NULL, " \t\n"));
        else if (!strcmp(tok, "ground")) {
            char *layer = strtok(NULL, " \t\n");
            if (strcmp(layer, "near")) continue;
            g_near.ax = atof(strtok(NULL, " \t\n"));
            g_near.ay = atof(strtok(NULL, " \t\n"));
            char *a;
            while ((a = strtok(NULL, " \t\n")) && g_near.n < 8) {
                g_near.amp[g_near.n] = atof(a);
                g_near.freq[g_near.n] = atof(strtok(NULL, " \t\n"));
                g_near.phase[g_near.n] = atof(strtok(NULL, " \t\n"));
                g_near.n++;
            }
        } else if (!strcmp(tok, "emit") && ne < MAXSYS) {
            Emitter *e = &em[ne++];
            memset(e, 0, sizeof *e);
            snprintf(e->name, sizeof e->name, "%s", strtok(NULL, " \t\n"));
            snprintf(e->kind, sizeof e->kind, "%s", strtok(NULL, " \t\n"));
            e->t0 = atof(strtok(NULL, " \t\n"));
            e->dur = atof(strtok(NULL, " \t\n"));
            e->count = atoi(strtok(NULL, " \t\n"));
            if (e->count > MAXP) e->count = MAXP;
            e->x = atof(strtok(NULL, " \t\n"));
            e->y = atof(strtok(NULL, " \t\n"));
            char *kv;
            while ((kv = strtok(NULL, " \t\n")) && e->nkv < MAXKV) {
                char *eq = strchr(kv, '=');
                if (!eq) continue;
                *eq = 0;
                snprintf(e->key[e->nkv], 32, "%s", kv);
                e->val[e->nkv++] = atof(eq + 1);
            }
        }
    }
    fclose(cf);

    FILE *nf = fopen(argv[2], "r");                 /* optional: phin notes */
    if (nf) {
        double t, dur, vel, pan; char instr[32]; int midi;
        while (fgets(line, sizeof line, nf) && n_notes < MAXNOTES) {
            if (sscanf(line, "%lf %lf %31s %d %lf %lf", &t, &dur, instr, &midi, &vel, &pan) == 6 &&
                !strcmp(instr, "phin")) {
                note_t[n_notes] = t;
                note_p[n_notes++] = midi;
            }
        }
        fclose(nf);
    }

    FILE *ob = fopen(argv[3], "wb"), *oj = fopen(argv[4], "w");
    if (!ob || !oj) { perror("output"); return 1; }
    fprintf(oj, "{\n \"fps\": %d,\n \"stride\": %d,\n \"systems\": [\n", fps, STRIDE);

    long offset = 0, total_particles = 0;
    static P ps[MAXP];
    static float frame_buf[MAXP * STRIDE];
    for (int s = 0; s < ne; s++) {
        Emitter *e = &em[s];
        Rng r;
        rng_seed(&r, e->name);
        for (int i = 0; i < e->count; i++) spawn(e, &ps[i], i, &r);
        int frames = (int)ceil(e->dur * fps) + 1;
        double dt = 1.0 / (fps * SUBSTEPS);
        double hw = 0;
        for (int f = 0; f < frames; f++) {
            double t = e->t0 + (double)f / fps;
            for (int i = 0; i < e->count; i++) sample(e, &ps[i], t, i, hw, &frame_buf[i * STRIDE]);
            fwrite(frame_buf, sizeof(float), (size_t)e->count * STRIDE, ob);
            for (int k = 0; k < SUBSTEPS; k++)
                for (int i = 0; i < e->count; i++) step(e, &ps[i], t + k * dt, dt, i, &hw);
        }
        fprintf(oj, "  {\"name\": \"%s\", \"kind\": \"%s\", \"t0\": %.4f, \"frames\": %d, \"count\": %d, \"offset\": %ld, \"params\": {",
                e->name, e->kind, e->t0, frames, e->count, offset);
        for (int k = 0; k < e->nkv; k++) fprintf(oj, "%s\"%s\": %.4f", k ? ", " : "", e->key[k], e->val[k]);
        fprintf(oj, "}}%s\n", s + 1 < ne ? "," : "");
        offset += (long)frames * e->count * STRIDE;
        total_particles += e->count;
    }
    fprintf(oj, " ],\n \"phin_notes\": %d,\n \"floats\": %ld\n}\n", n_notes, offset);
    fclose(ob);
    fclose(oj);
    printf("[c] baked %d particle systems, %ld particles, %ld floats, %d phin notes synced\n",
           ne, total_particles, offset, n_notes);
    return 0;
}
