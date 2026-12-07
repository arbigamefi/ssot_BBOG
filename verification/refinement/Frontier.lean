import Ledger
namespace Frontier
open RawPrefix Ledger

-- Lexicographic order of same-height leaf paths is heap index order.
inductive Earlier : List Bool → List Bool → Prop
 | diverge (p q) : Earlier (false::p) (true::q)
 | descend (b) {p q} : Earlier p q → Earlier (b::p) (b::q)

def expanded : List Bool → EndAt
 | [] => .whole
 | b::p => if b then .right (expanded p) else .left (expanded p)

theorem notAllRight {p q} (h : Earlier p q) : Ownership.fullRight p=false := by
 induction h with
 | diverge => simp [Ownership.fullRight]
 | descend b _ ih => cases b <;> simp_all [Ownership.fullRight]

theorem order {p q} (h : Earlier p q) : Before (Ownership.boundary p) (expanded q) ∧ Beyond (Ownership.boundary p) q := by
 induction h with
 | diverge => exact ⟨.lr _ _,.lr _ _⟩
 | descend b h ih =>
   cases b
   · exact ⟨.ll ih.1,.ll ih.2⟩
   · simp only [Ownership.boundary,notAllRight h,Bool.false_eq_true,↓reduceIte,expanded,Bool.true_eq]
     exact ⟨.rr ih.1,.rr ih.2⟩

theorem preparedFull (t : Tree) (p : List Bool) :
 prepared t (expanded p) ↔ Stamped.synced t p := by
 induction p generalizing t with
 | nil => cases t <;> rfl
 | cons b p ih =>
   cases t with
   | leaf => cases b <;> rfl
   | node a l r => cases b <;> simp [expanded,prepared,Stamped.synced,ih]

theorem subsequentMint {p q} (h : Earlier p q) (t : Tree) (sub : Bool) (d : Nat)
 (ready : prepared t (Ownership.boundary p)) (free : Stamped.synced t q)
 (ok : funded (included t (Ownership.boundary p)) d sub) :
 Stamped.synced (raw t (Ownership.boundary p) d sub) q := by
 rw [rawEqualsEconomic _ _ _ _ ready ok,←preparedFull]
 exact futurePrepared (order h).1 _ _ _ ready ((preparedFull _ _).2 free) ok

theorem outside {p q} (h : Earlier p q) (t : Tree) (sub : Bool) (d : Nat) (fits : Fits t q)
 (ready : prepared t (Ownership.boundary p))
 (ok : funded (included t (Ownership.boundary p)) d sub) :
 let updated:=raw t (Ownership.boundary p) d sub
 amountAt updated q (root updated)=amountAt t q (root t) := by
 rw [rawEqualsEconomic _ _ _ _ ready ok]; exact outsideLeaf (order h).2 _ _ _ fits ready ok

end Frontier
#print axioms Frontier.outside
#print axioms Frontier.subsequentMint
