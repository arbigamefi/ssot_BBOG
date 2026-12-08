import Ownership

namespace Stamped
open HeapTree RawPrefix
-- Physical nodes include the stored update ID. Child indices in this trie are
-- heap indices 2*i and 2*i+1, starting at 1. Height 40 yields 2^40 leaves.
inductive Nodes
  | leaf (s : Slot)
  | node (s : Slot) (l r : Nodes)

def slot : Nodes → Slot | .leaf v | .node v _ _ => v
def replace : Nodes → Slot → Nodes | .leaf _,v => .leaf v | .node _ l r,v => .node v l r
def view : Nodes → Tree
  | .leaf v => .leaf v.amount
  | .node v l r => .node v.amount (view l) (view r)
theorem viewRoot (t : Nodes) : root (view t)=(slot t).amount := by cases t <;> rfl
theorem viewReplace (t : Nodes) (s : Slot) : view (replace t s)=setRoot (view t) s.amount := by cases t <;> rfl

def touch (v : Slot) (d : Nat) (sub : Bool) (e : Nat) :=
  if v.amount=0 || (sub && v.amount<d) then v else ⟨PrefixAllocation.change sub v.amount d,e⟩

theorem touchAmount (v : Slot) (d : Nat) (sub : Bool) (e : Nat) :
    (touch v d sub e).amount=guardWrite v.amount d sub := by unfold touch guardWrite; split <;> rfl

def commitLazy : Nodes → EndAt → Nat → Bool → Nat → Nodes
  | .node v l r,.left p,d,sub,e => .node (touch v d sub e) (commitLazy l p d sub e) r
  | .node v l r,.right p,d,sub,e =>
    let avail:=(slot r).amount-suffix (view r) p
    let sum:=(slot l).amount+avail
    if sum=0 then .node (touch v d sub e) l r else
      let dl:=PrefixAllocation.portion d (slot l).amount avail
      .node (touch v d sub e) (replace l (touch (slot l) dl sub e)) (commitLazy r p (d-dl) sub e)
  | t,_,d,sub,e => replace t (touch (slot t) d sub e)

theorem committedAmounts (p : EndAt) (t : Nodes) (d : Nat) (sub : Bool) (e : Nat) :
    view (commitLazy t p d sub e)=raw (view t) p d sub := by
  induction p generalizing t d with
  | whole => cases t <;> simp [commitLazy,view,replace,slot,raw,root,setRoot,touchAmount]
  | left p ih => cases t <;> simp [commitLazy,view,replace,slot,raw,root,setRoot,touchAmount,ih]
  | right p ih =>
    cases t with
    | leaf => simp [commitLazy,view,replace,slot,raw,root,setRoot,touchAmount]
    | node a l r =>
      simp only [commitLazy,view,raw,viewRoot]
      split <;> simp [view,touchAmount,viewReplace,ih]

-- Direct structural split of all storage, including records below lazy nodes.
def inspect : Nat → Store → Nodes
  | 0,s => .leaf (top s)
  | n+1,s => .node (top s) (inspect n (child s false)) (inspect n (child s true))

theorem inspection (n : Nat) (s : Store) : view (inspect n s)=Ownership.snapshot n s := by
  induction n generalizing s with
  | zero => rfl
  | succ n ih => simp [inspect,view,Ownership.snapshot,ih]

theorem ledgerAfterWrite (s : Store) (p : Path) (d e : Nat) (loss : Bool)
    (h : supportedPath s p)
    (ok : funded (included (Ownership.snapshot p.length (push s p e)) (Ownership.boundary p)) d loss) :
    view (commitLazy (inspect p.length (push s p e)) (Ownership.boundary p) d loss (e+1)) =
      spec (Ownership.snapshot p.length (push s p e)) (Ownership.boundary p) d loss := by
  rw [committedAmounts,inspection]; exact Ownership.allSlotsAfterSettle s p e d loss h ok
end Stamped
#print axioms Stamped.ledgerAfterWrite

namespace Stamped
open RawPrefix

-- Executable descent using only raw stored slots. The economic observer gets
-- the parent amount recursively distributed from the root, rather than reading a leaf slot.
def prepare : Nodes → List Bool → Nat → Nodes
 | .node v l r,b::p,e =>
   let x:=PrefixAllocation.portion v.amount (slot l).amount (slot r).amount
   let lo:=replace l (HeapTree.install (slot l) x e)
   let hi:=replace r (HeapTree.install (slot r) (if (slot r).amount=0 then 0 else v.amount-x) e)
   if b then .node v lo (prepare hi p e) else .node v (prepare lo p e) hi
 | t,_,_ => t
termination_by _ p _ => p.length

def synced : Tree → List Bool → Prop
 | .node a l r,b::p => a=root l+root r ∧ synced (if b then r else l) p
 | _,_ => True

theorem preparedSupport (t : Nodes) (p : List Bool) (e : Nat) :
 (slot (prepare t p e))=slot t ∧ (Supported (view t) →
 Supported (view (prepare t p e)) ∧ synced (view (prepare t p e)) p) := by
 induction p generalizing t with
 | nil => cases t <;> simp [prepare,synced]
 | cons b p ih =>
   cases t with
   | leaf => simp [prepare,view,synced,Supported]
   | node v l r =>
     let x:=HeapTree.left v.amount (slot l).amount (slot r).amount
     let y:=HeapTree.right v.amount (slot l).amount (slot r).amount
     let lo:=replace l (HeapTree.install (slot l) x e)
     let hi:=replace r (HeapTree.install (slot r) y e)
     have lv : (slot lo).amount=x := by
       have z : (slot l).amount=0 → x=0 := by intro h; simp [x,h,HeapTree.left]
       cases l <;> exact HeapTree.installValue _ _ _ z
     have rv : (slot hi).amount=y := by
       have z : (slot r).amount=0 → y=0 := by intro h; simp [y,h,HeapTree.right]
       cases r <;> exact HeapTree.installValue _ _ _ z
     have supportLo (s : Supported (view l)) : Supported (view lo) := by
       unfold lo; rw [viewReplace]; apply setSupported _ _ s
       rw [viewRoot]; intro pos; by_cases z : (slot l).amount=0
       · simp [z,HeapTree.install] at pos
       · omega
     have supportHi (s : Supported (view r)) : Supported (view hi) := by
       unfold hi; rw [viewReplace]; apply setSupported _ _ s
       rw [viewRoot]; intro pos; by_cases z : (slot r).amount=0
       · simp [z,HeapTree.install] at pos
       · omega
     cases b <;> constructor
     all_goals simp only [prepare,Bool.false_eq_true,Bool.true_eq,↓reduceIte,slot,view]
     all_goals intro h; have sum : x+y=v.amount := HeapTree.splitSum _ _ _ (by simpa [viewRoot] using h.1)
     · change Supported (.node v.amount (view (prepare lo p e)) (view hi)) ∧ synced _ _
       have fst:=(ih lo).1; have tail:=(ih lo).2 (supportLo h.2.1)
       have eqn : v.amount=root (view (prepare lo p e))+root (view hi) := by rw [viewRoot,viewRoot,fst,lv,rv,sum]
       exact ⟨⟨fun pos=>eqn ▸ pos,tail.1,supportHi h.2.2⟩,eqn,tail.2⟩
     · change Supported (.node v.amount (view lo) (view (prepare hi p e))) ∧ synced _ _
       have fst:=(ih hi).1; have tail:=(ih hi).2 (supportHi h.2.2)
       have eqn : v.amount=root (view lo)+root (view (prepare hi p e)) := by rw [viewRoot,viewRoot,fst,lv,rv,sum]
       exact ⟨⟨fun pos=>eqn ▸ pos,supportLo h.2.1,tail.1⟩,eqn,tail.2⟩

theorem cutReady (t : Tree) (p : List Bool) (h : synced t p) : prepared t (Ownership.boundary p) := by
 induction p generalizing t with
 | nil => cases t <;> trivial
 | cons b p ih =>
   cases t with
   | leaf => cases b <;> simp [Ownership.boundary,prepared] <;> split <;> trivial
   | node a l r =>
     cases b
     · exact ⟨h.1,ih l h.2⟩
     · simp only [Ownership.boundary]; split
       · trivial
       · exact ⟨h.1,ih r h.2⟩

end Stamped
#print axioms Stamped.preparedSupport

namespace Stamped
-- Equality shortcuts sharing in the empty tree. The kernel still checks
-- the same total structural recursion, including on non-shared subtrees.
instance nodeDecEq : DecidableEq Nodes
 | .leaf a,.leaf b=>if h:a=b then isTrue (h ▸ rfl) else isFalse (by intro x;cases x;exact h rfl)
 | .node s a b,.node t c d=>
   if hs:s=t then
    match withPtrEqDecEq a c (fun _=>nodeDecEq a c),withPtrEqDecEq b d (fun _=>nodeDecEq b d) with
    | isTrue h,isTrue k=>isTrue (by cases hs;cases h;cases k;rfl)
    | isFalse h,_=>isFalse (by intro eqn;cases eqn;exact h rfl)
    | _,isFalse k=>isFalse (by intro eqn;cases eqn;exact k rfl)
   else isFalse (by intro eqn;cases eqn;exact hs rfl)
 | .leaf _,.node .. | .node ..,.leaf _=>isFalse (by intro x;cases x)

def sharedView : Nodes → RawPrefix.Tree
 | .leaf a=>.leaf a.amount
 | .node s l r=>
   let lo:=sharedView l
   let eqn:=withPtrEqDecEq l r (fun _=>nodeDecEq l r)
   if @decide (l=r) eqn then .node s.amount lo lo else .node s.amount lo (sharedView r)

@[csimp] theorem viewShared : view=sharedView := by
 funext t;induction t with
 | leaf=>rfl
 | node a l r ih jh=>
   simp only [view,sharedView,ih,jh]
   split
   · rename_i yes;have h:l=r:=@of_decide_eq_true (l=r) (withPtrEqDecEq l r (fun _=>nodeDecEq l r)) yes;rw [h]
   · rfl
end Stamped
