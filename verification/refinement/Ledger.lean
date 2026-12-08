import Stamped

namespace Ledger
open RawPrefix Stamped
-- All title balances are observed against the same stored book. Capital follows
-- the NFT, so transferring an NFT changes the payee, never the allocation weights.
def distributeView : Tree → List Bool → Tree
 | .node a l r,b::p =>
   let x:=HeapTree.left a (root l) (root r)
   let y:=HeapTree.right a (root l) (root r)
   if b then .node a (setRoot l x) (distributeView (setRoot r y) p)
   else .node a (distributeView (setRoot l x) p) (setRoot r y)
 | t, _ => t
termination_by _ p => p.length

theorem materialize (t : Nodes) (p : List Bool) (e : Nat) :
 view (prepare t p e)=distributeView (view t) p := by
 induction p generalizing t with
 | nil => cases t <;> simp [prepare,distributeView,view]
 | cons b p ih =>
   cases t with
   | leaf => simp [prepare,distributeView,view]
   | node v l r =>
     have hx :=HeapTree.installValue (slot l) (HeapTree.left v.amount (slot l).amount (slot r).amount) e
       (by intro z; simp [HeapTree.left,z])
     have hy :=HeapTree.installValue (slot r) (HeapTree.right v.amount (slot l).amount (slot r).amount) e
       (by intro z; simp [HeapTree.right,z])
     cases b <;> simp only [prepare,view,distributeView,Bool.false_eq_true,Bool.true_eq,↓reduceIte,ih,viewReplace,viewRoot] <;>
       simp only [HeapTree.left,HeapTree.right,PrefixAllocation.portion] at * <;> rw [hx,hy]

def delta (s : HeapTree.Slot) (d e : Nat) (loss : Bool) :=
 if loss && s.amount<d then s else ⟨PrefixAllocation.change loss s.amount d,e⟩

def up : Nodes → List Bool → Nat → Nat → Bool → Nodes
 | .node s l r,b::p,d,e,sub =>
   if b then .node (delta s d e sub) l (up r p d e sub) else .node (delta s d e sub) (up l p d e sub) r
 | t,_,d,e,sub => replace t (delta (slot t) d e sub)

def plusPath : Tree → List Bool → Nat → Bool → Tree
 | .node a l r,b::p,d,sub =>
   if b then .node (PrefixAllocation.change sub a d) l (plusPath r p d sub)
   else .node (PrefixAllocation.change sub a d) (plusPath l p d sub) r
 | t,_,d,sub => setRoot t (PrefixAllocation.change sub (root t) d)

def target : Tree → List Bool → Nat
 | .node _ l r,b::p => target (if b then r else l) p
 | t,_ => root t

def enough : Tree → List Bool → Nat → Prop
 | .node a l r,b::p,d => d≤a ∧ enough (if b then r else l) p d
 | t,_,d => d≤root t

theorem enoughRoot (t : Tree) (p : List Bool) (d : Nat) (h : enough t p d) : d≤root t := by
 cases t <;> cases p <;> first | exact h | exact h.1

theorem canDebit (t : Tree) (p : List Bool) (d : Nat) (sync : synced t p) (h : d≤target t p) :
 enough t p d := by
 induction p generalizing t with
 | nil => cases t <;> exact h
 | cons b p ih =>
   cases t with
   | leaf => exact h
   | node a l r =>
     have yes:=ih _ sync.2 h
     have upper:=enoughRoot _ _ _ yes
     have eqn:=sync.1
     cases b <;> exact ⟨by simp at upper; omega,yes⟩

theorem deltaExact (v : HeapTree.Slot) (d e : Nat) (sub : Bool) (pay : sub=true → d≤v.amount) :
 (delta v d e sub).amount=PrefixAllocation.change sub v.amount d := by
 cases sub with
 | false => simp [delta]
 | true => simp [delta,Nat.not_lt.mpr (pay rfl)]

theorem upExact (t : Nodes) (p : List Bool) (d e : Nat) (sub : Bool)
 (ok : sub=true → enough (view t) p d) :
 view (up t p d e sub)=plusPath (view t) p d sub := by
 have h:=deltaExact (slot t) d e sub (fun z=>viewRoot t ▸ enoughRoot _ _ _ (ok z))
 induction p generalizing t with
 | nil => cases t <;> simpa [up,plusPath,view,viewReplace,viewRoot,setRoot,replace,slot,root] using h
 | cons b p ih =>
   cases t with
   | leaf s => simpa [up,plusPath,view,setRoot,replace,slot,root] using h
   | node s l r =>
     cases b <;> simp only [up,view,plusPath,Bool.false_eq_true,Bool.true_eq,↓reduceIte,slot] at *
     · rw [h,ih l (fun z=>(ok z).2) (deltaExact _ _ _ _ (fun z=>viewRoot l ▸ enoughRoot _ _ _ (ok z).2))]
     · rw [h,ih r (fun z=>(ok z).2) (deltaExact _ _ _ _ (fun z=>viewRoot r ▸ enoughRoot _ _ _ (ok z).2))]

end Ledger

namespace Ledger
open RawPrefix Stamped

theorem plusRoot (t : Tree) (p : List Bool) (d : Nat) (sub : Bool) :
 root (plusPath t p d sub)=PrefixAllocation.change sub (root t) d := by
 cases t <;> cases p <;> simp [plusPath,rootSet] <;> split <;> rfl

def LeafAt : Tree → List Bool → Prop
 | .leaf _, [] => True
 | .node _ l r,b::p => LeafAt (if b then r else l) p
 | _,_ => False

theorem upSupport (t : Tree) (p : List Bool) (d : Nat) (sub : Bool)
 (tip : LeafAt t p) (s : Supported t) (ready : sub=true → synced t p ∧ enough t p d) :
 Supported (plusPath t p d sub) := by
 induction p generalizing t with
 | nil => cases t with
   | leaf => trivial
   | node a l r => exact False.elim tip
 | cons b p ih =>
   cases t with
   | leaf => trivial
   | node a l r =>
     cases b <;> cases sub
     · refine ⟨?_,ih l tip s.2.1 (by simp),s.2.2⟩
       rw [plusRoot]; have base:=s.1; simp [PrefixAllocation.change] at *; omega
     · have hr:=ready rfl
       refine ⟨?_,ih l tip s.2.1 (fun _=>⟨hr.1.2,hr.2.2⟩),s.2.2⟩
       rw [plusRoot]; have eqn:=hr.1.1; have lim:=enoughRoot _ _ _ hr.2.2
       simp [PrefixAllocation.change] at *; omega
     · refine ⟨?_,s.2.1,ih r tip s.2.2 (by simp)⟩
       rw [plusRoot]; have base:=s.1; simp [PrefixAllocation.change] at *; omega
     · have hr:=ready rfl
       refine ⟨?_,s.2.1,ih r tip s.2.2 (fun _=>⟨hr.1.2,hr.2.2⟩)⟩
       rw [plusRoot]; have eqn:=hr.1.1; have lim:=enoughRoot _ _ _ hr.2.2
       simp [PrefixAllocation.change] at *; omega

-- Returns the physical and independent economic images of each committed operation.
-- A rejected or reverted call has no published writes. Distinct positions may
-- be opened, released or transferred between any two operations.
def withdrawal (t : Tree) (p : List Bool) (pct : Nat) := target t p * pct / 10^12

inductive Step (t : Nodes) : Nodes → Tree → Prop where
 | unchanged : Step t t (view t)
 | syncOnly (p : List Bool) (e : Nat) : Step t (prepare t p e) (distributeView (view t) p)
 | add (path : List Bool) (stake epoch : Nat) (depth : path.length=40) (tip : LeafAt (view t) path) :
   Step t (up t path stake epoch false) (plusPath (view t) path stake false)
 | take (p : List Bool) (pct epoch : Nat) (limit : pct≤10^12) (depth : p.length=40)
   (tip : LeafAt (distributeView (view t) p) p) :
   Step t (up (prepare t p epoch) p (withdrawal (view (prepare t p epoch)) p pct) (epoch+1) true)
          (plusPath (distributeView (view t) p) p (withdrawal (distributeView (view t) p) p pct) true)
 | pnl (p : List Bool) (d epoch : Nat) (sub : Bool) (depth : p.length=40)
   (domain : funded (included (distributeView (view t) p) (Ownership.boundary p)) d sub) :
   Step t (commitLazy (prepare t p epoch) (Ownership.boundary p) d sub (epoch+1))
       (spec (distributeView (view t) p) (Ownership.boundary p) d sub)

theorem eachWrite {t next economic} (s : Supported (view t)) (op : Step t next economic) :
 view next=economic ∧ Supported economic := by
 cases op with
 | unchanged => exact ⟨rfl,s⟩
 | syncOnly p e => exact ⟨materialize t p e,materialize t p e ▸ ((preparedSupport t p e).2 s).1⟩
 | add p d e _ tip => exact ⟨upExact _ _ _ _ _ (by simp),upSupport _ _ _ _ tip s (by simp)⟩
 | take p pct e limit _ tip =>
   let sync:=prepare t p e
   have eqn:=materialize t p e
   have ready:=(preparedSupport t p e).2 s
   have bound : target (view sync) p*pct/10^12 ≤ target (view sync) p := by
     apply Nat.div_le_of_le_mul
     simpa [Nat.mul_comm] using Nat.mul_le_mul_left (target (view sync) p) limit
   have funds:=canDebit _ _ _ ready.2 bound
   rw [←eqn] at tip ⊢
   exact ⟨upExact _ _ _ _ _ (fun _=>funds),upSupport _ _ _ _ tip ready.1 (fun _=>⟨ready.2,funds⟩)⟩
 | pnl p d e sub _ domain =>
   rw [←materialize t p e] at domain ⊢
   have ready:=(preparedSupport t p e).2 s
   have pre:=cutReady _ _ ready.2
   exact ⟨(committedAmounts _ _ _ _ _).trans (rawEqualsEconomic _ _ _ _ pre domain),
     supportedAfter _ _ _ _ ready.1 pre domain⟩

def empty : Nat → Nodes
 | 0 => .leaf ⟨0,0⟩
 | n+1 => .node ⟨0,0⟩ (empty n) (empty n)
theorem emptySupport (n : Nat) : Supported (view (empty n)) := by
 induction n with
 | zero => trivial
 | succ n ih => exact ⟨by simp,ih,ih⟩

-- Record the independent expected book after each operation, including all prior PnL
-- as raw weights for the following operation. No induction hypothesis about a leaf's allocation.
inductive History : Nodes → Tree → Prop where
 | initial : History (empty 40) (view (empty 40))
 | next {t previous next economic} : History t previous → Step t next economic → History next economic

theorem allWrites {t math} (history : History t math) : view t=math ∧ Supported math := by
 induction history with
 | initial => exact ⟨rfl,emptySupport 40⟩
 | next _ step ih => exact eachWrite (ih.1.symm ▸ ih.2) step

theorem eachOwner {t math} (history : History t math) (o : Ownership.OwnerMap) (who id : Nat) (p : List Bool) :
 Ownership.entitlement o (fun _=>amountAt (view t) p (root (view t))) who id=
 Ownership.entitlement o (fun _=>amountAt math p (root math)) who id := by rw [(allWrites history).1]
end Ledger
#print axioms Ledger.allWrites
#print axioms Ledger.eachOwner

namespace Ledger
open RawPrefix Stamped
structure Meta where
  nextId : Nat
  owners : Ownership.OwnerMap
  maturity : Nat → Nat
  locked : Nat
  protocolProfit : Nat

inductive Command where
 | deposit (path : List Bool) (owner amount now epoch : Nat)
 | withdraw (path : List Bool) (id owner percent now epoch : Nat)
 | settle (cut : List Bool) (released stake cost epoch : Nat)
 | transfer (id receiver : Nat)
 | lock (d : Nat)
 | prepareFallback (path : List Bool) (epoch : Nat)
 | revertCall
deriving DecidableEq

def deadline (m : Meta) (id v : Nat) := fun j=>if j=id then v else m.maturity j
def nextMeta (m : Meta) (rootBefore : Nat) : Command → Meta
 | .deposit _ owner _ now _ => {m with nextId:=m.nextId+1,owners:=Ownership.assign m.owners m.nextId (some owner),
                                          maturity:=deadline m m.nextId (now+86400)}
 | .withdraw _ id _ pct now _ =>
   if pct=10^12 then {m with owners:=Ownership.assign m.owners id none,maturity:=deadline m id 0}
   else {m with maturity:=deadline m id (now+86400)}
 | .transfer id recipient => {m with owners:=Ownership.assign m.owners id (some recipient)}
 | .prepareFallback _ _ | .revertCall => m
 | .lock d => {m with locked:=m.locked+d}
 | .settle _ released stake cost _ =>
   {m with locked:=m.locked-released, protocolProfit:=m.protocolProfit+(if rootBefore=0 then stake-cost else 0)}

def writesTree (root stake cost : Nat) := cost>stake || (stake>cost && root>0)
def amount (stake cost : Nat) := if stake>cost then stake-cost else cost-stake

def physical (t : Nodes) : Command → Nodes
 | .prepareFallback p e => prepare t p e
 | .deposit p _ d _ e => up t p d e false
 | .withdraw p _ _ pct _ e => let s:=prepare t p e; up s p (withdrawal (view s) p pct) (e+1) true
 | .settle p _ stake cost e =>
     if writesTree (slot t).amount stake cost then commitLazy (prepare t p e) (Ownership.boundary p)
       (amount stake cost) (decide (cost>stake)) (e+1) else t
 | _ => t

def economic (t : Tree) : Command → Tree
 | .prepareFallback p _ => distributeView t p
 | .deposit p _ d _ _ => plusPath t p d false
 | .withdraw p _ _ pct _ _ => let s:=distributeView t p; plusPath s p (withdrawal s p pct) true
 | .settle p _ stake cost _ => if writesTree (root t) stake cost then
     spec (distributeView t p) (Ownership.boundary p) (amount stake cost) (decide (cost>stake)) else t
 | _ => t

def indexOf (p : List Bool) := p.foldl (fun n b=>2*n + b.toNat) 1

-- Legal journal of successful storage effects; admissions such as a receiver accepting
-- the safe mint can only narrow this language. A failed call is a journal stutter.
def Allowed (t : Tree) (m : Meta) : Command → Prop
 | .deposit p _ d _ _ => p.length=40 ∧ LeafAt t p ∧ indexOf p=m.nextId ∧ d>0
 | .withdraw p id who pct now _ => p.length=40 ∧ LeafAt (distributeView t p) p ∧ indexOf p=id ∧
       m.owners id=some who ∧ m.maturity id≤now ∧ pct>0 ∧ pct≤10^12
 | .settle p k s c _ => p.length=40 ∧ k≤m.locked ∧ c≤s+k ∧
       (writesTree (root t) s c=true → funded (included (distributeView t p) (Ownership.boundary p))
          (amount s c) (decide (c>s)))
 | .transfer id _ => (m.owners id).isSome=true
 | .lock d => m.locked+d≤root t
 | .prepareFallback p _ => p.length=40
 | .revertCall => True

theorem sourceStep (t : Nodes) (m : Meta) (c : Command) (ok : Allowed (view t) m c) :
 Step t (physical t c) (economic (view t) c) := by
 cases c with
 | prepareFallback p e => exact .syncOnly p e
 | deposit p who d now e => exact .add p d e ok.1 ok.2.1
 | withdraw p id owner pct now e => exact .take p pct e ok.2.2.2.2.2.2 ok.1 ok.2.1
 | settle p k s c e =>
   simp only [physical,economic,viewRoot]; split
   · rename_i h; exact .pnl p _ e _ ok.1 (ok.2.2.2 (by simpa [viewRoot] using h))
   · exact .unchanged
 | _ => exact .unchanged

def applyPhysical (s : Nodes × Meta) (c : Command) := (physical s.1 c,nextMeta s.2 (slot s.1).amount c)
def applyEconomic (s : Tree × Meta) (c : Command) := (economic s.1 c,nextMeta s.2 (root s.1) c)
def observe (s : Nodes × Meta) := (view s.1,s.2)
def Legal (s : Nodes × Meta) : List Command → Prop
 | [] => True
 | c::cs => Allowed (view s.1) s.2 c ∧ Legal (applyPhysical s c) cs

theorem historyRefines (s : Nodes × Meta) (cmds : List Command) (admit : Legal s cmds) (sup : Supported (view s.1)) :
 observe (cmds.foldl applyPhysical s)=cmds.foldl applyEconomic (observe s) := by
 induction cmds generalizing s with
 | nil => rfl
 | cons c cs ih =>
   have one:=eachWrite sup (sourceStep _ _ c admit.1)
   have correspond : observe (applyPhysical s c)=applyEconomic (observe s) c := by
     simp [observe,applyPhysical,applyEconomic,viewRoot,one.1]
   simp only [List.foldl_cons]
   rw [←correspond]; exact ih _ admit.2 (one.1.symm ▸ one.2)

def initial : Nodes × Meta := (empty 40,⟨2^40,fun _=>none,fun _=>0,0,0⟩)
theorem fromEmpty (cmds : List Command) (h : Legal initial cmds) :
 observe (cmds.foldl applyPhysical initial)=cmds.foldl applyEconomic (observe initial) :=
 historyRefines _ _ h (emptySupport 40)
end Ledger
#print axioms Ledger.fromEmpty

namespace Ledger
open RawPrefix
def capacity (t : Tree) (p : List Bool) := included (distributeView t p) (Ownership.boundary p)
-- At zero lock the legacy addition preview keeps a positive prefix; otherwise
-- it materializes the last-used boundary too. Both signs use the same cut at positive lock.
def choose (t : Tree) (cut last : List Bool) (k : Nat) :=
 if capacity t cut ≥ max 1 k then cut else last

theorem domainFunded (t : Tree) (cut last : List Bool) (k stake cost : Nat)
 (rootPresent : 0<root t) (lastCap : capacity t last=root t) (lock : k≤root t) (budget : cost≤stake+k) :
 funded (capacity t (choose t cut last k)) (amount stake cost) (decide (cost>stake)) := by
 unfold choose; split <;> unfold funded amount
 all_goals split <;> simp_all <;> omega

end Ledger
#print axioms Ledger.domainFunded
