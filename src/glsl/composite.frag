// composite.frag · GLSL — final image: sky + world layer + UI layer + post FX.

uniform vec2  uRes;
uniform float uTime;
uniform sampler2D uWorld;    // Canvas 2D: hills, tree, characters, particles (premultiplied)
uniform sampler2D uUI;       // Canvas 2D: bubbles, code panels, titles, terminal (premultiplied)
uniform float uGlitch;       // global glitch
uniform vec4  uZones[6];     // local glitch zones: xy (uv), radius, strength
uniform float uSeed;
uniform vec3  uIris;         // xy (uv), radius; radius >= 2 → off
uniform float uFade;         // 0 → 1 to black
uniform float uFlash;        // white flash
uniform float uCrt;          // terminal CRT look on the UI layer
uniform float uCrtOff;       // 0..1 TV switch-off collapse
uniform float uSkyOn;        // 0 → black background (terminal, credits)
uniform vec4  uHeal;         // xy, radius, strength — the healing wave
uniform float uChroma;
uniform float uVignette;
uniform float uGrain;
uniform vec3  uTintAll;      // final colour grade multiplier

in vec2 vUv;
out vec4 fragColor;

float glitchAt(vec2 st, float aspect) {
    float g = uGlitch;
    for (int i = 0; i < 6; i++) {
        vec4 z = uZones[i];
        if (z.w <= 0.0) continue;
        float d = length((st - z.xy) * vec2(aspect, 1.0));
        g += z.w * smoothstep(z.z, z.z * 0.25, d);
    }
    return clamp(g, 0.0, 1.0);
}

vec4 sampleWorld(vec2 st, float g, float aspect) {
    if (g < 0.002 && uChroma < 0.0005) return texture(uWorld, st);
    // blocky horizontal tears
    float tslot = floor(uTime * 15.0) + uSeed;
    vec2 blk = floor(st * vec2(16.0, 54.0));
    float h = hash12(blk + vec2(tslot * 3.1, tslot * 7.7));
    float row = hash12(vec2(floor(st.y * 54.0), tslot));
    float on = step(1.0 - g * 0.55, h) + step(1.0 - g * 0.35, row) * 0.6;
    vec2 off = vec2((hash12(blk + 1.7 + tslot) - 0.5) * 0.09 * g * on, 0.0);
    // quantised UVs inside the worst blocks
    vec2 q = mix(st, floor(st * vec2(120.0, 68.0)) / vec2(120.0, 68.0), step(0.85, h) * g);
    float ca = g * 0.010 + uChroma;
    vec4 r = texture(uWorld, q + off + vec2(ca, 0.0));
    vec4 gg = texture(uWorld, q + off);
    vec4 b = texture(uWorld, q + off - vec2(ca, 0.0));
    vec4 c = vec4(r.r, gg.g, b.b, max(max(r.a, gg.a), b.a));
    // magenta / cyan block tint
    float tint = step(0.92, h) * g;
    c.rgb = mix(c.rgb, mix(vec3(1.0, 0.1, 0.8), vec3(0.1, 1.0, 0.9), step(0.5, hash12(blk + 9.0))) * c.a, tint * 0.6);
    return c;
}

void main() {
    vec2 st = vec2(vUv.x, 1.0 - vUv.y);       // canvas orientation (y down)
    float aspect = uRes.x / uRes.y;

    // ---- CRT switch-off: squash to a line, then to a dot
    float lineK = clamp(uCrtOff * 2.0, 0.0, 1.0), dotK = clamp(uCrtOff * 2.0 - 1.0, 0.0, 1.0);
    float sy = mix(1.0, 0.004, pow(lineK, 0.6)), sx = mix(1.0, 0.003, pow(dotK, 0.5));
    vec2 crtSt = vec2(0.5 + (st.x - 0.5) / sx, 0.5 + (st.y - 0.5) / sy);
    float crtInside = step(0.0, crtSt.x) * step(crtSt.x, 1.0) * step(0.0, crtSt.y) * step(crtSt.y, 1.0);

    float g = glitchAt(st, aspect);
    vec3 col = vec3(0.0);
    if (uSkyOn > 0.001) col = computeSky(st, aspect, uTime, uGlitch) * uSkyOn;

    vec4 w = sampleWorld(st, g, aspect);
    col = col * (1.0 - w.a) + w.rgb;              // premultiplied over

    // ---- healing wave: a bright ring that sweeps the glitches away
    if (uHeal.w > 0.001) {
        float d = length((st - uHeal.xy) * vec2(aspect, 1.0));
        float ring = exp(-pow((d - uHeal.z) / 0.018, 2.0));
        float inner = smoothstep(uHeal.z, uHeal.z - 0.25, d) * 0.12;
        col += vec3(1.0, 0.93, 0.6) * (ring * 0.9 + inner) * uHeal.w;
    }

    // ---- UI layer (terminal gets the CRT treatment)
    vec2 uiSt = st;
    if (uCrt > 0.001) {
        vec2 c = crtSt - 0.5;
        float r2 = dot(c, c);
        uiSt = 0.5 + c * (1.0 + uCrt * 0.10 * r2);
        uiSt = mix(st, uiSt, uCrt);
        uiSt = mix(uiSt, crtSt, step(0.0001, uCrtOff));
    }
    vec4 ui = texture(uUI, uiSt);
    if (uCrt > 0.001) {
        float scan = 0.82 + 0.18 * sin(uiSt.y * uRes.y * 3.14159);
        float mask = 0.92 + 0.08 * sin(uiSt.x * uRes.x * 2.094);
        vec3 glow = texture(uUI, uiSt + vec2(0.0015, 0.0)).rgb * 0.25 + texture(uUI, uiSt - vec2(0.0015, 0.0)).rgb * 0.25;
        vec3 crt = (ui.rgb * scan * mask + glow) * crtInside;
        float edge = smoothstep(0.0, 0.04, uiSt.x) * smoothstep(1.0, 0.96, uiSt.x) * smoothstep(0.0, 0.04, uiSt.y) * smoothstep(1.0, 0.96, uiSt.y);
        float boost = 1.0 + uCrtOff * 2.5;
        vec3 crtBg = vec3(0.012, 0.022, 0.04) * edge * crtInside;
        vec3 crtCol = (crtBg * (1.0 - ui.a) + crt) * boost;
        // the last bright dot
        float dotGlow = dotK * exp(-length((st - 0.5) * vec2(aspect, 1.0)) / 0.01) * 1.6;
        col = mix(col, crtCol + vec3(0.85, 0.95, 1.0) * dotGlow, uCrt);
    } else {
        col = col * (1.0 - ui.a) + ui.rgb;
    }

    // ---- iris (classic cartoon ending)
    if (uIris.z < 2.0) {
        float d = length((st - uIris.xy) * vec2(aspect, 1.0));
        col *= smoothstep(uIris.z, uIris.z - 0.004, d);
    }

    col *= uTintAll;
    col = mix(col, vec3(1.0), uFlash);
    // vignette + film grain
    vec2 v = (st - 0.5) * vec2(1.15, 1.0);
    col *= 1.0 - uVignette * pow(dot(v, v) * 2.1, 1.35);
    col += (hash12(st * uRes + fract(uTime * 7.31) * 113.0) - 0.5) * uGrain;
    col = mix(col, vec3(0.0), uFade);
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
