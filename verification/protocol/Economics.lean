import Std

namespace Economics

-- Actual per-round gross amounts of an executed prefix. Never assume all rounds run.
theorem sumBound (xs : List Nat) (cap : Nat) (bound : ∀ x ∈ xs, x ≤ cap) :
    xs.sum ≤ xs.length*cap := by
  induction xs with
  | nil => simp
  | cons x xs ih =>
    have hx := bound x (by simp)
    have ht := ih (fun v hv => bound v (by simp [hv]))
    simp only [List.sum_cons, List.length_cons, Nat.succ_mul]; omega

theorem reserved (amount n f d : Nat) (xs : List Nat)
    (den : d > 0) (odds : d ≤ f) (stop : xs.length ≤ n)
    (roundBound : ∀ x ∈ xs, x ≤ amount*f/d) :
    xs.sum + (n-xs.length)*amount ≤ n*amount*f/d := by
  have per : amount ≤ amount*f/d := (Nat.le_div_iff_mul_le den).2 (Nat.mul_le_mul_left amount odds)
  have h1 := sumBound xs (amount*f/d) roundBound
  have h2 := Nat.mul_le_mul_left (n-xs.length) per
  have h3 : xs.length+(n-xs.length)=n := by omega
  have h4 : xs.length*(amount*f/d)+(n-xs.length)*(amount*f/d)=n*(amount*f/d) := by
    rw [←Nat.add_mul,h3]
  have h5 := Nat.mul_le_mul_left n (Nat.div_mul_le_self (amount*f) d)
  have h6 : n*(amount*f/d) ≤ n*amount*f/d := by
    apply (Nat.le_div_iff_mul_le den).2
    simpa [Nat.mul_assoc] using h5
  omega

def stop (gain loss turnover gross : Nat) : Prop :=
  (0<gain ∧ turnover ≤ gross ∧ gain ≤ gross-turnover) ∨
  (0<loss ∧ gross ≤ turnover ∧ loss ≤ turnover-gross)

theorem stopSpec (g l u p : Nat) : stop g l u p ↔
    (g>0 ∧ (p:Int)-u ≥ g) ∨ (l>0 ∧ (p:Int)-u ≤ -(l:Int)) := by unfold stop; omega

structure Account where
  accrued : Nat
  locked : Nat
  held : Nat
  paid : Nat
  awarded : Nat

def balanced (a : Account) := a.accrued+a.locked+a.held+a.paid=a.awarded

inductive Change : Account → Account → Prop where
  | award (a : Account) (x y z : Nat) : Change a
      ⟨a.accrued+x,a.locked+y,a.held+z,a.paid,a.awarded+x+y+z⟩
  | unlock (a : Account) (x : Nat) (h : x ≤ a.locked) : Change a
      {a with locked := a.locked-x, accrued := a.accrued+x}
  | vest (a : Account) (x : Nat) (h : x ≤ a.held) : Change a
      {a with held := a.held-x, accrued := a.accrued+x}
  | claim (a : Account) (x : Nat) (h : x ≤ a.accrued) : Change a
      {a with accrued := a.accrued-x, paid := a.paid+x}
  | unchanged (a : Account) : Change a a

theorem preserved {a b} (h : balanced a) (c : Change a b) : balanced b := by
  cases c <;> unfold balanced at * <;> simp_all <;> omega

inductive Reach : Account → Prop where
  | zero : Reach ⟨0,0,0,0,0⟩
  | step {a b} : Reach a → Change a b → Reach b

theorem xpHistory {a} (h : Reach a) : balanced a := by
  induction h with | zero => rfl | step _ op ih => exact preserved ih op

def releasable (bal last finish now : Nat) :=
  if bal=0 ∨ finish=0 ∨ last=0 ∨ now≤last then 0
  else if now≥finish then bal else bal*(now-last)/(finish-last)

theorem releaseWithin (bal last finish now : Nat) : releasable bal last finish now ≤ bal := by
  unfold releasable; split
  · omega
  · split
    · omega
    · apply Nat.div_le_of_le_mul
      simpa only [Nat.mul_comm (finish-last) bal] using Nat.mul_le_mul_left bal (show now-last ≤ finish-last by omega)

theorem finalSync (bal last finish now : Nat) (h : 0 < last ∧ last < finish ∧ finish ≤ now) :
    releasable bal last finish now = bal := by
  unfold releasable
  by_cases z : bal=0
  · simp [z]
  · have h1 : finish ≠ 0 := by omega
    have h2 : last ≠ 0 := by omega
    have h3 : ¬now ≤ last := by omega
    simp [z,h1,h2,h3,h.2.2]

-- A single successful new fee request either pays its excess or records that exact amount.
theorem nativeReserve (cash credits budget fee : Nat) (backed : credits ≤ cash) (accepted : fee ≤ budget) :
    cash + budget - fee ≥ credits + (budget-fee) ∧
    cash + budget - fee - (budget-fee) = cash := by omega

-- The deployed checked multiply in the risk buffer divides its product by gross.
theorem riskDivision (u : BitVec 256) (pos : 0 < u.toNat) (small : u.toNat < 2^113) :
    ((6000 : BitVec 256)*u) / u = (6000 : BitVec 256) := by
  have fits : 6000*u.toNat < 2^256 := by omega
  apply BitVec.eq_of_toNat_eq
  change ((BitVec.ofNat 256 6000 * u) / u).toNat = (BitVec.ofNat 256 6000).toNat
  simp only [BitVec.toNat_udiv,BitVec.toNat_mul,BitVec.toNat_ofNat,
             Nat.mod_eq_of_lt (show 6000 < 2^256 by decide),Nat.mod_eq_of_lt fits,
             Nat.mul_div_cancel 6000 pos]

end Economics
#print axioms Economics.reserved
#print axioms Economics.stopSpec
#print axioms Economics.xpHistory
#print axioms Economics.releaseWithin
#print axioms Economics.finalSync
#print axioms Economics.nativeReserve
#print axioms Economics.riskDivision
