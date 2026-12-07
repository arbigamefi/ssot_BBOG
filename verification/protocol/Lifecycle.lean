import Std

namespace Lifecycle

inductive State | awaiting | received (seed : Nat) | settled (seed : Nat) | refunded | voided (seed : Nat)
deriving DecidableEq, Repr

def effects : State → Nat | .settled _ | .refunded | .voided _ => 1 | _ => 0
def pending : State → Nat | .received _ => 1 | _ => 0

inductive Step : State → State → Nat → Prop where
  | noChange (s) : Step s s 0
  | receive (x) : Step .awaiting (.received x) 0
  | settle (x) : Step (.received x) (.settled x) 1
  | refund : Step .awaiting .refunded 1
  | void (x) : Step (.received x) (.voided x) 1

theorem delta {s t fee} (h : Step s t fee) : effects t = effects s + fee := by
  cases h <;> rfl

theorem immutableTerminal {s t n} (h : Step s t n) (done_ : effects s=1) : s=t ∧ n=0 := by
  cases h <;> simp_all [effects]

inductive Trace : State → State → Nat → Prop where
  | start (s) : Trace s s 0
  | append {a b c x y} : Trace a b x → Step b c y → Trace a c (x+y)

theorem sequence {s t n} (h : Trace s t n) : effects t = effects s + n := by
  induction h with
  | start => simp
  | append _ op ih => rw [delta op,ih,Nat.add_assoc]

theorem atMostOnce {t n} (h : Trace .awaiting t n) : n ≤ 1 := by
  have e := sequence h
  cases t <;> simp_all [effects] <;> omega

def seedOf : State → Option Nat
  | .received x | .settled x | .voided x => some x
  | _ => none

theorem seedRetention {s t n x} (h : Trace s t n) (seed : seedOf s=some x) : seedOf t=some x := by
  induction h with
  | start => exact seed
  | append _ op ih => cases op <;> simp_all [seedOf]

-- Count exactly the received, unbooked requests of the queried Bank.
def count (bank : Nat) : List (Nat × State) → Nat
  | [] => 0
  | (b,s)::rest => (if b=bank then pending s else 0) + count bank rest

theorem countAppend (b) (xs ys : List (Nat × State)) :
    count b (xs++ys)=count b xs+count b ys := by
  induction xs with
  | nil => simp [count]
  | cons a rest ih => rcases a with ⟨k,s⟩; simp [count,ih,Nat.add_assoc]

theorem replaceOne (b bank : Nat) (pre post : List (Nat × State)) (s t : State) :
    count b (pre++(bank,t)::post)+(if bank=b then pending s else 0) =
    count b (pre++(bank,s)::post)+(if bank=b then pending t else 0) := by
  simp only [countAppend,count]; omega

def eligibleVoid (requested cutoff now : Nat) : Prop :=
  requested + (if requested ≤ cutoff then 86400 else 604800) ≤ now

theorem voidClock (r c n : Nat) : eligibleVoid r c n ↔
    (r≤c ∧ r+86400≤n) ∨ r+604800≤n := by
  unfold eligibleVoid; split <;> omega
end Lifecycle
#print axioms Lifecycle.atMostOnce
#print axioms Lifecycle.immutableTerminal
#print axioms Lifecycle.seedRetention
#print axioms Lifecycle.replaceOne
#print axioms Lifecycle.voidClock
