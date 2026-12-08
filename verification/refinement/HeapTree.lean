import Std

namespace HeapTree

-- A path names either child of the heap node. All leaves of the Vault have depth 40.
abbrev Path := List Bool
structure Slot where
  amount : Nat
  epoch : Nat
deriving DecidableEq, Repr
abbrev Store := Path → Slot

def write (s : Store) (key : Path) (v : Slot) : Store :=
  fun q => if q=key then v else s q

def child (s : Store) (b : Bool) : Store := fun q => s (b::q)
def top (s : Store) := s []
def fork (v : Slot) (l r : Store) : Store
  | [] => v
  | false::q => l q
  | true::q => r q

theorem fork_eta (s : Store) : fork (top s) (child s false) (child s true)=s := by
  funext q; cases q with
  | nil => rfl
  | cons b q => cases b <;> rfl

-- Updating a physical heap key agrees with the structural child update at every address.
theorem writeFork (s : Store) (b : Bool) (p : Path) (v : Slot) :
    write s (b::p) v = if b then fork (top s) (child s false) (write (child s true) p v)
    else fork (top s) (write (child s false) p v) (child s true) := by
  funext q
  cases b <;> cases q with
  | nil => simp [write, fork, top]
  | cons c q => cases c <;> simp [write, fork, child]

-- Embedded maps may be modified only within their prefix.
def splice (s : Store) : Path → Store → Store
  | [], t => t
  | b::p, t =>
    if b then fork (top s) (child s false) (splice (child s true) p t)
    else fork (top s) (splice (child s false) p t) (child s true)

def under (s : Store) (p : Path) : Store := fun q => s (p++q)

theorem spliceRead (s t : Store) (p q : Path) : splice s p t (p++q)=t q := by
  induction p generalizing s with
  | nil => rfl
  | cons b p ih => cases b <;> simpa [splice,fork] using ih (s:=child s _)

theorem spliceOther (s t : Store) (p q : Path) (outside : ¬ p <+: q) : splice s p t q = s q := by
  induction p generalizing s q with
  | nil => simp at outside
  | cons b p ih =>
    cases q with
    | nil => cases b <;> rfl
    | cons c q =>
      cases b <;> cases c <;> simp_all [splice,fork,child,List.cons_prefix_cons]

-- Exact integer rule used when a lazy parent's value is materialized.
def left (a l r : Nat) := a*l/(l+r)
def right (a l r : Nat) := if r=0 then 0 else a-left a l r

def quote : Store → Path → Nat → Nat
  | _, [], a => a
  | s, b::p, a =>
    let l := (s [false]).amount
    let r := (s [true]).amount
    quote (child s b) p (if b then right a l r else left a l r)

def install (old : Slot) (newValue epoch : Nat) : Slot :=
  if old.amount=0 ∨ old.amount=newValue then old else ⟨newValue,epoch⟩

theorem leftZero (a r : Nat) : left a 0 r = 0 := by simp [left]
theorem installValue (old : Slot) (v e : Nat) (h : old.amount=0 → v=0) :
    (install old v e).amount=v := by
  unfold install; split
  · rename_i cond; rcases cond with z | z
    · rw [z,h z]
    · exact z
  · rfl

theorem lBound (a l r : Nat) : left a l r ≤ a := by
  apply Nat.div_le_of_le_mul
  simpa [Nat.mul_comm] using Nat.mul_le_mul_right a (Nat.le_add_right l r)

theorem splitSum (a l r : Nat) (h : 0<a → 0<l+r) : left a l r + right a l r=a := by
  by_cases z : r=0
  · subst r
    by_cases y : l=0
    · have : a=0 := by omega
      simp [this,left,right]
    · simp [left,right,Nat.mul_div_cancel _ (Nat.pos_of_ne_zero y)]
  · simp [right,z,Nat.add_sub_of_le (lBound a l r)]

theorem materializedLeft (l r : Nat) : left (l+r) l r=l := by
  by_cases h:l+r=0
  · have : l=0 := by omega
    simp [this,left]
  · simp [left, Nat.mul_comm (l+r) l, Nat.mul_div_cancel _ (Nat.pos_of_ne_zero h)]

theorem materializedRight (l r : Nat) : right (l+r) l r=r := by
  unfold right; rw [materializedLeft]; split <;> omega

-- _push at one node changes only the roots of its two children.
def reroot (s : Store) (v : Slot) := write s [] v
def distribute (s : Store) (e : Nat) : Store :=
  let a := (top s).amount
  let l := s [false]
  let r := s [true]
  fork (top s)
    (reroot (child s false) (install l (left a l.amount r.amount) e))
    (reroot (child s true) (install r (right a l.amount r.amount) e))

theorem quoteReroot (s : Store) (p : Path) (a : Nat) (v : Slot) :
    quote (reroot s v) p a = quote s p a := by
  cases p with
  | nil => rfl
  | cons b p =>
    have ch : child (reroot s v) b = child s b := by funext q; simp [child,reroot,write]
    simp only [quote,ch]
    rfl

theorem quoteDistribute (s : Store) (e : Nat) (p : Path)
    (support : 0 < (top s).amount → 0 < (s [false]).amount + (s [true]).amount) :
    quote (distribute s e) p (top s).amount = quote s p (top s).amount := by
  let a := (top s).amount
  let l := (s [false]).amount
  let r := (s [true]).amount
  let x := left a l r
  let y := right a l r
  have hx : (install (s [false]) x e).amount=x := by apply installValue; intro h; simp [x,left,l,h]
  have hy : (install (s [true]) y e).amount=y := by apply installValue; intro h; simp [y,right,r,h]
  have sum : x+y=a := splitSum a l r support
  have lx : left a x y=x := by simpa only [sum] using materializedLeft x y
  have ry : right a x y=y := by simpa only [sum] using materializedRight x y
  cases p with
  | nil => rfl
  | cons b p =>
    cases b
    · change quote (reroot _ _) p (left a (install _ x e).amount (install _ y e).amount)=quote _ p x
      rw [hx,hy,lx,quoteReroot]
    · change quote (reroot _ _) p (right a (install _ x e).amount (install _ y e).amount)=quote _ p y
      rw [hx,hy,ry,quoteReroot]

-- Effective lookup through a completely prepared path. Each partially covered
-- ancestor has already materialized its two child balances before the write.
def prepared (s : Store) : Path → Prop
  | [] => True
  | b::p => (top s).amount=(s [false]).amount+(s [true]).amount ∧ prepared (child s b) p

def bump (loss : Bool) (a d : Nat) := if loss then a-d else a+d
def altered (s : Slot) (loss : Bool) (d e : Nat) : Slot := ⟨bump loss s.amount d,e⟩
def updatePath (s : Store) : Path → Bool → Nat → Nat → Store
  | [], sub, d, e => reroot s (altered (top s) sub d e)
  | b::p, sub, d, e =>
    let v := altered (top s) sub d e
    if b then fork v (child s false) (updatePath (child s true) p sub d e)
    else fork v (updatePath (child s false) p sub d e) (child s true)

theorem updateRoot (s : Store) (p : Path) (sub : Bool) (d e : Nat) :
   top (updatePath s p sub d e) = altered (top s) sub d e := by
  cases p with
  | nil => rfl
  | cons b p => cases b <;> rfl

def enoughOnPath (s : Store) (d : Nat) : Path → Prop
  | [] => d≤(top s).amount
  | b::p => d≤(top s).amount ∧ enoughOnPath (child s b) d p

theorem enoughHere {s d p} (h : enoughOnPath s d p) : d≤(top s).amount := by
  cases p with
  | nil => exact h
  | cons _ _ => exact h.1

theorem addPrepared (s : Store) (p : Path) (sub : Bool) (d e : Nat)
    (before : prepared s p) (funded : sub=true → enoughOnPath s d p) :
    prepared (updatePath s p sub d e) p := by
  induction p generalizing s with
  | nil => trivial
  | cons b p ih =>
    rcases before with ⟨equal,onPath⟩
    have below : sub=true → enoughOnPath (child s b) d p := fun h => (funded h).2
    have childOk := ih (child s b) onPath below
    cases b
    · constructor
      · change bump sub (top s).amount d=(top (updatePath (child s false) p sub d e)).amount+(s [true]).amount
        rw [updateRoot]; change bump sub _ _=bump sub (s [false]).amount d+_
        cases sub <;> simp [bump] <;> first | omega | have := enoughHere (below rfl); change d ≤ (s [false]).amount at this; omega
      · exact childOk
    · constructor
      · change bump sub (top s).amount d=(s [false]).amount+(top (updatePath (child s true) p sub d e)).amount
        rw [updateRoot]; change bump sub _ _=_+bump sub (s [true]).amount d
        cases sub <;> simp [bump] <;> first | omega | have := enoughHere (below rfl); change d ≤ (s [true]).amount at this; omega
      · exact childOk

-- Replaying the physical writes bottom-up, as _updateUp does, produces the same
-- byte fields (including update epochs) as the structural path update.
def flatUp (s : Store) : Path → Bool → Nat → Nat → Store
  | [], sub, d, e => write s [] (altered (s []) sub d e)
  | b::p, sub, d, e =>
    let c := flatUp (child s b) p sub d e
    let merged := splice s [b] c
    write merged [] (altered (merged []) sub d e)

theorem flatUpExact (s : Store) (p : Path) (sub : Bool) (d e : Nat) :
    flatUp s p sub d e = updatePath s p sub d e := by
  induction p generalizing s with
  | nil => rfl
  | cons b p ih =>
    funext q
    cases b <;> cases q with
    | nil => rfl
    | cons c q => cases c <;> simp [flatUp,updatePath,splice,write,fork,child,top,ih]

theorem preparedDescend (s : Store) (b : Bool) (q : Path)
    (h : (top s).amount=(s [false]).amount+(s [true]).amount) :
    quote s (b::q) (top s).amount=quote (child s b) q (top (child s b)).amount := by
  cases b <;> simp only [quote,Bool.false_eq_true, ↓reduceIte,h,materializedLeft,materializedRight] <;> rfl

theorem otherLeaf (s : Store) (p q : Path) (sub : Bool) (d e : Nat)
    (atDepth : p.length=q.length) (different : p≠q) (before : prepared s p)
    (funded : sub=true → enoughOnPath s d p) :
    quote (updatePath s p sub d e) q (top (updatePath s p sub d e)).amount=quote s q (top s).amount := by
  induction p generalizing s q with
  | nil => cases q <;> simp_all
  | cons b p ih =>
    cases q with
    | nil => simp at atDepth
    | cons c q =>
      have after_ := addPrepared s (b::p) sub d e before funded
      rw [preparedDescend _ _ _ after_.1, preparedDescend _ _ _ before.1]
      cases b <;> cases c
      · apply ih <;> simp_all [prepared,enoughOnPath]
      · rfl
      · rfl
      · apply ih <;> simp_all [prepared,enoughOnPath]

def supportedPath (s : Store) : Path → Prop
  | [] => True
  | b::p => (0<(top s).amount → 0<(s [false]).amount+(s [true]).amount) ∧ supportedPath (child s b) p

theorem supportedReroot (s : Store) (p : Path) (v : Slot) (h : supportedPath s p)
    (old : 0<v.amount → 0<(top s).amount) : supportedPath (reroot s v) p := by
  cases p with
  | nil => trivial
  | cons b p =>
    constructor
    · intro pos; apply h.1; exact old pos
    · exact h.2

theorem distributedSupport (s : Store) (b : Bool) (p : Path) (e : Nat)
    (h : supportedPath (child s b) p) : supportedPath (child (distribute s e) b) p := by
  cases b <;> apply supportedReroot _ _ _ h <;> intro hv <;>
    (simp only [install] at hv; split at hv <;> rename_i cond <;> simp_all [top,child] <;> omega)

theorem distributionReady (s : Store) (e : Nat)
    (h : 0<(top s).amount → 0<(s [false]).amount+(s [true]).amount) :
    (top (distribute s e)).amount=((distribute s e) [false]).amount+((distribute s e) [true]).amount := by
  let a := (top s).amount
  let l := (s [false]).amount
  let r := (s [true]).amount
  change a=(install (s [false]) (left a l r) e).amount+(install (s [true]) (right a l r) e).amount
  rw [installValue _ _ _ (by intro z; simp [l,left,z]),installValue _ _ _ (by intro z; simp [r,right,z])]
  exact (splitSum _ _ _ h).symm

def push (s : Store) : Path → Nat → Store
  | [], _ => s
  | b::p, e => let fresh := distribute s e
                if b then fork (top fresh) (child fresh false) (push (child fresh true) p e)
                else fork (top fresh) (push (child fresh false) p e) (child fresh true)

theorem pushRoot (s : Store) (p : Path) (e : Nat) : top (push s p e) = top s := by
  cases p with
  | nil => rfl
  | cons b p => cases b <;> rfl

theorem pushPrepares (s : Store) (p : Path) (e : Nat) (h : supportedPath s p) :
    prepared (push s p e) p := by
  induction p generalizing s with
  | nil => trivial
  | cons b p ih =>
    have eqn:=distributionReady s e h.1
    have c:=ih (child (distribute s e) b) (distributedSupport _ _ _ _ h.2)
    cases b
    · constructor
      · change _=(top (push (child (distribute s e) false) p e)).amount+_
        rw [pushRoot (child (distribute s e) false) p e]; exact eqn
      · exact c
    · constructor
      · change _=_+(top (push (child (distribute s e) true) p e)).amount
        rw [pushRoot (child (distribute s e) true) p e]; exact eqn
      · exact c

theorem pushNeutral (s : Store) (p q : Path) (e : Nat) (h : supportedPath s p) :
    quote (push s p e) q (top (push s p e)).amount=quote s q (top s).amount := by
  induction p generalizing s q with
  | nil => rfl
  | cons b p ih =>
    have h1:=pushPrepares s (b::p) e h
    have h2:=distributionReady s e h.1
    rw [← quoteDistribute s e q h.1]
    cases q with
    | nil => rw [pushRoot]; rfl
    | cons c q =>
      change quote _ (c::q) (top _).amount=quote (distribute s e) (c::q) (top (distribute s e)).amount
      rw [preparedDescend _ _ _ h1.1,preparedDescend _ _ _ h2]
      cases b <;> cases c
      · apply ih; exact distributedSupport _ _ _ _ h.2
      · rfl
      · rfl
      · apply ih; exact distributedSupport _ _ _ _ h.2

end HeapTree
#print axioms HeapTree.writeFork
#print axioms HeapTree.spliceOther
#print axioms HeapTree.quoteDistribute
#print axioms HeapTree.flatUpExact
#print axioms HeapTree.otherLeaf
#print axioms HeapTree.pushPrepares
#print axioms HeapTree.pushNeutral

namespace HeapTree

theorem distributeIdentity (s : Store) (e : Nat) (base : (top s).amount=(s [false]).amount+(s [true]).amount) :
    distribute s e=s := by
  unfold distribute
  simp only [base,materializedLeft,materializedRight]
  have same (old : Slot) : install old old.amount e=old := by simp [install]
  simp only [same]
  have reset (c : Store) : reroot c (top c)=c := by
    funext q; cases q with
    | nil => rfl
    | cons b q => rfl
  change fork (top s) (reroot (child s false) (top (child s false))) (reroot (child s true) (top (child s true)))=s
  rw [reset,reset,fork_eta]

theorem pushPreservesFrontier (s : Store) (p q : Path) (e : Nat) (front : prepared s q) :
    prepared (push s p e) q := by
  induction p generalizing s q with
  | nil => exact front
  | cons b p ih =>
    cases q with
    | nil => trivial
    | cons c q =>
      have unchanged:=distributeIdentity s e front.1
      cases b <;> cases c <;> constructor
      all_goals first
        | change (top s).amount=(top (push (child (distribute s e) false) p e)).amount+((distribute s e) [true]).amount
          rw [pushRoot,unchanged]; exact front.1
        | change (top s).amount=((distribute s e) [false]).amount+(top (push (child (distribute s e) true) p e)).amount
          rw [pushRoot,unchanged]; exact front.1
        | change prepared (push (child (distribute s e) _) p e) q
          rw [unchanged]; apply ih; exact front.2
        | change prepared (child (distribute s e) true) q
          rw [unchanged]; exact front.2
        | change prepared (child (distribute s e) false) q
          rw [unchanged]; exact front.2

theorem upPreservesFrontier (s : Store) (p q : Path) (sub : Bool) (d e : Nat)
    (sameHeight : p.length=q.length) (target : prepared s p) (front : prepared s q)
    (funds : sub=true → enoughOnPath s d p) :
    prepared (updatePath s p sub d e) q := by
  induction p generalizing s q with
  | nil => cases q <;> simp_all [prepared]
  | cons b p ih =>
    cases q with
    | nil => trivial
    | cons c q =>
      have ready:=addPrepared s (b::p) sub d e target funds
      constructor
      · exact ready.1
      · cases b <;> cases c
        · apply ih <;> simp_all [prepared,enoughOnPath]
        · exact front.2
        · exact front.2
        · apply ih <;> simp_all [prepared,enoughOnPath]

theorem pathFunded (s : Store) (p : Path) (d : Nat)
    (h : prepared s p) (cash : d≤quote s p (top s).amount) : enoughOnPath s d p := by
  induction p generalizing s with
  | nil => exact cash
  | cons b p ih =>
    rw [preparedDescend s b p h.1] at cash
    have below:=ih (child s b) h.2 cash
    have hd:=enoughHere below
    constructor
    · rw [h.1]; cases b <;> change d≤(s [_]).amount at hd <;> omega
    · exact below

end HeapTree
#print axioms HeapTree.pushPreservesFrontier
#print axioms HeapTree.upPreservesFrontier
#print axioms HeapTree.pathFunded
