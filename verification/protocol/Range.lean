import Std

namespace RangeProof

-- [lo, hi) is the interval of whole nodes at one heap level.
structure Band where
  lo : Nat
  hi : Nat

def parents (b : Band) : Band := ⟨(b.lo+1)/2, b.hi/2⟩
def level (b : Band) : Nat → Band | 0 => b | j+1 => parents (level b j)
def inside (b : Band) (q : Nat) := b.lo ≤ q ∧ q < b.hi
def endpoints (b : Band) : List Nat :=
  if b.lo < b.hi then
    (if b.lo%2 = 1 then [b.lo] else []) ++ (if b.hi%2 = 1 then [b.hi-1] else [])
  else []

theorem entireParent (b : Band) (q : Nat) :
    inside (parents b) q ↔ inside b (2*q) ∧ inside b (2*q+1) := by
  simp only [inside,parents]; omega

-- Includes stale raw nodes; no assumption that parent equals child sums.
theorem emittedExactlyMaximal (b : Band) (q : Nat) :
    q ∈ endpoints b ↔ inside b q ∧ ¬inside (parents b) (q/2) := by
  unfold endpoints inside parents
  split <;> rename_i h
  · split <;> split <;> simp_all <;> omega
  · simp; omega

theorem noDoubleRead (b : Band) : (endpoints b).Nodup := by
  unfold endpoints
  by_cases a : b.lo < b.hi <;> by_cases c : b.lo%2=1 <;> by_cases d : b.hi%2=1 <;> simp [a,c,d] <;> omega

-- At height j, q is eligible exactly when all 2^j corresponding leaves are covered.
theorem completeBlock (b : Band) (j q : Nat) : inside (level b j) q ↔
    b.lo ≤ q*2^j ∧ (q+1)*2^j ≤ b.hi := by
  induction j generalizing q with
  | zero => simp [level,inside]; omega
  | succ j ih =>
    rw [level,entireParent,ih,ih,Nat.pow_succ]
    have e : (2*q+1)+1 = 2*(q+1) := by omega
    rw [e]
    simp only [Nat.add_mul,Nat.one_mul,Nat.mul_assoc]
    have h : 2*(q*2^j) = q*(2^j*2) := by ac_rfl
    rw [←h]
    have h2 : 2*((q+1)*2^j) = (q+1)*(2^j*2) := by ac_rfl
    simp only [Nat.add_mul,Nat.one_mul] at h2
    simp only [Nat.add_mul,Nat.one_mul] at *
    omega

theorem maximalDyadic (b : Band) (j q : Nat) : q ∈ endpoints (level b j) ↔
    (b.lo ≤ q*2^j ∧ (q+1)*2^j ≤ b.hi) ∧
    ¬(b.lo ≤ (q/2)*2^(j+1) ∧ (q/2+1)*2^(j+1) ≤ b.hi) := by
  rw [emittedExactlyMaximal,completeBlock]
  change _ ∧ ¬inside (level b (j+1)) (q/2) ↔ _
  rw [completeBlock]

-- The two increment/decrement and right-shift operations of the inclusive source.
theorem sourceAdvance (l r : Nat) (legal : 1 ≤ l ∧ l ≤ r) :
    (if l%2=1 then l+1 else l)/2 = (parents ⟨l,r+1⟩).lo ∧
    (if r%2=0 then r-1 else r)/2+1 = (parents ⟨l,r+1⟩).hi := by
  simp only [parents]; split <;> split <;> omega

theorem stopAfterRoot (b : Band) (hi : b.hi ≤ 2^41) (lo : 2^40 ≤ b.lo) (q : Nat) :
    ¬inside (level b 41) q := by
  rw [completeBlock]; omega

-- Independent specification: enumerate all whole dyadic blocks whose parent
-- extends outside the queried leaves. Each stored raw amount is arbitrary.
def reference (b : Band) (j : Nat) : List Nat :=
  (List.range (level b j).hi).filter fun q => decide (
    (b.lo ≤ q*2^j ∧ (q+1)*2^j ≤ b.hi) ∧
    ¬(b.lo ≤ (q/2)*2^(j+1) ∧ (q/2+1)*2^(j+1) ≤ b.hi))

theorem sameMembers (b : Band) (j q : Nat) :
    q ∈ reference b j ↔ q ∈ endpoints (level b j) := by
  simp only [reference,List.mem_filter,List.mem_range,decide_eq_true_eq]
  rw [←maximalDyadic]
  constructor
  · exact And.right
  · intro h
    exact ⟨((emittedExactlyMaximal _ _).1 h).1.2,h⟩

theorem countUnique (q : Nat) (xs : List Nat) (h : xs.Nodup) :
    xs.count q = if q ∈ xs then 1 else 0 := by
  induction xs with
  | nil => simp
  | cons a xs ih =>
    obtain ⟨fresh,ht⟩ := List.nodup_cons.mp h
    by_cases z : a=q
    · subst a; simp [List.count_cons_self,ih ht,fresh]
    · simp [List.count_cons,ih ht,z,Ne.symm z]

theorem sameSum {xs ys : List Nat} (h : xs.Perm ys) : xs.sum=ys.sum := by
  induction h with
  | nil => rfl
  | cons _ _ ih => simp [ih]
  | swap => simp; omega
  | trans _ _ a b => exact a.trans b

theorem rawLevel (b : Band) (j : Nat) (slot : Nat → Nat) :
    ((endpoints (level b j)).map slot).sum = ((reference b j).map slot).sum := by
  apply sameSum
  apply List.Perm.map
  apply List.perm_iff_count.mpr
  intro q
  have uniq : (reference b j).Nodup := List.Pairwise.filter _ List.nodup_range
  rw [countUnique _ _ (noDoubleRead _),countUnique _ _ uniq]
  by_cases h : q ∈ endpoints (level b j)
  · simp [h,(sameMembers b j q).2 h]
  · have hr : q ∉ reference b j := fun hr => h ((sameMembers b j q).1 hr)
    simp [h,hr]

theorem fortyLevelSum (b : Band) (slot : Nat → Nat) :
  ((List.range 41).map fun j => ((endpoints (level b j)).map slot).sum).sum =
  ((List.range 41).map fun j => ((reference b j).map slot).sum).sum := by
  simp only [rawLevel]

end RangeProof
#print axioms RangeProof.maximalDyadic
#print axioms RangeProof.noDoubleRead
#print axioms RangeProof.sourceAdvance
#print axioms RangeProof.stopAfterRoot
#print axioms RangeProof.fortyLevelSum
