import Payments
namespace EntryHistory
open Calls Bindings PublicState Payments
-- Routes are the active registry and immutable hub/consumer observations of this call.
structure Routes where
 poolBank : Nat → Nat
 allowed : Nat → Nat → Bool
 vrf : Nat → Nat
 consumer : Nat → Nat
 wrapper : Nat → Nat

structure Quote where
 net : Nat
 refund : Nat
 exactPayment : Bool
 bankReturned : Bool

inductive Method
 | place (hub pool sender wrapperRequest stake reserved : Nat) (childrenReturned : Bool)
 | callback (consumer request sender seed : Nat) (oneWord hubReturned : Bool) (q : Quote)
 | retry (consumer request : Nat) (hubReturned : Bool) (q : Quote)
 | finalize (hub id : Nat) (q : Quote)
 | refund (hub id : Nat) (pastDeadline : Bool) (q : Quote)
 | voidBet (hub id : Nat) (eligible enoughGas fallbackReturned : Bool) (q : Quote)

def emptyTrace := Trace.frame false (.receive 0 none)
def terminal (id : Nat) (kind : Terminal) (q : Quote) :=
 Trace.frame q.bankReturned (.terminal id kind q.net q.refund q.exactPayment)
def delivered (id : Nat) (returns : Bool) (q : Quote) :=
 Trace.frame returns (.seq (.receive id none) (terminal id .settled q))

-- Successful calls use the stored Router id, registered Bank, receiver and immutable
-- wrapper. An independent counterparty's return/revert is an input of its CALL frame.
def entry (r : Routes) (s : Payments.State) : Method → Trace
 | .place h pool sender req stake reserved ok =>
   let b:=r.poolBank pool
   let c:=r.vrf h
   .frame (ok && r.allowed pool h && r.consumer b=c && stake≤reserved)
     (.place ⟨h,b,c,req,sender,reserved-stake⟩ stake)
 | .callback c req sender seed oneWord hubOk q =>
   match s.publicBook.b.byRequest c req with
   | none =>emptyTrace
   | some id =>if sender=r.wrapper c && oneWord && (s.publicBook.rows id).vrf=.awaiting then
      .seq (.receive id (some seed)) (delivered id hubOk q) else emptyTrace
 | .retry c req hubOk q =>
   match s.publicBook.b.byRequest c req with
   | none=>emptyTrace
   | some id=>if (s.publicBook.rows id).vrf=.received then delivered id hubOk q else emptyTrace
 | .finalize h id q =>
   if (s.publicBook.rows id).bound.hub=h && (s.publicBook.rows id).vrf=.received then
   .frame q.bankReturned (.seq (.receive id none) (terminal id .settled q)) else emptyTrace
 | .refund h id past q =>
   if (s.publicBook.rows id).bound.hub=h && past then terminal id .refunded q else emptyTrace
 | .voidBet h id eligible gas fallback q =>
   if (s.publicBook.rows id).bound.hub=h && (s.publicBook.rows id).vrf=.received && eligible && gas then
     .frame (q.bankReturned || fallback) (.seq (.receive id none)
        (if q.bankReturned then terminal id .settled q else .terminal id .voided 0 0 false))
   else emptyTrace

inductive Stack
 | one (r : Routes) (m : Method)
 | seq (a b : Stack)
 | call (returns : Bool) (child : Stack)

def replay (s : Payments.State) : Stack → Payments.State
 | .one r m => run s (entry r s m)
 | .seq a b => replay (replay s a) b
 | .call ok a => if ok then replay s a else s

theorem covered (s : Payments.State) (v : StateOK s) (p : Stack) : StateOK (replay s p) := by
 induction p generalizing s with
 | one =>exact anyFunds _ _ v
 | seq a b ih jh =>exact jh _ (ih _ v)
 | call ok a ih =>cases ok <;> simp [replay,v,ih _ v]

theorem fullHistory (p : Stack) :
 let s:=replay Payments.initial p
 (∀ i,(s.paid i).length≤1) ∧ Requests.Inverse s.publicBook.b ∧ s.publicBook.ids.Nodup ∧
 (∀ i,i∈s.publicBook.ids ↔ ∃ l,s.publicBook.b.byPosition i=some l) ∧
 (∀ b,s.publicBook.vault b=total s.publicBook.rows s.publicBook.ids false b ∧
 s.publicBook.unbooked b=total s.publicBook.rows s.publicBook.ids true b) := by
 have h:=covered Payments.initial ⟨initialOk,by intro i;rfl,by intros;rfl⟩ p
 exact ⟨fun i=>by rw [h.2.1 i];exact (uniqueBooking (h.1.rows i)).1,h.1.index,h.1.distinct,h.1.keys,fun b=>⟨h.1.locks b,h.1.counts b⟩⟩

theorem payeeAndAmount (s : Payments.State) (i : Nat) (kind : Terminal) (q : Quote)
 (tracked : i∈s.publicBook.ids) (moves : Dispatch.close (s.publicBook.rows i) kind≠s.publicBook.rows i) :
 let b:=(s.publicBook.rows i).bound
 let due:=if kind=.settled then q.net+q.refund else s.stakes i
 let after_:=record s i kind q.net q.refund q.exactPayment
 let direct:=kind≠.voided && q.exactPayment
 after_.paid i=⟨b.payer,b.bank,due,direct,kind⟩::s.paid i ∧
 after_.cashPaid b.bank b.payer=s.cashPaid b.bank b.payer+(if direct then due else 0) ∧
 after_.payable b.bank b.payer=s.payable b.bank b.payer+(if direct then 0 else due) := by
 cases kind <;> cases paid:q.exactPayment <;> simp [record,tracked,moves,paid,Bindings.put2,Bindings.put]

-- Every intermediate projection includes the original position's binding, even
-- when an ancestor discards an otherwise completed child at its return boundary.
theorem writeOrder (t : Terminal) :
 TerminalProgram.operations t=([.hub,.pos,.unlock,.hold,.vrf] ++ (if t=.refunded then [] else [.count])) := by
 cases t <;> rfl

theorem partialFrame (t : Terminal) (s : TerminalCalls.Frame) :
 ((TerminalProgram.operations t).take 3).foldl (TerminalCalls.store t) s=
 ⟨{s.r with hub:=.done t,pos:=.done t},s.locked-s.r.bound.lock,s.count⟩ := by cases t <;> rfl

end EntryHistory
#print axioms EntryHistory.fullHistory
#print axioms EntryHistory.payeeAndAmount
#print axioms EntryHistory.writeOrder
#print axioms EntryHistory.partialFrame
