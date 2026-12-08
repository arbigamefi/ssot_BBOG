import Unissued
namespace Allocation
open RawPrefix Stamped Ledger LastUsed Unissued

-- The old zero-lock profit preview visits both sides in the crossing case,
-- asks for fallback iff both refuse, and uses no update-amount threshold.
def needAll : Tree → EndAt → Bool
 | .node a l _,.left p => a=0 || root l=0 || needAll l p
 | .node a l r,.right p => a=0 || root l+(root r-suffix r p)=0 || ((root l=0) && needAll r p)
 | t,_ => root t=0

theorem preview (t : Tree) (cut : EndAt) (sync : prepared t cut) :
 needAll t cut=decide (included t cut=0) := by
 induction cut generalizing t with
 | whole =>cases t <;> rfl
 | left p ih =>
   cases t with
   | leaf => rfl
   | node a l r =>
     have part:=partition l p sync.2; have eqn:=sync.1
     simp only [needAll,included,ih l sync.2,Bool.or_eq_true,decide_eq_true_eq]
     by_cases z : included l p=0 <;> simp_all <;> omega
 | right p ih =>
   cases t with
   | leaf => rfl
   | node a l r =>
     have part:=partition r p sync.2; have eqn:=sync.1
     simp only [needAll,included,ih r sync.2]
     have sub : root r-suffix r p=included r p := by omega
     rw [sub]; by_cases z : root l+included r p=0 <;> simp_all <;> omega

-- General H1 selection: the maximum-loss input is independent of the realized result.
-- Nonzero lock and zero-lock profit both derive their capacity certificate from
-- the history. No caller of this theorem passes a funded-cut hypothesis.
theorem chosenWrite (t : Nodes) (cut last : List Bool) (k stake cost epoch : Nat)
 (history : Unissued.Trace (view t) last) (s : Supported (view t))
 (postive : 0<root (view t)) (enough : k≤root (view t)) (bound : cost≤stake+k) :
 let p:=choose (view t) cut last k
 view (commitLazy (prepare t p epoch) (Ownership.boundary p) (amount stake cost) (decide (cost>stake)) (epoch+1))=
 spec (distributeView (view t) p) (Ownership.boundary p) (amount stake cost) (decide (cost>stake)) := by
 let p:=choose (view t) cut last k
 have total:=lastHoldsRoot t last epoch s (excludes _ _ (issuedOnly history))
 have use:=domainFunded (view t) cut last k stake cost postive total enough bound
 change funded (included (distributeView _ p) _) _ _ at use
 rw [←materialize t p epoch] at use
 change view (commitLazy (prepare t p epoch) _ _ _ _)=spec (distributeView _ p) _ _ _
 rw [←materialize t p epoch,committedAmounts]
 exact rawEqualsEconomic _ _ _ _ (cutReady _ _ ((preparedSupport t p epoch).2 s).2) use

-- On the fallback, the prefix-preparation writes physically precede the full-domain
-- preparation. They survive successful completion and are part of subsequent input.
theorem fallbackWrite (t : Nodes) (cut last : List Bool) (stake cost e : Nat)
 (hist : Unissued.Trace (view t) last) (old : Supported (view t)) (leq : LePath cut last)
 (_profit : cost<stake) (active : 0<root (view t)) :
 let u:=prepare t cut e
 view (commitLazy (prepare u last (e+1)) (Ownership.boundary last) (stake-cost) false (e+2)) =
  spec (distributeView (distributeView (view t) cut) last) (Ownership.boundary last) (stake-cost) false := by
 let u:=prepare t cut e
 have hu : Unissued.Trace (view u) last := by rw [materialize]; exact .sync hist leq
 have sup:=(preparedSupport t cut e).2 old
 have cap:=lastHoldsRoot u last (e+1) sup.1 (excludes _ _ (issuedOnly hu))
 have r : root (view u)=root (view t) := by rw [viewRoot,viewRoot]; exact congrArg HeapTree.Slot.amount (preparedSupport t cut e).1
 have yes : funded (capacity (view u) last) (stake-cost) false := by rw [cap,r]; simp [funded]; omega
 change funded (included (distributeView (view u) last) _) _ _ at yes
 rw [←materialize u last (e+1)] at yes
 change view (commitLazy (prepare u last (e+1)) _ _ _ _)=_
 rw [←materialize t cut e,←materialize u last (e+1),committedAmounts]
 exact rawEqualsEconomic _ _ _ _ (cutReady _ _ ((preparedSupport u last (e+1)).2 sup.1).2) yes
end Allocation
#print axioms Allocation.preview
#print axioms Allocation.chosenWrite
#print axioms Allocation.fallbackWrite
