import PositionTree
namespace Withdrawal
open RawPrefix Ledger Stamped PositionTree
def one : Nat := 10^12
def max64 : Nat := 2^64-1

theorem effective (t : Tree) (p : Path) (a : Nat) :
 target (distributeView (setRoot t a) p) p=amountAt t p a := by
 induction p generalizing t a with
 | nil =>cases t <;> simp [setRoot,distributeView,target,root,amountAt]
 | cons b p ih =>
   cases t with
   | leaf =>cases b <;> simp [setRoot,distributeView,target,root,amountAt]
   | node v l r =>
     cases b
     · simpa only [setRoot,distributeView,target,Bool.false_eq_true,Bool.true_eq,↓reduceIte,amountAt,HeapTree.left,HeapTree.right,PrefixAllocation.portion] using ih l (HeapTree.left a (root l) (root r))
     · simpa only [setRoot,distributeView,target,Bool.false_eq_true,Bool.true_eq,↓reduceIte,amountAt,HeapTree.left,HeapTree.right,PrefixAllocation.portion] using ih r (HeapTree.right a (root l) (root r))

theorem quoted (t : Nodes) (p : Path) (e pct : Nat) :
 withdrawal (view (prepare t p e)) p pct=amountAt (view t) p (root (view t))*pct/one := by
 rw [materialize]; unfold withdrawal
 have quote:=effective (view t) p (root (view t))
 rw [setSame] at quote
 rw [quote];rfl

structure Wallet where
 book : PositionTree.State
 approvals : Nat → Option Nat
 operators : Nat → Nat → Bool
 balances : Nat → Nat
 vault : Nat
 epoch : Nat

def withBalance (before : Nat → Nat) (id amt : Nat) := fun j=>if j=id then amt else before j
def allowedTransfer (w : Wallet) (id owner caller : Nat) :=
 caller≠0 && (caller=owner || w.approvals id=some caller || w.operators owner caller)

def transfer (w : Wallet) (id previous caller to : Nat) (recipientAccepted : Bool) : Wallet :=
 if w.book.meta.owners id=some previous && previous≠0 && to≠0 && allowedTransfer w id previous caller && recipientAccepted then
 {w with book:=next w.book (.move id to),approvals:=Ownership.assign w.approvals id none} else w

theorem transferred (w : Wallet) (id previous caller to : Nat) (exists_ : w.book.meta.owners id=some previous)
 (nonzero : previous≠0 ∧ to≠0) (approved : allowedTransfer w id previous caller=true) :
 let x:=transfer w id previous caller to true
 x.book.meta.owners id=some to ∧ x.approvals id=none ∧ x.book.nodes=w.book.nodes ∧
 x.book.meta.maturity=w.book.meta.maturity := by
 simp [transfer,exists_,nonzero.1,nonzero.2,approved,next,update,execute,commands,applyPhysical,physical,nextMeta,Ownership.assign]

-- A successful external transfer returns the two observed balances after transfer.
-- No external observation is needed for a zero-value full NFT closure.
def exactCash (available before d : Nat) (obs : Option (Nat × Nat)) :=
 d=0 || match obs with
 | none => false
 | some (v,r) => v≤available && available-v=d && r≥before && r-before=d

def readSlot : Nodes → Path → HeapTree.Slot
 | .node _ l r,b::p => readSlot (if b then r else l) p
 | t,_ => slot t

def canWithdraw (w : Wallet) (p : Path) (owner pct now : Nat) (ready : Bool) (d : Nat) :=
 let id:=indexOf p
 w.book.meta.owners id=some owner && owner≠0 && (readSlot w.book.nodes p).epoch≠0 &&
 ready && 0<pct && pct≤one && w.book.meta.maturity id≤now &&
 w.book.meta.locked≤root (view w.book.nodes) && d≤root (view w.book.nodes)-w.book.meta.locked &&
 (d>0 || pct=one) && w.epoch+2≤max64 && (pct=one || now+86400≤max64)

def publishExit (w : Wallet) (p : Path) (who pct now d : Nat) :=
 let id:=indexOf p
 {w with
  book:=next w.book (.withdraw p id who pct now (w.epoch+1))
  approvals:=if pct=one then Ownership.assign w.approvals id none else w.approvals
  balances:=withBalance w.balances who (w.balances who+d),vault:=w.vault-d,epoch:=w.epoch+2}

def exitCall (w : Wallet) (p : Path) (who pct now : Nat) (ready : Bool) (obs : Option (Nat × Nat)) :=
 let d:=withdrawal (view (prepare w.book.nodes p (w.epoch+1))) p pct
 if canWithdraw w p who pct now ready d && exactCash w.vault (w.balances who) d obs then
   publishExit w p who pct now d else w

theorem ownerPaid (w : Wallet) (p : Path) (who pct now : Nat) (ready : Bool) (obs : Option (Nat × Nat)) :
 let d:=amountAt (view w.book.nodes) p (root (view w.book.nodes))*pct/one
 let after_:=exitCall w p who pct now ready obs
 after_=w ∨ (w.book.meta.owners (indexOf p)=some who ∧ d≤root (view w.book.nodes)-w.book.meta.locked ∧
   w.book.meta.maturity (indexOf p)≤now ∧ after_.balances who=w.balances who+d ∧
   after_.vault+d=w.vault ∧ (∀ j,j≠who → after_.balances j=w.balances j) ∧
   after_.book.meta.owners (indexOf p)=(if pct=one then none else some who) ∧
   after_.book.meta.maturity (indexOf p)=(if pct=one then 0 else now+86400)) := by
 dsimp only; unfold exitCall; simp only [quoted]; split
 · rename_i ok; right
   simp only [Bool.and_eq_true] at ok
   have admit:=ok.1
   simp [canWithdraw] at admit
   let d:=amountAt (view w.book.nodes) p (root (view w.book.nodes))*pct/one
   have funds : d≤w.vault := by
     have cash:=ok.2
     change exactCash w.vault (w.balances who) d obs=true at cash
     cases obs with
     | none =>simp [exactCash] at cash;omega
     | some balances =>cases balances; simp [exactCash] at cash;omega
   rcases admit with ⟨⟨⟨⟨⟨⟨⟨⟨⟨⟨⟨holder,ownerNZ⟩,alive⟩,gate⟩,pos⟩,pctMax⟩,timeOk⟩,lockOk⟩,free⟩,amountOk⟩,epOk⟩,dateOk⟩
   refine ⟨holder,free,timeOk,?_,?_,?_,?_,?_⟩
   · simp [publishExit,withBalance]
   · exact Nat.sub_add_cancel funds
   · intro j ne; simp [publishExit,withBalance,ne]
   all_goals by_cases full : pct=one <;> simp_all [one,publishExit,next,update,execute,commands,applyPhysical,nextMeta,Ownership.assign,Ledger.deadline]
 · exact Or.inl rfl

theorem failedCash (w : Wallet) (p : Path) (who pct now : Nat) (ready : Bool) (obs : Option (Nat × Nat))
 (rejected : exactCash w.vault (w.balances who)
   (withdrawal (view (prepare w.book.nodes p (w.epoch+1))) p pct) obs=false) :
 exitCall w p who pct now ready obs=w := by simp [exitCall,rejected]

end Withdrawal
#print axioms Withdrawal.ownerPaid
#print axioms Withdrawal.failedCash
#print axioms Withdrawal.transferred
