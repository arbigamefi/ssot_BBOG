import HeapTree
import RawPrefix

namespace Ownership
open HeapTree

-- Materialize a mathematical snapshot. Runtime evaluation never enumerates all 2^40 leaves.
def snapshot : Nat → Store → RawPrefix.Tree
  | 0, s => .leaf (top s).amount
  | n+1, s => .node (top s).amount (snapshot n (child s false)) (snapshot n (child s true))

theorem snapRoot (n : Nat) (s : Store) : RawPrefix.root (snapshot n s)=(top s).amount := by
  cases n <;> rfl

def fullRight (p : Path) := p.all (fun b=>b)
def boundary : Path → RawPrefix.EndAt
  | [] => .whole
  | false::p => .left (boundary p)
  | true::p => if fullRight p then .whole else .right (boundary p)

theorem snapshotPrepared (s : Store) (p : Path) (h : prepared s p) :
    RawPrefix.prepared (snapshot p.length s) (boundary p) := by
  induction p generalizing s with
  | nil => trivial
  | cons b p ih =>
    cases b
    · constructor
      · simp only [snapRoot]; exact h.1
      · exact ih (child s false) h.2
    · simp only [boundary]; split
      · trivial
      · constructor
        · simp only [snapRoot]; exact h.1
        · exact ih (child s true) h.2

theorem allSlotsAfterSettle (s : Store) (p : Path) (e d : Nat) (sub : Bool)
    (h : supportedPath s p)
    (ok : RawPrefix.funded (RawPrefix.included (snapshot p.length (push s p e)) (boundary p)) d sub) :
    let materialized := snapshot p.length (push s p e)
    RawPrefix.raw materialized (boundary p) d sub=RawPrefix.spec materialized (boundary p) d sub := by
  apply RawPrefix.rawEqualsEconomic
  · exact snapshotPrepared _ _ (pushPrepares s p e h)
  · exact ok

-- ERC721 title is per monotonically issued leaf; receiving or transferring a title
-- does not take a new snapshot of its capital.
abbrev OwnerMap := Nat → Option Nat
def assign (o : OwnerMap) (id : Nat) (v : Option Nat) := fun j=> if j=id then v else o j
def entitlement (o : OwnerMap) (assets : Nat → Nat) (who id : Nat) :=
  if o id=some who then assets id else 0

theorem transferTitle (o : OwnerMap) (assets : Nat → Nat) (id receiver : Nat) :
    entitlement (assign o id (some receiver)) assets receiver id=assets id ∧
    (∀ w, w≠receiver → entitlement (assign o id (some receiver)) assets w id=0) ∧
    (∀ w j, j≠id → entitlement (assign o id (some receiver)) assets w j=entitlement o assets w j) := by
  refine ⟨by simp [entitlement,assign], ?_, ?_⟩
  · intro w h; simp [entitlement,assign,Ne.symm h]
  · intro w j h; simp [entitlement,assign,h]

theorem burnTitle (o : OwnerMap) (assets : Nat → Nat) (id who : Nat) :
    entitlement (assign o id none) assets who id=0 := by simp [entitlement,assign]

end Ownership
#print axioms Ownership.allSlotsAfterSettle
#print axioms Ownership.transferTitle
