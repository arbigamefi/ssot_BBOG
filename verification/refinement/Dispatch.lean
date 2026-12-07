import Calls
namespace Dispatch
open Calls

-- Inputs describe outcomes of real external frames. A failed descendant restores
-- its entry state; a failed enclosing transaction also discards successful descendants.
inductive Action where
 | place (b : Bound) (feesAndHoldSucceeded : Bool)
 | wrapper (seed : Nat) (authenticated delivered settled : Bool)
 | retry (delivered settled : Bool)
 | finalize (settled : Bool)
 | refund (deadline passed : Bool)
 | voidCall (eligible enoughGas normalSucceeded voidSucceeded : Bool)
 | other

def close (r : Row) (t : Terminal) : Row :=
 transition r (.finish t r.bound.hub r.bound.bank r.bound.payer r.bound.request)
def attempt (r : Row) (ok : Bool) (t : Terminal) := if ok then close r t else r
def callback (r : Row) (deliver ok : Bool) : Row :=
 if deliver && r.vrf=.received then attempt (transition r .logSeed) ok .settled else r

def dispatch (r : Row) : Action → Row
 | .place b ok => if ok then transition r (.open b) else r
 | .wrapper seed auth delivered ok =>
    if auth && r.vrf=.awaiting then callback (transition r (.receive seed)) delivered ok else r
 | .retry delivered ok => callback r delivered ok
 | .finalize ok => if ok && r.vrf=.received then close (transition r .logSeed) .settled else r
 | .refund time ok => attempt r (time && ok) .refunded
 | .voidCall time gas normal voided =>
    if time && gas && r.vrf=.received then
      if normal then close (transition r .logSeed) .settled
      else if voided then close (transition r .logSeed) .voided else r
    else r
 | .other => r

theorem closes {r} (h : Valid r) (t) : Valid (close r t) := preserved h _
theorem attempts {r} (h : Valid r) (ok) (t) : Valid (attempt r ok t) := by cases ok <;> simp [attempt,h,closes h]
theorem callbacks {r} (h : Valid r) (deliver ok) : Valid (callback r deliver ok) := by
 unfold callback; split
 · exact attempts (preserved h _) _ _
 · exact h
theorem entryValid {r} (h : Valid r) (act) : Valid (dispatch r act) := by
 cases act <;> simp only [dispatch]
 all_goals repeat' split
 all_goals first | exact h | apply callbacks (preserved h _) | apply callbacks h | apply closes (preserved h _) | apply preserved h | apply attempts h

-- Subframes can run nested actions on other positions; commit/failure includes the
-- whole map. Position keys are Router IDs, separate from wrapper request IDs.
inductive Invocation where
 | entry (id : Nat) (a : Action)
 | thenDo (a b : Invocation)
 | frame (ok : Bool) (a : Invocation)

def invoke (w : World) : Invocation → World
 | .entry i a => fun j=>if j=i then dispatch (w i) a else w j
 | .thenDo a b => invoke (invoke w a) b
 | .frame ok a => if ok then invoke w a else w

theorem callsAndRollback (c : Invocation) (w : World) (v : ∀ i, Valid (w i)) :
 ∀ i, Valid (invoke w c i) := by
 induction c generalizing w with
 | entry i a => intro j; simp only [invoke]; split <;> first | exact entryValid (v i) a | exact v j
 | thenDo a b ih jh => exact jh _ (ih w v)
 | frame ok _ ih => cases ok <;> simp [invoke,ih w v,v]

theorem noSecondBooking (c : Invocation) (w : World) (v : ∀ i, Valid (w i)) (i) :
 (invoke w c i).booked≤1 := (uniqueBooking (callsAndRollback _ _ v i)).1

end Dispatch
#print axioms Dispatch.callsAndRollback
#print axioms Dispatch.noSecondBooking
