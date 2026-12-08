import PrefixAllocation

namespace RawPrefix
open PrefixAllocation

-- An observer may inspect ANY node (not just the touched leaves). This version
-- projects out updateId; it affects leaf initialization and checked exhaustion,
-- but is not an input to proportional allocation.
inductive Tree where
  | leaf (balance : Nat)
  | node (balance : Nat) (l r : Tree)
deriving DecidableEq, Repr

def root : Tree → Nat | .leaf a | .node a _ _ => a
def setRoot : Tree → Nat → Tree | .leaf _, a => .leaf a | .node _ l r, a => .node a l r
inductive EndAt | whole | left (tail : EndAt) | right (tail : EndAt) deriving Repr

-- This is exactly the sum of the maximal whole nodes above the suffix.
def suffix : Tree → EndAt → Nat
  | .node _ l r, .left p => suffix l p + root r
  | .node _ _ r, .right p => suffix r p
  | _, _ => 0

def included : Tree → EndAt → Nat
  | .node _ l _, .left p => included l p
  | .node _ l r, .right p => root l + included r p
  | t, _ => root t

def prepared : Tree → EndAt → Prop
  | .node a l r, .left p => a=root l+root r ∧ prepared l p
  | .node a l r, .right p => a=root l+root r ∧ prepared r p
  | _, _ => True

theorem partition (t : Tree) (p : EndAt) (h : prepared t p) :
    included t p + suffix t p=root t := by
  induction p generalizing t with
  | whole => cases t <;> rfl
  | left p ih =>
    cases t with
    | leaf => rfl
    | node a l r =>
      have child:=ih l h.2
      have base:=h.1
      change included l p + (suffix l p + root r) = a; omega
  | right p ih =>
    cases t with
    | leaf => rfl
    | node a l r =>
      have child:=ih r h.2
      have base:=h.1
      change root l + included r p + suffix r p = a; omega

def guardWrite (a d : Nat) (loss : Bool) :=
  if a=0 || (loss && a<d) then a else change loss a d

-- Compiled source uses the amount of the right child minus a raw suffix query.
-- The fully excluded range after the last used leaf may itself be zero.
def raw : Tree → EndAt → Nat → Bool → Tree
  | .node a l r, .left p, d, loss =>
    .node (guardWrite a d loss) (raw l p d loss) r
  | .node a l r, .right p, d, loss =>
    let avail := root r - suffix r p
    let den := root l + avail
    if den=0 then .node (guardWrite a d loss) l r else
      let dl := portion d (root l) avail
      .node (guardWrite a d loss) (setRoot l (guardWrite (root l) dl loss)) (raw r p (d-dl) loss)
  | t, _, d, loss => setRoot t (guardWrite (root t) d loss)

-- Economic rule: distribute only over included capital, rounding the left share
-- down and assigning its remainder to the right. An entire included subtree
-- gets the increment at its root; its internal weights continue to divide it.
def spec : Tree → EndAt → Nat → Bool → Tree
  | .node a l r, .left p, d, loss => .node (change loss a d) (spec l p d loss) r
  | .node a l r, .right p, d, loss =>
    let dl := portion d (root l) (included r p)
    .node (change loss a d) (setRoot l (change loss (root l) dl)) (spec r p (d-dl) loss)
  | t, _, d, loss => setRoot t (change loss (root t) d)

theorem setSame (t : Tree) : setRoot t (root t)=t := by cases t <;> rfl
theorem rootSet (t : Tree) (v : Nat) : root (setRoot t v)=v := by cases t <;> rfl
theorem zeroChange (l : Bool) (a : Nat) : change l a 0=a := by cases l <;> simp [change]
theorem specZero (t : Tree) (p : EndAt) (loss : Bool) : spec t p 0 loss=t := by
  induction p generalizing t with
  | whole => cases t <;> simp [spec,zeroChange,setRoot,root]
  | left p ih => cases t <;> simp [spec,zeroChange,setRoot,root,ih]
  | right p ih => cases t <;> simp [spec,portion,zeroChange,setSame,ih]

def funded (cap d : Nat) (loss : Bool) := (0<d → 0<cap) ∧ (loss=true → d≤cap)

theorem guardExact {a d loss} (h : funded a d loss) : guardWrite a d loss=change loss a d := by
  cases loss <;> simp_all [funded,guardWrite,change] <;> omega

theorem widen {a b d l} (h : funded a d l) (le : a≤b) : funded b d l := by
  unfold funded at *; constructor <;> intro cond <;> first | exact Nat.lt_of_lt_of_le (h.1 cond) le | exact Nat.le_trans (h.2 cond) le

theorem splitFunded {l r d loss} (h : funded (l+r) d loss) :
    funded l (portion d l r) loss ∧ funded r (d-portion d l r) loss := by
  exact childrenReady (.block true l) (.block true r) loss d (by simpa [Ready,eligible,funded] using h)

-- Equality of full trees implies equality at every node and every leaf.
theorem rawEqualsEconomic (p : EndAt) (t : Tree) (d : Nat) (loss : Bool)
    (pre : prepared t p) (pay : funded (included t p) d loss) : raw t p d loss=spec t p d loss := by
  have allCap := widen pay (Nat.le.intro (partition t p pre))
  induction p generalizing t d with
  | whole =>
    cases t <;> simp only [raw,spec] <;> rw [guardExact allCap]
  | left p ih =>
    cases t with
    | leaf => simp only [raw,spec]; rw [guardExact allCap]
    | node a l r =>
      simp only [raw,spec]
      change funded a d loss at allCap
      rw [guardExact allCap,ih l d pre.2 pay (widen pay (Nat.le.intro (partition l p pre.2)))]
  | right p ih =>
    cases t with
    | leaf => simp only [raw,spec]; rw [guardExact allCap]
    | node a l r =>
      have part:=partition r p pre.2
      have available : root r-suffix r p=included r p := by omega
      have kids:=splitFunded pay
      simp only [raw,spec,available]
      change funded a d loss at allCap
      rw [guardExact allCap]
      split
      · rename_i z
        have no : d=0 := by have positive:=pay.1; change (0<d → 0<root l+included r p) at positive; omega
        subst d; simp [portion,zeroChange,setSame,specZero]
      · rw [guardExact kids.1,ih r _ pre.2 kids.2 (widen kids.2 (Nat.le.intro part))]

end RawPrefix
#print axioms RawPrefix.partition
#print axioms RawPrefix.rawEqualsEconomic

namespace RawPrefix
open PrefixAllocation

theorem specRoot (t : Tree) (p : EndAt) (d : Nat) (sub : Bool) :
    root (spec t p d sub)=change sub (root t) d := by
  cases p <;> cases t <;> rfl

-- Support is a property of the stored weights even below a zero-valued lazy parent.
def Supported : Tree → Prop
  | .leaf _ => True
  | .node a l r => (0<a → 0<root l+root r) ∧ Supported l ∧ Supported r

theorem setSupported (t : Tree) (a : Nat) (h : Supported t) (positive : 0<a → 0<root t) :
    Supported (setRoot t a) := by
  cases t with
  | leaf => trivial
  | node v l r => exact ⟨fun pos=> h.1 (positive pos),h.2⟩

theorem fundedPositive {a d loss} (h : funded a d loss) : 0<change loss a d → 0<a := by
  cases loss <;> simp_all [funded,change] <;> omega

theorem afterPrepared (p : EndAt) (t : Tree) (d : Nat) (sub : Bool)
    (pre : prepared t p) (ok : funded (included t p) d sub) :
    prepared (spec t p d sub) p := by
  induction p generalizing t d with
  | whole => cases t <;> trivial
  | left p ih =>
    cases t with
    | leaf => trivial
    | node a l r =>
      have base:=pre.1
      have dl:=widen ok (Nat.le.intro (partition l p pre.2))
      constructor
      · change change sub a d=root (spec l p d sub)+root r
        rw [specRoot]; cases sub <;> simp [change] <;>
          first | omega | have := dl.2 rfl; omega
      · exact ih l d pre.2 ok
  | right p ih =>
    cases t with
    | leaf => trivial
    | node a l r =>
      have base:=pre.1
      have kids:=splitFunded ok
      have dr:=widen kids.2 (Nat.le.intro (partition r p pre.2))
      have bd:=portionBound d (root l) (included r p)
      constructor
      · change change sub a d=root (setRoot l _) + root (spec r p _ sub)
        rw [rootSet,specRoot]
        cases sub <;> simp [change] <;>
          first | omega | have := kids.1.2 rfl; have := dr.2 rfl; omega
      · exact ih r _ pre.2 kids.2

theorem supportedAfter (p : EndAt) (t : Tree) (d : Nat) (sub : Bool)
    (s : Supported t) (pre : prepared t p) (ok : funded (included t p) d sub) :
    Supported (spec t p d sub) := by
  induction p generalizing t d with
  | whole => cases t with
    | leaf => trivial
    | node a l r => exact setSupported (.node a l r) _ s (fundedPositive ok)
  | left p ih =>
    cases t with
    | leaf => trivial
    | node a l r =>
      have equal:=(afterPrepared (.left p) (.node a l r) d sub pre ok).1
      exact ⟨fun pos=> by rw [← equal]; exact pos, ih l d s.2.1 pre.2 ok,s.2.2⟩
  | right p ih =>
    cases t with
    | leaf => trivial
    | node a l r =>
      have equal:=(afterPrepared (.right p) (.node a l r) d sub pre ok).1
      have kids:=splitFunded ok
      exact ⟨fun pos=> by rw [← equal]; exact pos, setSupported l _ s.2.1 (fundedPositive kids.1),
             ih r _ s.2.2 pre.2 kids.2⟩

end RawPrefix
#print axioms RawPrefix.afterPrepared
#print axioms RawPrefix.supportedAfter

namespace RawPrefix
open PrefixAllocation

-- A second cut reaches at least as far to the right as the first. Whole in
-- this order denotes the right end of the subtree.
inductive Before : EndAt → EndAt → Prop
  | last p : Before p .whole
  | ll {p q} : Before p q → Before (.left p) (.left q)
  | rr {p q} : Before p q → Before (.right p) (.right q)
  | lr p q : Before (.left p) (.right q)

theorem futurePrepared {p q : EndAt} (later : Before p q) (t : Tree) (d : Nat) (loss : Bool)
    (cut : prepared t p) (future : prepared t q) (ok : funded (included t p) d loss) :
    prepared (spec t p d loss) q := by
  induction later generalizing t d with
  | last p => cases spec t p d loss <;> trivial
  | ll rel ih =>
    cases t with
    | leaf => trivial
    | node a l r => exact ⟨(afterPrepared _ _ _ _ cut ok).1,ih l d cut.2 future.2 ok⟩
  | rr rel ih =>
    cases t with
    | leaf => trivial
    | node a l r => exact ⟨(afterPrepared _ _ _ _ cut ok).1,ih r _ cut.2 future.2 (splitFunded ok).2⟩
  | lr p q =>
    cases t with
    | leaf => trivial
    | node a l r => exact ⟨(afterPrepared _ _ _ _ cut ok).1,future.2⟩

-- An outside query sees exactly the same descendants, and always starts
-- the unchanged subtree with the same child weight after the root update.
inductive Beyond : EndAt → List Bool → Prop
  | lr (p : EndAt) (q : List Bool) : Beyond (.left p) (true::q)
  | ll {p q} : Beyond p q → Beyond (.left p) (false::q)
  | rr {p q} : Beyond p q → Beyond (.right p) (true::q)

def amountAt : Tree → List Bool → Nat → Nat
  | .node _ l r, b::q, a =>
    let x:=portion a (root l) (root r)
    if b then amountAt r q (if root r=0 then 0 else a-x)
    else amountAt l q x
  | _, _, a => a

theorem paidChildren (l r : Nat) : portion (l+r) l r=l ∧
    (if r=0 then 0 else l+r-portion (l+r) l r)=r := by
  have left : portion (l+r) l r=l := by
    by_cases z:l+r=0
    · have : l=0 := by omega
      simp [portion,this]
    · simp [portion,Nat.mul_comm (l+r) l,Nat.mul_div_cancel _ (Nat.pos_of_ne_zero z)]
  rw [left]; split <;> omega

theorem stepQuote (a : Nat) (l r : Tree) (b : Bool) (q : List Bool)
    (eqn : a=root l+root r) : amountAt (.node a l r) (b::q) a=
      (if b then amountAt r q (root r) else amountAt l q (root l)) := by
  subst a; obtain ⟨left,right⟩:=paidChildren (root l) (root r)
  cases b <;> simp [amountAt,right,left] <;> (first | rfl | split <;> simp_all)

def Fits : Tree → List Bool → Prop
  | _, [] => True
  | .leaf _, _::_ => False
  | .node _ l r, b::q => Fits (if b then r else l) q

theorem outsideLeaf {p q} (outside : Beyond p q) (t : Tree) (d : Nat) (sub : Bool)
    (len : Fits t q) (pre : prepared t p) (ok : funded (included t p) d sub) :
    amountAt (spec t p d sub) q (root (spec t p d sub)) = amountAt t q (root t) := by
  induction outside generalizing t d with
  | lr p q =>
    cases t with
    | leaf => contradiction
    | node a l r =>
      have e:=(afterPrepared _ _ _ _ pre ok).1
      exact (stepQuote _ _ _ true q e).trans (stepQuote _ _ _ true q pre.1).symm
  | ll out ih =>
    cases t with
    | leaf => contradiction
    | node a l r =>
      have e:=(afterPrepared _ _ _ _ pre ok).1
      exact (stepQuote _ _ _ false _ e).trans ((ih l d len pre.2 ok).trans (stepQuote _ _ _ false _ pre.1).symm)
  | rr out ih =>
    cases t with
    | leaf => contradiction
    | node a l r =>
      have e:=(afterPrepared _ _ _ _ pre ok).1
      exact (stepQuote _ _ _ true _ e).trans ((ih r _ len pre.2 (splitFunded ok).2).trans (stepQuote _ _ _ true _ pre.1).symm)

end RawPrefix
#print axioms RawPrefix.futurePrepared
#print axioms RawPrefix.outsideLeaf
