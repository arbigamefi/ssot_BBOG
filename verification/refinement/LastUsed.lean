import Frontier
namespace LastUsed
open RawPrefix Ledger
-- The covering subtrees of the suffix have zero raw balance. Stronger than a
-- zero individual leaf, since lazy storage can hold stale descendants.
def noneAfter : Tree → List Bool → Prop
 | .node _ l r,false::p => root r=0 ∧ noneAfter l p
 | .node _ _ r,true::p => noneAfter r p
 | _,_ => True

theorem rootSame (t : Tree) (p : List Bool) : root (distributeView t p)=root t := by
 cases p with
 | nil => cases t <;> simp [distributeView]
 | cons b p =>cases b <;> cases t <;> simp [distributeView,root]

theorem setNone (t : Tree) (a : Nat) (p : List Bool) (h : noneAfter t p) :
 noneAfter (setRoot t a) p := by cases t <;> cases p <;> first | trivial | cases ‹Bool› <;> exact h

theorem syncKeepsNone (t : Tree) (p : List Bool) (h : noneAfter t p) :
 noneAfter (distributeView t p) p := by
 induction p generalizing t with
 | nil => cases t <;> simp [distributeView,noneAfter]
 | cons b p ih =>
   cases t with
   | leaf => simp [distributeView,noneAfter]
   | node a l r =>
     cases b
     · simp only [distributeView,Bool.false_eq_true,↓reduceIte,noneAfter,rootSet]
       exact ⟨by simp [HeapTree.right,h.1],ih _ (setNone _ _ _ h.2)⟩
     · simp only [distributeView,Bool.true_eq,↓reduceIte,noneAfter]
       exact ih _ (setNone _ _ _ h)

theorem noSuffix (t : Tree) (p : List Bool) (h : noneAfter t p) : suffix t (Ownership.boundary p)=0 := by
 induction p generalizing t with
 | nil => cases t <;> rfl
 | cons b p ih =>
   cases t with
   | leaf => cases b <;> simp [Ownership.boundary,suffix] <;> split <;> rfl
   | node a l r =>
     cases b
     · exact Nat.add_eq_zero_iff.mpr ⟨ih l h.2,h.1⟩
     · simp only [Ownership.boundary]; split
       · rfl
       · exact ih r h

theorem lastHoldsRoot (t : Stamped.Nodes) (last : List Bool) (epoch : Nat)
 (inv : Supported (Stamped.view t)) (unused : noneAfter (Stamped.view t) last) :
 capacity (Stamped.view t) last=root (Stamped.view t) := by
 let m:=distributeView (Stamped.view t) last
 have ready:=(Stamped.preparedSupport t last epoch).2 inv
 have prepared : Stamped.synced m last := by change Stamped.synced (distributeView _ _) _; rw [←materialize t last epoch]; exact ready.2
 have split:=partition m (Ownership.boundary last) (Stamped.cutReady _ _ prepared)
 have suffixZ:=noSuffix m last (syncKeepsNone _ _ unused)
 change included m _=_
 rw [suffixZ,Nat.add_zero] at split
 exact split.trans (rootSame _ _)

end LastUsed
#print axioms LastUsed.lastHoldsRoot
