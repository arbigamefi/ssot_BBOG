import Std

namespace Calls

inductive Terminal | settled | refunded | voided deriving DecidableEq
inductive Hub | none | pending | ready | done (reason : Terminal) deriving DecidableEq
inductive Request | none | awaiting | received | done (reason : Terminal) deriving DecidableEq
inductive Position | none | held | done (reason : Terminal) deriving DecidableEq
structure Bound where
  hub : Nat
  bank : Nat
  payer : Nat
  request : Nat
  lock : Nat
deriving DecidableEq
structure Row where
  bound : Bound
  hub : Hub
  vrf : Request
  pos : Position
  hold : Bool
  seed : Option Nat
  booked : Nat
deriving DecidableEq

def empty (b : Bound) : Row := ⟨b,.none,.none,.none,false,none,0⟩
def waiting (b : Bound) : Row := ⟨b,.pending,.awaiting,.held,true,none,0⟩
def received (b : Bound) (x : Nat) (logged : Bool) : Row :=
  ⟨b,if logged then .ready else .pending,.received,.held,true,some x,0⟩
def terminal (b : Bound) (t : Terminal) (s : Option Nat) : Row :=
  ⟨b,.done t,.done t,.done t,false,s,1⟩

inductive Event
  | open (newBinding : Bound)
  | receive (word : Nat)
  | logSeed
  | finish (t : Terminal) (caller bank payer req : Nat)
  | fail

def transition (r : Row) : Event → Row
  | .fail => r
  | .open b => if r.pos=.none && r.vrf=.none && r.hub=.none then waiting b else r
  | .receive x => if r.vrf=.awaiting then { r with vrf:=.received, seed:=some x } else r
  | .logSeed => if r.vrf=.received && r.hub=.pending then {r with hub:=.ready} else r
  | .finish t h b p q =>
    let authenticated := h=r.bound.hub && b=r.bound.bank && p=r.bound.payer && q=r.bound.request
    let permitted := if t=.refunded then r.hub=.pending && r.vrf=.awaiting
                     else (r.hub=.pending || r.hub=.ready) && r.vrf=.received
    if authenticated && permitted && r.pos=.held && r.hold then
      {r with hub:=.done t,vrf:=.done t,pos:=.done t,hold:=false,booked:=r.booked+1}
    else r

inductive Valid : Row → Prop
  | unused b : Valid (empty b)
  | pending b : Valid (waiting b)
  | pendingRandom b x : Valid (received b x false)
  | readyRandom b x : Valid (received b x true)
  | paid b x : Valid (terminal b .settled (some x))
  | voided b x : Valid (terminal b .voided (some x))
  | returned b : Valid (terminal b .refunded none)

theorem preserved {r : Row} (v : Valid r) (e : Event) : Valid (transition r e) := by
  cases e with
  | finish t h bank p q =>
    cases t <;> cases v <;> simp [transition,empty,waiting,received,terminal] <;>
      (first | constructor | split <;> constructor)
  | _ =>
    cases v <;> simp [transition,empty,waiting,received,terminal] <;> constructor

abbrev World := Nat → Row
def applyAt (w : World) (id : Nat) (e : Event) : World :=
  fun j => if j=id then transition (w j) e else w j

-- EVM call frames publish all state of a successful child or restore the saved state.
def publish (saved attempted : World) (success : Bool) := if success then attempted else saved

inductive Execution : World → World → Prop
  | nil (w) : Execution w w
  | step {w v} (past : Execution w v) (id e) : Execution w (applyAt v id e)
  | frame {w v z} (past : Execution w v) (child : Execution v z) (success : Bool) :
    Execution w (publish v z success)

theorem afterCalls {w v} (run : Execution w v) (initial : ∀ i, Valid (w i)) :
    ∀ i, Valid (v i) := by
  induction run with
  | nil => exact initial
  | step _ id e ih => intro i; unfold applyAt; split <;> simp_all [preserved]
  | frame _ _ ok old nested => cases ok <;> simp_all [publish]

theorem frameOther (w : World) (i j : Nat) (h : j≠i) (e : Event) :
    applyAt w i e j = w j := by simp [applyAt,h]

theorem uniqueBooking {r} (v : Valid r) : r.booked≤1 ∧
    (r.booked=1 ↔ ∃ t, r.hub=.done t ∧ r.pos=.done t ∧ r.vrf=.done t ∧ r.hold=false) := by
  cases v <;> simp [empty,waiting,received,terminal]

theorem terminalAbsorbs (b t s e) : transition (terminal b t s) e = terminal b t s := by
  cases e <;> simp [transition, terminal]

theorem seedKept (r : Row) (e : Event) (x : Nat) (valid : Valid r) (saved : r.seed=some x) :
    (transition r e).seed=some x := by
  cases valid <;> cases e <;> simp_all [transition,empty,waiting,received,terminal] <;> split <;> simp_all

def outstanding (r : Row) : Nat := if r.vrf=.received then 1 else 0
def bankCount (w : World) (ids : List Nat) (bank : Nat) : Nat :=
  (ids.map fun i => if (w i).bound.bank=bank then outstanding (w i) else 0).sum

theorem otherBank (w : World) (i : Nat) (e : Event) (bank : Nat) (ids : List Nat)
    (before : (w i).bound.bank ≠ bank) (after_ : (transition (w i) e).bound.bank ≠ bank) :
    bankCount (applyAt w i e) ids bank=bankCount w ids bank := by
  unfold bankCount
  induction ids with
  | nil => rfl
  | cons j js ih =>
    simp only [List.map_cons,List.sum_cons]
    rw [ih]
    by_cases eq : j=i <;> simp_all [applyAt]

end Calls
#print axioms Calls.afterCalls
#print axioms Calls.uniqueBooking
#print axioms Calls.seedKept
#print axioms Calls.terminalAbsorbs
#print axioms Calls.otherBank

namespace Calls

-- View a bank counter as a sum of independent contributions. Both the
-- before/after and the frame terms are in Nat, with no subtraction underflow.
def contribution (bank : Nat) (r : Row) := if r.bound.bank=bank then outstanding r else 0

theorem counterDelta (w : World) (id bank : Nat) (e : Event) (ids : List Nat) :
    bankCount (applyAt w id e) ids bank + ids.count id * contribution bank (w id)
      = bankCount w ids bank + ids.count id * contribution bank (transition (w id) e) := by
  induction ids with
  | nil => simp [bankCount]
  | cons j js ih =>
    change contribution bank (applyAt w id e j) + bankCount (applyAt w id e) js bank + _ =
           contribution bank (w j) + bankCount w js bank + _
    by_cases same : j=id
    · subst j
      simp only [List.count_cons_self,Nat.add_mul,Nat.one_mul]
      have hit : applyAt w id e id=transition (w id) e := by simp [applyAt]
      rw [hit]; omega
    · simp [List.count_cons, same, frameOther _ _ _ same] <;> omega

def locked (r : Row) := if r.hold then r.bound.lock else 0
def charge (r : Row) := if r.pos=.held then r.bound.lock else 0

theorem lockFrame {r : Row} (well : Valid r) : locked r=charge r := by
  cases well <;> rfl

theorem lockReleased (r : Row) (t : Terminal) (h b p q : Nat)
    (effect : (transition r (.finish t h b p q)).booked>r.booked) :
    locked r=r.bound.lock ∧ locked (transition r (.finish t h b p q))=0 ∧
    h=r.bound.hub ∧ b=r.bound.bank ∧ p=r.bound.payer ∧ q=r.bound.request := by
  cases t <;> simp [transition] at effect ⊢ <;> split at effect <;> simp_all [locked]

end Calls
#print axioms Calls.counterDelta
#print axioms Calls.lockReleased
