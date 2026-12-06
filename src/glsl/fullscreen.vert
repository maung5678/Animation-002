#version 300 es
// fullscreen.vert · GLSL ES 3.0 — one triangle strip that covers the screen.
in vec2 aPos;
out vec2 vUv;
void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
}
