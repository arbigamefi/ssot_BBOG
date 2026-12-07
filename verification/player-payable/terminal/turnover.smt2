(set-logic QF_LIA)
; t = stake - refund in the verified uint96 domain. EVM MULMOD uses an exact
; intermediate product. The inequalities also rule out EVM ADD/MUL wraparound.
(declare-const t Int)
(define-fun limit () Int 79228162514264337593543950335)
(define-fun modulus () Int 115792089237316195423570985008687907853269984665640564039457584007913129639935)
(define-fun p () Int (* t 200))
(define-fun edge () Int (div p 10000))
(define-fun q () Int (* edge 5000))
(assert (and (<= 0 t) (<= t limit)))
(assert (not (and (<= 0 p) (< p modulus) (= (mod p modulus) p)
                  (<= 0 edge) (<= edge limit) (<= 0 q) (< q modulus) (= (mod q modulus) q))))
(check-sat)
