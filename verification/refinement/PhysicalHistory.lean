import HeapWrites
import Owners
namespace PhysicalHistory
open HeapTree Stamped Ledger RawPrefix PositionTree Unissued HeapWrites
-- Store reads, directions and the current highest issued leaf are from the
-- same state. Reachable positions select no key beyond that leaf.
def applyRaw (s : Store) (last : List Bool) : Command → Store
 | .deposit p _ d _ e=>sourceUp s p d e false
 | .prepareFallback p e=>push s p e
 | .withdraw p _ _ pct _ e=>
   let pushed:=push s p e
   sourceUp pushed p (withdrawal (view (inspect 40 pushed)) p pct) (e+1) true
 | .settle p _ stake cost e=>if writesTree (s []).amount stake cost then
   let pushed:=push s p e
   sourceLazy pushed 40 (Ownership.boundary p) (amount stake cost) (decide (cost>stake)) (e+1) true
     (decide (indexOf last≤indexOf p))
   else s
 | _=>s

theorem push40 (s : Store) (p : List Bool) (e : Nat) (len : p.length=40) :
 inspect 40 (push s p e)=prepare (inspect 40 s) p e :=len ▸ pushedStorage s p e
theorem up40 (s : Store) (p : List Bool) (d e : Nat) (sub : Bool) (len : p.length=40) :
 inspect 40 (sourceUp s p d e sub)=up (inspect 40 s) p d e sub :=len ▸ upStorage s p d e sub

theorem one (s : Store) (m : Meta) (last : List Bool) (c : Command)
 (length : last.length=40) (order : proper last c) (legal : Allowed (view (inspect 40 s)) m c)
 (sup : Supported (view (inspect 40 s))) (trace : Unissued.Trace (view (inspect 40 s)) last) :
 inspect 40 (applyRaw s last c)=physical (inspect 40 s) c := by
 cases c with
 | deposit=>exact up40 _ _ _ _ _ legal.1
 | withdraw p id who pct now e=>simp only [applyRaw,physical,up40 _ _ _ _ _ legal.1,push40 _ _ _ legal.1]
 | prepareFallback=>exact push40 _ _ _ legal
 | settle p k stake cost e=>
   have len:=legal.1
   simp only [physical,applyRaw,inspectSlot]
   split
   · rename_i wr
     have fresh:=push40 s p e len
     have changed : 0<amount stake cost :=by simp [writesTree,amount] at wr ⊢;split <;> omega
     have fund:=legal.2.2.2 (by simpa only [viewRoot,inspectSlot] using wr)
     have inside:=fund.1 changed
     have pre:=preparedSupport (inspect 40 s) p e
     have limit:=partition (view (prepare (inspect 40 s) p e)) (Ownership.boundary p) (cutReady _ _ (pre.2 sup).2)
     have pos : 0<(s []).amount :=by
       rw [←materialize (inspect 40 s) p e] at inside
       rw [materialize,LastUsed.rootSame,viewRoot,inspectSlot] at limit <;> try assumption
       rw [materialize] at inside;omega
     have hp : 0<(push s p e []).amount := by change 0<(top (push s p e)).amount;rw [pushRoot];exact pos
     rw [lazyStorage _ _ _ _ _ _ _ _ (fun _=>hp)]
     · rw [fresh]
     · intro h
       have x : indexOf last≤indexOf p:=of_decide_eq_true h
       have eqn:p=last:=antisym order (Indices.orderedIds last p (length.trans len.symm) x)
       subst p;rw [fresh];apply skipAtLast
       rw [materialize];exact Unissued.pushAfter (Unissued.refl _) _ (issuedOnly trace)
   · rfl
 | _=>rfl
end PhysicalHistory
#print axioms PhysicalHistory.one

namespace PhysicalHistory
open HeapTree Stamped Ledger RawPrefix PositionTree Unissued Withdrawal VaultEntry
def replay (s : Store) (last : List Bool) : List Command → Store
 | []=>s
 | c::cs=>replay (applyRaw s last c) (upper last c) cs

theorem many (cs : List Command) (s : Store) (m : Meta) (last : List Bool)
 (length : last.length=40) (order : Ordered last cs) (legal : Legal (inspect 40 s,m) cs)
 (sup : Supported (view (inspect 40 s))) (trace : Unissued.Trace (view (inspect 40 s)) last) :
 inspect 40 (replay s last cs)=(cs.foldl applyPhysical (inspect 40 s,m)).1 := by
 induction cs generalizing s last m with
 | nil=>rfl
 | cons c cs ih=>
   let u:=applyPhysical (inspect 40 s,m) c
   have exact_:=one s m last c length order.1 legal.1 sup trace
   have single:=validTrace (inspect 40 s,m) last [c] ⟨legal.1,trivial⟩ ⟨order.1,trivial⟩ sup trace
   have len:(upper last c).length=40:=by cases c <;> first | exact length | exact legal.1.1
   change inspect 40 (replay (applyRaw s last c) (upper last c) cs)=(cs.foldl applyPhysical u).1
   have mid : (inspect 40 (applyRaw s last c),u.2)=u :=by rw [exact_];rfl
   rw [←mid];apply ih _ _ _ len order.2
   · rw [mid];exact legal.2
   · rw [exact_];exact single.1
   · rw [exact_];exact single.2

def replayEntry (s : Store) (w : Wallet) (i : Input) := replay s w.book.last (commands w.book i)

theorem entry {w u i} (s : Store) (eqn : inspect 40 s=w.book.nodes) (g : Geometry.Sane w.book)
 (good : Good w.book) (call : Call w u i) (numeric : Geometry.guarded w.book i) :
 inspect 40 (replayEntry s w i)=u.book.nodes := by
 have perm:=Geometry.allAdmissions g call numeric
 have h:=many (commands w.book i) s w.book.meta w.book.last good.bound.1 (withinBoundary _ good i perm)
  (eqn.symm ▸ lowLegal w.book good i perm) (eqn.symm ▸ good.support) (eqn.symm ▸ good.onlyIssued)
 rw [eqn] at h;rw [projected call];cases i <;> exact h

-- Nested unsuccessful EVM frames discard the attempted heap, including epochs.
inductive RawRun : Wallet → Store → Wallet → Store → Prop
 | idle {w s} : RawRun w s w s
 | call {w u s i} (action : Call w u i) : RawRun w s u (replayEntry s w i)
 | seq {w s v t u q} : RawRun w s v t → RawRun v t u q → RawRun w s u q
 | revertFrame {w s u q} : RawRun w s u q → RawRun w s w s

theorem realize {w v is} (h : Geometry.Invocation w v is) (s : Store)
 (initialEq : inspect 40 s=w.book.nodes) (g : Geometry.Sane w.book) (good : Good w.book) :
 ∃ t,RawRun w s v t ∧ inspect 40 t=v.book.nodes := by
 induction h generalizing s with
 | ret=>exact ⟨s,.idle,initialEq⟩
 | act call guard_ _=>exact ⟨_,.call call,entry s initialEq g good call guard_⟩
 | seq a _ ih jh=>
   obtain ⟨t,first,same⟩:=ih s initialEq g good
   have valid:=Geometry.derives a g
   have nextGood:=VaultEntry.walk valid.2 good
   obtain ⟨q,second,finalEq⟩:=jh t same valid.1 nextGood.1
   exact ⟨q,.seq first second,finalEq⟩
 | reverted h ih=>
   obtain ⟨_,nested,_⟩:=ih s initialEq g good
   exact ⟨s,.revertFrame nested,initialEq⟩

theorem emptyHeap (n : Nat) : inspect n (fun _=>⟨0,0⟩)=Ledger.empty n := by
 induction n with | zero=>rfl | succ n ih=>change Nodes.node _ (inspect n (fun _=>⟨0,0⟩)) (inspect n (fun _=>⟨0,0⟩))=Nodes.node _ _ _;rw [ih];rfl

theorem ownedAfterPhysical {v is} (cash : Nat → Nat) (h : Geometry.Invocation (start cash) v is) :
 ∃ raw,RawRun (start cash) (fun _=>⟨0,0⟩) v raw ∧ inspect 40 raw=v.book.nodes ∧
 Owners.sumLive (inspect 40 raw) 1 v.book.meta.owners (root (view (inspect 40 raw)))=root (view (inspect 40 raw)) := by
 obtain ⟨raw,steps,eqn⟩:=realize h _ (emptyHeap 40) Geometry.base (fromConstructor cash (.ret _)).1
 exact ⟨raw,steps,eqn,by rw [eqn];exact Owners.entireRootOwned cash h⟩
end PhysicalHistory
#print axioms PhysicalHistory.ownedAfterPhysical
