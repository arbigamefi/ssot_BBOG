import Geometry
namespace Owners
open Ledger RawPrefix Stamped PositionTree Withdrawal
def vacant (s : PositionTree.State) := ∀ p,p.length=40 → s.meta.owners (indexOf p)=none → (readSlot s.nodes p).amount=0

theorem replaceEmpty (t : Nodes) (p : Path) (x : HeapTree.Slot) (ok : (slot t).amount=0 → x.amount=0)
 (zero : (readSlot t p).amount=0) : (readSlot (replace t x) p).amount=0 := by
 cases t <;> cases p <;> first | exact ok zero | cases ‹Bool› <;> exact zero

theorem zeroPush (t : Nodes) (p q : Path) (e : Nat) (old : (readSlot t q).amount=0) :
 (readSlot (prepare t p e) q).amount=0 := by
 have keeps (t : Nodes) (x e : Nat) (q : Path) (z : (readSlot t q).amount=0) :
   (readSlot (replace t (HeapTree.install (slot t) x e)) q).amount=0 :=
   replaceEmpty _ _ _ (fun h=>by simp [HeapTree.install,h]) z
 induction p generalizing t q with
 | nil=>cases t <;> simpa [prepare] using old
 | cons b p ih=>cases t with
   | leaf=>simpa [prepare] using old
   | node v l r=>cases q with
     | nil=>cases b <;> simpa [prepare] using old
     | cons c q=>cases b <;> cases c <;> simp only [prepare,Bool.false_eq_true,Bool.true_eq,↓reduceIte,readSlot] at old ⊢
                 all_goals first | apply ih;apply keeps;exact old | apply keeps;exact old

theorem zeroPnl (t : Nodes) (p : EndAt) (q : Path) (d e : Nat) (sub : Bool) (old : (readSlot t q).amount=0) :
 (readSlot (commitLazy t p d sub e) q).amount=0 := by
 have zero (s : HeapTree.Slot) (v : Nat) (z : s.amount=0) : (touch s v sub e).amount=0 := by simp [touch,z]
 induction p generalizing t q d with
 | whole=>cases t <;> exact replaceEmpty _ _ _ (zero _ _) old
 | left p ih=>cases t with
   | leaf=>exact replaceEmpty _ _ _ (zero _ _) old
   | node v l r=>cases q with
     | nil=>exact zero _ _ old
     | cons c q=>cases c <;> first | exact ih _ _ _ old | exact old
 | right p ih=>cases t with
   | leaf=>exact replaceEmpty _ _ _ (zero _ _) old
   | node v l r=>simp only [commitLazy];split <;> cases q with
     | nil=>exact zero _ _ old
     | cons c q=>cases c <;> first | exact old | exact ih _ _ _ old | exact replaceEmpty _ _ _ (zero _ _) old

theorem offPath (t : Nodes) (p q : Path) (d e : Nat) (sub : Bool) (different : p≠q)
 (len : p.length=q.length) (regular : Geometry.regular t p.length) :
 readSlot (up t p d e sub) q=readSlot t q := by
 induction p generalizing t q with
 | nil=>cases q <;> simp_all
 | cons b p ih=>cases t with
   | leaf=>exact False.elim regular
   | node v l r=>cases q with
     | nil=>simp at len
     | cons c q=>
       simp only [List.length_cons,Nat.add_right_cancel_iff] at len
       cases b <;> cases c <;> first | rfl | apply ih <;> first | simpa using different | exact len | exact regular.1 | exact regular.2

theorem atSlot (t : Nodes) (p : Path) : (readSlot t p).amount=target (view t) p := by
 induction p generalizing t with
 | nil=>cases t <;> rfl
 | cons b p ih=>cases t with
   | leaf=>rfl
   | node s l r=>cases b <;> exact ih _

theorem fullDebit (t : Nodes) (p : Path) (e : Nat) :
 (readSlot (up t p (target (view t) p) e true) p).amount=0 := by
 induction p generalizing t with
 | nil=>cases t <;> simp [up,replace,delta,PrefixAllocation.change,target,view,root,slot,readSlot]
 | cons b p ih=>cases t with
   | leaf=>simp [up,replace,delta,PrefixAllocation.change,target,view,root,slot,readSlot]
   | node s l r=>cases b <;> exact ih _

theorem preserved {w v i} (s : Geometry.Sane w.book) (call : VaultEntry.Call w v i) (old : vacant w.book) : vacant v.book := by
 rw [VaultEntry.projected call];intro q depth missing
 cases call with
 | deposit sender owner d now _ _ _ _ range =>
   let p:=VaultEntry.leaf w.book.meta.nextId
   have key:indexOf p=w.book.meta.nextId:=VaultEntry.leafIndex s.cursor.1 range
   have n : (indexOf q)≠w.book.meta.nextId := by intro e; simp [next,update,execute,commands,applyPhysical,nextMeta,Ownership.assign,e] at missing
   have diff:p≠q:=by intro eq_;exact n (eq_ ▸ key)
   have l:p.length=40:=VaultEntry.pathLen _ _
   change (readSlot (up _ p _ _ _) q).amount=0
   rw [offPath _ _ _ _ _ _ diff (l.trans depth.symm) (l.symm ▸ s.shape)]
   apply old q depth;simpa [next,update,execute,commands,applyPhysical,nextMeta,Ownership.assign,n] using missing
 | withdraw id who pct now ready obs accepted key =>
   let p:=VaultEntry.leaf id
   let t:=prepare w.book.nodes p (w.epoch+1)
   have len:p.length=40:=VaultEntry.pathLen _ _
   change (readSlot (up t p (withdrawal (view t) p pct) _ true) q).amount=0
   by_cases here:p=q
   · subst q
     simp only [next,update,commands,execute,List.foldl_cons,List.foldl_nil,applyPhysical,nextMeta] at missing
     have holder:=accepted
     simp only [Bool.and_eq_true,canWithdraw,decide_eq_true_eq] at holder
     have own:=holder.1.1.1.1.1.1.1.1.1.1.1.1
     change w.book.meta.owners (indexOf p)=some who at own
     by_cases full:pct=10^12
     · rw [full];simp [withdrawal,Nat.mul_div_cancel] ;apply fullDebit
     · rw [if_neg full] at missing;rw [own] at missing;cases missing
   · have keyDiff : indexOf q≠id := by
       intro eq_
       have order:=Indices.orderedIds _ _ (len.trans depth.symm) (Nat.le_of_eq (key.trans eq_.symm))
       have rev:=Indices.orderedIds _ _ (depth.trans len.symm) (Nat.le_of_eq (eq_.trans key.symm))
       have antisym {a b : Path} (x : Unissued.LePath a b) (y : Unissued.LePath b a) : a=b := by
         induction x with
         | empty=>rfl
         | same b h ih=>cases y with | same _ back=>exact congrArg (List.cons _) (ih back)
         | lr=>cases y
       exact here (antisym order rev)
     rw [offPath _ _ _ _ _ _ here (len.trans depth.symm) (len.symm ▸ Geometry.pushed _ _ _ 40 s.shape)]
     apply zeroPush;apply old q depth
     simp only [next,update,commands,execute,List.foldl_cons,List.foldl_nil,applyPhysical,nextMeta] at missing
     split at missing <;> simpa [Ownership.assign,keyDiff] using missing
 | move id owner caller to exists_ nz auth =>
   have different : indexOf q≠id := by intro yes;simp [next,update,commands,execute,applyPhysical,nextMeta,Ownership.assign,yes] at missing
   apply old q depth;simpa [next,update,commands,execute,applyPhysical,nextMeta,Ownership.assign,different] using missing
 | settle id cost epoch =>
   have eq_:=Geometry.otherMeta w.book id cost (w.epoch+1)
   rw [eq_.2] at missing
   have oldq:=old q depth missing
   change (readSlot (execute w.book (commands w.book (.finish id cost (w.epoch+1)))).1 q).amount=0
   simp only [commands];split <;> try exact oldq
   simp only [settlement];split <;> simp only [execute,List.foldl_cons,List.foldl_nil,applyPhysical,physical] <;> split
   all_goals first
     | apply zeroPnl;apply zeroPush;first | exact oldq | exact zeroPush _ _ _ _ oldq
     | exact oldq
     | exact zeroPush _ _ _ _ oldq
 | _=>exact old q depth missing
end Owners

namespace Owners
open Ledger RawPrefix Stamped PositionTree Withdrawal VaultEntry
theorem emptySlot (n : Nat) (q : Path) : (readSlot (Ledger.empty n) q).amount=0 := by
 induction n generalizing q with
 | zero=>cases q <;> rfl
 | succ n ih=>cases q with | nil=>rfl | cons b q=>cases b <;> exact ih q

theorem vacantHistory {v is} (cash : Nat → Nat) (r : Geometry.Invocation (start cash) v is) : vacant v.book := by
 have all {w u is} (p : Geometry.Invocation w u is) (s : Geometry.Sane w.book) (base : vacant w.book) :
  Geometry.Sane u.book ∧ vacant u.book := by
   induction p with
   | ret | reverted=>exact ⟨s,base⟩
   | act c _ _=>exact ⟨Geometry.maintains s c,preserved s c base⟩
   | seq _ _ ih jh=>obtain ⟨middle,cap⟩:=ih s base;exact jh middle cap
 exact (all r Geometry.base (fun q _ _=>emptySlot 40 q)).2

def sumLive (t : Nodes) (id : Nat) (owners : Ownership.OwnerMap) (a : Nat) : Nat :=
 match t with
 | .leaf _=>if (owners id).isSome then a else 0
 | .node _ l r=>
   sumLive l (2*id) owners (HeapTree.left a (slot l).amount (slot r).amount) +
   sumLive r (2*id+1) owners (HeapTree.right a (slot l).amount (slot r).amount)

def noOrphan : Nodes → Nat → Ownership.OwnerMap → Prop
 | .leaf v,id,owners => owners id=none → v.amount=0
 | .node _ l r,id,owners => noOrphan l (2*id) owners ∧ noOrphan r (2*id+1) owners

theorem fromKeys (t : Nodes) (h parent : Nat) (os : Ownership.OwnerMap) (g : Geometry.regular t h)
 (z : ∀ p : Path,p.length=h → os (p.foldl (fun x b=>2*x+b.toNat) parent)=none → (readSlot t p).amount=0) :
 noOrphan t parent os := by
 induction h generalizing t parent with
 | zero=>cases t with | leaf=>exact z [] rfl | node=>exact False.elim g
 | succ n ih=>cases t with
   | leaf=>exact False.elim g
   | node v l r=>
     refine ⟨ih l _ g.1 ?_,ih r _ g.2 ?_⟩
     · intro p len none_;apply z (false::p) (by simp [len]);simpa using none_
     · intro p len none_;apply z (true::p) (by simp [len]);simpa using none_

theorem totalIsRoot (t : Nodes) (id : Nat) (os : Ownership.OwnerMap) (a : Nat)
 (has : Supported (view t)) (valid : noOrphan t id os) (alive : (slot t).amount=0 → a=0) :
 sumLive t id os a=a := by
 induction t generalizing id a with
 | leaf v=>cases hit:os id with
   | none=>simp [sumLive,hit,alive (valid hit)]
   | some who=>simp [sumLive,hit]
 | node v l r il ir=>
   simp only [sumLive];rw [il _ _ has.2.1 valid.1 (fun h=>by simp [HeapTree.left,h]),
     ir _ _ has.2.2 valid.2 (fun h=>by simp [HeapTree.right,h])]
   have cap:=has.1
   simp only [viewRoot] at cap
   by_cases rightZero:(slot r).amount=0
   · by_cases leftZero:(slot l).amount=0
     · have empty:v.amount=0:=by simp [leftZero,rightZero] at cap;omega
       simp [HeapTree.left,HeapTree.right,rightZero,leftZero,alive empty]
     · simp [HeapTree.left,HeapTree.right,rightZero,Nat.mul_div_cancel a (Nat.pos_of_ne_zero leftZero)]
   · have limit:HeapTree.left a (slot l).amount (slot r).amount≤a:=by
       apply Nat.div_le_of_le_mul;rw [Nat.mul_comm];exact Nat.mul_le_mul_right _ (Nat.le_add_right _ _)
     simp [HeapTree.right,rightZero];omega

theorem entireRootOwned {w is} (cash : Nat → Nat) (r : Geometry.Invocation (start cash) w is) :
 sumLive w.book.nodes 1 w.book.meta.owners (root (view w.book.nodes)) = root (view w.book.nodes) := by
 have good:=Geometry.derives r Geometry.base
 apply totalIsRoot _ _ _ _ (fromConstructor cash good.2).1.support
 · apply fromKeys _ 40 _ _ good.1.shape
   exact vacantHistory cash r
 · intro h;simpa [viewRoot] using h
end Owners
#print axioms Owners.entireRootOwned
