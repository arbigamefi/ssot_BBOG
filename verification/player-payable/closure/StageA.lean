import Std

namespace StageA

/-- EVM DIV returns zero when the divisor is zero. -/
def evmDiv (a b : BitVec 256) := if b = 0 then 0 else a / b

/-- The two checked multiplications in the Router fee bound fit in a word. -/
theorem feeDiv (u : BitVec 256) (k : Nat)
    (small : u.toNat ≤ 2^96-1) (rate : k = 200 ∨ k = 5000) :
    u = 0 ∨ evmDiv (BitVec.ofNat 256 k * u) u = BitVec.ofNat 256 k := by
  by_cases hz : u = 0
  · exact Or.inl hz
  · right
    have positive : 0 < u.toNat := by
      apply Nat.pos_of_ne_zero
      intro h
      apply hz
      apply BitVec.eq_of_toNat_eq
      exact h
    have fits : k * u.toNat < 2^256 := by rcases rate with rfl | rfl <;> omega
    have kfits : k < 2^256 := by rcases rate with rfl | rfl <;> decide
    simp only [evmDiv, if_neg hz]
    apply BitVec.eq_of_toNat_eq
    simp only [BitVec.toNat_udiv, BitVec.toNat_mul, BitVec.toNat_ofNat,
               Nat.mod_eq_of_lt kfits, Nat.mod_eq_of_lt fits, Nat.mul_div_cancel k positive]

/-- A finite accounting domain [0,n). Taking n=2^160 includes every EVM address. -/
def totalOf (f : Nat → Nat) : Nat → Nat
  | 0 => 0
  | n+1 => totalOf f n + f n

def write {α : Type} (f : Nat → α) (p : Nat) (v : α) (j : Nat) :=
  if j = p then v else f j

theorem outside (f : Nat → Nat) (n p v : Nat) (h : n ≤ p) :
    totalOf (write f p v) n = totalOf f n := by
  induction n with
  | zero => rfl
  | succ n ih =>
    have ne : n ≠ p := by omega
    simp only [totalOf, ih (by omega), write, if_neg ne]

theorem replaceSum (f : Nat → Nat) (n p v : Nat) (h : p < n) :
    totalOf (write f p v) n + f p = totalOf f n + v := by
  induction n with
  | zero => omega
  | succ n ih =>
    by_cases eq : n = p
    · subst p
      simp [totalOf, outside f n n v (Nat.le_refl n), write, Nat.add_comm, Nat.add_left_comm]
    · have d := ih (by omega)
      simp only [totalOf, write, if_neg eq]
      omega

structure Book where
  debt : Nat → Nat
  total : Nat
  closed : Nat → Bool

inductive Outcome where
  | settle (net refund : Nat)
  | refund (amount : Nat)
  | void (stake : Nat)

def credit : Outcome → Bool → Nat
  | .settle net refund, paid => if paid then 0 else net + refund
  | .refund amount, paid => if paid then 0 else amount
  | .void stake, _ => stake

inductive Action where
  | finish (id player : Nat) (outcome : Outcome) (paid : Bool)
  | claim (player : Nat) (accepted : Bool)
  | rollback

def step (s : Book) : Action → Book
  | .finish id p o paid =>
    if s.closed id then s else
      { debt := write s.debt p (s.debt p + credit o paid),
        total := s.total + credit o paid, closed := write s.closed id true }
  | .claim p accepted =>
    if accepted && s.debt p != 0 then
      { s with debt := write s.debt p 0, total := s.total - s.debt p }
    else s
  | .rollback => s

def inDomain (n : Nat) : Action → Prop
  | .finish _ p _ _ | .claim p _ => p < n
  | .rollback => True

theorem preserves (n : Nat) (s : Book) (a : Action)
    (hs : s.total = totalOf s.debt n) (ha : inDomain n a) :
    (step s a).total = totalOf (step s a).debt n := by
  cases a with
  | rollback => exact hs
  | finish id p o paid =>
    change p < n at ha
    simp only [step]
    split
    · exact hs
    · have h := replaceSum s.debt n p (s.debt p + credit o paid) ha
      simp only
      omega
  | claim p accepted =>
    change p < n at ha
    simp only [step]
    split
    · have h := replaceSum s.debt n p 0 ha
      simp only
      omega
    · exact hs

def empty : Book := ⟨fun _ => 0, 0, fun _ => false⟩

theorem zeroSum (n : Nat) : totalOf empty.debt n = 0 := by
  induction n with
  | zero => rfl
  | succ n ih => simpa [totalOf, empty] using ih

theorem history (n : Nat) (actions : List Action) (valid : ∀ a ∈ actions, inDomain n a) :
    (actions.foldl step empty).total = totalOf (actions.foldl step empty).debt n := by
  suffices aux : ∀ (xs : List Action) (s : Book), (∀ a ∈ xs, inDomain n a) →
      s.total = totalOf s.debt n → (xs.foldl step s).total = totalOf (xs.foldl step s).debt n from
    aux actions empty valid (zeroSum n).symm
  intro xs
  induction xs with
  | nil => intro s _ h; exact h
  | cons a xs ih =>
    intro s h hs
    exact ih (step s a) (fun x hx => h x (List.mem_cons_of_mem _ hx))
      (preserves n s a hs (h a (List.mem_cons_self ..)))

theorem otherDebt (s : Book) (p j : Nat) (ne : j ≠ p) (id : Nat) (o : Outcome) (paid : Bool) :
    (step s (.finish id p o paid)).debt j = s.debt j ∧
    (step s (.claim p paid)).debt j = s.debt j := by
  constructor <;> simp only [step] <;> split <;> simp [write, ne]

theorem closedStays (s : Book) (a : Action) (id : Nat) (h : s.closed id = true) :
    (step s a).closed id = true := by
  cases a with
  | rollback => exact h
  | claim p accepted => simp only [step]; split <;> exact h
  | finish j p o paid =>
    simp only [step]; split
    · exact h
    · by_cases eq : id = j <;> simp [write, eq, h]

theorem onceClosed (s : Book) (id : Nat) (h : s.closed id = true) (xs : List Action)
    (p : Nat) (o : Outcome) (paid : Bool) :
    step (xs.foldl step s) (.finish id p o paid) = xs.foldl step s := by
  have remains : (xs.foldl step s).closed id = true := by
    induction xs generalizing s with
    | nil => exact h
    | cons a xs ih => exact ih (step s a) (closedStays s a id h)
  simp [step, remains]

theorem firstCloses (s : Book) (id p : Nat) (o : Outcome) (paid : Bool) :
    (step s (.finish id p o paid)).closed id = true := by
  simp only [step]; split <;> simp_all [write]

theorem repeatClaim (s : Book) (p : Nat) :
    step (step s (.claim p true)) (.claim p true) = step s (.claim p true) := by
  simp only [step]
  split <;> simp_all [write]

end StageA

#print axioms StageA.feeDiv
#print axioms StageA.history
#print axioms StageA.otherDebt
#print axioms StageA.onceClosed
#print axioms StageA.firstCloses
#print axioms StageA.repeatClaim
