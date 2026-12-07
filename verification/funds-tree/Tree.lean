import Std

namespace VaultTree

abbrev one : Nat := 10^12
abbrev cap : Nat := 2^108 - 1

def left (a l r : Nat) := a * l / (l+r)
def right (a l r : Nat) := if r = 0 then 0 else a - left a l r

theorem leftBound (a l r : Nat) : left a l r ≤ a := by
  apply Nat.div_le_of_le_mul
  simpa [Nat.mul_comm] using Nat.mul_le_mul_right a (Nat.le_add_right l r)

theorem splitExact (a l r : Nat) (h : a > 0 → l+r > 0) : left a l r + right a l r = a := by
  by_cases z : r = 0
  · subst r
    by_cases y : l = 0
    · subst l; have : a = 0 := by omega
      simp [this, left, right]
    · simp [left, right, Nat.mul_div_cancel _ (Nat.pos_of_ne_zero y)]
  · have := leftBound a l r
    simp [right,z]; omega

theorem scaledSplit (x y s : Nat) : (x*y*one/s)/one = x*y/s := by
  rw [Nat.div_div_eq_div_mul, Nat.mul_div_mul_right _ _ (by decide : 0 < one)]

theorem wordBound (a b : Nat) (ha : a ≤ cap) (hb : b ≤ cap) : a*b*one < 2^256 := by
  exact Nat.lt_of_le_of_lt (Nat.mul_le_mul_right one (Nat.mul_le_mul ha hb)) (by decide)

theorem maximalPercent (assets free p : Nat) (ha : assets > 0) :
    assets*p/one ≤ free ↔ p ≤ ((free+1)*one-1)/assets := by
  calc
    assets*p/one ≤ free ↔ assets*p/one < free+1 := by omega
    _ ↔ assets*p < (free+1)*one := Nat.div_lt_iff_lt_mul (by decide)
    _ ↔ p*assets ≤ (free+1)*one-1 := by
      rw [Nat.mul_comm p assets]
      have positive : (free+1)*one > 0 := Nat.mul_pos (by omega) (by decide)
      omega
    _ ↔ _ := (Nat.le_div_iff_mul_le ha).symm

-- Stored scalar at each node; a lazy ancestor overrides the value
-- propagated to a node, while the child weights choose the proportions.
inductive Tree where
  | leaf (amount : Nat)
  | fork (amount : Nat) (lo hi : Tree)
deriving Repr

def raw : Tree → Nat
  | .leaf v | .fork v _ _ => v

def supported : Tree → Prop
  | .leaf _ => True
  | .fork v l r => (0 < v → 0 < raw l + raw r) ∧ supported l ∧ supported r

def claims : Tree → Nat → Nat
  | .leaf _, a => a
  | .fork _ l r, a => claims l (left a (raw l) (raw r)) + claims r (right a (raw l) (raw r))

theorem rootEqualsLeaves (t : Tree) (h : supported t) (a : Nat) (admit : 0 < a → 0 < raw t) :
    claims t a = a := by
  induction t generalizing a with
  | leaf => rfl
  | fork v l r il ir =>
    obtain ⟨hv,hl,hr⟩ := h
    have sl : 0 < left a (raw l) (raw r) → 0 < raw l := by
      intro hn; by_cases z : raw l = 0
      · simp [left,z] at hn
      · omega
    have sr : 0 < right a (raw l) (raw r) → 0 < raw r := by
      intro hn; by_cases z : raw r = 0
      · simp [right,z] at hn
      · omega
    change claims l _ + claims r _ = a
    rw [il hl _ sl, ir hr _ sr]
    exact splitExact _ _ _ (fun ha => hv (admit ha))

inductive Boundary where
  | all | low (tail : Boundary) | high (tail : Boundary)
deriving Repr

def prefixAmount : Tree → Boundary → Nat → Nat
  | .fork _ l r, .low tail, a => prefixAmount l tail (left a (raw l) (raw r))
  | .fork _ l r, .high tail, a =>
    left a (raw l) (raw r) + prefixAmount r tail (right a (raw l) (raw r))
  | _, _, a => a

def covers : Tree → Boundary → Nat → Nat → Nat → Bool
  | .fork _ l r, .low tail, a, acc, k =>
    if acc ≥ k then true else if acc+a < k then false else covers l tail (left a (raw l) (raw r)) acc k
  | .fork _ l r, .high tail, a, acc, k =>
    if acc ≥ k then true else if acc+a < k then false else
      covers r tail (right a (raw l) (raw r)) (acc + left a (raw l) (raw r)) k
  | _, _, a, acc, k => decide (acc+a ≥ k)

theorem prefixBound (t : Tree) (b : Boundary) (a : Nat) : prefixAmount t b a ≤ a := by
  induction t generalizing a b with
  | leaf => cases b <;> exact Nat.le_refl _
  | fork v l r il ir =>
    cases b with
    | all => exact Nat.le_refl _
    | low tail => exact Nat.le_trans (il tail _) (leftBound _ _ _)
    | high tail =>
      have h := ir tail (right a (raw l) (raw r))
      have g := leftBound a (raw l) (raw r)
      simp only [prefixAmount]
      have ub : right a (raw l) (raw r) ≤ a - left a (raw l) (raw r) := by
        unfold right; split <;> omega
      omega

theorem earlyCutExact (t : Tree) (b : Boundary) (a acc k : Nat) :
    covers t b a acc k = decide (acc + prefixAmount t b a ≥ k) := by
  induction t generalizing a b acc with
  | leaf => cases b <;> rfl
  | fork v l r il ir =>
    have h := prefixBound (.fork v l r) b a
    by_cases yes : acc ≥ k
    · have fin : acc + prefixAmount (.fork v l r) b a ≥ k := by omega
      rw [decide_eq_true fin]
      cases b <;> simp [covers,yes,show acc+a ≥ k by omega]
    · by_cases no : acc+a < k
      · have fin : ¬(acc + prefixAmount (.fork v l r) b a ≥ k) := by omega
        rw [decide_eq_false fin]
        cases b <;> simp [covers,yes,no,show ¬(acc+a ≥ k) by omega]
      · cases b <;> simp [covers,prefixAmount,yes,no,il,ir,Nat.add_assoc]

def domain (p total k : Nat) := if p ≥ k then p else total

theorem h1Capacity (p total k loss : Nat) (lock : k ≤ total) (cost : loss ≤ k) :
    loss ≤ domain p total k := by unfold domain; split <;> omega

theorem zeroLockNoLoss (stake cost : Nat) (h : cost ≤ stake + 0) : cost - stake = 0 := by omega


-- At a boundary crossing, the vendor divides a loss between the fully
-- included left sibling and the included part of the right child.
theorem lossSharesFit (a l r : Nat) (h : a ≤ l+r) :
    left a l r ≤ l ∧ a - left a l r ≤ r := by
  constructor
  · exact Nat.div_le_of_le_mul (Nat.mul_le_mul_right l h)
  · by_cases z : l+r=0
    · omega
    · by_cases small : a ≤ r
      · omega
      · have d : a-r ≤ l := by omega
        have mul := Nat.mul_le_mul_right r d
        have eq : a = (a-r)+r := by omega
        have lo : (a-r)*(l+r) ≤ a*l := by
          conv => rhs; rw [eq,Nat.add_mul]
          rw [Nat.mul_add,Nat.mul_comm r l]
          omega
        have enough := (Nat.le_div_iff_mul_le (Nat.pos_of_ne_zero z)).2 lo
        unfold left; omega

-- A normalized path to a cutoff. A low step omits the right sibling.
-- A high step includes the full left sibling and descends into the right.
inductive Spine where
  | full (weight : Nat)
  | low (sub : Spine) (omitted : Nat)
  | high (includedLeft : Nat) (sub : Spine)
deriving Repr

def normalize : Tree → Boundary → Nat → Spine
  | .fork _ l r, .low d, a => .low (normalize l d (left a (raw l) (raw r))) (right a (raw l) (raw r))
  | .fork _ l r, .high d, a => .high (left a (raw l) (raw r)) (normalize r d (right a (raw l) (raw r)))
  | _, _, a => .full a

def used : Spine → Nat
  | .full n => n
  | .low s _ => used s
  | .high n s => n + used s

def omitted : Spine → Nat
  | .full _ => 0
  | .low s r => omitted s + r
  | .high _ s => omitted s

theorem normalizedPrefix (t : Tree) (d : Boundary) (a : Nat) :
    used (normalize t d a) = prefixAmount t d a := by
  induction t generalizing d a with
  | leaf => cases d <;> rfl
  | fork v l r il ir => cases d <;> simp [used,normalize,prefixAmount,il,ir]

-- The suffix query in a right-crossing vendor call comprises exactly
-- the disjoint omitted siblings on this normalized path.
theorem normalizedTotal (t : Tree) (d : Boundary) (a : Nat) (h : supported t)
    (valid : a > 0 → raw t > 0) :
    used (normalize t d a) + omitted (normalize t d a) = a := by
  induction t generalizing a d with
  | leaf => cases d <;> simp [normalize,used,omitted]
  | fork v l r il ir =>
    obtain ⟨hv,hl,hr⟩ := h
    have eq := splitExact a (raw l) (raw r) (fun ha => hv (valid ha))
    have vl : 0 < left a (raw l) (raw r) → 0 < raw l := by
      intro hp; by_cases z : raw l = 0
      · simp [left,z] at hp
      · omega
    have vr : 0 < right a (raw l) (raw r) → 0 < raw r := by
      intro hp; by_cases z : raw r = 0
      · simp [right,z] at hp
      · omega
    cases d with
    | all => simp [normalize,used,omitted]
    | low tail =>
      have := il tail _ hl vl
      simp only [normalize,used,omitted]; omega
    | high tail =>
      have := ir tail _ hr vr
      simp only [normalize,used,omitted]; omega

-- Faithful boolean branches of the vendor preview after a boundary push.
-- At a high step the left call covers its whole subtree and terminates immediately.
def fallback (loss : Bool) : Spine → Nat → Bool
  | .full w, a => if loss then decide (w < a) else decide (w = 0)
  | .low s r, a =>
    let child := used s + omitted s
    if (if loss then child+r < a else child+r = 0) then true
    else if child = 0 then true else fallback loss s a
  | .high l s, a =>
    let child := used s + omitted s
    let r := child - omitted s
    let p := left a l r
    let q := a-p
    if (if loss then l+child < a else l+child = 0) then true
    else if l+r=0 then true
    else if loss then
      if l < p ∧ r < q then true
      else if p > 0 ∧ l ≥ p then decide (l < p)
      else if r ≥ q then fallback true s q else false
    else decide (l = 0) && fallback false s q

theorem positiveNoFallback (s : Spine) (a : Nat) (pos : 0 < used s) :
    fallback false s a = false := by
  induction s generalizing a with
  | full => simp [fallback,used] at *; omega
  | low s r ih =>
    change 0 < used s at pos
    simp [fallback,ih _ pos,show used s + omitted s ≠ 0 by omega,
          show used s + omitted s + r ≠ 0 by omega]
  | high l s ih =>
    change 0 < l + used s at pos
    by_cases z : l = 0
    · subst l; have h : 0 < used s := by omega
      simp [fallback,ih _ h,show used s ≠ 0 by omega,show used s+omitted s ≠ 0 by omega]
    · simp [fallback,z,show l+used s ≠ 0 by omega,show l+(used s+omitted s) ≠ 0 by omega]

theorem lossNoFallback (s : Spine) (a : Nat) (pos : 0 < a) (admit : a ≤ used s) :
    fallback true s a = false := by
  induction s generalizing a with
  | full => simp_all [fallback,used]
  | low s r ih =>
    change a ≤ used s at admit
    simp [fallback,ih _ pos admit,show ¬(used s+omitted s+r < a) by omega,
          show used s+omitted s ≠ 0 by omega]
  | high l s ih =>
    change a ≤ l+used s at admit
    obtain ⟨hl,hr⟩ := lossSharesFit a l (used s) admit
    simp only [fallback, Bool.true_eq, ↓reduceIte, Nat.add_sub_cancel]
    by_cases p : 0 < left a l (used s)
    · simp [p,show ¬(l+(used s+omitted s)<a) by omega,show l+used s ≠ 0 by omega,
            show ¬(l<left a l (used s)) by omega,hl]
    · have q : a-left a l (used s)>0 := by omega
      simp [p,ih _ q hr,show ¬(l+(used s+omitted s)<a) by omega,show l+used s ≠ 0 by omega,
            show ¬(l<left a l (used s)) by omega,hr]


def setRoot : Tree → Nat → Tree
  | .leaf _, a => .leaf a
  | .fork _ l r, a => .fork a l r

theorem rawSet (t : Tree) (a : Nat) : raw (setRoot t a) = a := by cases t <;> rfl

theorem setSupported (t : Tree) (a : Nat) (h : supported t) (valid : a > 0 → raw t > 0) :
    supported (setRoot t a) := by
  cases t with
  | leaf => trivial
  | fork v l r =>
    obtain ⟨hv,hl,hr⟩ := h
    exact ⟨fun ha => hv (valid ha), hl, hr⟩

-- A path to one fresh or existing leaf. Every recursive update visits exactly
-- one child, even when the opposite child's stored weight is stale.
def push : Tree → List Bool → Tree
  | t, [] => t
  | .leaf a, _::_ => .leaf a
  | .fork a l r, b::bs =>
    let x := setRoot l (left a (raw l) (raw r))
    let y := setRoot r (right a (raw l) (raw r))
    if b then .fork a x (push y bs) else .fork a (push x bs) y
termination_by _ bs => bs.length

theorem rawPush (t : Tree) (bits : List Bool) : raw (push t bits) = raw t := by
  cases bits with
  | nil => simp [push]
  | cons b bs => cases b <;> cases t <;> simp [push,raw]

theorem pushSupported (t : Tree) (bits : List Bool) (h : supported t) : supported (push t bits) := by
  induction bits generalizing t with
  | nil => simpa [push] using h
  | cons b bs ih =>
    cases t with
    | leaf => simp [push,supported]
    | fork a l r =>
      obtain ⟨hv,hl,hr⟩ := h
      have sl : 0 < left a (raw l) (raw r) → 0 < raw l := by
        intro hp; by_cases z : raw l = 0
        · simp [left,z] at hp
        · omega
      have sr : 0 < right a (raw l) (raw r) → 0 < raw r := by
        intro hp; by_cases z : raw r = 0
        · simp [right,z] at hp
        · omega
      have eq := splitExact a (raw l) (raw r) hv
      have newL := setSupported l _ hl sl
      have newR := setSupported r _ hr sr
      cases b <;> simp only [push, Bool.false_eq_true, ↓reduceIte,supported,rawPush,rawSet]
      · exact ⟨by omega, ih _ newL, newR⟩
      · exact ⟨by omega, newL, ih _ newR⟩

-- The half-open interval starting at offset holds exactly the leaves below a node.
-- Zero amounts of non-root, entirely unused nodes can be tracked independently of lazy parents.
def suffixZero : Tree → Nat → Nat → Nat → Prop
  | .leaf v, _, start, next => next ≤ start → v = 0
  | .fork v l r, depth, start, next =>
    (next ≤ start → v=0) ∧ suffixZero l (depth-1) start next ∧
    suffixZero r (depth-1) (start+2^(depth-1)) next

theorem setSuffix (t : Tree) (a d start next : Nat) (h : suffixZero t d start next)
    (valid : raw t = 0 → a = 0) : suffixZero (setRoot t a) d start next := by
  cases t with
  | leaf v => exact fun hn => valid (h hn)
  | fork v l r => exact ⟨fun hn => valid (h.1 hn),h.2⟩

theorem pushSuffix (t : Tree) (bits : List Bool) (d start next : Nat)
    (h : suffixZero t d start next) : suffixZero (push t bits) d start next := by
  induction bits generalizing t d start with
  | nil => simpa [push] using h
  | cons b bs ih =>
    cases t with
    | leaf => simpa [push] using h
    | fork a l r =>
      have hl := setSuffix l (left a (raw l) (raw r)) _ _ _ h.2.1 (by intro z; simp [left,z])
      have hr := setSuffix r (right a (raw l) (raw r)) _ _ _ h.2.2 (by intro z; simp [right,z])
      cases b <;> simp only [push,Bool.false_eq_true,↓reduceIte,suffixZero]
      · exact ⟨h.1,ih _ _ _ hl,hr⟩
      · exact ⟨h.1,hl,ih _ _ _ hr⟩


-- Amounts at the maximal fully covered subtrees are updated lazily.
-- Their descendants retain their relative weights until a later push.
def change (loss : Bool) (old delta : Nat) := if loss then old-delta else old+delta

def allocate (loss : Bool) : Spine → Nat → Spine
  | .full n, a => .full (if n=0 then 0 else change loss n a)
  | .low s r, a => .low (allocate loss s a) r
  | .high l s, a =>
    let x := left a l (used s)
    .high (if l=0 then 0 else change loss l x) (allocate loss s (a-x))

theorem omittedUnchanged (loss : Bool) (s : Spine) (a : Nat) :
    omitted (allocate loss s a) = omitted s := by
  induction s generalizing a with
  | full => rfl
  | low s r ih => simp only [allocate,omitted,ih]
  | high n s ih => simp only [allocate,omitted,ih]

theorem lazyCredit (s : Spine) (a : Nat) (funded : a > 0 → used s > 0) :
    used (allocate false s a) = used s + a := by
  induction s generalizing a with
  | full n =>
    change (if n=0 then 0 else change false n a) = n+a
    change (a>0 → n>0) at funded
    split <;> simp_all [change] <;> omega
  | low s r ih => exact ih _ funded
  | high l s ih =>
    change (a>0 → l+used s>0) at funded
    have sl : l=0 → left a l (used s)=0 := by intro z; simp [left,z]
    have sr : a-left a l (used s)>0 → used s>0 := by
      intro hp
      have sum := splitExact a l (used s) funded
      by_cases z : used s = 0
      · have zr : right a l (used s) = 0 := by simp [right,z]
        rw [zr,Nat.add_zero] at sum; omega
      · omega
    simp only [allocate,used,ih _ sr,change,Bool.false_eq_true,↓reduceIte]
    have ub := leftBound a l (used s)
    split <;> omega

theorem lazyDebit (s : Spine) (a : Nat) (limit : a ≤ used s) :
    used (allocate true s a) + a = used s := by
  induction s generalizing a with
  | full n =>
    change (if n=0 then 0 else change true n a) + a = n
    change a≤n at limit
    split <;> simp_all [change] <;> omega
  | low s r ih => exact ih _ limit
  | high l s ih =>
    change a ≤ l+used s at limit
    obtain ⟨hl,hr⟩ := lossSharesFit a l (used s) limit
    have eq := ih _ hr
    have ub := leftBound a l (used s)
    simp only [allocate,used,change,Bool.true_eq,↓reduceIte]
    split <;> omega

-- At the selected boundary, a whole-pool choice is represented by .all or
-- a normalized last-used cutoff with zero omitted weight. Profit on an empty
-- root is diverted to protocol capital before this nonempty theorem is used.
theorem positiveLockAllocation (s : Spine) (k a : Nat) (positive : k>0) (coverage : k≤used s) :
    (fallback false s a = false ∧ used (allocate false s a) = used s+a) ∧
    (0 < a → a ≤ k → fallback true s a = false ∧ used (allocate true s a)+a = used s) := by
  have funded : 0 < used s := by omega
  exact ⟨⟨positiveNoFallback _ _ funded,lazyCredit _ _ (fun _ => funded)⟩,
         fun pos bound => ⟨lossNoFallback _ _ pos (by omega), lazyDebit _ _ (by omega)⟩⟩


-- A normalized boundary can retain entire lazy subtrees at its frontier.
-- Parent sums are coherent on the boundary, descendants of a whole subtree
-- can still be stale. The Solidity aggregate write is checked separately by
-- lazyCredit/lazyDebit rather than assuming a positive internal node survives.
inductive Cut where
  | whole (t : Tree)
  | low (sub : Cut) (off : Tree)
  | high (wholeLeft : Tree) (sub : Cut)

def join (l r : Tree) := Tree.fork (raw l + raw r) l r

def plug : Cut → Tree
  | .whole t => t
  | .low c r => join (plug c) r
  | .high l c => join l (plug c)

def weights : Cut → Spine
  | .whole t => .full (raw t)
  | .low c r => .low (weights c) (raw r)
  | .high l c => .high (raw l) (weights c)

theorem frontierTotal (c : Cut) : raw (plug c) = used (weights c) + omitted (weights c) := by
  induction c with
  | whole => simp [plug,weights,used,omitted]
  | low c r ih =>
    change raw (plug c)+raw r = used (weights c)+(omitted (weights c)+raw r)
    omega
  | high l c ih =>
    change raw l+raw (plug c) = raw l+used (weights c)+omitted (weights c)
    omega

def changeWhole (loss : Bool) (t : Tree) (a : Nat) :=
  setRoot t (if raw t=0 then 0 else change loss (raw t) a)

def writeCut (loss : Bool) : Cut → Nat → Cut
  | .whole t, a => .whole (changeWhole loss t a)
  | .low sub r, a => .low (writeCut loss sub a) r
  | .high l sub, a =>
    let x := left a (raw l) (used (weights sub))
    .high (changeWhole loss l x) (writeCut loss sub (a-x))

theorem writeWeights (c : Cut) (loss : Bool) (a : Nat) :
    weights (writeCut loss c a) = allocate loss (weights c) a := by
  induction c generalizing a with
  | whole => simp [writeCut,weights,allocate,changeWhole,rawSet]
  | low c r ih => simp [writeCut,weights,allocate,ih]
  | high l c ih => simp [writeCut,weights,allocate,ih,changeWhole,rawSet]

theorem changeWholeSupported (t : Tree) (loss : Bool) (a : Nat) (h : supported t) :
    supported (changeWhole loss t a) := by
  apply setSupported _ _ h
  intro hp; by_cases z : raw t=0
  · simp [z] at hp
  · omega

theorem cutSupported (c : Cut) (loss : Bool) (a : Nat) (h : supported (plug c)) :
    supported (plug (writeCut loss c a)) := by
  induction c generalizing a with
  | whole t => exact changeWholeSupported _ _ _ h
  | low c r ih => exact ⟨fun hp => hp,ih _ h.2.1,h.2.2⟩
  | high l c ih => exact ⟨fun hp => hp,changeWholeSupported _ _ _ h.2.1,ih _ h.2.2⟩

theorem cutRootGain (c : Cut) (a : Nat) (h : a>0 → used (weights c)>0) :
    raw (plug (writeCut false c a)) = raw (plug c)+a := by
  rw [frontierTotal,frontierTotal,writeWeights,lazyCredit _ _ h,omittedUnchanged]; omega

theorem cutRootLoss (c : Cut) (a : Nat) (h : a≤used (weights c)) :
    raw (plug (writeCut true c a))+a = raw (plug c) := by
  rw [frontierTotal,frontierTotal,writeWeights,omittedUnchanged]
  have := lazyDebit _ _ h; omega

-- Deposit updates add along the used leaf's path even through zero nodes.
-- Use a structurally valid path extending exactly to a leaf.
inductive Branch : Tree → Type where
  | leaf (n : Nat) : Branch (.leaf n)
  | low {n l r} : Branch l → Branch (.fork n l r)
  | high {n l r} : Branch r → Branch (.fork n l r)

def insertPath {t : Tree} (b : Branch t) (a : Nat) : Tree :=
  match b with
  | .leaf n => .leaf (n+a)
  | .low (n:=n) (r:=r) sub => .fork (n+a) (insertPath sub a) r
  | .high (n:=n) (l:=l) sub => .fork (n+a) l (insertPath sub a)

theorem insertRoot {t : Tree} (b : Branch t) (a : Nat) :
    raw (insertPath b a) = raw t+a := by cases b <;> rfl

theorem insertSupported {t : Tree} (b : Branch t) (a : Nat) (h : supported t) :
    supported (insertPath b a) := by
  induction b with
  | leaf => trivial
  | low sub ih =>
    refine ⟨?_,ih h.2.1,h.2.2⟩
    rw [insertRoot]; have := h.1; omega
  | high sub ih =>
    refine ⟨?_,h.2.1,ih h.2.2⟩
    rw [insertRoot]; have := h.1; omega

-- A synchronized withdrawal path materializes both child weights at every
-- visited internal node. Reconstructing parents from them is equivalent to
-- subtracting the same admissible amount from every ancestor.
inductive WithdrawalPath where
  | leaf (balance : Nat)
  | low (path : WithdrawalPath) (off : Tree)
  | high (off : Tree) (path : WithdrawalPath)

def onPath : WithdrawalPath → Tree
  | .leaf n => .leaf n
  | .low p r => join (onPath p) r
  | .high l p => join l (onPath p)

def targetBalance : WithdrawalPath → Nat
  | .leaf n => n
  | .low p _ | .high _ p => targetBalance p

def debitPath : WithdrawalPath → Nat → WithdrawalPath
  | .leaf n, a => .leaf (n-a)
  | .low p r, a => .low (debitPath p a) r
  | .high l p, a => .high l (debitPath p a)

theorem debitRoot (p : WithdrawalPath) (a : Nat) (h : a ≤ targetBalance p) :
    raw (onPath (debitPath p a)) + a = raw (onPath p) := by
  induction p with
  | leaf n => change a≤n at h; change n-a+a=n; omega
  | low p r ih =>
    have := ih h
    change raw (onPath (debitPath p a))+raw r+a = raw (onPath p)+raw r
    omega
  | high l p ih =>
    have := ih h
    change raw l+raw (onPath (debitPath p a))+a = raw l+raw (onPath p)
    omega

theorem debitSupported (p : WithdrawalPath) (a : Nat) (h : supported (onPath p)) :
    supported (onPath (debitPath p a)) := by
  induction p with
  | leaf => trivial
  | low p r ih => exact ⟨fun hp => hp,ih h.2.1,h.2.2⟩
  | high l p ih => exact ⟨fun hp => hp,h.2.1,ih h.2.2⟩

-- A full-shape empty tree; specializing d = 40 requires no materialized 2^40 leaves.
def emptyTree : Nat → Tree
  | 0 => .leaf 0
  | d+1 => .fork 0 (emptyTree d) (emptyTree d)

theorem emptySupported (d : Nat) : supported (emptyTree d) := by
  induction d with
  | zero => trivial
  | succ d ih => exact ⟨by omega,ih,ih⟩

inductive TreeStep : Tree → Tree → Prop where
  | insert (b : Branch t) (a : Nat) : TreeStep t (insertPath b a)
  | sync (t : Tree) (bits : List Bool) : TreeStep t (push t bits)
  | withdraw (p : WithdrawalPath) (a : Nat) (admissible : a≤targetBalance p) :
      TreeStep (onPath p) (onPath (debitPath p a))
  | allocate (c : Cut) (a : Nat) (loss : Bool) : TreeStep (plug c) (plug (writeCut loss c a))
  | unchanged (t : Tree) : TreeStep t t

inductive TreeHistory (depth : Nat) : Tree → Prop where
  | empty : TreeHistory depth (emptyTree depth)
  | next : TreeHistory depth t → TreeStep t u → TreeHistory depth u

theorem ownershipHistory (t : Tree) (reachable : TreeHistory 40 t) : claims t (raw t) = raw t := by
  apply rootEqualsLeaves _ _ _ (fun hp => hp)
  induction reachable with
  | empty => exact emptySupported _
  | next _ step ih =>
    cases step with
    | insert => exact insertSupported _ _ ih
    | sync => exact pushSupported _ _ ih
    | withdraw => exact debitSupported _ _ ih
    | allocate => exact cutSupported _ _ _ ih
    | unchanged => exact ih


theorem inactiveRoot (t : Tree) (d start next : Nat) (h : suffixZero t d start next) :
    next ≤ start → raw t = 0 := by cases t with
  | leaf => exact h
  | fork => exact h.1

theorem suffixMonotone (t : Tree) (d start x y : Nat) (xy : x≤y) (h : suffixZero t d start x) :
    suffixZero t d start y := by
  induction t generalizing d start with
  | leaf => exact fun n => h (by omega)
  | fork v l r il ir => exact ⟨fun n => h.1 (by omega),il _ _ h.2.1,ir _ _ h.2.2⟩

theorem joinSuffix (l r : Tree) (d start next : Nat)
    (hl : suffixZero l (d-1) start next)
    (hr : suffixZero r (d-1) (start+2^(d-1)) next) : suffixZero (join l r) d start next := by
  refine ⟨?_,hl,hr⟩
  intro n
  have zl := inactiveRoot _ _ _ _ hl n
  have zr := inactiveRoot _ _ _ _ hr (Nat.le_trans n (Nat.le_add_right _ _))
  simp [zl,zr]

theorem cutSuffix (c : Cut) (loss : Bool) (a d start next : Nat) (h : suffixZero (plug c) d start next) :
    suffixZero (plug (writeCut loss c a)) d start next := by
  induction c generalizing a d start with
  | whole t => exact setSuffix _ _ _ _ _ h (by intro z; simp [z])
  | low c r ih => exact joinSuffix _ _ _ _ _ (ih _ _ _ h.2.1) h.2.2
  | high l c ih =>
    exact joinSuffix _ _ _ _ _ (setSuffix _ _ _ _ _ h.2.1 (by intro z; simp [z])) (ih _ _ _ h.2.2)

theorem debitSuffix (p : WithdrawalPath) (a d start next : Nat) (h : suffixZero (onPath p) d start next) :
    suffixZero (onPath (debitPath p a)) d start next := by
  induction p generalizing d start with
  | leaf n =>
    change (next≤start → n-a=0)
    intro hn; have z : n=0 := h hn; omega
  | low p r ih => exact joinSuffix _ _ _ _ _ (ih _ _ h.2.1) h.2.2
  | high l p ih => exact joinSuffix _ _ _ _ _ h.2.1 (ih _ _ h.2.2)

def index {t : Tree} : Branch t → Nat → Nat → Nat
  | .leaf _, _, start => start
  | .low b, d, start => index b (d-1) start
  | .high b, d, start => index b (d-1) (start+2^(d-1))

theorem indexLower {t : Tree} (b : Branch t) (d start : Nat) : start ≤ index b d start := by
  induction b generalizing d start with
  | leaf => exact Nat.le_refl _
  | low b ih => exact ih _ _
  | high b ih => exact Nat.le_trans (Nat.le_add_right _ _) (ih _ _)

theorem freshSuffix {t : Tree} (b : Branch t) (a d start next : Nat)
    (fresh : index b d start = next) (h : suffixZero t d start next) :
    suffixZero (insertPath b a) d start (next+1) := by
  have downstream := indexLower b d start
  induction b generalizing d start with
  | leaf => exact fun hn => False.elim (by omega)
  | low b ih =>
    exact ⟨fun hn => False.elim (by omega), ih _ _ fresh h.2.1 (indexLower _ _ _),
      suffixMonotone _ _ _ _ _ (by omega) h.2.2⟩
  | high b ih =>
    exact ⟨fun hn => False.elim (by omega), suffixMonotone _ _ _ _ _ (by omega) h.2.1,
      ih _ _ fresh h.2.2 (indexLower _ _ _)⟩

theorem emptySuffix (height d start next : Nat) : suffixZero (emptyTree height) d start next := by
  induction height generalizing d start with
  | zero => exact fun _ => rfl
  | succ height ih => exact ⟨fun _ => rfl,ih _ _,ih _ _⟩

inductive IndexedHistory : Nat → Tree → Prop where
  | initial : IndexedHistory 0 (emptyTree 40)
  | append (old : IndexedHistory n t) (b : Branch t) (a : Nat)
      (fresh : index b 40 0 = n) (room : n < 2^40) : IndexedHistory (n+1) (insertPath b a)
  | sync (old : IndexedHistory n t) (bits : List Bool) : IndexedHistory n (push t bits)
  | withdraw (p : WithdrawalPath) (old : IndexedHistory n (onPath p))
      (a : Nat) (limit : a≤targetBalance p) : IndexedHistory n (onPath (debitPath p a))
  | pnl (c : Cut) (old : IndexedHistory n (plug c)) (a : Nat) (loss : Bool) :
      IndexedHistory n (plug (writeCut loss c a))

theorem unusedSuffixHistory {n t} (h : IndexedHistory n t) : suffixZero t 40 0 n := by
  induction h with
  | initial => exact emptySuffix _ _ _ _
  | append _ b a fresh _ ih => exact freshSuffix b a _ _ _ fresh ih
  | sync _ bits ih => exact pushSuffix _ bits _ _ _ ih
  | withdraw p _ a _ ih => exact debitSuffix p a _ _ _ ih
  | pnl c _ a loss ih => exact cutSuffix c loss a _ _ _ ih


def targetBits : Boundary → Nat → List Bool
  | .all, d => List.replicate d true
  | .low b, d => false::targetBits b (d-1)
  | .high b, d => true::targetBits b (d-1)

def actualCut : Tree → Boundary → Nat → Nat → Cut
  | .fork _ l r, .low b, a, d =>
    .low (actualCut l b (left a (raw l) (raw r)) (d-1)) (setRoot r (right a (raw l) (raw r)))
  | .fork _ l r, .high b, a, d =>
    .high (setRoot l (left a (raw l) (raw r))) (actualCut r b (right a (raw l) (raw r)) (d-1))
  | t, b, a, d => .whole (push (setRoot t a) (targetBits b d))

theorem actualWeights (t : Tree) (b : Boundary) (a d : Nat) :
    weights (actualCut t b a d) = normalize t b a := by
  induction t generalizing b a d with
  | leaf v => cases b <;> simp [actualCut,weights,normalize,rawPush,rawSet]
  | fork v l r il ir => cases b <;> simp [actualCut,weights,normalize,rawPush,rawSet,il,ir]

theorem realBoundary (t : Tree) (b : Boundary) (a d : Nat) (h : supported t) (live : a>0 → raw t>0) :
    plug (actualCut t b a d) = push (setRoot t a) (targetBits b d) := by
  induction t generalizing b a d with
  | leaf v => cases b <;> rfl
  | fork v l r il ir =>
    obtain ⟨hv,hl,hr⟩ := h
    have eq := splitExact a (raw l) (raw r) (fun hp => hv (live hp))
    have vl : 0 < left a (raw l) (raw r) → 0 < raw l := by
      intro hp; by_cases z : raw l=0
      · simp [left,z] at hp
      · omega
    have vr : 0 < right a (raw l) (raw r) → 0 < raw r := by
      intro hp; by_cases z : raw r=0
      · simp [right,z] at hp
      · omega
    cases b with
    | all => rfl
    | low tail =>
      simp only [actualCut,plug,targetBits,setRoot,push,Bool.false_eq_true,↓reduceIte,join]
      simp only [il _ _ _ hl vl,rawPush,rawSet]
      congr 1
      change left a (raw l) (raw r) + raw (setRoot r (right a (raw l) (raw r))) = a
      rwa [rawSet]
    | high tail =>
      simp only [actualCut,plug,targetBits,setRoot,push,Bool.true_eq,↓reduceIte,join]
      simp only [ir _ _ _ hr vr,rawPush,rawSet]
      congr 1
      change raw (setRoot l (left a (raw l) (raw r))) + right a (raw l) (raw r) = a
      rwa [rawSet]

theorem prefixSelectsFundedCut (t : Tree) (b : Boundary) (a k d : Nat) :
    covers t b a 0 k = true ↔ k ≤ used (weights (actualCut t b a d)) := by
  rw [earlyCutExact,actualWeights,normalizedPrefix]
  simp

end VaultTree

#print axioms VaultTree.rootEqualsLeaves
#print axioms VaultTree.earlyCutExact
#print axioms VaultTree.scaledSplit
#print axioms VaultTree.maximalPercent
#print axioms VaultTree.wordBound
#print axioms VaultTree.h1Capacity
#print axioms VaultTree.zeroLockNoLoss
#print axioms VaultTree.lossSharesFit
#print axioms VaultTree.normalizedPrefix
#print axioms VaultTree.normalizedTotal
#print axioms VaultTree.positiveNoFallback
#print axioms VaultTree.lossNoFallback
#print axioms VaultTree.pushSupported
#print axioms VaultTree.pushSuffix
#print axioms VaultTree.omittedUnchanged
#print axioms VaultTree.positiveLockAllocation
#print axioms VaultTree.cutRootGain
#print axioms VaultTree.cutRootLoss
#print axioms VaultTree.debitRoot
#print axioms VaultTree.ownershipHistory
#print axioms VaultTree.unusedSuffixHistory
#print axioms VaultTree.realBoundary
#print axioms VaultTree.prefixSelectsFundedCut
