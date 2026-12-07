import EntryHistory
import VaultEntry
namespace PoolHistory
open Calls Bindings PublicState Payments PositionTree Withdrawal Ledger

-- The Bank and Vault see the same authenticated hold and cost in the nested call.
-- Unrelated LP-only transitions can change cash and title while that hold is live.
structure State where
 funds : Payments.State
 wallets : Nat → Wallet

def setWallet (ws : Nat → Wallet) (b : Nat) (w : Wallet) := fun j=>if j=b then w else ws j

def agrees (s : State) := ∀ b,(s.wallets b).book.meta.locked=s.funds.publicBook.vault b

def start (walletCash : Nat → Nat → Nat) : State :=
 ⟨Payments.initial,fun b=>VaultEntry.start (walletCash b)⟩

-- Successful-path effects. Numeric and source guards for each Vault call are
-- those of VaultEntry.Call; a rejected enclosing transaction restores both books.
def lpOnly : Input → Prop
 | .open .. | .finish .. => False
 | _ => True

inductive Effect : State → State → Prop
 | place (s : State) (l : Link) (stake : Nat)
   (fresh : s.funds.publicBook.b.byRequest l.consumer l.request=none) (nonzero : l.request≠0) :
   Effect s ⟨born s.funds l stake,setWallet s.wallets l.bank
    (VaultEntry.hold (s.wallets l.bank) s.funds.publicBook.b.nextId stake (stake+l.lock))⟩
 | receive (s : State) (i : Nat) (word : Option Nat) :
   Effect s ⟨other s.funds i word,s.wallets⟩
 | finish (s : State) (i : Nat) (t : Terminal) (net refund fees awards : Nat) (sent : Bool)
   (h : Hold) (hit : ((s.wallets (s.funds.publicBook.rows i).bound.bank).book.book i)=.held h)
   (same : h.reserved-h.stake=(s.funds.publicBook.rows i).bound.lock)
   (tracked : i∈s.funds.publicBook.ids)
   (moves : Dispatch.close (s.funds.publicBook.rows i) t≠s.funds.publicBook.rows i) :
   Effect s ⟨record s.funds i t net refund sent,setWallet s.wallets (s.funds.publicBook.rows i).bound.bank
   (VaultEntry.finish (s.wallets (s.funds.publicBook.rows i).bound.bank) i
      (if t=.settled then net+refund+fees+awards else h.stake))⟩
 | lp (s : State) (b : Nat) (next_ : Wallet) (a : Input)
   (op : VaultEntry.Call (s.wallets b) next_ a)
   (standard : lpOnly a) :
   Effect s ⟨s.funds,setWallet s.wallets b next_⟩

theorem finishedLock (w : Wallet) (i cost : Nat) (h : Hold) (saved : w.book.book i=.held h) :
 (VaultEntry.finish w i cost).book.meta.locked=w.book.meta.locked-(h.reserved-h.stake) := by
 simp only [VaultEntry.finish,next,update,commands,saved,PositionTree.execute,settlement];split <;> rfl

theorem StorageHistoryEdit (s : PublicState.State) (i : Nat) (w : Option Nat) :
 (edit s i (match w with | none=>.log | some x=>.receive x)).vault=s.vault := by
 by_cases mem : i∈s.ids <;> by_cases wait : (s.rows i).vrf=.awaiting <;> cases w <;> simp [edit,mem,wait,changeRow]

theorem preserves {s u} (step : Effect s u) (before : agrees s) : agrees u := by
 unfold agrees at before
 intro b
 cases step with
 | place l stake fresh nonzero =>
   by_cases eqn:b=l.bank <;> simp [born,openAt,fresh,nonzero,Requests.insert,setWallet,VaultEntry.hold,next,update,PositionTree.execute,commands,applyPhysical,nextMeta,plus,eqn,eq_comm,before,Nat.add_sub_cancel_left] <;> omega
 | receive i word =>
   have h:=StorageHistoryEdit s.funds.publicBook i word
   exact (before b).trans (congrFun h.symm b)
 | finish i t n f fees awards sent h saved lock tracked moves =>
   by_cases eqn:b=(s.funds.publicBook.rows i).bound.bank
   · subst b;simp [setWallet,record,tracked,moves,edit,changeRow,minus,finishedLock _ _ _ h saved,lock,before]
   · simp [setWallet,record,tracked,moves,edit,changeRow,minus,eqn,Ne.symm eqn,before]
 | lp bank w a op kind =>
   have h:=VaultEntry.projected op
   have same:w.book.meta.locked=(s.wallets bank).book.meta.locked:=by
     rw [h]; cases a with
     | mint | move | aborted =>rfl
     | «open» | finish =>contradiction
     | withdraw =>simp only [next,update,commands,PositionTree.execute,List.foldl_cons,List.foldl_nil,applyPhysical,nextMeta];split <;> rfl
   by_cases eqn:b=bank
   · subst b;simpa [setWallet] using same.trans (before bank)
   · simpa [setWallet,eqn] using before b


inductive History : State → State → Prop
 | empty (s) : History s s
 | step {s u} : Effect s u → History s u
 | seq {s u v} : History s u → History u v → History s v
 | rollback {s u} : History s u → History s s

theorem linkedLocks {u} (cash : Nat → Nat → Nat) (h : History (start cash) u) : agrees u := by
 have all {s v} (r : History s v) (ok : agrees s) : agrees v := by
   induction r with
   | empty | rollback =>exact ok
   | step c=>exact preserves c ok
   | seq _ _ ih jh=>exact jh (ih ok)
 exact all h (fun _=>rfl)

end PoolHistory
#print axioms PoolHistory.linkedLocks
namespace PoolHistory
open Calls Payments PublicState RawPrefix Stamped Withdrawal
-- Source order matters for the reported status. An unavailable Vault balance
-- read, for instance, supersedes a Busy result returned by the Bank.
inductive Status | ready | busy | invalid | unavailable | unbooked deriving DecidableEq
structure Reads where
 bankBusy : Bool
 bankCash : Option Nat
 bankRead : Bool
 countRead : Bool
 vaultCash : Option Nat
 pending : Nat
 reserved : Nat
 otherDebt : Nat
 cap : Nat

def status (s : State) (b : Nat) (v : Reads) : Status :=
 let root:=RawPrefix.root (view (s.wallets b).book.nodes)
 let lock:=(s.wallets b).book.meta.locked
 let bank:=if v.bankBusy then Status.busy else match v.bankCash with
   | none=>.unavailable
   | some cash=>if cash<v.pending+v.otherDebt then .invalid else if !v.countRead then .unavailable
                else if s.funds.publicBook.unbooked b=0 then .ready else .unbooked
 if !v.bankRead then .unavailable
 else if root>v.cap || root+v.pending>v.cap || v.reserved<v.pending || v.reserved-v.pending≠lock || lock>root then .invalid
 else match v.vaultCash with | none=>.unavailable | some cash=>if cash<root then .invalid else bank

theorem readyUsesEveryHold (s : State) (b : Nat) (v : Reads) (pub : Correct s.funds.publicBook)
 (ok : status s b v=.ready) :
 s.funds.publicBook.unbooked b=0 ∧ total s.funds.publicBook.rows s.funds.publicBook.ids true b=0 ∧
 v.reserved-v.pending=(s.wallets b).book.meta.locked ∧ v.bankBusy=false ∧
 v.bankRead=true ∧ v.countRead=true := by
 unfold status at ok
 repeat' first | split at ok | contradiction
 all_goals simp_all [Bool.or_eq_true,not_or,←pub.counts]
 all_goals repeat' split at ok <;> simp_all [not_or,←pub.counts]

def cashExit (s : State) (b id who pct now : Nat) (v : Reads) (obs : Option (Nat × Nat)) :=
 Withdrawal.exitCall (s.wallets b) (VaultEntry.leaf id) who pct now (status s b v=.ready) obs

theorem paidAfterHistory {v is} (cash : Nat → Nat) (h : VaultEntry.Frame (VaultEntry.start cash) v is)
 (id who pct now : Nat) (ready : Bool) (obs : Option (Nat × Nat))
 (index : Ledger.indexOf (VaultEntry.leaf id)=id) :
 let expected:=is.foldl PositionTree.abstractNext (PositionTree.observeState PositionTree.initial)
 let pay:=amountAt expected.tree (VaultEntry.leaf id) (root expected.tree)*pct/Withdrawal.one
 let u:=exitCall v (VaultEntry.leaf id) who pct now ready obs
 u=v ∨ (u.balances who=v.balances who+pay ∧ u.vault+pay=v.vault ∧
   u.book.meta.owners id=(if pct=Withdrawal.one then none else some who)) := by
 have good:=VaultEntry.fromConstructor cash h
 have owner:=Withdrawal.ownerPaid v (VaultEntry.leaf id) who pct now ready obs
 rw [←good.2];dsimp only [PositionTree.observeState];rcases owner with rejected|done_
 · exact .inl rejected
 · rw [index] at done_;exact .inr ⟨done_.2.2.2.1,done_.2.2.2.2.1,done_.2.2.2.2.2.2.1⟩
end PoolHistory
#print axioms PoolHistory.readyUsesEveryHold
#print axioms PoolHistory.paidAfterHistory
