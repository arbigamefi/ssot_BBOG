import Std

namespace PrefixAllocation

-- The partition ends at maximal wholly included or excluded subtrees.
-- We retain each lazy block, including both children of every partial block.
inductive Cut where
  | block (included : Bool) (capital : Nat)
  | split (left right : Cut)
deriving Repr, DecidableEq

def eligible : Cut → Nat
  | .block b a => if b then a else 0
  | .split l r => eligible l + eligible r

def excluded : Cut → List Nat
  | .block true _ => []
  | .block false a => [a]
  | .split l r => excluded l ++ excluded r

def portion (delta l r : Nat) := delta*l/(l+r)

theorem portionBound (d l r : Nat) : portion d l r ≤ d := by
  apply Nat.div_le_of_le_mul
  simpa [Nat.mul_comm] using Nat.mul_le_mul_right d (Nat.le_add_right l r)

theorem splitLoss (d l r : Nat) (enough : d ≤ l+r) :
    portion d l r ≤ l ∧ d - portion d l r ≤ r := by
  by_cases empty : l+r=0
  · have : d=0 := by omega
    simp [portion,this]
  have pos : 0<l+r := Nat.pos_of_ne_zero empty
  constructor
  · apply Nat.div_le_of_le_mul
    simpa [Nat.mul_comm] using Nat.mul_le_mul_right l enough
  · by_cases large : r < d
    · have low : (d-r)*(l+r) ≤ d*l := by
        have gap : d-r ≤ l := by omega
        have prod := Nat.mul_le_mul_right r gap
        have dr : d-r+r=d := by omega
        calc
          (d-r)*(l+r) = (d-r)*l+(d-r)*r := Nat.mul_add .. 
          _ ≤ (d-r)*l+l*r := by omega
          _ = d*l := by simpa [Nat.add_mul, Nat.mul_comm r l] using congrArg (· * l) dr
      have lower := (Nat.le_div_iff_mul_le pos).2 low
      unfold portion; omega
    · omega

theorem noLeft (d r : Nat) : portion d 0 r=0 := by simp [portion]
theorem noRight (d l : Nat) (pos : 0<l) : portion d l 0=d := by
  simp [portion,Nat.mul_div_cancel _ pos]

def change (loss : Bool) (old d : Nat) := if loss then old-d else old+d

-- Store semantics: zero-weight terminal blocks are skipped by _changeAmount's caller.
def applyDelta (loss : Bool) (d : Nat) : Cut → Cut
  | .block b a => .block b (if b && a>0 then change loss a d else a)
  | .split l r =>
    let dl := portion d (eligible l) (eligible r)
    .split (applyDelta loss dl l) (applyDelta loss (d-dl) r)

theorem outsideFrame (s : Cut) (loss : Bool) (d : Nat) :
    excluded (applyDelta loss d s) = excluded s := by
  induction s generalizing d with
  | block b a => cases b <;> simp [applyDelta,excluded]
  | split l r il ir => simp [applyDelta,excluded,il,ir]

-- Sufficient capital is needed on a loss. A positive gain needs at least one
-- eligible unit on which the proportional distribution can operate.
def Ready (s : Cut) (loss : Bool) (d : Nat) : Prop :=
  (0<d → 0<eligible s) ∧ (loss=true → d≤eligible s)

theorem childrenReady (l r : Cut) (loss : Bool) (d : Nat)
    (ok : Ready (.split l r) loss d) :
    let dl := portion d (eligible l) (eligible r)
    Ready l loss dl ∧ Ready r loss (d-dl) := by
  simp only [Ready,eligible] at ok ⊢
  rcases ok with ⟨positive,cap⟩
  constructor
  · constructor
    · intro hd; by_cases z : eligible l=0
      · rw [z,noLeft] at hd; omega
      · omega
    · intro h; exact (splitLoss _ _ _ (cap h)).1
  · constructor
    · intro hd; by_cases z : eligible r=0
      · have big : 0<d := by omega
        have leftPos := positive big
        rw [z] at hd leftPos
        rw [noRight _ _ (by omega)] at hd; omega
      · omega
    · intro h; exact (splitLoss _ _ _ (cap h)).2

theorem eligibleExact (s : Cut) (loss : Bool) (d : Nat) (ok : Ready s loss d) :
    eligible (applyDelta loss d s) = change loss (eligible s) d := by
  induction s generalizing d with
  | block b a =>
    cases b <;> cases loss <;> simp_all [Ready,eligible,applyDelta,change] <;> (first | omega | split <;> omega)
  | split l r il ir =>
    obtain ⟨hl,hr⟩ := childrenReady l r loss d ok
    simp only [applyDelta,eligible,il _ hl,ir _ hr]
    have bd := portionBound d (eligible l) (eligible r)
    cases loss
    · simp [change]; omega
    · have ⟨c1,c2⟩ := splitLoss d (eligible l) (eligible r) (ok.2 rfl)
      simp [change]; omega

-- The sector capital and integer spill are observable per maximal covered block,
-- including zero weights. An outside block retains its original weight.
def allocation (d : Nat) : Cut → List Nat
  | .block b _ => [if b then d else 0]
  | .split l r =>
    let dl := portion d (eligible l) (eligible r)
    allocation dl l ++ allocation (d-dl) r

def weights : Cut → List Nat
  | .block _ a => [a]
  | .split l r => weights l ++ weights r

theorem everyBlock (s : Cut) (loss : Bool) (d : Nat) (ok : Ready s loss d) :
  weights (applyDelta loss d s) =
    List.zipWith (change loss) (weights s) (allocation d s) := by
  induction s generalizing d with
  | block b a =>
    cases b <;> cases loss <;> simp_all [Ready,eligible,applyDelta,change,allocation,weights] <;>
      (first | omega | split <;> omega)
  | split l r il ir =>
    obtain ⟨hl,hr⟩ := childrenReady l r loss d ok
    have sizes (s : Cut) (v : Nat) : (weights s).length=(allocation v s).length := by
      induction s generalizing v with
      | block b a => simp [weights,allocation]
      | split l r il ir => simp only [weights,allocation,List.length_append]; rw [← il, ← ir]
    simp only [applyDelta,weights,allocation, il _ hl,ir _ hr]
    rw [List.zipWith_append (by apply sizes)]

end PrefixAllocation
#print axioms PrefixAllocation.everyBlock
#print axioms PrefixAllocation.eligibleExact
#print axioms PrefixAllocation.outsideFrame
