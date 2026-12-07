import PositionTree
namespace Indices
open Ledger Unissued PositionTree
def offset : List Bool → Nat
 | [] => 0
 | b::p => (if b then 2^p.length else 0)+offset p

theorem bound (p : List Bool) : offset p<2^p.length := by
 induction p with
 | nil =>decide
 | cons b p ih =>cases b <;> simp [offset,Nat.pow_succ] <;> omega

theorem heapAddress (p : List Bool) (n : Nat) :
 p.foldl (fun x b=>2*x+b.toNat) n=n*2^p.length + offset p := by
 induction p generalizing n with
 | nil =>simp [offset]
 | cons b p ih =>
   simp only [List.foldl_cons,List.length_cons,ih,Nat.pow_succ,offset,Nat.add_mul]
   have mul : 2*n*2^p.length=n*(2^p.length*2) := by ac_rfl
   cases b <;> simp [mul,Nat.add_assoc]

theorem fromIndex (p q : List Bool) (len : p.length=q.length) :
 offset p ≤ offset q → LePath p q := by
 induction p generalizing q with
 | nil => cases q <;> simp_all [LePath.empty]
 | cons b p ih =>
   cases q with
   | nil => simp at len
   | cons c q =>
     simp only [List.length_cons,Nat.add_right_cancel_iff] at len
     have lo:=bound p;have hi:=bound q
     cases b <;> cases c <;> simp only [offset,Bool.false_eq_true,Bool.true_eq,↓reduceIte,Nat.zero_add,len] <;> intro h
     · exact .same _ (ih q len h)
     · exact .lr _ _
     · omega
     · exact .same _ (ih q len (by omega))

theorem orderedIds (p q : Path) (len : p.length=q.length) (le : indexOf p≤indexOf q) : LePath p q := by
 apply fromIndex p q len
 simp only [indexOf,heapAddress,len] at le; omega

theorem mintNext (s : State) (p : Path) (who d now e : Nat)
 (guard_ : Allowed (Stamped.view s.nodes) s.meta (.deposit p who d now e)) :
 let n:=next s (.mint p who d now e)
 indexOf n.last+1=n.meta.nextId ∧ n.meta.owners (indexOf p)=some who := by
 have h:=guard_.2.2.1
 simp [next,update,execute,commands,applyPhysical,nextMeta,Ownership.assign,h]

end Indices
#print axioms Indices.orderedIds
#print axioms Indices.mintNext
