import StorageHistory
namespace SourceSlots
open Calls Bindings Requests PublicState Payments TerminalProgram
structure Position where
 hub : Nat
 bank : Nat
 payer : Nat
 stake : Nat
 reserved : Nat
 deriving DecidableEq
structure Receipt where
 id : Nat
 hub : Nat
 bank : Nat
 payer : Nat
 deriving DecidableEq
structure Table where
 slots : Storage
 position : Nat → Option Position
 requestOf : Nat → Nat → Option Nat
 receivedBy : Nat → Nat → Option Receipt

def empty : Table := ⟨StorageHistory.zeroSlots,fun _=>none,fun _ _=>none,fun _ _=>none⟩
-- Router.openPosition, GameHub.bets[id].requestId, VRFHub._requests[req].
-- Each binding is written by its creating frame, never passed to later entries.
def opened (s : Table) (i : Nat) (l : Link) (stake : Nat) : Table :=
 let r:=s.slots
 ⟨{r with hub:=put2 r.hub l.hub i .pending,request:=put2 r.request l.consumer l.request .awaiting,
          position:=put r.position i .held,holds:=put2 r.holds l.bank i true},
  put s.position i (some ⟨l.hub,l.bank,l.payer,stake,stake+l.lock⟩),
  put2 s.requestOf l.hub i (some l.request),
  put2 s.receivedBy l.consumer l.request (some ⟨i,l.hub,l.bank,l.payer⟩)⟩

def bound (tab : Table) (vrfOf : Nat → Nat) (hub id : Nat) : Option Link := do
 let p←tab.position id
 let req←tab.requestOf hub id
 let v:=vrfOf hub
 let r←tab.receivedBy v req
 if id=0 || req=0 || hub≠p.hub || r.id≠id || r.hub≠hub || r.bank≠p.bank || r.payer≠p.payer then none
 else some ⟨hub,p.bank,v,req,p.payer,p.reserved-p.stake⟩

theorem openBinding (s : Table) (i stake : Nat) (l : Link) (vrfOf : Nat → Nat)
 (valid : i≠0 ∧ l.request≠0 ∧ vrfOf l.hub=l.consumer) :
 bound (opened s i l stake) vrfOf l.hub i=some l := by
 cases l;simp_all [bound,opened,Bindings.put,put2,Nat.add_sub_cancel_left]

def receiveWord (raw : Storage) (c req seed : Nat) :=
 {raw with request:=put2 raw.request c req .received,random:=put2 raw.random c req (some seed)}
def recordWord (raw : Storage) (hub id : Nat) := {raw with hub:=put2 raw.hub hub id .ready}

-- Individual committed writes, in the order emitted from the fixed Solidity AST.
-- Counters are proven in the joint Bank-history theorem. bookings is a ghost
-- increment at the point where Bank clears an open Hold.
def writeOne (r : Storage) (l : Link) (id : Nat) (kind : Terminal) : Effect → Storage
 | .hub=>{r with hub:=put2 r.hub l.hub id (.done kind)}
 | .pos=>{r with position:=put r.position id (.done kind)}
 | .hold=>{r with holds:=put2 r.holds l.bank id false,bookings:=put2 r.bookings l.bank id (r.bookings l.bank id+1)}
 | .vrf=>{r with request:=put2 r.request l.consumer l.request (.done kind)}
 | .unlock | .count=>r

def terminal (r : Storage) (i : Nat) (l : Link) (kind : Terminal) :=
 (operations kind).foldl (fun prev op=>writeOne prev l i kind op) r

theorem readCommit (s : Storage) (l : Link) (i : Nat) (k : Terminal)
 (perm : Dispatch.close (Bindings.read s i l) k≠Bindings.read s i l) :
 Bindings.read (terminal s i l k) i l=Dispatch.close (Bindings.read s i l) k := by
 cases k <;> simp [terminal,operations,List.foldl,writeOne,Dispatch.close,transition,Bindings.read,put2,put] at perm ⊢ <;>
 simp_all
theorem readNeighbour (s : Storage) (l k : Link) (i j : Nat) (t : Terminal) (ne_ : j≠i)
 (sep : k.consumer≠l.consumer ∨ k.request≠l.request) :
 Bindings.read (terminal s i l t) j k=Bindings.read s j k := by
 by_cases hub:k.hub=l.hub <;> by_cases bank:k.bank=l.bank <;>
 by_cases c:k.consumer=l.consumer <;> rcases sep with h|h <;> cases t <;>
 simp_all [terminal,operations,List.foldl,writeOne,Bindings.read,put2,put]

theorem readReceived (s : Storage) (i seed : Nat) (l : Link) (ready : s.request l.consumer l.request=.awaiting) :
 Bindings.read (receiveWord s l.consumer l.request seed) i l=transition (Bindings.read s i l) (.receive seed) := by
 simp [Bindings.read,transition,ready,receiveWord,put2,put]
theorem readLogged (s : Storage) (i : Nat) (l : Link) (ready : s.request l.consumer l.request=.received)
 (pending : s.hub l.hub i=.pending) :
 Bindings.read (recordWord s l.hub i) i l=transition (Bindings.read s i l) .logSeed := by
 simp [Bindings.read,transition,ready,pending,recordWord,put2,put]
end SourceSlots
#print axioms SourceSlots.openBinding
#print axioms SourceSlots.readCommit
#print axioms SourceSlots.readNeighbour

namespace SourceSlots
open Calls Bindings PublicState Payments StorageHistory
-- At a fresh position the two new keyed records are initialized independently.
def birthSlots (r : Storage) (i : Nat) (l : Link) : Storage :=
 ⟨put2 r.hub l.hub i .pending,put2 r.request l.consumer l.request .awaiting,
  put r.position i .held,put2 r.holds l.bank i true,put2 r.random l.consumer l.request none,put2 r.bookings l.bank i 0⟩

def addresses (tab : Table) (i : Nat) (l : Link) (stake : Nat) :=
 tab.position i=some ⟨l.hub,l.bank,l.payer,stake,stake+l.lock⟩ ∧ tab.requestOf l.hub i=some l.request ∧
 tab.receivedBy l.consumer l.request=some ⟨i,l.hub,l.bank,l.payer⟩

def IsBound (tab : Table) (s : Payments.State) (vrf : Nat → Nat) :=
 ∀ i l,s.publicBook.b.byPosition i=some l → addresses tab i l (s.stakes i) ∧ vrf l.hub=l.consumer ∧ i≠0 ∧ l.request≠0

theorem lookup (tab : Table) (s : Payments.State) (v : Nat → Nat) (all : IsBound tab s v)
 (i : Nat) (l : Link) (hit : s.publicBook.b.byPosition i=some l) :
 bound tab v l.hub i=some l := by
 obtain ⟨⟨p,q,r⟩,v_,nonzero,nonzeroQ⟩:=all i l hit
 cases l;simpa [bound,p,q,r,v_,nonzero,nonzeroQ,Nat.add_sub_cancel_left]

theorem disjoint (s : Payments.State) (ok : StateOK s) (i j : Nat) (l k : Link)
 (atLeft : s.publicBook.b.byPosition i=some l) (atRight : s.publicBook.b.byPosition j=some k) (diff : j≠i) :
 k.consumer≠l.consumer ∨ k.request≠l.request := by
 have a:=(ok.1.index.1 _ _ atLeft).2;have b:=(ok.1.index.1 _ _ atRight).2
 by_cases c:k.consumer=l.consumer
 · right;intro q;rw [c,q,a] at b;cases b;exact diff rfl
 · exact Or.inl c

theorem validatedTerminal (s : Payments.State) (raw : Storage) (id : Nat) (l : Link) (kind : Terminal) (n f : Nat) (sent : Bool)
 (prior : Represents s raw) (old : StateOK s) (binding : s.publicBook.b.byPosition id=some l)
 (moves : Dispatch.close (Bindings.read raw id l) kind≠Bindings.read raw id l) :
 Represents (record s id kind n f sent) (SourceSlots.terminal raw id l kind) := by
 have readI:=prior _ _ binding
 have eligible:=moves;rw [readI] at eligible
 have member: id∈s.publicBook.ids:=(old.1.keys _).2 ⟨_,binding⟩
 intro j k hit
 by_cases same:j=id
 · subst j;simp [record,member,eligible,edit,changeRow] at hit
   rw [binding] at hit;cases hit
   rw [readCommit _ _ _ _ moves,readI]
   simp [record,member,eligible,edit,changeRow,setRow]
 · have stable:=terminalOther s id j kind n f sent same
   have h:=stable.1 ▸ hit
   rw [readNeighbour _ _ _ _ _ _ same (disjoint s old id j l k binding h same),stable.2]
   exact prior _ _ h

theorem validatedReceive (s : Payments.State) (raw : Storage) (id seed : Nat) (l : Link)
 (prior : Represents s raw) (old : StateOK s) (binding : s.publicBook.b.byPosition id=some l)
 (awaiting : raw.request l.consumer l.request=.awaiting) :
 Represents (other s id (some seed)) (receiveWord raw l.consumer l.request seed) := by
 have atI:=prior _ _ binding
 have wait:(s.publicBook.rows id).vrf=.awaiting:=congrArg Row.vrf atI.symm |>.trans awaiting
 have mem: id∈s.publicBook.ids:=(old.1.keys _).2 ⟨_,binding⟩
 intro j k hit;by_cases same:j=id
 · subst j;simp [other,edit,mem,wait,changeRow] at hit;rw [binding] at hit;cases hit
   rw [readReceived _ _ _ _ awaiting,atI];simp [other,edit,mem,wait,changeRow,setRow]
 · have stable:=receiveOther s id j (some seed) same;have h:=stable.1 ▸ hit
   rw [stable.2,←prior _ _ h];obtain d|d:=disjoint s old id j l k binding h same
   · simp [Bindings.read,receiveWord,put2,put,d]
   · by_cases c:k.consumer=l.consumer <;> simp [Bindings.read,receiveWord,put2,put,d,c]

theorem validatedLog (s : Payments.State) (raw : Storage) (id : Nat) (l : Link)
 (prior : Represents s raw) (old : StateOK s) (binding : s.publicBook.b.byPosition id=some l)
 (got : raw.request l.consumer l.request=.received) (waiting : raw.hub l.hub id=.pending) :
 Represents (other s id none) (recordWord raw l.hub id) := by
 have atI:=prior _ _ binding
 have mem: id∈s.publicBook.ids:=(old.1.keys _).2 ⟨_,binding⟩
 intro j k hit;by_cases same:j=id
 · subst j;simp [other,edit,mem,changeRow] at hit;rw [binding] at hit;cases hit
   rw [readLogged _ _ _ got waiting,atI];simp [other,edit,mem,changeRow,setRow]
 · have stable:=receiveOther s id j none same;have h:=stable.1 ▸ hit
   rw [stable.2,←prior _ _ h];by_cases hh:k.hub=l.hub <;> simp [Bindings.read,recordWord,put2,put,same,hh]
end SourceSlots
#print axioms SourceSlots.validatedReceive
#print axioms SourceSlots.validatedTerminal

namespace SourceSlots
open Calls Bindings PublicState Payments StorageHistory Requests

def create (s : Table) (i : Nat) (l : Link) (stake : Nat) :=
 {opened s i l stake with slots:=birthSlots s.slots i l}

theorem freshAddr (s : Payments.State) (ok : StateOK s) (l k : Link) (j : Nat)
 (fresh : s.publicBook.b.byRequest l.consumer l.request=none) (found : s.publicBook.b.byPosition j=some k) :
 k.consumer≠l.consumer ∨ k.request≠l.request := by
 have prior:=(ok.1.index.1 _ _ found).2;by_cases c:k.consumer=l.consumer
 · right;intro r;rw [c,r,fresh] at prior;contradiction
 · exact Or.inl c

theorem creation (s : Payments.State) (r : Table) (v : Nat → Nat) (l : Link) (stake : Nat)
 (prior : Represents s r.slots) (keys : IsBound r s v) (ok : StateOK s)
 (fresh : s.publicBook.b.byRequest l.consumer l.request=none) (nq : l.request≠0)
 (n : s.publicBook.b.nextId≠0) (cfg : v l.hub=l.consumer) :
 let u:=born s l stake
 let rr:=create r s.publicBook.b.nextId l stake
 Represents u rr.slots ∧ IsBound rr u v := by
 have adv : (openAt s.publicBook l).b.nextId≠s.publicBook.b.nextId:=by simp [openAt,fresh,nq,Requests.insert]
 constructor <;> intro j k hit
 all_goals by_cases same:j=s.publicBook.b.nextId
 · subst j;simp [born,adv,openAt,fresh,nq,Requests.insert,put] at hit;subst k
   simp [born,adv,openAt,fresh,nq,Requests.insert,setRow,create,birthSlots,Bindings.read,waiting,key,put2,put]
 · have stable:=birthOther s l stake j same;have old:=stable.1 ▸ hit
   rw [stable.2,←prior _ _ old];obtain d|d:=freshAddr s ok l k j fresh old
   all_goals by_cases a:k.hub=l.hub <;> by_cases b:k.bank=l.bank <;> by_cases c:k.consumer=l.consumer <;>
     simp_all [create,birthSlots,Bindings.read,put2,put]
 · subst j;simp [born,adv,openAt,fresh,nq,Requests.insert,put] at hit;subst k
   exact ⟨by simp [addresses,create,opened,born,adv,put2,put],cfg,n,nq⟩
 · have stable:=birthOther s l stake j same;have old:=stable.1 ▸ hit
   obtain ⟨⟨pr,qu,rr⟩,route,ji,rq⟩:=keys _ _ old
   refine ⟨?_,route,ji,rq⟩;obtain d|d:=freshAddr s ok l k j fresh old
   all_goals by_cases a:k.hub=l.hub <;> by_cases c:k.consumer=l.consumer <;>
     simp_all [addresses,create,opened,born,adv,put2,put]

theorem steady (s u : Payments.State) (r : Table) (newSlots : Storage) (v : Nat → Nat)
 (keys : IsBound r s v) (index : u.publicBook.b=s.publicBook.b) (stake : u.stakes=s.stakes) :
 IsBound {r with slots:=newSlots} u v := by
 intro i l hit;rw [index] at hit
 obtain ⟨a,c,n,q⟩:=keys _ _ hit;exact ⟨stake.symm ▸ a,c,n,q⟩

theorem otherIndex (s : Payments.State) (i : Nat) (seed : Option Nat) :
 (other s i seed).publicBook.b=s.publicBook.b := by
 by_cases mem:i∈s.publicBook.ids <;> by_cases wait:(s.publicBook.rows i).vrf=.awaiting <;> cases seed <;> simp [other,edit,mem,wait,changeRow]

theorem finalIndex (s : Payments.State) (i n f : Nat) (k : Terminal) (sent : Bool) :
 (record s i k n f sent).publicBook.b=s.publicBook.b ∧ (record s i k n f sent).stakes=s.stakes := by
 by_cases mem:i∈s.publicBook.ids <;> by_cases end_:Dispatch.close (s.publicBook.rows i) k=s.publicBook.rows i <;> simp [record,edit,mem,end_,changeRow]
end SourceSlots
#print axioms SourceSlots.creation
