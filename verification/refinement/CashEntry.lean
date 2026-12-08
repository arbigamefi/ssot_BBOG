import HoldIdentity
import Owners
namespace CashEntry
open RawPrefix Stamped Ledger Withdrawal PositionTree PoolHistory

-- One token ledger per ERC20 address. A Vault can receive donations before or
-- after deployment and a single owner can have LP titles in several pools.
structure Accounts where
 tokenOf : Nat → Nat
 vaultOf : Nat → Nat
abbrev Cash := Nat → Nat → Nat
structure State where
 books : PoolHistory.State
 token : Cash

def wallet (a : Accounts) (s : State) (bank : Nat) : Wallet :=
 {s.books.wallets bank with vault:=s.token (a.tokenOf bank) (a.vaultOf bank),balances:=s.token (a.tokenOf bank)}

def transfer (f : Cash) (asset sender to amount : Nat) :=
 if sender=to then f else Bindings.put2 (Bindings.put2 f asset sender (f asset sender-amount))
   asset to (f asset to+amount)

def depositWallet (s : State) (b : Nat) (w : Wallet) (cash : Cash) : State :=
 ⟨{s.books with wallets:=setWallet s.books.wallets b w},cash⟩

def observes (s : State) (a : Accounts) (b : Nat) (v : Reads) (bankOK vaultOK : Bool) : Reads :=
 {v with bankCash:=if bankOK then some (s.token (a.tokenOf b) b) else none,
         vaultCash:=if vaultOK then some (s.token (a.tokenOf b) (a.vaultOf b)) else none,cap:=2^108-1}

structure Queries where
 bankBusy : Bool
 bankRead : Bool
 bankCashRead : Bool
 countRead : Bool
 vaultCashRead : Bool
 pending : Nat
 reserved : Nat
 otherDebt : Nat

def reads (s : State) (a : Accounts) (b : Nat) (q : Queries) :=
 observes s a b ⟨q.bankBusy,none,q.bankRead,q.countRead,none,q.pending,q.reserved,q.otherDebt,0⟩ q.bankCashRead q.vaultCashRead

def gate (s : State) (a : Accounts) (b : Nat) (q : Queries) := status s.books b (reads s a b q)

structure Tx where
 state : State
 ok : Bool

def revert (s : State) : Tx := ⟨s,false⟩

-- 'received' is the Vault's actual balanceOf observation after safeTransferFrom.
-- The funding token must debit precisely under the admitted USDC semantics.
def deposit (s : State) (a : Accounts) (b sender owner d now : Nat) (q : Queries)
 (paused receiverOk : Bool) (received : Option Nat) : Tx :=
 let w:=wallet a s b
 if paused || gate s a b q≠.ready || owner=0 || owner=b || owner=a.vaultOf b ||
    d=0 || root (view w.book.nodes)+q.pending+d>2^108-1 ||
    w.book.meta.nextId≥2^41 || w.epoch+1>max64 || now+86400>max64 ||
    d>w.balances sender || sender=a.vaultOf b || received≠some (w.vault+d) || !receiverOk
 then revert s else
 let x:=VaultEntry.mint w sender owner d now
 ⟨depositWallet s b x (transfer s.token (a.tokenOf b) sender (a.vaultOf b) d),true⟩

def exit (s : State) (a : Accounts) (b id who pct now : Nat) (q : Queries)
 (afterCash : Option (Nat × Nat)) : Tx :=
 let w:=wallet a s b
 let p:=VaultEntry.leaf id
 let d:=withdrawal (view (prepare w.book.nodes p (w.epoch+1))) p pct
 if id<2^40 || id≥2^41 || !canWithdraw w p who pct now (gate s a b q=.ready) d ||
    !exactCash w.vault (w.balances who) d afterCash || (d>0 && a.vaultOf b=who)
 then revert s else
 ⟨depositWallet s b (publishExit w p who pct now d) (transfer s.token (a.tokenOf b) (a.vaultOf b) who d),true⟩

def externalTransfer (s : State) (asset sender to d : Nat) : Tx :=
 if s.token asset sender<d then revert s else ⟨{s with token:=transfer s.token asset sender to d},true⟩

theorem assetMoves (f : Cash) (asset sender to d : Nat) (neq : sender≠to) (has : d≤f asset sender) :
 transfer f asset sender to d asset to=f asset to+d ∧ transfer f asset sender to d asset sender+d=f asset sender ∧
 (∀ x,x≠sender → x≠to → transfer f asset sender to d asset x=f asset x) := by
 simp [transfer,neq,Ne.symm neq,Bindings.put2,Bindings.put,Nat.sub_add_cancel has]
 intro x p q;simp [p,q]

theorem gates (s : State) (a : Accounts) (b : Nat) (q : Queries)
 (unbooked : s.books.funds.publicBook.unbooked b≠0) : gate s a b q≠.ready := by
 intro ready
 unfold gate status at ready
 simp only [unbooked,if_false] at ready
 repeat' first | split at ready | contradiction
 all_goals simp_all [observes,reads]
 all_goals repeat' split at ready <;> contradiction

theorem depositBlocked (s : State) (a : Accounts) (b sender owner d now : Nat) (q : Queries)
 (paused receiver : Bool) (obs : Option Nat) (count : s.books.funds.publicBook.unbooked b≠0) :
 deposit s a b sender owner d now q paused receiver obs=revert s := by
 simp [deposit,gates s a b q count]

theorem exitBlocked (s : State) (a : Accounts) (b id who pct now : Nat) (q : Queries) (obs)
 (count : s.books.funds.publicBook.unbooked b≠0) : exit s a b id who pct now q obs=revert s := by
 simp [exit,canWithdraw,gates s a b q count]

theorem surplusNotAClaim (s : State) (a : Accounts) (b id who pct now d : Nat) (q : Queries)
 (obs : Option (Nat × Nat)) (amount : d=withdrawal (view (prepare (wallet a s b).book.nodes (VaultEntry.leaf id)
 ((wallet a s b).epoch+1))) (VaultEntry.leaf id) pct)
 (positive : d>0) (accepted : (exit s a b id who pct now q obs).ok=true) :
 let u:=(exit s a b id who pct now q obs).state
 u.token (a.tokenOf b) who=s.token (a.tokenOf b) who+d ∧
 u.token (a.tokenOf b) (a.vaultOf b)+d=s.token (a.tokenOf b) (a.vaultOf b) := by
 simp only [exit,←amount] at accepted ⊢;split at accepted
 · cases accepted
 · rename_i valid
   rw [if_neg valid]
   simp only [Bool.or_eq_true,Bool.not_eq_true',decide_eq_true_eq,not_or,Bool.and_eq_true] at valid
   have cash:exactCash (wallet a s b).vault ((wallet a s b).balances who) d obs=true:=by
     simpa only [Bool.not_eq_false] using valid.1.2
   have other : a.vaultOf b≠who := by intro eqn;exact valid.2 ⟨positive,eqn⟩
   have funds:d≤(wallet a s b).vault:=by
     cases obs with
     | none=>simp [exactCash,Nat.ne_of_gt positive] at cash
     | some x=>cases x;simp [exactCash,Nat.ne_of_gt positive] at cash;omega
   exact ⟨(assetMoves _ _ _ _ _ other funds).1,(assetMoves _ _ _ _ _ other funds).2.1⟩
end CashEntry
#print axioms CashEntry.depositBlocked
#print axioms CashEntry.exitBlocked
#print axioms CashEntry.surplusNotAClaim

namespace CashEntry
open RawPrefix Stamped Ledger PositionTree Withdrawal PoolHistory VaultEntry
theorem funded (s : State) (a : Accounts) (b sender owner d now : Nat) (q : Queries)
 (paused receiver : Bool) (obs : Option Nat) (ok : (deposit s a b sender owner d now q paused receiver obs).ok=true) :
 gate s a b q=.ready ∧ paused=false ∧ receiver=true ∧ d>0 ∧
 let w:=wallet a s b
 let v:=(deposit s a b sender owner d now q paused receiver obs).state
 VaultEntry.Call w (v.books.wallets b) (.mint (VaultEntry.leaf w.book.meta.nextId) owner d now (w.epoch+1)) ∧
 v.token (a.tokenOf b) (a.vaultOf b)=s.token (a.tokenOf b) (a.vaultOf b)+d := by
 simp only [deposit] at ok ⊢
 split at ok
 · cases ok
 · rename_i pass;rw [if_neg pass]
   simp only [Bool.or_eq_true,Bool.not_eq_true',decide_eq_true_eq,not_or] at pass
   rcases pass with ⟨⟨⟨⟨⟨⟨⟨⟨⟨⟨⟨⟨⟨p,g⟩,valid⟩,_⟩,_⟩,pos⟩,_⟩,cursor⟩,clock⟩,time⟩,funds⟩,neq⟩,_⟩,good⟩
   refine ⟨Classical.byContradiction g,by simpa using p,by simpa using good,Nat.pos_of_ne_zero pos,?_,?_⟩
   · simp only [depositWallet,setWallet,if_true]
     apply VaultEntry.Call.deposit <;> omega
   · exact (assetMoves _ _ _ _ _ neq (Nat.le_of_not_gt funds)).1

set_option maxRecDepth 4096 in
theorem withdrawn (s : State) (a : Accounts) (b id who pct now : Nat) (q : Queries)
 (obs : Option (Nat × Nat)) (ok : (exit s a b id who pct now q obs).ok=true) :
 let w:=wallet a s b
 let result:=(exit s a b id who pct now q obs).state
 gate s a b q=.ready ∧ VaultEntry.Call w (result.books.wallets b)
  (.withdraw (VaultEntry.leaf id) id who pct now (w.epoch+1)) := by
 simp only [exit] at ok ⊢;split at ok
 · cases ok
 · rename_i pass;rw [if_neg pass]
   simp only [Bool.or_eq_true,Bool.not_eq_true',decide_eq_true_eq,not_or] at pass
   obtain ⟨⟨⟨⟨low,hi⟩,can⟩,cash⟩,_⟩:=pass
   simp only [Bool.not_eq_false] at can cash
   have works:=can
   simp only [canWithdraw,Bool.and_eq_true,decide_eq_true_eq] at works
   refine ⟨works.1.1.1.1.1.1.1.1.2,?_⟩
   simp only [depositWallet,setWallet,if_true]
   have call:=VaultEntry.Call.withdraw (w:=wallet a s b) id who pct now (gate s a b q=.ready) obs
    (Bool.and_eq_true_iff.mpr ⟨can,cash⟩) (VaultEntry.leafIndex (by omega) (by omega))
   simpa only [exitCall,can,cash,Bool.and_self,if_true] using call
end CashEntry
#print axioms CashEntry.funded
#print axioms CashEntry.withdrawn

namespace CashEntry
open Stamped Ledger Withdrawal
-- Sufficient conditions in terms of on-chain ownership, time, account reads
-- and the two net token deltas. Arbitrary initial cash and external donations are allowed.
theorem exitReturns (s : State) (a : Accounts) (b id who pct now : Nat) (q : Queries)
 (range : 2^40≤id ∧ id<2^41) (ready : gate s a b q=.ready)
 (own : (wallet a s b).book.meta.owners id=some who) (valid : who≠0 ∧ who≠a.vaultOf b)
 (stamp : (readSlot (wallet a s b).book.nodes (VaultEntry.leaf id)).epoch≠0)
 (size : 0<pct ∧ pct≤one) (mature : (wallet a s b).book.meta.maturity id≤now)
 (solvent : (wallet a s b).book.meta.locked≤RawPrefix.root (view (wallet a s b).book.nodes))
 (time : (wallet a s b).epoch+2≤max64 ∧ (pct=one ∨ now+86400≤max64))
 (d : Nat) (amount : d=withdrawal (view (prepare (wallet a s b).book.nodes (VaultEntry.leaf id)
 ((wallet a s b).epoch+1))) (VaultEntry.leaf id) pct)
 (available : d≤RawPrefix.root (view (wallet a s b).book.nodes)-(wallet a s b).book.meta.locked)
 (close_ : d>0 ∨ pct=one) (balance : d≤(wallet a s b).vault) :
 (exit s a b id who pct now q (some ((wallet a s b).vault-d,(wallet a s b).balances who+d))).ok=true := by
 have k:=VaultEntry.leafIndex range.1 range.2
 have delta : (wallet a s b).vault-((wallet a s b).vault-d)=d := by omega
 simp [exit,←amount,canWithdraw,exactCash,range.1,range.2,ready,k,own,valid.1,Ne.symm valid.2,stamp,
       size.1,size.2,mature,solvent,time.1,time.2,available,close_,delta]
 split
 · change 1099511627776≤id ∧ id<2199023255552 at range <;> omega
 · rfl
end CashEntry
#print axioms CashEntry.exitReturns
