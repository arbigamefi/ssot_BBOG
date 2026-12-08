import Geometry
import SourceShape
namespace HeapWrites
open HeapTree Stamped RawPrefix Ledger PositionTree
theorem sameDepth {p q : List Bool} (eqn : indexOf p=indexOf q) : p.length=q.length := by
 have a:=Indices.bound p;have b:=Indices.bound q
 simp only [indexOf,Indices.heapAddress,Nat.one_mul] at eqn
 have less (u v : Nat) (lt : u<v) : 2^u+2^u≤2^v := by
   have h:=Nat.pow_le_pow_right (by decide : 0<2) (show u+1≤v by omega)
   rw [Nat.pow_succ] at h;omega
 by_cases h:p.length<q.length
 · have :=less _ _ h;omega
 · by_cases g:q.length<p.length
   · have :=less _ _ g;omega
   · omega

theorem antisym {p q : List Bool} (a : Unissued.LePath p q) (b : Unissued.LePath q p) : p=q := by
 induction a with
 | empty=>rfl
 | same _ _ ih=>cases b with | same _ rev=>rw [ih rev]
 | lr=>cases b

theorem injective {p q : List Bool} (eqn : indexOf p=indexOf q) : p=q :=
 antisym (Indices.orderedIds p q (sameDepth eqn) (Nat.le_of_eq eqn))
   (Indices.orderedIds q p (sameDepth eqn).symm (Nat.le_of_eq eqn.symm))

def atKey (slots : Nat → Slot) : Store := fun p=>slots (indexOf p)
def physicalStore (slots : Nat → Slot) (key : Nat) (x : Slot) := fun j=>if j=key then x else slots j
theorem numericStore (s : Nat → Slot) (p : List Bool) (x : Slot) :
 atKey (physicalStore s (indexOf p) x)=write (atKey s) p x := by
 funext q;by_cases eqn:q=p
 · subst q;simp [atKey,physicalStore,write]
 · have diff:indexOf q≠indexOf p:=fun h=>eqn (injective h)
   simp [atKey,physicalStore,write,diff,eqn]

theorem inspectSlot (s : Store) (n : Nat) : slot (inspect n s)=s [] := by cases n <;> rfl
theorem inspectWrite (s : Store) (n : Nat) (x : Slot) :
 inspect n (write s [] x)=replace (inspect n s) x := by
 cases n with
 | zero=>simp [inspect,top,write,replace]
 | succ n=>
   have unchanged (b : Bool) : child (write s [] x) b=child s b := by funext q;simp [child,write]
   simp [inspect,replace,top,write,unchanged]

def rootStore (s : Store) (d e : Nat) (sub isRoot : Bool) : Store :=
 if isRoot || (s []).amount>0 then write s [] (delta (s []) d e sub) else s

theorem rootSource (s : Store) (d e h : Nat) (sub isRoot : Bool)
 (live : isRoot=true → 0<(s []).amount) :
 inspect h (rootStore s d e sub isRoot)=replace (inspect h s) (touch (slot (inspect h s)) d sub e) := by
 rw [inspectSlot];unfold rootStore;split
 · rename_i guard_;rw [inspectWrite]
   have pos : 0<(s []).amount:=by cases isRoot <;> simp_all
   simp [touch,delta,Nat.ne_of_gt pos]
 · rename_i no;have zero:(s []).amount=0:=by simp at no;omega
   simp [touch,zero];cases h <;> rfl

-- The source uses an early exit on wholly covered nodes and writes the parent
-- after both recursive calls. Splitting an address space does not copy back
-- the untouched sibling. The scan in the right branch reads physical balances.
def sourceLazy (s : Store) : Nat → EndAt → Nat → Bool → Nat → Bool → Bool → Store
 | 0,_,d,sub,e,top_,_ =>rootStore s d e sub top_
 | _+1,.whole,d,sub,e,top_,_ =>rootStore s d e sub top_
 | n+1,.left c,d,sub,e,top_,skip =>
   let left:=sourceLazy (child s false) n c d sub e false skip
   let updated:=fork (s []) left (child s true)
   if SourceShape.parentAfterChildren then rootStore updated d e sub top_ else updated
 | n+1,.right c,d,sub,e,top_,skip =>
   let l:=child s false
   let r:=child s true
   let includedR:=(r []).amount-(if skip then 0 else suffix (view (inspect n r)) c)
   if (l []).amount+includedR=0 then rootStore s d e sub top_ else
   let dl:=PrefixAllocation.portion d (l []).amount includedR
   let left:=rootStore l dl e sub false
   let right:=sourceLazy r n c (d-dl) sub e false skip
   let updated:=fork (s []) left right
   if SourceShape.parentAfterChildren then rootStore updated d e sub top_ else updated

def canSkip : Nodes → EndAt → Prop
 | .node _ l _,.left p=>canSkip l p
 | .node _ _ r,.right p=>suffix (view r) p=0 ∧ canSkip r p
 | _,_=>True

theorem skipAtLast (t : Nodes) (p : List Bool) (clean : Unissued.afterLast (view t) p) :
 canSkip t (Ownership.boundary p) := by
 induction p generalizing t with
 | nil=>cases t <;> trivial
 | cons b p ih=>cases t with
   | leaf=>cases b <;> simp [Ownership.boundary,canSkip] <;> split <;> trivial
   | node s l r=>cases b with
     | false=>exact ih _ clean.2
     | true=>simp only [Ownership.boundary];split
             · trivial
             · exact ⟨LastUsed.noSuffix _ _ (Unissued.excludes _ _ clean),ih r clean⟩

theorem parseFork (x : Slot) (l r : Store) (n : Nat) :
 inspect (n+1) (fork x l r)=.node x (inspect n l) (inspect n r) := by rfl

theorem lazyStorage (s : Store) (n : Nat) (c : EndAt) (d : Nat) (sub : Bool) (e : Nat) (top_ skip : Bool)
 (live : top_=true → 0<(s []).amount) (skips : skip=true → canSkip (inspect n s) c) :
 inspect n (sourceLazy s n c d sub e top_ skip)=commitLazy (inspect n s) c d sub e := by
 induction n generalizing s c d top_ with
 | zero=>exact rootSource _ _ _ _ _ _ live
 | succ n ih=>
   cases c with
   | whole=>exact rootSource _ _ _ _ _ _ live
   | left p=>
     simp only [sourceLazy,SourceShape.parentAfterChildren,if_true]
     rw [rootSource (fork _ _ _) _ _ _ _ _ (fun h=>live h),parseFork]
     rw [ih _ _ _ false (by simp) skips];rfl
   | right p=>
     have zero: (if skip then 0 else suffix (view (inspect n (child s true))) p)=suffix (view (inspect n (child s true))) p := by
       cases skip <;> first | rfl | exact (skips rfl).1.symm
     simp only [sourceLazy,SourceShape.parentAfterChildren,if_true,zero]
     change _=commitLazy (.node (s []) (inspect n (child s false)) (inspect n (child s true))) (.right p) d sub e
     simp only [commitLazy,inspectSlot]
     split
     · rw [rootSource s _ _ _ _ _ live];rfl
     · rw [rootSource (fork _ _ _) _ _ _ _ _ (fun h=>live h),parseFork,rootSource _ _ _ _ _ false (by simp),
           ih _ _ _ false (by simp) (fun h=>(skips h).2)]
       rw [inspectSlot];rfl
end HeapWrites
#print axioms HeapWrites.numericStore
#print axioms HeapWrites.lazyStorage

namespace HeapWrites
open HeapTree Stamped Ledger
-- Each store is a persistent address map. In sourceUp the child returns first;
-- changeAmount on the parent sees that returned heap.
def sourceUp (s : Store) : List Bool → Nat → Nat → Bool → Store
 | [],d,e,sub=>write s [] (delta (s []) d e sub)
 | b::p,d,e,sub=>
   let c:=sourceUp (child s b) p d e sub
   let merged:=if b then fork (s []) (child s false) c else fork (s []) c (child s true)
   write merged [] (delta (merged []) d e sub)

theorem upStorage (s : Store) (p : List Bool) (d e : Nat) (sub : Bool) :
 inspect p.length (sourceUp s p d e sub)=up (inspect p.length s) p d e sub := by
 induction p generalizing s with
 | nil=>rw [sourceUp,inspectWrite];rfl
 | cons b p ih=>cases b <;> simp only [sourceUp,List.length_cons,Bool.false_eq_true,Bool.true_eq,↓reduceIte,inspectWrite,parseFork]
                all_goals rw [ih];rfl

theorem firstChild (s : Slot) (l r : Store) : child (fork s l r) false=l := rfl
theorem secondChild (s : Slot) (l r : Store) : child (fork s l r) true=r := rfl

theorem pushedStorage (s : Store) (p : List Bool) (e : Nat) :
 inspect p.length (push s p e)=prepare (inspect p.length s) p e := by
 induction p generalizing s with
 | nil=>simp [inspect,push,prepare]
 | cons b p ih=>
   cases b <;> simp only [push,List.length_cons,Bool.false_eq_true,Bool.true_eq,↓reduceIte,parseFork,ih]
   all_goals change _=prepare (.node (s []) (inspect p.length (child s false)) (inspect p.length (child s true))) (_::p) e
   all_goals simp only [prepare,Bool.false_eq_true,Bool.true_eq,↓reduceIte,inspectSlot]
   all_goals dsimp only [distribute,child,fork,top,reroot] 
   all_goals simp only [firstChild,secondChild,inspectWrite];rfl

end HeapWrites
#print axioms HeapWrites.upStorage
#print axioms HeapWrites.pushedStorage
