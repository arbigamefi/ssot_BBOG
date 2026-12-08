import LastUsed
namespace Unissued
open RawPrefix Ledger LastUsed
def Clear : Tree → Prop
 | .leaf a => a=0
 | .node a l r => a=0 ∧ Clear l ∧ Clear r
def afterLast : Tree → List Bool → Prop
 | .node _ l r,false::p => Clear r ∧ afterLast l p
 | .node _ _ r,true::p => afterLast r p
 | _,_ => True

inductive LePath : List Bool → List Bool → Prop
 | empty : LePath [] []
 | same (b) {p q} : LePath p q → LePath (b::p) (b::q)
 | lr (p q) : LePath (false::p) (true::q)
theorem refl (p : List Bool) : LePath p p := by induction p with | nil => exact .empty | cons b p ih => exact .same b ih

theorem rootClear {t : Tree} (h : Clear t) : root t=0 := by cases t <;> first | exact h | exact h.1
theorem clearSet {t : Tree} (h : Clear t) : Clear (setRoot t 0) := by cases t <;> simp_all [Clear,setRoot]
theorem afterSet (t : Tree) (p : List Bool) (v : Nat) (h : afterLast t p) : afterLast (setRoot t v) p := by
 cases t <;> cases p <;> first | trivial | cases ‹Bool› <;> exact h
theorem clearAfter {t : Tree} (h : Clear t) (p : List Bool) : afterLast t p := by
 induction t generalizing p with
 | leaf =>cases p <;> trivial
 | node a l r il ir =>
   cases p with
   | nil => trivial
   | cons b p =>cases b <;> first | exact ⟨h.2.2,il h.2.1 p⟩ | exact ir h.2.2 p
theorem monotone {p q : List Bool} (le : LePath p q) (t : Tree) (h : afterLast t p) : afterLast t q := by
 induction le generalizing t with
 | empty => exact h
 | lr => cases t <;> first | trivial | exact clearAfter h.1 _
 | same b _ ih => cases t with
   | leaf =>trivial
   | node a l r => cases b <;> first | exact ⟨h.1,ih _ h.2⟩ | exact ih _ h

theorem excludes (t : Tree) (p : List Bool) (h : afterLast t p) : noneAfter t p := by
 induction p generalizing t with
 | nil =>cases t <;> trivial
 | cons b p ih =>cases t with
   | leaf => trivial
   | node a l r =>cases b <;> first | exact ⟨rootClear h.1,ih l h.2⟩ | exact ih r h

theorem pushAfter {p q} (le : LePath p q) (t : Tree) (h : afterLast t q) :
 afterLast (distributeView t p) q := by
 induction le generalizing t with
 | empty => cases t <;> simp [distributeView,afterLast]
 | lr p q =>
   cases t with
   | leaf =>simp [distributeView,afterLast]
   | node a l r => exact (by simp only [distributeView,Bool.false_eq_true,↓reduceIte,afterLast]; apply afterSet; exact h)
 | same b _ ih =>
   cases t with
   | leaf =>cases b <;> simp [distributeView,afterLast]
   | node a l r =>
     cases b
     · simp only [distributeView,Bool.false_eq_true,↓reduceIte,afterLast]
       refine ⟨?_,ih _ (afterSet _ _ _ h.2)⟩
       simp [HeapTree.right,rootClear h.1,clearSet h.1]
     · simp only [distributeView,Bool.true_eq,↓reduceIte,afterLast]
       exact ih _ (afterSet _ _ _ h)

theorem upAfter {p q} (le : LePath p q) (t : Tree) (d : Nat) (sub : Bool) (h : afterLast t q) :
 afterLast (plusPath t p d sub) q := by
 induction le generalizing t with
 | empty => cases t <;> simp [plusPath,setRoot,afterLast]
 | lr => cases t <;> exact h
 | same b _ ih =>cases t with
   | leaf =>cases b <;> trivial
   | node a l r =>cases b <;> first | exact ⟨h.1,ih _ h.2⟩ | exact ih _ h

-- If p's range is wholly contained in q's, the only off-path change below
-- their first divergence is the left sibling, which lies before q.
theorem pnlAfter {p q} (le : LePath p q) (t : Tree) (d : Nat) (sub : Bool) (h : afterLast t q) :
 afterLast (spec t (Ownership.boundary p) d sub) q := by
 induction le generalizing t d with
 | empty => cases t <;> trivial
 | lr p q => cases t <;> exact h
 | same b pre ih =>
   cases t with
   | leaf =>cases b <;> simp [Ownership.boundary,spec,setRoot,afterLast] <;> split <;> trivial
   | node a l r =>
     cases b
     · exact ⟨h.1,ih l d h.2⟩
     · simp only [Ownership.boundary]; split
       · exact h
       · exact ih r _ h

inductive Trace : Tree → List Bool → Prop where
 | start (p) : Trace (Stamped.view (empty 40)) p
 | advance {t last} (history : Trace t last) (p : List Bool) (ids : LePath last p) (d) :
     Trace (plusPath t p d false) p
 | sync {t last p} : Trace t last → LePath p last → Trace (distributeView t p) last
 | withdrawal {t last p} : Trace t last → LePath p last → (d : Nat) → Trace (plusPath t p d true) last
 | allocate {t last p} : Trace t last → LePath p last → (d : Nat) → (sub : Bool) →
     Trace (spec t (Ownership.boundary p) d sub) last

theorem emptyClear (n : Nat) : Clear (Stamped.view (empty n)) := by
 induction n with
 | zero => rfl
 | succ n ih => exact ⟨rfl,ih,ih⟩

theorem issuedOnly {t p} (h : Trace t p) : afterLast t p := by
 induction h with
 | start => exact clearAfter (emptyClear _) _
 | advance _ p ids d ih => exact upAfter (refl p) _ _ _ (monotone ids _ ih)
 | sync _ le ih => exact pushAfter le _ ih
 | withdrawal _ le d ih => exact upAfter le _ _ _ ih
 | allocate _ le d sub ih => exact pnlAfter le _ _ _ ih
end Unissued
#print axioms Unissued.issuedOnly
