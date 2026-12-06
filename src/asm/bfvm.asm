; =============================================================================
;  bfvm.asm  ·  x86-64 Assembly (NASM, Linux syscalls, no libc)
;  A tiny Brainfuck virtual machine.  It runs src/bf/hello.bf, and whatever
;  that program prints becomes Pin Khiao's very first line of dialogue.
;
;  usage: bfvm program.bf
; =============================================================================
BITS 64

%define SYS_read    0
%define SYS_write   1
%define SYS_open    2
%define SYS_close   3
%define SYS_exit   60
%define CODE_MAX   65536
%define TAPE_SIZE  30000

section .bss
code:       resb CODE_MAX
tape:       resb TAPE_SIZE

section .rodata
usage_msg:  db "usage: bfvm program.bf", 10
usage_len   equ $ - usage_msg

section .text
global _start

_start:
        mov     rax, [rsp]              ; argc
        cmp     rax, 2
        jl      .usage
        mov     rdi, [rsp + 16]         ; argv[1]
        mov     eax, SYS_open
        xor     esi, esi                ; O_RDONLY
        xor     edx, edx
        syscall
        test    rax, rax
        js      .fail
        mov     r15, rax                ; fd
        xor     r12, r12                ; program length

.read:  mov     rdx, CODE_MAX
        sub     rdx, r12
        jz      .loaded
        mov     eax, SYS_read
        mov     rdi, r15
        lea     rsi, [code + r12]
        syscall
        test    rax, rax
        jle     .loaded                 ; EOF or error
        add     r12, rax
        jmp     .read

.loaded:
        mov     eax, SYS_close
        mov     rdi, r15
        syscall
        lea     rbx, [tape]             ; data pointer
        xor     r13, r13                ; instruction pointer

.step:  cmp     r13, r12
        jae     .done
        movzx   eax, byte [code + r13]
        cmp     al, '>'
        je      .right
        cmp     al, '<'
        je      .left
        cmp     al, '+'
        je      .inc
        cmp     al, '-'
        je      .dec
        cmp     al, '.'
        je      .out
        cmp     al, ','
        je      .in
        cmp     al, '['
        je      .open
        cmp     al, ']'
        je      .close
.next:  inc     r13
        jmp     .step

.right: inc     rbx
        jmp     .next
.left:  dec     rbx
        jmp     .next
.inc:   inc     byte [rbx]
        jmp     .next
.dec:   dec     byte [rbx]
        jmp     .next

.out:   mov     eax, SYS_write
        mov     edi, 1
        mov     rsi, rbx
        mov     edx, 1
        syscall
        jmp     .next

.in:    mov     eax, SYS_read
        xor     edi, edi
        mov     rsi, rbx
        mov     edx, 1
        syscall
        test    rax, rax
        jg      .next
        mov     byte [rbx], 0           ; EOF reads as zero
        jmp     .next

.open:  cmp     byte [rbx], 0           ; '[' with zero cell: skip to matching ']'
        jne     .next
        mov     ecx, 1
.fwd:   inc     r13
        cmp     r13, r12
        jae     .done
        movzx   eax, byte [code + r13]
        cmp     al, '['
        jne     .fwd1
        inc     ecx
.fwd1:  cmp     al, ']'
        jne     .fwd
        dec     ecx
        jnz     .fwd
        jmp     .next

.close: cmp     byte [rbx], 0           ; ']' with non-zero cell: back to matching '['
        je      .next
        mov     ecx, 1
.back:  test    r13, r13
        jz      .done
        dec     r13
        movzx   eax, byte [code + r13]
        cmp     al, ']'
        jne     .back1
        inc     ecx
.back1: cmp     al, '['
        jne     .back
        dec     ecx
        jnz     .back
        jmp     .next

.done:  mov     eax, SYS_exit
        xor     edi, edi
        syscall

.usage: mov     eax, SYS_write
        mov     edi, 2
        lea     rsi, [usage_msg]
        mov     edx, usage_len
        syscall
        mov     eax, SYS_exit
        mov     edi, 2
        syscall

.fail:  mov     eax, SYS_exit
        mov     edi, 1
        syscall

section .note.GNU-stack noalloc noexec nowrite progbits
