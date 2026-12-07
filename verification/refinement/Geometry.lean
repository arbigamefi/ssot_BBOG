import VaultEntry
namespace Geometry
open Ledger Stamped RawPrefix PositionTree Unissued Withdrawal VaultEntry
-- The heap has a fixed shape, including untouched mapping entries. Only its slot data is mutable.
def regular : Nodes → Nat → Prop
 | .leaf _,0 => True
 | .node _ l r,h+1=>regular l h ∧ regular r h
 | _,_ => False

theorem emptyRegular (h : Nat) : regular (Ledger.empty h) h := by
 induction h with | zero=>trivial | succ _ ih=>exact ⟨ih,ih⟩

theorem replaced (t : Nodes) (x : HeapTree.Slot) (h : Nat) (g : regular t h) :
 regular (replace t x) h := by cases t <;> cases h <;> exact g

theorem pushed (t : Nodes) (p : Path) (e h : Nat) (g : regular t h) : regular (prepare t p e) h := by
 induction p generalizing t h with
 | nil=>cases t <;> simpa only [prepare] using g
 | cons b p ih=>cases t with
   | leaf=>simpa only [prepare] using g
   | node s l r=>cases h with
     | zero=>exact False.elim g
     | succ h=>cases b <;> simp only [prepare,Bool.false_eq_true,Bool.true_eq,↓reduceIte,regular] <;> constructor <;> first | apply ih;apply replaced;exact g.1 | apply ih;apply replaced;exact g.2 | exact replaced _ _ _ g.1 | exact replaced _ _ _ g.2

theorem upper (t : Nodes) (p : Path) (d e h : Nat) (sub : Bool) (g : regular t h) : regular (up t p d e sub) h := by
 induction p generalizing t h with
 | nil=>cases t <;> apply replaced <;> exact g
 | cons b p ih=>cases t with
   | leaf=>cases h <;> exact g
   | node s l r=>cases h with
     | zero=>exact False.elim g
     | succ h=>cases b <;> constructor <;> first | exact ih _ _ g.1 | exact ih _ _ g.2 | exact g.1 | exact g.2

theorem lazyShape (t : Nodes) (p : EndAt) (d e h : Nat) (sub : Bool) (g : regular t h) :
 regular (commitLazy t p d sub e) h := by
 induction p generalizing t h d with
 | whole=>cases t <;> apply replaced <;> exact g
 | left _ ih=>cases t with
   | leaf=>cases h <;> exact g
   | node s l r=>cases h with
     | zero=>exact False.elim g
     | succ h=>exact ⟨ih _ _ _ g.1,g.2⟩
 | right _ ih=>cases t with
   | leaf=>cases h <;> exact g
   | node s l r=>cases h with
     | zero=>exact False.elim g
     | succ h=>
       simp only [commitLazy];split
       · exact g
       · exact ⟨replaced _ _ _ g.1,ih _ _ _ g.2⟩

theorem phys (t : Nodes) (c : Command) (n : Nat) (g : regular t n) : regular (physical t c) n := by
 cases c with
 | deposit=>exact upper _ _ _ _ _ _ g
 | withdraw=>exact upper _ _ _ _ _ _ (pushed _ _ _ _ g)
 | prepareFallback=>exact pushed _ _ _ _ g
 | settle=>simp only [physical];split
           · exact lazyShape _ _ _ _ _ _ (pushed _ _ _ _ g)
           · exact g
 | _=>exact g

theorem multi (s : Nodes × Meta) (cs : List Command) (n : Nat) (g : regular s.1 n) :
 regular (cs.foldl applyPhysical s).1 n := by
 induction cs generalizing s with
 | nil=>exact g
 | cons c cs ih=>exact ih _ (phys _ c n g)

theorem tip (t : Nodes) (p : Path) (reg : regular t p.length) : LeafAt (view t) p := by
 induction p generalizing t with
 | nil=>cases t <;> first | trivial | exact False.elim reg
 | cons b p ih=>cases t with
   | leaf=>exact False.elim reg
   | node s l r=>cases b <;> first | exact ih _ reg.1 | exact ih _ reg.2

structure Sane (s : PositionTree.State) : Prop where
 shape : regular s.nodes 40
 lastLen : s.last.length=40
 cursor : s.meta.nextId≥2^40 ∧ (s.meta.nextId=2^40 ∧ indexOf s.last=2^40 ∨ indexOf s.last+1=s.meta.nextId)
 titles : ∀ id owner,s.meta.owners id=some owner → 2^40≤id ∧ id<s.meta.nextId

theorem base : Sane PositionTree.initial := by
 refine ⟨emptyRegular _,by decide,⟨Nat.le_refl _,Or.inl ⟨rfl,?_⟩⟩,?_⟩
 · decide
 · intro i owner h;cases h

theorem numerical {w : Wallet} (g : Sane w.book) (id sender : Nat) (owns : w.book.meta.owners id=some sender) :
 2^40≤id ∧ id<w.book.meta.nextId ∧ id≤indexOf w.book.last := by
 have a:=g.titles _ _ owns;have x:=g.cursor
 omega

theorem nextShape (s : PositionTree.State) (i : Input) (reg : regular s.nodes 40) : regular (next s i).nodes 40 := by
 have h:=multi (s.nodes,s.meta) (commands s i) 40 reg
 cases i <;> exact h

theorem otherMeta (s : PositionTree.State) (id cost e : Nat) :
 let v:=next s (.finish id cost e)
 v.meta.nextId=s.meta.nextId ∧ v.meta.owners=s.meta.owners := by
 simp only [next,update,execute,commands];split <;> try exact ⟨rfl,rfl⟩
 simp only [settlement];split <;> exact ⟨rfl,rfl⟩

theorem maintains {w v i} (s : Sane w.book) (call : Call w v i) : Sane v.book := by
 rw [projected call]
 have shape:=nextShape _ i s.shape
 cases call with
 | deposit sender owner d now available epoch clock valid limit =>
   let id:=w.book.meta.nextId
   have n:=leafIndex s.cursor.1 limit
   have l : (leaf id).length=40:=pathLen _ _
   refine ⟨shape,l,⟨by change 2^40≤w.book.meta.nextId+1;exact Nat.le_succ_of_le s.cursor.1,Or.inr (by change indexOf (leaf _)+1=_+1;rw [n])⟩,?_⟩
   intro j a hit
   change Ownership.assign _ _ _ j=some a at hit
   by_cases same:j=id
   · subst j;exact ⟨s.cursor.1,Nat.lt_succ_self _⟩
   · have prior:=s.titles j a (by simpa [Ownership.assign,id] using (show w.book.meta.owners j=some a by simpa [Ownership.assign,same,id] using hit))
     exact ⟨prior.1,Nat.lt_trans prior.2 (Nat.lt_succ_self _)⟩
 | withdraw id who pct now ready obs cash key =>
   refine ⟨shape,s.lastLen,?_,?_⟩
   · simp only [next,update,execute,commands,List.foldl_cons,List.foldl_nil,applyPhysical,nextMeta];split <;> exact s.cursor
   · intro j a hit
     simp only [next,update,execute,commands,List.foldl_cons,List.foldl_nil,applyPhysical,nextMeta] at hit ⊢
     split at hit <;> rename_i full
     · rw [if_pos full];by_cases burned:j=id
       · simp [Ownership.assign,burned] at hit
       · apply s.titles _ a;simpa [Ownership.assign,burned] using hit
     · rw [if_neg full];exact s.titles _ _ hit
 | move id owner sender to own nz auth =>
   refine ⟨shape,s.lastLen,s.cursor,?_⟩
   intro j a hit;change Ownership.assign _ id (some to) j=some a at hit
   by_cases same:j=id
   · subst j;exact s.titles _ _ own
   · apply s.titles j a;simpa [Ownership.assign,same] using hit
 | settle id cost ep =>
   have equal:=otherMeta w.book id cost (w.epoch+1)
   refine ⟨shape,s.lastLen,?_,?_⟩
   · change _≥_ ∧ (_=_ ∧ indexOf w.book.last=_ ∨ indexOf w.book.last+1=_)
     rw [equal.1];exact s.cursor
   · rw [equal.1,equal.2];exact s.titles
 | _=>exact ⟨shape,s.lastLen,s.cursor,s.titles⟩
end Geometry

namespace Geometry
open Ledger Stamped RawPrefix PositionTree Unissued Withdrawal VaultEntry
-- Guards actually enforced by Bank/Vault. Tree shape, numeric leaf identity
-- and prefix ordering are derived from the constructor and the mint cursor.
def guarded (s : PositionTree.State) : Input → Prop
 | .mint _ _ d _ _ => d>0
 | .open i stake reserve => s.book i=.unused ∧ stake≤reserve ∧ s.meta.locked+(reserve-stake)≤root (view s.nodes)
 | .finish i cost _ => ∃ h,s.book i=.held h ∧ h.reserved-h.stake≤s.meta.locked ∧ cost≤h.stake+(h.reserved-h.stake)
 | _ => True

set_option maxRecDepth 4096 in
theorem allAdmissions {w v i} (g : Sane w.book) (op : Call w v i) (source : guarded w.book i) :
 permitted w.book i := by
 cases op with
 | deposit sender owner d now avail epoch time who bound =>
   have number:=leafIndex g.cursor.1 bound
   have len:=pathLen (w.book.meta.nextId-2^40) 40
   change (leaf w.book.meta.nextId).length=40 at len
   have low : indexOf w.book.last≤w.book.meta.nextId := by have z:=g.cursor;omega
   exact ⟨Indices.orderedIds _ _ (g.lastLen.trans len.symm) (by rw [number];exact low),
    len,tip _ _ (len.symm ▸ g.shape),number,source⟩
 | withdraw id who pct now ready obs yes index =>
   simp only [Bool.and_eq_true] at yes;have valid:=yes.1
   simp only [canWithdraw,Bool.and_eq_true,decide_eq_true_eq] at valid
   obtain ⟨⟨⟨⟨⟨⟨⟨⟨⟨⟨⟨holder,_⟩,_⟩,_⟩,positive⟩,limit⟩,time⟩,_⟩,_⟩,_⟩,_⟩,_⟩:=valid
   rw [index] at holder time
   have len:=pathLen (id-2^40) 40
   change (leaf id).length=40 at len
   have order:=Indices.orderedIds _ _ (len.trans g.lastLen.symm) (by rw [index];exact (numerical g id who holder).2.2)
   have t:=tip _ (leaf id) (len.symm ▸ pushed w.book.nodes (leaf id) (w.epoch+1) 40 g.shape)
   rw [materialize] at t
   exact ⟨order,len,t,index,holder,time,positive,limit⟩
 | move _ _ _ _ own _ _ => simp [permitted,Allowed,own]
 | lock | settle=>exact source
 | cashObserved | approve | operator=>trivial

inductive Invocation : Wallet → Wallet → List Input → Prop
 | ret (w : Wallet) : Invocation w w []
 | act {w v i} (call : Call w v i) (numeric : guarded w.book i) (commit : postSolvent w.book i) : Invocation w v [i]
 | seq {w u v a b} : Invocation w u a → Invocation u v b → Invocation w v (a++b)
 | reverted {w v a} : Invocation w v a → Invocation w w []

theorem derives {w v is} (r : Invocation w v is) (s : Sane w.book) : Sane v.book ∧ Frame w v is := by
 induction r with
 | ret=>exact ⟨s,.ret _⟩
 | act c guards commit=>exact ⟨maintains s c,.act c (allAdmissions s c guards) commit⟩
 | seq _ _ ih jh=>obtain ⟨su,first⟩:=ih s;obtain ⟨sv,last⟩:=jh su;exact ⟨sv,.seq first last⟩
 | reverted _ ih=>exact ⟨s,.revertFrame (ih s).2⟩

theorem entitlement {v is} (cash : Nat → Nat) (r : Invocation (start cash) v is)
 (id holder : Nat) (owned : v.book.meta.owners id=some holder) :
 let econ:=is.foldl abstractNext (observeState PositionTree.initial)
 displayed v id=amountAt econ.tree (leaf id) (root econ.tree) ∧ econ.meta.owners id=some holder :=
 currentEntitlement cash (derives r base).2 id holder owned
end Geometry
#print axioms Geometry.entitlement
