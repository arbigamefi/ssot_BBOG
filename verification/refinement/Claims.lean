import CashEntry
namespace Claims
open RawPrefix Stamped Ledger Withdrawal VaultEntry PoolHistory CashEntry

-- Debt can be claimed permissionlessly by a third party. Credit always goes
-- to the recorded player. NFT ownership or its operator permissions are irrelevant.
structure Balance where
 bankBefore : Nat
 playerBefore : Nat
 bankAfter : Nat
 playerAfter : Nat
 transferred : Bool

def acceptedCash (x : Balance) (d : Nat) :=
 if x.transferred then x.bankBefore≥x.bankAfter && x.bankBefore-x.bankAfter=d &&
   x.playerAfter≥x.playerBefore && x.playerAfter-x.playerBefore=d
 else x.bankBefore=x.bankAfter && x.playerBefore=x.playerAfter

theorem directExact (x : Balance) (d : Nat) (paid : x.transferred=true) (ok : acceptedCash x d=true) :
 x.bankBefore=x.bankAfter+d ∧ x.playerAfter=x.playerBefore+d := by
 simp [acceptedCash,paid] at ok;omega

theorem preservedOnRefusal (x : Balance) (d : Nat) (paid : x.transferred=false) (ok : acceptedCash x d=true) :
 x.bankBefore=x.bankAfter ∧ x.playerBefore=x.playerAfter := by simpa [acceptedCash,paid] using ok

-- Keep public getter names and asset addresses explicit. An already funded
-- owner, including one who received a prior game payout, starts from its real token balance.
def pay (s : CashEntry.State) (a : Accounts) (bank player d : Nat) (registered : Bool)
 (o : Balance) : Option Cash :=
 if !registered || o.bankBefore≠s.token (a.tokenOf bank) bank ||
 o.playerBefore≠s.token (a.tokenOf bank) player || !acceptedCash o d then none
 else if o.transferred then some (CashEntry.transfer s.token (a.tokenOf bank) bank player d) else some s.token

theorem sourceBalances (s : CashEntry.State) (a : Accounts) (bank player d : Nat) (o : Balance)
 (distinct : bank≠player) (paid : o.transferred=true) (w : Cash)
 (done_ : pay s a bank player d true o=some w) :
 w (a.tokenOf bank) bank=o.bankAfter ∧ w (a.tokenOf bank) player=o.playerAfter := by
 simp only [pay,paid,if_true] at done_;split at done_
 · cases done_
 · rename_i passed;cases done_
   simp [Bool.or_eq_true] at passed
   obtain ⟨⟨b,p⟩,ok⟩:=passed
   obtain ⟨delta,credit⟩:=directExact _ _ paid ok
   have sufficient : d≤s.token (a.tokenOf bank) bank := by omega
   have move:=CashEntry.assetMoves s.token (a.tokenOf bank) bank player d distinct sufficient
   omega
end Claims
#print axioms Claims.sourceBalances

namespace Claims
open CashEntry Bindings
abbrev Amounts := Nat → Nat → Nat
structure State where
 chain : CashEntry.State
 discharged : Amounts

def owed (s : State) (b p : Nat) := s.chain.books.funds.payable b p-s.discharged b p

-- playerPayable is the *outstanding* balance. paid and payable in Payments
-- are historical totals. The sender of a permissionless claim is never its beneficiary.
def claim (a : Accounts) (s : State) (b p _sender : Nat) (o : Balance) : Option (Nat × State) :=
 let d:=owed s b p
 if d=0 then some (0,s)
 else if !o.transferred then none
 else match pay s.chain a b p d true o with
 | none=>none
 | some cash=>some (d,⟨{s.chain with token:=cash},put2 s.discharged b p (s.chain.books.funds.payable b p)⟩)

def frame (s : State) (v : Option (Nat × State)) := match v with | none=>s | some (_,u)=>u

theorem claimCloses (a : Accounts) (s : State) (b p sender d : Nat) (o : Balance) (u : State)
 (paid : claim a s b p sender o=some (d,u)) :
 d=owed s b p ∧ owed u b p=0 ∧ u.chain.books=s.chain.books ∧
 (∀ bank who,bank≠b ∨ who≠p → owed u bank who=owed s bank who) := by
 simp only [claim] at paid;split at paid
 · rename_i zero;cases paid;exact ⟨zero.symm,zero,rfl,by intros;rfl⟩
 · split at paid
   · contradiction
   · split at paid
     · contradiction
     · cases paid;refine ⟨rfl,by simp [owed,put2,put],rfl,?_⟩
       intro bank who h;rcases h with n|n
       · simp [owed,put2,put,n]
       · by_cases k:bank=b <;> simp [owed,put2,put,k,n]

theorem repeatZero (a : Accounts) (s : State) (b p sender d : Nat) (o o2 : Balance) (u : State)
 (paid : claim a s b p sender o=some (d,u)) (other : Nat) : claim a u b p other o2=some (0,u) := by
 simp [claim,(claimCloses _ _ _ _ _ _ _ _ paid).2.1]

theorem refusal (a : Accounts) (s : State) (b p caller : Nat) (o : Balance) (no : o.transferred=false) :
 frame s (claim a s b p caller o)=s := by simp only [claim,no];split <;> rfl
end Claims
#print axioms Claims.claimCloses
#print axioms Claims.repeatZero
#print axioms Claims.refusal
