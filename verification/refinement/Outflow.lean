import PublicExecution
namespace Outflow
open PublicExecution Machine Network CashEntry Rewards Bindings

def settled {cfg} (s u : Machine.State cfg) (b caller receiver d : Nat) (k : Kind) :=
 u.n.rewards b=retire (s.n.rewards b) caller d k ∧
 u.n.c.books=s.n.c.books ∧ u.tab=s.tab ∧
 u.n.c.token=CashEntry.transfer s.n.c.token (cfg.addresses.tokenOf b) b receiver d

theorem committed {cfg} (s u : Machine.State cfg) (b caller receiver amount d : Nat) (k : Kind) (o : Claims.Balance)
 (done_ : payout s b caller receiver amount k o=some (d,u)) (positive : d≠0) :
 d=amount ∧ optionalDomain s b=true ∧ d≤available (s.n.rewards b) caller k ∧
 settled s u b caller receiver d k := by
 simp only [payout] at done_
 split at done_ <;> try contradiction
 split at done_
 · cases done_;contradiction
 split at done_ <;> try contradiction
 rename_i check
 have dom : optionalDomain s b=true := by simp_all
 have cap : amount≤available (s.n.rewards b) caller k := by simp_all
 split at done_ <;> try contradiction
 split at done_
 · rename_i self
   split at done_ <;> try contradiction
   cases done_
   exact ⟨rfl,dom,cap,by simp [settled,put,self,CashEntry.transfer]⟩
 · split at done_ <;> try contradiction
   cases done_
   exact ⟨rfl,dom,cap,by simp [settled,Machine.lp,Machine.advance,put]⟩

theorem postedFee {cfg} (s u : Machine.State cfg) (b caller receiver amount d : Nat) (o : Claims.Balance)
 (done_ : payout s b caller receiver amount .protocol o=some (d,u)) (positive : d≠0) :
 (u.n.rewards b).pf+d=(s.n.rewards b).pf ∧ (u.n.rewards b).xp=(s.n.rewards b).xp ∧
 u.n.c.books=s.n.c.books := by
 obtain ⟨_,_,cap,st⟩:=committed _ _ _ _ _ _ _ _ _ done_ positive
 obtain ⟨rb,bs,_⟩:=st
 rw [rb]
 exact ⟨(postFee _ _ _ cap).1,(postFee _ _ _ cap).2,bs⟩
end Outflow
#print axioms Outflow.committed
#print axioms Outflow.postedFee
