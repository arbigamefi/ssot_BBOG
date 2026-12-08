import EntryHistory
namespace StorageHistory
open Calls Bindings Requests PublicState Payments
def Represents (s : Payments.State) (slots : Storage) :=
 ∀ i l,s.publicBook.b.byPosition i=some l → read slots i l=s.publicBook.rows i

def commitRow (slots : Storage) (s : Payments.State) (target : Nat) :=
 match s.publicBook.b.byPosition target with
 | none => slots
 | some l => write slots target l (s.publicBook.rows target)

theorem representWrite (s u : Payments.State) (slots : Storage) (i : Nat) (old : Represents s slots)
 (ok : Correct u.publicBook) (other : ∀ j,j≠i →
 u.publicBook.b.byPosition j=s.publicBook.b.byPosition j ∧ u.publicBook.rows j=s.publicBook.rows j) :
 Represents u (commitRow slots u i) := by
 intro j link hit
 simp only [commitRow];split
 · rename_i no;by_cases eqn:j=i
   · subst j;rw [no] at hit;cases hit
   · obtain ⟨a,b⟩:=other j eqn; rw [b];exact old _ _ (a ▸ hit)
 · rename_i l own
   by_cases eqn:j=i
   · subst j;rw [own] at hit;cases hit;exact readOwn _ _ _ _ (ok.binding _ _ own)
   · have x:=(ok.index.1 _ _ own).2;have y:=(ok.index.1 _ _ hit).2
     have diff : link.consumer≠l.consumer ∨ link.request≠l.request := by
       by_cases same:link.consumer=l.consumer
       · right;intro req;rw [same,req,x] at y;cases y;exact eqn rfl
       · exact Or.inl same
     obtain ⟨a,b⟩:=other j eqn;rw [readOther _ _ _ _ _ _ eqn diff,b]
     exact old _ _ (a ▸ hit)

theorem birthOther (s : Payments.State) (l : Link) (stake j : Nat) (diff : j≠s.publicBook.b.nextId) :
 let u:=born s l stake
 u.publicBook.b.byPosition j=s.publicBook.b.byPosition j ∧ u.publicBook.rows j=s.publicBook.rows j := by
 simp only [born];split
 · exact ⟨rfl,rfl⟩
 · simp only [openAt];split
   · rename_i ok;simp at ok;simp [Requests.insert,ok,Bindings.put,setRow,diff]
   · exact ⟨rfl,rfl⟩

theorem editOther (s : PublicState.State) (i j : Nat) (op : Edit) (diff : j≠i) :
 (edit s i op).b=s.b ∧ (edit s i op).rows j=s.rows j := by
 simp only [edit];split
 · exact ⟨rfl,rfl⟩
 · cases op <;> repeat' split <;> simp [changeRow,setRow,diff]

theorem receiveOther (s : Payments.State) (i j : Nat) (seed : Option Nat) (diff : j≠i) :
 let u:=other s i seed
 u.publicBook.b.byPosition j=s.publicBook.b.byPosition j ∧ u.publicBook.rows j=s.publicBook.rows j := by
 have h:=editOther s.publicBook i j (match seed with | none=>.log | some x=>.receive x) diff
 exact ⟨congrArg (fun b:Book=>b.byPosition j) h.1,h.2⟩

theorem terminalOther (s : Payments.State) (i j : Nat) (t : Terminal) (n f : Nat) (sent : Bool) (diff : j≠i) :
 let u:=record s i t n f sent
 u.publicBook.b.byPosition j=s.publicBook.b.byPosition j ∧ u.publicBook.rows j=s.publicBook.rows j := by
 simp only [record];split
 · have h:=editOther s.publicBook i j (.settle t) diff
   exact ⟨congrArg (fun b:Book=>b.byPosition j) h.1,h.2⟩
 · exact ⟨rfl,rfl⟩

def execute (s : Payments.State) (raw : Storage) : Trace → Storage
 | .place l stake=>commitRow raw (born s l stake) s.publicBook.b.nextId
 | .receive i seed=>commitRow raw (other s i seed) i
 | .terminal i t n f ok=>commitRow raw (record s i t n f ok) i
 | .seq a b=>execute (run s a) (execute s raw a) b
 | .frame ok a=>if ok then execute s raw a else raw

theorem trace (s : Payments.State) (raw : Storage) (p : Trace) (ok : StateOK s) (before : Represents s raw) :
 Represents (run s p) (execute s raw p) := by
 induction p generalizing s raw with
 | place l stake =>exact representWrite _ _ _ _ before (bornOk _ ok _ _).1 (birthOther _ _ _)
 | receive i seed =>exact representWrite _ _ _ _ before (otherOk _ ok _ _).1 (fun j h=>receiveOther _ _ j _ h)
 | terminal i t n f sent =>exact representWrite _ _ _ _ before (recordOk _ ok _ _ _ _ _).1 (fun j h=>terminalOther _ _ j _ _ _ _ h)
 | seq a b ih jh =>exact jh _ _ (anyFunds _ a ok) (ih _ _ ok before)
 | frame ret a ih =>cases ret <;> simp [run,execute,before,ih _ _ ok before]

def linked (s : Payments.State) (raw : Storage) : EntryHistory.Stack → Storage
 | .one r m=>execute s raw (EntryHistory.entry r s m)
 | .seq a b=>linked (EntryHistory.replay s a) (linked s raw a) b
 | .call ok p=>if ok then linked s raw p else raw

theorem paired (s : Payments.State) (raw : Storage) (p : EntryHistory.Stack)
 (ok : StateOK s) (before : Represents s raw) : Represents (EntryHistory.replay s p) (linked s raw p) := by
 induction p generalizing s raw with
 | one r m=>exact trace _ _ _ ok before
 | seq a b ih jh=>exact jh _ _ (EntryHistory.covered _ ok a) (ih _ _ ok before)
 | call ret a ih=>cases ret <;> simp [EntryHistory.replay,linked,ih _ _ ok before,before]

def zeroSlots : Storage := ⟨fun _ _=>.none,fun _ _=>.none,fun _=>.none,fun _ _=>false,fun _ _=>none,fun _ _=>0⟩
theorem publicSlotsAndCash (p : EntryHistory.Stack) (i : Nat) (l : Link)
 (found : (EntryHistory.replay Payments.initial p).publicBook.b.byPosition i=some l) :
 let s:=EntryHistory.replay Payments.initial p
 let raw:=linked Payments.initial zeroSlots p
 read raw i l=s.publicBook.rows i ∧ (s.paid i).length=raw.bookings l.bank i ∧ (s.paid i).length≤1 := by
 have start:StateOK Payments.initial:=⟨initialOk,by intro i;rfl,by intros;rfl⟩
 have matching:=paired Payments.initial zeroSlots p start (by intro _ _ hit;cases hit) i l found
 have h:=EntryHistory.covered _ start p
 exact ⟨matching,(h.2.1 i).trans (congrArg Row.booked matching.symm),(EntryHistory.fullHistory p).1 i⟩
end StorageHistory
#print axioms StorageHistory.publicSlotsAndCash
