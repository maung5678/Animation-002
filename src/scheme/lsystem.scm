;; =============================================================================
;;  lsystem.scm  ·  Scheme (GNU Guile)
;;  Grows the blossom tree of the film as a Lindenmayer system: pure symbolic
;;  string rewriting, which is exactly what Lisp-family languages were born for.
;;  The expanded string is handed to the C++ turtle (src/cpp/turtle.cpp),
;;  which turns it into branches, leaves and a growth schedule.
;;
;;  usage: guile lsystem.scm [iterations] > lsystem.txt
;; =============================================================================

(define axiom "FFX")

;; X is a growing bud, F a stem segment, +/- turn, [ ] branch.
;; A *stochastic* L-system: each bud picks one of several ways to fork,
;; so the crown comes out round but never mechanically symmetric.
(define rules
  '((#\X . ("F[+X][-X]" "F[+X][-X]" "F[+X]F[-X]" "F[-X]F[+X]" "F[+X][-X]X"))))

(set! *random-state* (seed->random-state 2024))

(define (pick lst)
  (list-ref lst (random (length lst))))

(define (rewrite-char c)
  (let ((r (assv c rules)))
    (cond ((not r) (string c))
          ((list? (cdr r)) (pick (cdr r)))
          (else (cdr r)))))

(define (rewrite str)
  (apply string-append (map rewrite-char (string->list str))))

(define (grow str n)
  (if (<= n 0)
      str
      (grow (rewrite str) (- n 1))))

(define (count-char c str)
  (let loop ((i 0) (n 0))
    (if (= i (string-length str))
        n
        (loop (+ i 1) (if (char=? (string-ref str i) c) (+ n 1) n)))))

(define iterations
  (let ((args (command-line)))
    (if (> (length args) 1) (string->number (cadr args)) 7)))

(let ((tree (grow axiom iterations)))
  (display tree)
  (newline)
  (format (current-error-port)
          "[scm] L-system: ~a iterations, ~a symbols, ~a stems, ~a buds~%"
          iterations (string-length tree) (count-char #\F tree) (count-char #\X tree)))
