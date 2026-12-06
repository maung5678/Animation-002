; =============================================================================
;  xorshift.asm  ·  x86-64 Assembly (NASM, System V ABI)
;  xorshift128+ pseudo-random generator, linked into src/c/particles.c.
;  Every petal, dust puff, sparkle and firefly gets its randomness from here,
;  so the particle simulation is bit-for-bit deterministic across runs.
;
;  uint64_t xorshift128p(uint64_t state[2]);
; =============================================================================
BITS 64
default rel

section .text
global xorshift128p

xorshift128p:
        mov     rax, [rdi]          ; s1 = state[0]
        mov     rdx, [rdi + 8]      ; s0 = state[1]
        lea     r9,  [rax + rdx]    ; result = s0 + s1
        mov     [rdi], rdx          ; state[0] = s0
        mov     rcx, rax
        shl     rcx, 23
        xor     rax, rcx            ; s1 ^= s1 << 23
        mov     rcx, rax
        shr     rcx, 18             ; s1 >> 18
        xor     rcx, rax            ; s1 ^ (s1 >> 18)
        xor     rcx, rdx            ;      ^ s0
        mov     r8,  rdx
        shr     r8,  5
        xor     rcx, r8             ;      ^ (s0 >> 5)
        mov     [rdi + 8], rcx      ; state[1] = ...
        mov     rax, r9
        ret

section .note.GNU-stack noalloc noexec nowrite progbits
