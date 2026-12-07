import StorageHistory
import PoolHistory
namespace HoldIdentity
open Calls Bindings Requests PublicState Payments PositionTree Withdrawal PoolHistory
def Active (s : PoolHistory.State) :=
 ∀ i l,s.funds.publicBook.b.byPosition i=some l → (s.funds.publicBook.rows i).hold=true →
 ∃ h,(s.wallets l.bank).book.book i=.held h ∧ h.stake=s.funds.stakes i ∧ h.reserved=h.stake+l.lock

theorem localKeeps (s : PositionTree.State) (a : Input) (local_ : PoolHistory.lpOnly a) :
 (next s a).book=s.book := by cases a <;> first | rfl | contradiction

theorem receives {s : PublicState.State} (i j : Nat) (seed : Option Nat) :
 let u:=edit s i (match seed with | none=>.log | some x=>.receive x)
 u.b=s.b ∧ (u.rows j).hold=(s.rows j).hold := by
 by_cases mem:i∈s.ids <;> by_cases same:j=i <;> by_cases wait:(s.rows i).vrf=.awaiting <;>
 cases seed <;> simp [edit,mem,same,wait,changeRow,setRow,transition] <;> split <;> rfl

theorem activeAfter {s u : PoolHistory.State} (step : Effect s u) (prior : Active s)
 (ok : StateOK s.funds) : Active u := by
 intro j k found alive
 cases step with
 | place l stake fresh nonzero =>
   have advance : (openAt s.funds.publicBook l).b.nextId≠s.funds.publicBook.b.nextId := by
     simp [openAt,fresh,nonzero,Requests.insert]
   by_cases target:j=s.funds.publicBook.b.nextId
   · subst j;simp [born,advance,openAt,fresh,nonzero,Requests.insert,Bindings.put] at found
     subst k;refine ⟨⟨(s.wallets l.bank).book.last,stake,stake+l.lock⟩,?_,?_,rfl⟩
     · simp [setWallet,VaultEntry.hold,afterHold]
     · simp [born,advance,Bindings.put]
   · have stable:=StorageHistory.birthOther s.funds l stake j target
     rw [stable.1] at found;rw [stable.2] at alive
     obtain ⟨h,hit,st,kVal⟩:=prior _ _ found alive
     refine ⟨h,?_,?_,kVal⟩
     · by_cases same:k.bank=l.bank
       · simpa [setWallet,same,VaultEntry.hold,next,update,PositionTree.put,target] using hit
       · simpa [setWallet,same] using hit
     · simpa [born,advance,Bindings.put,target] using st
 | receive i seed =>
   have eqn:=receives (s:=s.funds.publicBook) i j seed
   change (edit _ i _).b.byPosition j=_ at found
   change ((edit _ i _).rows j).hold=true at alive
   exact prior _ _ ((congrArg (fun b:Requests.Book=>b.byPosition j) eqn.1).symm.trans found) (eqn.2.symm.trans alive)
 | finish i kind n f fees awards sent h saved lock tracked moves =>
   have tgt:Dispatch.close (s.funds.publicBook.rows i) kind ≠ s.funds.publicBook.rows i:=moves
   by_cases same:j=i
   · subst j;have closed:=(shape _ _ moves).1
     simp [record,tracked,moves,edit,changeRow,setRow] at alive
     rw [closed] at alive;cases alive
   · have unchanged:=StorageHistory.terminalOther s.funds i j kind n f sent same
     rw [unchanged.1] at found;rw [unchanged.2] at alive
     obtain ⟨hh,hit,stake,amount⟩:=prior _ _ found alive
     refine ⟨hh,?_,?_,amount⟩
     · by_cases bank:k.bank=(s.funds.publicBook.rows i).bound.bank
       · simpa [setWallet,bank,VaultEntry.finish,next,update,PositionTree.put,same] using hit
       · simpa [setWallet,bank] using hit
     · simpa [record,tracked,moves] using stake
 | lp b w a c standard =>
   obtain ⟨h,hit,stake,reserve⟩:=prior _ _ found alive
   refine ⟨h,?_,stake,reserve⟩
   by_cases bank:k.bank=b
   · simpa [setWallet,bank,VaultEntry.projected c,localKeeps _ _ standard] using hit
   · simpa [setWallet,bank] using hit

theorem okAfter {s u : PoolHistory.State} (step : Effect s u) (prior : StateOK s.funds) : StateOK u.funds := by
 cases step with
 | place =>exact bornOk _ prior _ _
 | receive =>exact otherOk _ prior _ _
 | finish =>exact recordOk _ prior _ _ _ _ _
 | lp =>exact prior

theorem fromEmpty {s} (cash : Nat → Nat → Nat) (history : PoolHistory.History (PoolHistory.start cash) s) :
 Active s ∧ StateOK s.funds := by
 have walk {u v} (p : PoolHistory.History u v) (a : Active u) (ok : StateOK u.funds) :
    Active v ∧ StateOK v.funds := by
   induction p with
   | empty | rollback =>exact ⟨a,ok⟩
   | step c=>exact ⟨activeAfter c a ok,okAfter c ok⟩
   | seq _ _ ih jh=>have first:=ih a ok;exact jh first.1 first.2
 exact walk history (by intro _ _ hit;cases hit) ⟨initialOk,by intro i;rfl,by intros;rfl⟩

-- Discharge the finish preconditions by the same history that produced the hold.
theorem sourceLock {s} (cash : Nat → Nat → Nat) (history : PoolHistory.History (PoolHistory.start cash) s)
 (id : Nat) (t : Terminal) (tracked : id∈s.funds.publicBook.ids)
 (closes : Dispatch.close (s.funds.publicBook.rows id) t≠s.funds.publicBook.rows id) :
 ∃ h,(s.wallets (s.funds.publicBook.rows id).bound.bank).book.book id=.held h ∧
 h.stake=s.funds.stakes id ∧ h.reserved-h.stake=(s.funds.publicBook.rows id).bound.lock := by
 obtain ⟨active,ok⟩:=fromEmpty cash history
 obtain ⟨l,hit⟩:=(ok.1.keys id).1 tracked
 obtain ⟨h,held,stake,amount⟩:=active id l hit (shape _ _ closes).2.1
 rw [ok.1.binding _ _ hit];exact ⟨h,held,stake,by change h.reserved-h.stake=l.lock;omega⟩
end HoldIdentity
#print axioms HoldIdentity.sourceLock
