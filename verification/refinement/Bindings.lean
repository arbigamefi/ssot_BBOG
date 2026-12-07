import Dispatch
namespace Bindings
open Calls
-- The maps have the actual keys: Router position; (Hub,position);
-- (Bank,position); (consumer,request). Request numbers need not equal bet IDs.
structure Link where
 hub : Nat
 bank : Nat
 consumer : Nat
 request : Nat
 payer : Nat
 lock : Nat
 deriving DecidableEq

structure Storage where
 hub : Nat → Nat → Hub
 request : Nat → Nat → Request
 position : Nat → Position
 holds : Nat → Nat → Bool
 random : Nat → Nat → Option Nat
 bookings : Nat → Nat → Nat

def read (s : Storage) (n : Nat) (l : Link) : Row :=
 ⟨⟨l.hub,l.bank,l.payer,l.request,l.lock⟩,s.hub l.hub n,s.request l.consumer l.request,
 s.position n,s.holds l.bank n,s.random l.consumer l.request,s.bookings l.bank n⟩

def put (f : Nat → α) (n : Nat) (v : α) := fun j=>if j=n then v else f j
def put2 (f : Nat → Nat → α) (n k : Nat) (v : α) := put f n (put (f n) k v)
def write (s : Storage) (n : Nat) (l : Link) (r : Row) : Storage :=
 ⟨put2 s.hub l.hub n r.hub,put2 s.request l.consumer l.request r.vrf,put s.position n r.pos,
 put2 s.holds l.bank n r.hold,put2 s.random l.consumer l.request r.seed,put2 s.bookings l.bank n r.booked⟩

theorem readOwn (s : Storage) (n : Nat) (l : Link) (r : Row)
 (binding : r.bound=⟨l.hub,l.bank,l.payer,l.request,l.lock⟩) :
 read (write s n l r) n l=r := by cases r; simp_all [read,write,put2,put]

theorem readOther (s : Storage) (i j : Nat) (l k : Link) (r : Row)
 (different : j≠i) (requests : k.consumer≠l.consumer ∨ k.request≠l.request) :
 read (write s i l r) j k=read s j k := by
 by_cases hh : k.hub=l.hub <;> by_cases bb : k.bank=l.bank <;> by_cases cc : k.consumer=l.consumer <;> rcases requests with h|h <;> simp_all [read,write,put2,put]

-- Sound split into four address spaces even when hubs, banks or players coincide.
def change (s : Storage) (i : Nat) (l : Link) (a : Dispatch.Action) :=
 write s i l (Dispatch.dispatch (read s i l) a)

theorem validOwn (s : Storage) (i : Nat) (l : Link) (a : Dispatch.Action)
 (before : Valid (read s i l))
 (bind : (Dispatch.dispatch (read s i l) a).bound=(read s i l).bound) :
 Valid (read (change s i l a) i l) := by
 rw [change,readOwn _ _ _ _ bind]; exact Dispatch.entryValid before a

end Bindings
#print axioms Bindings.readOwn
#print axioms Bindings.readOther
#print axioms Bindings.validOwn

namespace Bindings
open Calls Dispatch
def key (l : Link) : Bound := ⟨l.hub,l.bank,l.payer,l.request,l.lock⟩
def bindPlace (l : Link) : Action → Action
 | .place _ ok => .place (key l) ok
 | a => a

theorem keepsKey (r : Row) (e : Event) (fresh : ∀ b, e=Event.open b → b=r.bound) :
 (transition r e).bound=r.bound := by
 cases e <;> simp [transition,waiting] <;> repeat' split <;> simp_all

theorem sameClose (r : Row) (t : Terminal) : (close r t).bound=r.bound := keepsKey r _ (by simp)
theorem sameAttempt (r : Row) (ok : Bool) (t : Terminal) : (attempt r ok t).bound=r.bound := by cases ok <;> simp [attempt,sameClose]
theorem sameLog (r : Row) : (transition r .logSeed).bound=r.bound := keepsKey r _ (by simp)
theorem sameCallback (r : Row) (d ok : Bool) : (callback r d ok).bound=r.bound := by
 unfold callback; split <;> simp [sameAttempt,sameLog]
theorem boundAt (r : Row) (l : Link) (a : Action) (h : r.bound=key l) :
 (dispatch r (bindPlace l a)).bound=r.bound := by
 cases a <;> simp only [bindPlace,dispatch]
 all_goals repeat' split
 all_goals first | rfl | exact sameCallback .. | exact sameAttempt .. |
   simp [sameCallback,sameClose,sameLog,keepsKey r (.receive _) (by simp)] |
   apply keepsKey; simp [h]

def project (links : Nat → Link) (s : Storage) := fun i=>read s i (links i)
def Unique (links : Nat → Link) := ∀ i j, j≠i →
 (links j).consumer≠(links i).consumer ∨ (links j).request≠(links i).request

def storageRun (links : Nat → Link) (s : Storage) : Invocation → Storage
 | .entry i a => change s i (links i) (bindPlace (links i) a)
 | .thenDo a b => storageRun links (storageRun links s a) b
 | .frame yes a => if yes then storageRun links s a else s

def boundRun (links : Nat → Link) : Invocation → Invocation
 | .entry i a => .entry i (bindPlace (links i) a)
 | .thenDo a b => .thenDo (boundRun links a) (boundRun links b)
 | .frame yes a => .frame yes (boundRun links a)

theorem mapsRefine (links : Nat → Link) (ids : Unique links) (s : Storage) (c : Invocation) :
 project links (storageRun links s c)=invoke (project links s) (boundRun links c) := by
 induction c generalizing s with
 | entry id a =>
   funext j; by_cases eqn : j=id
   · subst j; simp only [storageRun,project,change,boundRun,invoke,ite_true]
     exact readOwn _ _ _ _ (boundAt _ _ _ rfl)
   · simp only [storageRun,project,boundRun,invoke,if_neg eqn,change]
     exact readOther _ _ _ _ _ _ eqn (ids _ _ eqn)
 | thenDo a b ih jh => simp only [storageRun,boundRun,invoke]; rw [jh,ih]
 | frame yes a ih => cases yes <;> simp [storageRun,boundRun,invoke,ih]

theorem arbitraryTransactions (links : Nat → Link) (ids : Unique links) (s : Storage) (c : Invocation)
 (initial : ∀ i, Valid (project links s i)) (id : Nat) :
 Valid (project links (storageRun links s c) id) := by
 rw [mapsRefine _ ids]; exact callsAndRollback _ _ initial id

end Bindings
#print axioms Bindings.arbitraryTransactions
