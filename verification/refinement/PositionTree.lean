import Allocation
namespace PositionTree
open RawPrefix Stamped Ledger LastUsed Unissued
abbrev Path := List Bool
structure Hold where
 cutoff : Path
 stake : Nat
 reserved : Nat
 deriving DecidableEq
inductive Record | unused | held (h : Hold) | closed deriving DecidableEq
abbrev Book := Nat → Record
def put (b : Book) (id : Nat) (r : Record) : Book := fun i=>if i=id then r else b i
structure State where
 nodes : Nodes
 last : Path
 book : Book
 meta : Meta

def initial : State := ⟨empty 40,List.replicate 40 false,fun _=>.unused,Ledger.initial.2⟩

-- Every accepted terminal looks up the Bank's own Hold. The input carries no
-- cutoff, reserved amount, stake, recipient or choice of fallback domain.
def settlement (t : Tree) (last : Path) (h : Hold) (cost e : Nat) : List Command :=
 let k:=h.reserved-h.stake
 let cut:=h.cutoff
 let positive:=capacity t cut>0
 if writesTree (root t) h.stake cost && k=0 && !positive then
  [.prepareFallback cut e, .settle last k h.stake cost (e+1)]
 else [.settle (choose t cut last k) k h.stake cost e]

def execute (s : State) (cmds : List Command) := cmds.foldl applyPhysical (s.nodes,s.meta)
def update (s : State) (cs : List Command) (last : Path) (b : Book) : State :=
 let after_:=execute s cs
 ⟨after_.1,last,b,after_.2⟩
inductive Input
 | mint (p : Path) (owner d time e : Nat)
 | withdraw (p : Path) (id who pct time e : Nat)
 | move (id receiver : Nat)
 | open (id stake reserved : Nat)
 | finish (id cost e : Nat)
 | aborted

def commands (s : State) : Input → List Command
 | .mint p who d time e => [.deposit p who d time e]
 | .withdraw p id who pct time e => [.withdraw p id who pct time e]
 | .move id who => [.transfer id who]
 | .open _ a r => [.lock (r-a)]
 | .finish id cost e => match s.book id with
   | .held h => settlement (view s.nodes) s.last h cost e
   | _ => []
 | .aborted => []

def next (s : State) (a : Input) : State :=
 let cs:=commands s a
 match a with
 | .mint p .. => update s cs p s.book
 | .open id stake reserved => update s cs s.last (put s.book id (.held ⟨s.last,stake,reserved⟩))
 | .finish id .. => update s cs s.last (put s.book id .closed)
 | _ => update s cs s.last s.book

def earlierTrans {p q r : Path} (a : LePath p q) (b : LePath q r) : LePath p r := by
 induction a generalizing r with
 | empty => exact b
 | same bit _ ih => cases b with
   | same _ x => exact .same _ (ih x)
   | lr => exact .lr _ _
 | lr => cases b with | same => exact .lr _ _

def Bound (s : State) := s.last.length=40 ∧
 ∀ i h, s.book i=.held h → h.cutoff.length=40 ∧ LePath h.cutoff s.last

-- Input conditions are source admission facts. The endpoint itself supplies both
-- cutoff and maximum loss, so a caller cannot substitute another funded prefix.
def permitted (s : State) : Input → Prop
 | .mint p who d time e => LePath s.last p ∧ Allowed (view s.nodes) s.meta (.deposit p who d time e)
 | .withdraw p id who pct time e => LePath p s.last ∧ Allowed (view s.nodes) s.meta (.withdraw p id who pct time e)
 | .move id who => Allowed (view s.nodes) s.meta (.transfer id who)
 | .open id stake reserved => s.book id=.unused ∧ stake≤reserved ∧ s.meta.locked+(reserved-stake)≤root (view s.nodes)
 | .finish id cost _ => ∃ h, s.book id=.held h ∧ h.reserved-h.stake≤s.meta.locked ∧ cost≤h.stake+(h.reserved-h.stake)
 | .aborted => True

theorem boundedAfter (s : State) (input : Input) (prior : Bound s) (ok : permitted s input) : Bound (next s input) := by
 cases input with
 | mint p who d time e =>
   exact ⟨ok.2.1,fun i h hit=>⟨(prior.2 i h hit).1,earlierTrans (prior.2 i h hit).2 ok.1⟩⟩
 | «open» id stake reserved =>
   refine ⟨prior.1,?_⟩; intro j h hit
   change put _ _ _ _ = _ at hit
   by_cases eqn : j=id
   · subst j; simp [put] at hit; cases hit; exact ⟨prior.1,refl _⟩
   · exact prior.2 j h (by simpa [put,eqn] using hit)
 | finish id cost e =>
   refine ⟨prior.1,?_⟩; intro j h hit; change put _ _ _ _=_ at hit
   by_cases eqn : j=id
   · simp [put,eqn] at hit
   · exact prior.2 j h (by simpa [put,eqn] using hit)
 | _ => exact prior

theorem chooseIsOldOrLast (t : Tree) (cut last : Path) (k : Nat) : choose t cut last k=cut ∨ choose t cut last k=last := by
 unfold choose; split <;> simp_all

theorem afterHold (s : State) (id stake reserved : Nat) :
 (next s (.open id stake reserved)).book id=.held ⟨s.last,stake,reserved⟩ := by simp [next,update,put]
theorem otherHold (s : State) (j : Nat) (a : Input) (openOther : ∀ id stake reserve,a=.open id stake reserve → id≠j)
 (closeOther : ∀ id cost e,a=.finish id cost e → id≠j) :
 (next s a).book j=s.book j := by
 cases a <;> simp_all [next,update,put,ne_comm]

theorem recoverDomain (s : State) (id cost e : Nat) (h : Hold) (recorded : s.book id=.held h) :
 commands s (.finish id cost e)=settlement (view s.nodes) s.last h cost e := by simp [commands,recorded]

end PositionTree
#print axioms PositionTree.afterHold
#print axioms PositionTree.boundedAfter
#print axioms PositionTree.recoverDomain

namespace PositionTree
open RawPrefix Stamped Ledger Unissued LastUsed

structure Good (s : State) : Prop where
 bound : Bound s
 support : Supported (view s.nodes)
 onlyIssued : Unissued.Trace (view s.nodes) s.last
 solvent : s.meta.locked≤root (view s.nodes)

theorem lastHasCapital (s : State) (g : Good s) : capacity (view s.nodes) s.last=root (view s.nodes) :=
 lastHoldsRoot s.nodes s.last 0 g.support (excludes _ _ (issuedOnly g.onlyIssued))

theorem selectedLen (s : State) (g : Good s) (h : Hold) (bound : h.cutoff.length=40) (k : Nat) :
 (choose (view s.nodes) h.cutoff s.last k).length=40 := by
 rcases chooseIsOldOrLast (view s.nodes) h.cutoff s.last k with a|a <;> rw [a] <;> first | exact bound | exact g.bound.1

theorem selectedFunded (s : State) (g : Good s) (h : Hold) (cost : Nat)
 (lock : h.reserved-h.stake≤s.meta.locked) (budget : cost≤h.stake+(h.reserved-h.stake))
 (doWrite : writesTree (root (view s.nodes)) h.stake cost=true) :
 funded (capacity (view s.nodes) (choose (view s.nodes) h.cutoff s.last (h.reserved-h.stake)))
  (amount h.stake cost) (decide (cost>h.stake)) := by
 have hasRoot : 0<root (view s.nodes) := by
   have solvent:=g.solvent
   simp [writesTree] at doWrite; omega
 exact domainFunded _ _ _ _ _ _ hasRoot (lastHasCapital s g) (Nat.le_trans lock g.solvent) budget

theorem terminalLegal (s : State) (g : Good s) (h : Hold) (cost e : Nat)
 (saved : h.cutoff.length=40 ∧ LePath h.cutoff s.last)
 (lock : h.reserved-h.stake≤s.meta.locked) (budget : cost≤h.stake+(h.reserved-h.stake)) :
 Legal (s.nodes,s.meta) (settlement (view s.nodes) s.last h cost e) := by
 simp only [settlement]; split
 · rename_i fallback
   simp only [Bool.and_eq_true,decide_eq_true_eq,Bool.not_eq_true',decide_eq_false_iff_not] at fallback
   have kZero:=fallback.1.2
   have hasRoot : 0<root (view s.nodes) := by
     have w:=fallback.1.1; simp [writesTree] at w; omega
   let u:=prepare s.nodes h.cutoff e
   have sup:=(preparedSupport s.nodes h.cutoff e).2 g.support
   have trace : Unissued.Trace (view u) s.last := by rw [materialize]; exact .sync g.onlyIssued saved.2
   have cap:=lastHoldsRoot u s.last (e+1) sup.1 (excludes _ _ (issuedOnly trace))
   have r : root (view u)=root (view s.nodes) := by rw [viewRoot,viewRoot];exact congrArg HeapTree.Slot.amount (preparedSupport _ _ _).1
   refine ⟨saved.1,⟨g.bound.1,lock,budget,?_⟩,trivial⟩
   intro _
   change funded (capacity (view u) s.last) _ _
   rw [cap,r]; unfold funded; simp [amount]; omega
 · exact ⟨⟨selectedLen _ g _ saved.1 _,lock,budget,selectedFunded s g h cost lock budget⟩,trivial⟩

theorem lowLegal (s : State) (g : Good s) (i : Input) (admit : permitted s i) :
 Legal (s.nodes,s.meta) (commands s i) := by
 cases i with
 | mint => exact ⟨admit.2,trivial⟩
 | withdraw => exact ⟨admit.2,trivial⟩
 | move => exact ⟨admit,trivial⟩
 | «open» => exact ⟨admit.2.2,trivial⟩
 | finish id cost e =>
   obtain ⟨h,hit,lock,budget⟩:=admit
   rw [recoverDomain _ _ _ _ _ hit]; exact terminalLegal s g h cost e (g.bound.2 _ _ hit) lock budget
 | aborted => trivial

end PositionTree
#print axioms PositionTree.lowLegal

namespace PositionTree
open RawPrefix Stamped Ledger Unissued

def upper (last : Path) : Command → Path
 | .deposit p .. => p
 | _ => last
def proper (last : Path) : Command → Prop
 | .deposit p .. => LePath last p
 | .withdraw p .. | .settle p .. | .prepareFallback p _ => LePath p last
 | _ => True
def Ordered (last : Path) : List Command → Prop
 | [] => True
 | c::cs => proper last c ∧ Ordered (upper last c) cs

theorem withinBoundary (s : State) (g : Good s) (i : Input) (admit : permitted s i) :
 Ordered s.last (commands s i) := by
 cases i with
 | mint =>exact ⟨admit.1,trivial⟩
 | withdraw =>exact ⟨admit.1,trivial⟩
 | move =>exact ⟨trivial,trivial⟩
 | «open» =>exact ⟨trivial,trivial⟩
 | aborted =>trivial
 | finish id cost e =>
   obtain ⟨h,hit,_,_⟩:=admit
   have saved:=(g.bound.2 _ _ hit).2
   rw [recoverDomain _ _ _ _ _ hit]; simp only [settlement]; split
   · exact ⟨saved,⟨refl _,trivial⟩⟩
   · refine ⟨?_,trivial⟩; change LePath (choose _ _ _ _) _
     rcases chooseIsOldOrLast (view s.nodes) h.cutoff s.last (h.reserved-h.stake) with a|a
     · rw [a];exact saved
     · rw [a];exact refl _

theorem upperMatches (s : State) (a : Input) :
 (commands s a).foldl upper s.last=(next s a).last := by
 cases a <;> try rfl
 simp only [commands]; split <;> try rfl
 simp only [settlement]; split <;> rfl

theorem validTrace (s : Nodes × Meta) (last : Path) (cs : List Command) (valid : Legal s cs)
 (order : Ordered last cs) (support : Supported (view s.1)) (trace : Unissued.Trace (view s.1) last) :
 Supported (view (cs.foldl applyPhysical s).1) ∧
 Unissued.Trace (view (cs.foldl applyPhysical s).1) (cs.foldl upper last) := by
 induction cs generalizing s last with
 | nil =>exact ⟨support,trace⟩
 | cons c cs ih =>
   have done:=eachWrite support (sourceStep _ _ c valid.1)
   apply ih _ _ valid.2 order.2 (done.1.symm ▸ done.2)
   change Unissued.Trace (view (physical s.1 c)) _
   rw [done.1]
   cases c with
   | deposit =>exact .advance trace _ order.1 _
   | withdraw =>exact .withdrawal (.sync trace order.1) order.1 _
   | transfer | lock | revertCall =>exact trace
   | prepareFallback =>exact .sync trace order.1
   | settle p k stake cost e =>
     simp only [economic]; split
     · exact .allocate (.sync trace order.1) order.1 _ _
     · exact trace

def postSolvent (s : State) (i : Input) :=
 (next s i).meta.locked≤root (view (next s i).nodes)

theorem goodAfter (s : State) (i : Input) (g : Good s) (allow : permitted s i)
 (sourceExit : postSolvent s i) : Good (next s i) := by
 have trace:=validTrace (s.nodes,s.meta) s.last (commands s i) (lowLegal s g i allow) (withinBoundary s g i allow) g.support g.onlyIssued
 rw [upperMatches] at trace
 have node : (next s i).nodes=(execute s (commands s i)).1 := by cases i <;> rfl
 refine ⟨boundedAfter s i g.bound allow,?_,?_,sourceExit⟩
 · rw [node]; exact trace.1
 · rw [node]; exact trace.2

-- The independent economic interpreter is fed the original user methods. A settlement receives
-- only an existing position ID and its terminal cost. It retrieves the historical hold itself.
structure EconomicState where
 tree : Tree
 last : Path
 book : Book
 meta : Meta

def observeState (s : State) : EconomicState := ⟨view s.nodes,s.last,s.book,s.meta⟩
def economicCommands (s : EconomicState) : Input → List Command
 | .mint p who d t e => [.deposit p who d t e]
 | .withdraw p id who pct t e => [.withdraw p id who pct t e]
 | .move id who => [.transfer id who]
 | .open _ stake reserved => [.lock (reserved-stake)]
 | .finish id cost e => match s.book id with
   | .held h => settlement s.tree s.last h cost e
   | _ => []
 | .aborted => []

def abstractNext (s : EconomicState) (i : Input) : EconomicState :=
 let b:=(economicCommands s i).foldl applyEconomic (s.tree,s.meta)
 let last:=match i with | .mint p .. => p | _ => s.last
 let records:=match i with
  | .open id stake reserved => put s.book id (.held ⟨s.last,stake,reserved⟩)
  | .finish id .. => put s.book id .closed
  | _ => s.book
 ⟨b.1,last,records,b.2⟩

theorem refinesOne (s : State) (i : Input) (g : Good s) (ok : permitted s i) :
 observeState (next s i)=abstractNext (observeState s) i := by
 have source:=historyRefines (s.nodes,s.meta) (commands s i) (lowLegal s g i ok) g.support
 have same : economicCommands (observeState s) i=commands s i := by cases i <;> rfl
 have nodes:=congrArg Prod.fst source
 have metadata:=congrArg Prod.snd source
 cases i <;> simp only [next,update,abstractNext,same,observeState] <;> congr 1
 all_goals first | exact nodes | exact metadata

def Admitted (s : State) : List Input → Prop
 | [] => True
 | i::is => permitted s i ∧ postSolvent s i ∧ Admitted (next s i) is

theorem allEntries (s : State) (is : List Input) (g : Good s) (ok : Admitted s is) :
 observeState (is.foldl next s)=is.foldl abstractNext (observeState s) := by
 induction is generalizing s with
 | nil =>rfl
 | cons i is ih =>
   simp only [List.foldl_cons]
   rw [←refinesOne s i g ok.1]; exact ih _ (goodAfter s i g ok.1 ok.2.1) ok.2.2

theorem fromDeployment (is : List Input) (ok : Admitted initial is) :
 observeState (is.foldl next initial)=is.foldl abstractNext (observeState initial) := by
 apply allEntries _ _ _ ok
 exact ⟨⟨by simp [initial],by simp [initial]⟩,emptySupport 40,.start _,by decide⟩

end PositionTree
#print axioms PositionTree.fromDeployment
