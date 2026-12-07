import Epochs
import Indices
import Selectors
namespace VaultEntry
open RawPrefix Ledger Stamped PositionTree Withdrawal

-- Decode the public uint48 and the monotone mint cursor in the same 40-level heap.
def path (n : Nat) : Nat → Path
 | 0 => []
 | h+1 => decide (2^h≤n) :: path (if 2^h≤n then n-2^h else n) h

theorem pathLen (n h : Nat) : (path n h).length=h := by
 induction h generalizing n <;> simp_all [path]
theorem pathOffset (n h : Nat) (bound : n<2^h) : Indices.offset (path n h)=n := by
 induction h generalizing n with
 | zero =>simp [path,Indices.offset] at *;omega
 | succ h ih =>
   rw [Nat.pow_succ] at bound
   simp only [path,Indices.offset,pathLen,decide_eq_true_eq]
   by_cases top : 2^h≤n
   · simp only [if_pos top];rw [ih _ (by omega)];omega
   · simp only [if_neg top,Nat.zero_add];exact ih _ (by omega)

def leaf (id : Nat) := path (id-2^40) 40
theorem leafIndex {i : Nat} (lo : 2^40≤i) (hi : i<2^41) : indexOf (leaf i)=i := by
 simp [indexOf,leaf,Indices.heapAddress,pathLen,pathOffset _ _ (by omega : i-2^40<2^40)]
 omega

def start (balances : Nat → Nat) : Wallet := ⟨PositionTree.initial,fun _=>none,fun _ _=>false,balances,0,1⟩
def increments (t : Nodes) : List Command → Nat
 | [] => 0
 | c::cs => (match c with
   | .deposit .. | .prepareFallback .. => 1
   | .withdraw .. => 2
   | .settle _ _ a b _ => if writesTree (slot t).amount a b then 2 else 0
   | _ => 0) + increments (physical t c) cs

def epochAfter (w : Wallet) (i : Input) := w.epoch + increments w.book.nodes (commands w.book i)
def mint (w : Wallet) (sender owner d now : Nat) :=
 let i:=Input.mint (leaf w.book.meta.nextId) owner d now (w.epoch+1)
 {w with
   book:=next w.book i,epoch:=w.epoch+1,vault:=w.vault+d
   balances:=withBalance w.balances sender (w.balances sender-d)}
def hold (w : Wallet) (id stake reserve : Nat) := {w with book:=next w.book (.open id stake reserve)}
def finish (w : Wallet) (id cost : Nat) :=
 let i:=Input.finish id cost (w.epoch+1)
 let cash:=match w.book.book id with
  | .held h => if cost>h.stake then w.vault-(cost-h.stake)
                else if root (view w.book.nodes)>0 then w.vault+(h.stake-cost) else w.vault
  | _ => w.vault
 {w with book:=next w.book i,epoch:=epochAfter w i,vault:=cash}

-- Inputs below are external call observations at the checked source branches.
-- The receiver of a safe mint can issue arbitrary standard NFT calls before accepting.
inductive Call (w : Wallet) : Wallet → Input → Prop
 | deposit (sender owner d now : Nat) (available : d≤w.balances sender)
   (epoch : w.epoch+1≤max64) (clock : now+86400≤max64) (validOwner : owner≠0)
   (numeric : w.book.meta.nextId<2^41) :
   Call w (mint w sender owner d now) (.mint (leaf w.book.meta.nextId) owner d now (w.epoch+1))
 | withdraw (id who pct now : Nat) (ready : Bool) (obs : Option (Nat × Nat))
   (cash : let p:=leaf id; let d:=withdrawal (view (prepare w.book.nodes p (w.epoch+1))) p pct
           canWithdraw w p who pct now ready d && exactCash w.vault (w.balances who) d obs)
   (key : indexOf (leaf id)=id) :
   Call w (exitCall w (leaf id) who pct now ready obs)
     (.withdraw (leaf id) id who pct now (w.epoch+1))
 | move (id owner sender to : Nat) (exists_ : w.book.meta.owners id=some owner)
   (nz : owner≠0 ∧ to≠0) (auth : allowedTransfer w id owner sender) :
   Call w (transfer w id owner sender to true) (.move id to)
 | lock (id stake reserve : Nat) (live : 0<root (view w.book.nodes)) :
   Call w (hold w id stake reserve) (.open id stake reserve)
 | settle (id cost : Nat) (epoch : epochAfter w (.finish id cost (w.epoch+1))≤max64) :
   Call w (finish w id cost) (.finish id cost (w.epoch+1))
 | cashObserved (tokenBalances : Nat → Nat) (vaultBalance : Nat) :
   Call w {w with balances:=tokenBalances,vault:=vaultBalance} .aborted
 | approve (id sender to : Nat) (owner : Nat) (owns : w.book.meta.owners id=some owner)
   (auth : sender=owner ∨ w.operators owner sender=true) :
   Call w {w with approvals:=Ownership.assign w.approvals id (if to=0 then none else some to)} .aborted
 | operator (sender to : Nat) (allowed : Bool) (valid : to≠0) :
   Call w {w with operators:=fun a b=>if a=sender && b=to then allowed else w.operators a b} .aborted

theorem projected {w v i} (call : Call w v i) : v.book=next w.book i := by
 cases call with
 | withdraw id _ _ _ _ _ ok key =>simp only [exitCall,ok,if_true,publishExit,key]
 | move _ _ _ _ own nz auth =>simp [transfer,own,nz.1,nz.2,auth]
 | cashObserved | approve | operator => cases w; rfl
 | _ =>rfl

inductive Frame : Wallet → Wallet → List Input → Prop
 | ret (w : Wallet) : Frame w w []
 | act {w v i} (call : Call w v i) (admit : permitted w.book i) (capital : postSolvent w.book i) : Frame w v [i]
 | seq {w u v a b} : Frame w u a → Frame u v b → Frame w v (a++b)
 | revertFrame {w v a} : Frame w v a → Frame w w []

theorem walk {w v is} (f : Frame w v is) (g : Good w.book) :
 Good v.book ∧ observeState v.book=is.foldl abstractNext (observeState w.book) := by
 induction f with
 | ret =>exact ⟨g,rfl⟩
 | act call admit capital =>
   rw [projected call];exact ⟨goodAfter _ _ g admit capital,refinesOne _ _ g admit⟩
 | seq _ _ ih jh =>
   obtain ⟨gu,first⟩:=ih g
   obtain ⟨gv,second⟩:=jh gu
   exact ⟨gv,by rw [List.foldl_append,←first];exact second⟩
 | revertFrame =>exact ⟨g,rfl⟩

theorem fromConstructor {v is} (cash : Nat → Nat) (f : Frame (start cash) v is) :
 Good v.book ∧ observeState v.book=is.foldl abstractNext (observeState PositionTree.initial) := by
 apply walk f
 exact ⟨⟨by simp [start,PositionTree.initial],by simp [start,PositionTree.initial]⟩,emptySupport 40,.start _,Nat.zero_le _⟩

theorem minted (w : Wallet) (sender owner d now : Nat) :
 let p:=leaf w.book.meta.nextId
 Epochs.initialized (mint w sender owner d now).book.nodes p := by apply Epochs.added;omega

theorem stampAfterAdd (t : Nodes) (p : Path) (d e : Nat) :
 (readSlot (Ledger.up t p d e false) p).epoch=e := by
 induction p generalizing t with
 | nil => cases t <;> rfl
 | cons b p ih =>cases t with
   | leaf =>cases b <;> rfl
   | node s l r =>cases b <;> apply ih

theorem firstStamp (cash : Nat → Nat) (sender owner d now : Nat) :
 (readSlot (mint (start cash) sender owner d now).book.nodes (leaf (2^40))).epoch=2 := by apply stampAfterAdd

end VaultEntry
#print axioms VaultEntry.fromConstructor
#print axioms VaultEntry.firstStamp
#print axioms VaultEntry.minted

namespace VaultEntry
open RawPrefix Ledger Stamped PositionTree Withdrawal Epochs

def existsBit (w : Wallet) := ∀ id owner,w.book.meta.owners id=some owner → initialized w.book.nodes (leaf id)

theorem settlePreserves (s : PositionTree.State) (h : Hold) (cost e : Nat) (positive : 0<e)
 (q : Path) (alive : initialized s.nodes q) :
 initialized (execute s (settlement (view s.nodes) s.last h cost e)).1 q := by
 simp only [settlement];split <;> simp only [execute,List.foldl_cons,List.foldl_nil,applyPhysical,physical]
 all_goals split
 all_goals first
   | apply pnlKeeps _ _ _ _ _ _ (by omega)
     apply pushKeeps _ _ _ _ (by omega)
     first | exact alive | exact pushKeeps _ _ _ _ positive alive
   | exact alive
   | exact pushKeeps _ _ _ _ positive alive

theorem preservesBits {w v i} (c : Call w v i) (h : existsBit w) : existsBit v := by
 intro id owner hit
 cases c with
 | deposit sender to d now =>
   change Ownership.assign _ w.book.meta.nextId (some to) id=_ at hit
   by_cases newLeaf:id=w.book.meta.nextId
   · subst id;exact minted _ _ _ _ _
   · apply upKeeps _ _ _ _ _ _ (h _ _ (by simpa [Ownership.assign,newLeaf] using hit)) (by omega)
 | withdraw key who pct now ready obs guard_ index =>
   simp only [exitCall,guard_,if_true,publishExit] at hit ⊢
   have old : ∃ who,w.book.meta.owners id=some who := by
     simp only [next,update,commands,execute,List.foldl_cons,List.foldl_nil,applyPhysical,nextMeta] at hit
     split at hit
     · by_cases eqn : id=indexOf (leaf key)
       · simp [Ownership.assign,eqn] at hit
       · exact ⟨_,by simpa [Ownership.assign,eqn] using hit⟩
     · exact ⟨_,hit⟩
   obtain ⟨prev,owned⟩:=old
   apply upKeeps _ _ _ _ _ _ _ (by omega)
   exact pushKeeps _ _ _ _ (by omega) (h _ _ owned)
 | move key prev sender to own nz auth =>
   simp [transfer,own,nz.1,nz.2,auth] at hit ⊢
   change Ownership.assign _ key (some to) id=_ at hit
   by_cases eqn:id=key
   · subst id;exact h _ _ own
   · exact h _ _ (by simpa [Ownership.assign,eqn] using hit)
 | lock =>exact h _ _ hit
 | settle key cost _ =>
   have stable : (finish w key cost).book.meta.owners=w.book.meta.owners := by
     simp only [finish,next,update,commands,execute]
     split <;> try rfl
     simp only [settlement];split <;> rfl
   rw [stable] at hit
   change initialized (execute w.book (commands w.book (.finish key cost (w.epoch+1)))).1 (leaf id)
   simp only [commands];split <;> first | exact settlePreserves _ _ _ _ (by omega) _ (h _ _ hit) | exact h _ _ hit
 | cashObserved | approve | operator =>exact h _ _ hit

theorem bitsInHistory {w v is} (run : Frame w v is) (bits : existsBit w) : existsBit v := by
 induction run with
 | ret | revertFrame => exact bits
 | act c _ _ =>exact preservesBits c bits
 | seq _ _ ih jh =>exact jh (ih bits)

def displayed (w : Wallet) (id : Nat) :=
 if (readSlot w.book.nodes (leaf id)).epoch=0 then 0
 else amountAt (view w.book.nodes) (leaf id) (root (view w.book.nodes))

theorem currentEntitlement {w is} (cash : Nat → Nat) (run : Frame (start cash) w is)
 (id owner : Nat) (title : w.book.meta.owners id=some owner) :
 let expected:=is.foldl abstractNext (observeState PositionTree.initial)
 displayed w id=amountAt expected.tree (leaf id) (root expected.tree) ∧ expected.meta.owners id=some owner := by
 have valid:=fromConstructor cash run
 have bit:=bitsInHistory run (by intro id owner h; cases h) id owner title
 rw [←valid.2]
 simp only [displayed,observeState,if_neg (Nat.ne_of_gt bit),title,and_self]

end VaultEntry
#print axioms VaultEntry.currentEntitlement
