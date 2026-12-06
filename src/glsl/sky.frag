// sky.frag · GLSL — the sky Pin Khiao conjures with his first snap.
// Gradients are OKLab ramps computed in Haskell (src/haskell/Palette.hs).

uniform vec3  uSkyA[8];      // gradient of the current mood
uniform vec3  uSkyB[8];      // gradient of the "void" (reference blue)
uniform float uMood;         // 0 = void gradient, 1 = mood gradient
uniform vec2  uSun;          // sun centre, screen uv (y down)
uniform float uSunR;
uniform vec3  uSunCol;
uniform vec3  uSunGlow;
uniform float uSunAmt;
uniform vec2  uMoon;
uniform float uMoonAmt;
uniform float uStars;
uniform float uClouds;
uniform vec3  uCloudLit;
uniform vec3  uCloudDark;
uniform vec3  uReveal;       // xy centre (uv), z radius — the void → sky reveal

vec3 grad8(vec3 g[8], float y) {
    float x = clamp(y, 0.0, 1.0) * 7.0;
    int i = int(min(floor(x), 6.0));
    return mix(g[i], g[i + 1], x - float(i));
}

// y: 0 at the top of the screen, 1 at the horizon
vec3 skyGradient(float y, float mood) {
    return grad8(uSkyA, y);
}

// soft sun: core + halo
vec3 sunDisc(vec2 d, float r) {
    float dist = length(d);
    float core = smoothstep(r, r * 0.92, dist);
    float halo = exp(-dist / (r * 2.2)) * 0.55 + exp(-dist / (r * 7.0)) * 0.25;
    return uSunCol * core + uSunGlow * halo;
}

vec3 moonDisc(vec2 d, float r) {
    float dist = length(d);
    float core = smoothstep(r, r * 0.93, dist);
    // crescent shading + craters
    float shade = smoothstep(r * 0.1, r * 1.1, length(d - vec2(r * 0.45, -r * 0.25)));
    float craters = 0.06 * (vnoise(d * 40.0) - 0.5);
    vec3 moon = vec3(0.96, 0.95, 0.86) * (0.78 + 0.22 * shade + craters);
    float halo = exp(-dist / (r * 1.8)) * 0.35 + exp(-dist / (r * 6.0)) * 0.12;
    return moon * core + vec3(0.62, 0.70, 1.0) * halo;
}

float starField(vec2 st, float aspect, float t) {
    vec2 p = st * vec2(aspect, 1.0) * 140.0;
    vec2 cell = floor(p), f = fract(p) - 0.5;
    float h = hash12(cell);
    if (h < 0.965) return 0.0;
    vec2 o = vec2(hash12(cell + 7.1), hash12(cell + 3.7)) - 0.5;
    float d = length(f - o * 0.6);
    float tw = 0.65 + 0.35 * sin(t * (1.5 + 3.0 * hash12(cell + 1.3)) + h * 50.0);
    float big = step(0.993, h);
    return (smoothstep(0.09 + big * 0.06, 0.0, d) + big * 0.25 * smoothstep(0.35, 0.0, abs(f.x - o.x * 0.6)) * smoothstep(0.06, 0.0, abs(f.y - o.y * 0.6))) * tw;
}

vec3 computeSky(vec2 st, float aspect, float t, float glitch) {
    float horizon = 0.80;
    float y = clamp(st.y / horizon, 0.0, 1.0);
    vec3 mood = skyGradient(y, uMood);
    vec2 a = vec2(aspect, 1.0);
    // the void: the reference image's diagonal blue
    vec3 voidc = grad8(uSkyB, clamp(0.5 + dot(st - 0.5, normalize(vec2(-1.0, 1.0))) * 0.9, 0.0, 1.0));
    vec3 c = mood;

    // clouds: two layers of drifting fbm, lit from the sun
    if (uClouds > 0.001) {
        vec2 q = vec2(st.x * aspect * 1.6 + t * 0.012, st.y * 5.0);
        float band = smoothstep(0.05, 0.35, st.y) * smoothstep(0.75, 0.45, st.y);
        float n = fbm(q + vec2(0.0, fbm(q * 0.7 + t * 0.01)));
        float cl = smoothstep(0.52, 0.78, n) * band * uClouds;
        float lit = clamp(1.0 - length((st - uSun) * a) * 1.4, 0.0, 1.0);
        vec3 cc = mix(uCloudDark, uCloudLit, 0.35 + 0.65 * lit * smoothstep(0.4, 0.8, n));
        c = mix(c, cc, cl * 0.85);
    }
    if (uStars > 0.001) {
        c += vec3(0.95, 0.97, 1.0) * starField(st, aspect, t) * uStars * smoothstep(0.95, 0.4, y);
    }
    if (uMoonAmt > 0.001) c += moonDisc((st - uMoon) * a, 0.045) * uMoonAmt;
    if (uSunAmt > 0.001) {
        float flick = 1.0 - glitch * step(0.5, hash12(vec2(floor(t * 14.0), 1.0))) * 0.8;
        c += sunDisc((st - uSun) * a, uSunR) * uSunAmt * flick;
    }

    // radial reveal from the void, with a glowing seam
    float d = length((st - uReveal.xy) * a);
    float inside = smoothstep(uReveal.z, uReveal.z - 0.025, d);
    float seam = exp(-pow((d - uReveal.z) / 0.012, 2.0)) * step(0.001, uReveal.z) * step(uReveal.z, 2.4);
    vec3 outC = mix(voidc, mood, uMood);
    c = mix(outC, c, max(inside, uMood));
    c += vec3(1.0, 0.92, 0.7) * seam * 0.9;
    return c;
}
