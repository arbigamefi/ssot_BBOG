import PositionTree
import Tree
namespace Selectors
open RawPrefix Ledger LastUsed PositionTree
def prior : Tree → VaultTree.Tree
 | .leaf a => .leaf a
 | .node a l r => .fork a (prior l) (prior r)
def cut : EndAt → VaultTree.Boundary
 | .whole => .all
 | .left c => .low (cut c)
 | .right c => .high (cut c)
theorem equalRoot (t : Tree) : VaultTree.raw (prior t)=root t := by cases t <;> rfl
theorem equalSet (t : Tree) (a : Nat) : prior (setRoot t a)=VaultTree.setRoot (prior t) a := by cases t <;> rfl
theorem ignoresTop (t : VaultTree.Tree) (v a : Nat) (c : VaultTree.Boundary) :
 VaultTree.prefixAmount (VaultTree.setRoot t v) c a=VaultTree.prefixAmount t c a := by cases t <;> cases c <;> rfl

theorem exactCapacity (t : Tree) (p : List Bool) : capacity t p=
 VaultTree.prefixAmount (prior t) (cut (Ownership.boundary p)) (root t) := by
 induction p generalizing t with
 | nil => cases t <;> simp [capacity,distributeView,included,Ownership.boundary,cut,prior,VaultTree.prefixAmount,root]
 | cons b p ih =>
   cases t with
   | leaf a =>cases b <;> simp [capacity,distributeView,included,Ownership.boundary,cut,prior,VaultTree.prefixAmount,root] <;> split <;> rfl
   | node a l r =>
     cases b
     · simp only [capacity,distributeView,Ownership.boundary,Bool.false_eq_true,↓reduceIte,included,prior,cut,VaultTree.prefixAmount,equalRoot,root]
       change capacity (setRoot l _) p=_
       rw [ih,equalSet,rootSet,ignoresTop]; rfl
     · simp only [Ownership.boundary] at *
       by_cases full : Ownership.fullRight p=true
       · simp [capacity,Ownership.boundary,full,included,cut,prior,VaultTree.prefixAmount,rootSame,distributeView,root]
       · have bd : Ownership.boundary (true::p)=.right (Ownership.boundary p) := by simp [Ownership.boundary,full]
         unfold capacity; rw [bd]
         simp only [distributeView,Bool.true_eq,↓reduceIte,included,prior,cut,VaultTree.prefixAmount,equalRoot,rootSet]
         change HeapTree.left a (root l) (root r) +
            capacity (setRoot r (HeapTree.right a (root l) (root r))) p = _
         rw [ih,equalSet,ignoresTop,rootSet]
         simp only [if_neg full,cut,VaultTree.prefixAmount,equalRoot];rfl

def sourceSelect (t : Tree) (p last : Path) (k : Nat) :=
 if k=0 then
   if Allocation.needAll (distributeView t p) (Ownership.boundary p) then last else p
 else if p=last then p else
   if VaultTree.covers (prior t) (cut (Ownership.boundary p)) (root t) 0 k then p else last

theorem choosesSavedDomain (s : State) (g : Good s) (p : Path) (k e : Nat) :
 sourceSelect (Stamped.view s.nodes) p s.last k=choose (Stamped.view s.nodes) p s.last k := by
 let t:=Stamped.view s.nodes
 have rdy:=(Stamped.preparedSupport s.nodes p e).2 g.support
 have synced : Stamped.synced (distributeView t p) p := by rw [←materialize s.nodes p e];exact rdy.2
 have empty:=Allocation.preview (distributeView t p) (Ownership.boundary p) (Stamped.cutReady _ _ synced)
 change Allocation.needAll (distributeView t p) _=decide (capacity t p=0) at empty
 change sourceSelect t p s.last k=choose t p s.last k
 unfold sourceSelect choose
 by_cases zero:k=0
 · subst k; simp only [if_pos,empty]; split <;> split <;> simp_all <;> omega
 · simp only [if_neg zero,VaultTree.earlyCutExact,Nat.zero_add,←exactCapacity,decide_eq_true_eq]
   have mx : max 1 k=k := Nat.max_eq_right (by omega)
   rw [mx]
   by_cases eqn:p=s.last
   · subst p; simp
   · simp [eqn]

end Selectors
#print axioms Selectors.exactCapacity
#print axioms Selectors.choosesSavedDomain
