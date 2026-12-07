import PublicState
namespace Payments
open Calls Bindings PublicState
structure Payment where
 payer : Nat
 bank : Nat
 due : Nat
 direct : Bool
 reason : Terminal
 deriving DecidableEq
structure State where
 publicBook : PublicState.State
 stakes : Nat → Nat
 paid : Nat → List Payment
 cashPaid : Nat → Nat → Nat
 payable : Nat → Nat → Nat

def initial : State := ⟨PublicState.initial,fun _=>0,fun _=>[],fun _ _=>0,fun _ _=>0⟩
def written (s : State) := ∀ i,(s.paid i).length=(s.publicBook.rows i).booked
def StateOK (s : State) := Correct s.publicBook ∧ written s ∧ ∀ i,i∉s.publicBook.ids → s.paid i=[]

def born (s : State) (l : Link) (stake : Nat) :=
 let updated:=openAt s.publicBook l
 if updated.b.nextId=s.publicBook.b.nextId then s else
 {s with publicBook:=updated,stakes:=Bindings.put s.stakes s.publicBook.b.nextId stake}

def record (s : State) (id : Nat) (t : Terminal) (net refund : Nat) (sent : Bool) :=
 let pub:=s.publicBook
 let r:=pub.rows id
 let h:=r.bound
 let due:=if t=.settled then net+refund else s.stakes id
 let direct:=t≠.voided && sent
 let event:=Payment.mk h.payer h.bank due direct t
 let updated:=edit pub id (.settle t)
 if id∈pub.ids && Dispatch.close r t≠r then
 {s with
  publicBook:=updated
  paid:=Bindings.put s.paid id (event::s.paid id)
  cashPaid:=if direct then put2 s.cashPaid h.bank h.payer (s.cashPaid h.bank h.payer+due) else s.cashPaid
  payable:=if direct then s.payable else put2 s.payable h.bank h.payer (s.payable h.bank h.payer+due)}
 else s

def other (s : State) (id : Nat) (seed : Option Nat) : State :=
 {s with publicBook:=edit s.publicBook id (match seed with | none=>.log | some x=>.receive x)}

theorem bornOk (s : State) (ok : StateOK s) (l : Link) (stake : Nat) : StateOK (born s l stake) := by
 simp only [born];split
 · exact ok
 · rename_i advanced
   have valid:=openCorrect s.publicBook l ok.1
   refine ⟨valid,?_,?_⟩
   all_goals unfold openAt at advanced ⊢; split at advanced <;> simp_all only [if_true,if_false,not_true_eq_false]
   · intro i; by_cases same:i=s.publicBook.b.nextId
     · subst i;have none:=ok.2.2 _ (noFresh _ ok.1);simp [setRow,none,waiting]
     · simpa [setRow,same] using ok.2.1 i
   · intro i mem;apply ok.2.2; intro old; apply mem; exact List.mem_cons_of_mem _ old

theorem recordOk (s : State) (ok : StateOK s) (id : Nat) (t : Terminal) (n f : Nat) (sent : Bool) :
 StateOK (record s id t n f sent) := by
 simp only [record];split
 · rename_i both;simp only [Bool.and_eq_true,decide_eq_true_eq] at both
   obtain ⟨eqn,_,_⟩:=shape _ _ both.2
   refine ⟨editCorrect s.publicBook ok.1 id (.settle t),?_,?_⟩
   · intro i;by_cases same:i=id
     · subst i;simp [edit,both.1,both.2,changeRow,setRow,Bindings.put,ok.2.1 id]; rw [eqn]
     · simpa [edit,both.1,both.2,changeRow,setRow,Bindings.put,same] using ok.2.1 i
   · intro i missing
     simp [edit,both.1,both.2,changeRow] at missing
     have ne:i≠id:=by intro eq_;exact missing (eq_ ▸ both.1)
     simpa [Bindings.put,ne] using ok.2.2 i missing
 · exact ok

theorem otherOk (s : State) (ok : StateOK s) (id : Nat) (seed : Option Nat) : StateOK (other s id seed) := by
 refine ⟨editCorrect _ ok.1 _ _,?_,?_⟩
 · intro j; cases seed <;> simp only [other,edit] <;> repeat' split
   all_goals try simp_all [changeRow,setRow,transition,ok.2.1]
   all_goals repeat' split <;> try simp_all [ok.2.1,transition]
   all_goals exact ok.2.1 _
 · intro j miss; apply ok.2.2 j
   cases seed <;> simp only [other,edit] at miss <;> repeat' split at miss
   all_goals exact miss

inductive Trace
 | place (l : Link) (stake : Nat)
 | receive (id : Nat) (word : Option Nat)
 | terminal (id : Nat) (t : Terminal) (net refund : Nat) (sent : Bool)
 | seq (a b : Trace)
 | frame (ok : Bool) (p : Trace)

def run (s : State) : Trace → State
 | .place l stake => born s l stake
 | .receive id x =>other s id x
 | .terminal id t net refund sent =>record s id t net refund sent
 | .seq a b =>run (run s a) b
 | .frame ok p =>if ok then run s p else s

theorem anyFunds (s : State) (p : Trace) (ok : StateOK s) : StateOK (run s p) := by
 induction p generalizing s with
 | place =>exact bornOk _ ok _ _
 | receive =>exact otherOk _ ok _ _
 | terminal =>exact recordOk _ ok _ _ _ _ _
 | seq a b ih jh =>exact jh _ (ih s ok)
 | frame yes a ih =>cases yes <;> simp [run,ih s ok,ok]

theorem oncePerPosition (p : Trace) (i : Nat) :
 let s:=run initial p
 (s.paid i).length≤1 ∧ (∀ b,s.publicBook.vault b=total s.publicBook.rows s.publicBook.ids false b ∧
 s.publicBook.unbooked b=total s.publicBook.rows s.publicBook.ids true b) := by
 have h:=anyFunds initial p ⟨initialOk,by intro i;rfl,by intros;rfl⟩
 dsimp only; rw [h.2.1 i];exact ⟨(uniqueBooking (h.1.rows i)).1,fun b=>⟨h.1.locks b,h.1.counts b⟩⟩

end Payments
#print axioms Payments.oncePerPosition
