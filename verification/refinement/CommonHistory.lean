import CashEntry
import FromBet
namespace CommonHistory
open Calls Bindings PublicState Payments Ledger PositionTree Withdrawal VaultEntry
open PoolHistory CashEntry Geometry
-- A trace step is either a book operation justified by the source guards, or
-- a failed child with all writes discarded. Public LP entries use the Bank
-- and consumer of this exact pool and the same external balance read both sides.
def booked (s : PoolHistory.State) (b : Nat) (w : Wallet) :=
 {s with wallets:=PoolHistory.setWallet s.wallets b w}

theorem bookTwice (s : PoolHistory.State) (b : Nat) (w v : Wallet) :
 booked (booked s b w) b v=booked s b v := by
 cases s; unfold booked PoolHistory.setWallet;congr 1;funext i;by_cases same:i=b <;> simp [same]

theorem observed (s : CashEntry.State) (a : Accounts) (b : Nat) :
 PoolHistory.Effect s.books (booked s.books b (wallet a s b)) :=
 .lp _ b _ .aborted (.cashObserved _ _) trivial

theorem justOne {s v : PoolHistory.State} (b : Nat) (new_ : Wallet)
 (after_ : v=booked s b new_) (q : Nat) (ne : q≠b) : v.wallets q=s.wallets q := by simp [after_,booked,PoolHistory.setWallet,ne]

structure Step (s u : CashEntry.State) : Prop where
 shared : PoolHistory.History s.books u.books
 lp : ∀ b,Geometry.Sane (s.books.wallets b).book →
   ∃ journal,Geometry.Invocation (s.books.wallets b) (u.books.wallets b) journal

theorem unchanged (s u : CashEntry.State) (h : u.books=s.books) : Step s u := by
 constructor
 · rw [h]; exact .empty _
 · rw [h]; exact fun _ _=>⟨[],.ret _⟩

theorem lpStep (s : CashEntry.State) (a : Accounts) (b : Nat) (v : Wallet) (i : Input)
 (cash : Cash) (one : VaultEntry.Call (wallet a s b) v i) (kind : PoolHistory.lpOnly i)
 (allow : Geometry.guarded (wallet a s b).book i)
 (capital : ∀ good : PositionTree.Good (wallet a s b).book,PositionTree.postSolvent (wallet a s b).book i)
 (good : PositionTree.Good (s.books.wallets b).book) :
 Step s (depositWallet s b v cash) := by
 let mid:=booked s.books b (wallet a s b)
 have atB : mid.wallets b=wallet a s b := by simp [mid,booked,PoolHistory.setWallet]
 have c : VaultEntry.Call (mid.wallets b) v i:= atB.symm ▸ one
 have last:=PoolHistory.Effect.lp mid b v i c kind
 refine ⟨?_,?_⟩
 · change PoolHistory.History _ (booked _ b v)
   rw [←bookTwice s.books b (wallet a s b) v]
   exact .seq (.step (observed s a b)) (.step last)
 · intro bank _
   by_cases eqn:bank=b
   · subst bank;simp only [depositWallet,PoolHistory.setWallet,if_true]
     exact ⟨_,.seq (.act (.cashObserved _ _) trivial good.solvent) (.act one allow (capital good))⟩
   · simp [depositWallet,PoolHistory.setWallet,eqn];exact ⟨[],.ret _⟩

theorem depositStep (s : CashEntry.State) (a : Accounts) (b sender owner d now : Nat) (q : Queries)
 (paused receiver : Bool) (obs : Option Nat) (good : PositionTree.Good (s.books.wallets b).book) :
 Step s (deposit s a b sender owner d now q paused receiver obs).state := by
 by_cases ok:(deposit s a b sender owner d now q paused receiver obs).ok=true
 · have cert:=funded s a b sender owner d now q paused receiver obs ok
   simp only [deposit] at ok cert ⊢; split at ok
   · cases ok
   · rename_i permit;rw [if_neg permit];rw [if_neg permit] at cert
     simp only [depositWallet,PoolHistory.setWallet,if_true] at cert
     apply lpStep _ _ _ _ _ _ cert.2.2.2.2.1 trivial cert.2.2.2.1 _ good
     intro g
     change (wallet a s b).book.meta.locked≤RawPrefix.root (Stamped.view (up _ _ _ _ false))
     have hh:=upExact (wallet a s b).book.nodes (VaultEntry.leaf (wallet a s b).book.meta.nextId) d
       ((wallet a s b).epoch+1) false (by simp)
     rw [hh,plusRoot];simp only [PrefixAllocation.change,Bool.false_eq_true,↓reduceIte]
     exact Nat.le_add_right_of_le g.solvent
 · simp only [deposit] at ok ⊢;split at ok
   · rename_i h;rw [if_pos h];exact unchanged _ _ rfl
   · exact False.elim (ok rfl)

theorem withdrawSolvent (w : Wallet) (p : Path) (pct now who : Nat)
 (h : pct≤10^12) (free : withdrawal (Stamped.view (Stamped.prepare w.book.nodes p (w.epoch+1))) p pct≤
    RawPrefix.root (Stamped.view w.book.nodes)-w.book.meta.locked) (g : Good w.book) :
 postSolvent w.book (.withdraw p (indexOf p) who pct now (w.epoch+1)) := by
 let u:=Stamped.prepare w.book.nodes p (w.epoch+1)
 let d:=withdrawal (Stamped.view u) p pct
 have support:=(Stamped.preparedSupport w.book.nodes p (w.epoch+1)).2 g.support
 have bound:d≤target (Stamped.view u) p:=by
   apply Nat.div_le_of_le_mul;simpa [Nat.mul_comm] using Nat.mul_le_mul_left (target (Stamped.view u) p) h
 have fits:=canDebit _ _ _ support.2 bound
 have after_:=upExact u p d (w.epoch+1+1) true (fun _=>fits)
 have same:RawPrefix.root (Stamped.view u)=RawPrefix.root (Stamped.view w.book.nodes):=by rw [materialize,LastUsed.rootSame]
 have lock : (next w.book (.withdraw p (indexOf p) who pct now (w.epoch+1))).meta.locked=w.book.meta.locked := by
   simp only [next,update,commands,PositionTree.execute,List.foldl_cons,List.foldl_nil,applyPhysical,nextMeta];split <;> rfl
 unfold postSolvent;rw [lock];change _≤RawPrefix.root (Stamped.view (up u p d _ true))
 rw [after_,plusRoot,same];simp only [PrefixAllocation.change,if_true]
 change d≤_ at free;have source:=g.solvent;omega

theorem exitStep (s : CashEntry.State) (a : Accounts) (b id who pct now : Nat) (q : Queries)
 (obs : Option (Nat × Nat)) (good : Good (s.books.wallets b).book) : Step s (exit s a b id who pct now q obs).state := by
 let w:=wallet a s b
 let p:=VaultEntry.leaf id
 let d:=withdrawal (Stamped.view (Stamped.prepare w.book.nodes p (w.epoch+1))) p pct
 by_cases ok:(exit s a b id who pct now q obs).ok=true
 · have cert:=withdrawn s a b id who pct now q obs ok
   simp only [exit] at ok cert ⊢;split at ok
   · cases ok
   · rename_i pass;rw [if_neg pass];rw [if_neg pass] at cert
     simp only [depositWallet,PoolHistory.setWallet,if_true] at cert
     apply lpStep _ _ _ _ _ _ cert.2 trivial trivial _ good
     intro g
     simp at pass
     obtain ⟨⟨⟨⟨lo,hi⟩,yes⟩,_⟩,_⟩:=pass
     have key:=VaultEntry.leafIndex lo (by omega : id<2^41)
     simp only [canWithdraw,Bool.and_eq_true,decide_eq_true_eq] at yes
     obtain ⟨⟨⟨⟨⟨⟨⟨⟨⟨⟨⟨_,_⟩,_⟩,_⟩,_⟩,limit⟩,_⟩,_⟩,free⟩,_⟩,_⟩,_⟩:=yes
     have result:=withdrawSolvent w p pct now who limit free g
     change indexOf p=id at key;rw [key] at result;exact result
 · simp only [exit] at ok ⊢;split at ok
   · rename_i h;rw [if_pos h];exact unchanged _ _ rfl
   · exact False.elim (ok rfl)

end CommonHistory
