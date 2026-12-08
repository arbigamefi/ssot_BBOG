import Requests
import TerminalCalls
namespace PublicState
open Calls Bindings Requests Dispatch

def atBank (bank : Nat) (r : Row) (v : Nat) := if r.bound.bank=bank then v else 0
def weight (count : Bool) (bank : Nat) (r : Row) :=
 atBank bank r (if count then outstanding r else locked r)
def total (w : World) (ids : List Nat) (mode : Bool) (bank : Nat) := (ids.map (fun i=>weight mode bank (w i))).sum

def setRow (w : World) (i : Nat) (r : Row) := fun j => if j=i then r else w j

theorem sumUpdate (w : World) (ids : List Nat) (i : Nat) (r : Row) (mode : Bool) (bank : Nat) :
 total (setRow w i r) ids mode bank+ids.count i*weight mode bank (w i)=
 total w ids mode bank+ids.count i*weight mode bank r := by
 induction ids with
 | nil =>simp [total]
 | cons j js ih =>
   change weight mode bank (setRow w i r j)+total (setRow w i r) js mode bank+_ =
     weight mode bank (w j)+total w js mode bank+_
   by_cases eqn : j=i
   · subst j;simp only [List.count_cons_self,Nat.add_mul,Nat.one_mul,setRow,ite_true];omega
   · simp [List.count_cons,eqn,setRow] at *; omega

structure State where
 b : Requests.Book
 ids : List Nat
 rows : World
 vault : Nat → Nat
 unbooked : Nat → Nat

def initial : State := ⟨Requests.zero,[],fun _=>empty ⟨0,0,0,0,0⟩,fun _=>0,fun _=>0⟩
structure Correct (s : State) : Prop where
 index : Inverse s.b
 keys : ∀ i, i∈s.ids ↔ ∃ l,s.b.byPosition i=some l
 distinct : s.ids.Nodup
 rows : ∀ i, Valid (s.rows i)
 binding : ∀ i l,s.b.byPosition i=some l → (s.rows i).bound=key l
 locks : ∀ b,s.vault b=total s.rows s.ids false b
 counts : ∀ b,s.unbooked b=total s.rows s.ids true b

def plus (f : Nat → Nat) (bank amount : Nat) := fun b=>if bank=b then f b+amount else f b
def minus (f : Nat → Nat) (bank amount : Nat) := fun b=>if bank=b then f b-amount else f b

-- A full successful place publishes the counter cursor, forward and reverse request
-- map, per-position binding and this Vault's lock together.
def openAt (s : State) (l : Link) : State :=
 if s.b.byRequest l.consumer l.request=none && l.request≠0 then
  ⟨insert s.b l,s.b.nextId::s.ids,setRow s.rows s.b.nextId (waiting (key l)),plus s.vault l.bank l.lock,s.unbooked⟩
 else s

theorem initialOk : Correct initial := by
 refine ⟨?_,?_,?_,?_,?_,?_,?_⟩
 all_goals first | simp [initial,Inverse,Requests.zero,total] | intro i;exact Valid.unused _
 all_goals exact Valid.unused _

theorem noFresh (s : State) (h : Correct s) : s.b.nextId∉s.ids := by
 intro mem;obtain ⟨l,hit⟩:=(h.keys _).1 mem
 have :=(h.index.1 _ _ hit).1;omega

theorem openCorrect (s : State) (l : Link) (h : Correct s) : Correct (openAt s l) := by
 unfold openAt;split
 · rename_i ok
   simp only [Bool.and_eq_true,decide_eq_true_eq] at ok
   have no:=noFresh s h
   refine ⟨insertPreserves _ _ h.index,?_,List.nodup_cons.mpr ⟨no,h.distinct⟩,?_,?_,?_,?_⟩
   · intro i;by_cases eq_:i=s.b.nextId <;> simp [Requests.insert,ok.1,ok.2,Bindings.put,eq_,h.keys]
   · intro i;by_cases eq_:i=s.b.nextId
     · simp [setRow,eq_]; exact Valid.pending _
     · simpa [setRow,eq_] using h.rows i
   · intro i k hit; by_cases eq_:i=s.b.nextId
     · simp [Requests.insert,ok.1,ok.2,Bindings.put,eq_] at hit; subst k;simp [setRow,eq_,waiting]
     · simpa [setRow,eq_] using h.binding i k (by simpa [Requests.insert,ok.1,ok.2,Bindings.put,eq_] using hit)
   · intro b
     have frame:=sumUpdate s.rows s.ids s.b.nextId (waiting (key l)) false b
     simp only [List.count_eq_zero.mpr no,Nat.zero_mul,Nat.add_zero] at frame
     change plus s.vault l.bank l.lock b =weight false b (setRow s.rows s.b.nextId (waiting (key l)) s.b.nextId)+total (setRow s.rows s.b.nextId (waiting (key l))) s.ids false b
     rw [frame]; unfold plus; by_cases same:l.bank=b <;> simp [setRow,weight,atBank,locked,waiting,key,h.locks,same,Nat.add_comm]
   · intro b
     have frame:=sumUpdate s.rows s.ids s.b.nextId (waiting (key l)) true b
     simp only [List.count_eq_zero.mpr no,Nat.zero_mul,Nat.add_zero] at frame
     change s.unbooked b=weight true b (setRow s.rows s.b.nextId (waiting (key l)) s.b.nextId)+total (setRow s.rows s.b.nextId (waiting (key l))) s.ids true b
     rw [frame]; by_cases same:l.bank=b <;> simp [setRow,weight,atBank,outstanding,waiting,key,h.counts,same]
 · exact h
end PublicState

namespace PublicState
open Calls Dispatch Bindings Requests
def changeRow (s : State) (id : Nat) (r : Row) (vault pending : Nat → Nat) :=
 {s with rows:=setRow s.rows id r,vault:=vault,unbooked:=pending}

theorem singleton (s : State) (h : Correct s) (i : Nat) (mem : i∈s.ids) : s.ids.count i=1 := by
 have one (xs : List Nat) (distinct : xs.Nodup) (present : i∈xs) : xs.count i=1 := by
   induction xs with
   | nil =>simp at present
   | cons j js ih =>
     obtain ⟨outside,rest⟩:=List.nodup_cons.mp distinct
     by_cases eqn : j=i
     · subst j; simp [List.count_eq_zero.mpr outside]
     · have inside:=List.mem_cons.mp present
       have ne:i≠j:=Ne.symm eqn
       have there : i∈js := inside.resolve_left ne
       simpa [List.count_cons,eqn,ne] using ih rest there
 exact one s.ids h.distinct mem

theorem totalHolds (s : State) (h : Correct s) (i : Nat) (mem : i∈s.ids) (mode : Bool) (b : Nat) :
 weight mode b (s.rows i)≤total s.rows s.ids mode b := by
 have eqn:=sumUpdate s.rows s.ids i (empty (s.rows i).bound) mode b
 rw [singleton s h i mem] at eqn
 have z:weight mode b (empty (s.rows i).bound)=0 := by cases mode <;> simp [weight,atBank,empty,outstanding,locked]
 rw [z] at eqn;omega

theorem patchCorrect (s : State) (h : Correct s) (i : Nat) (mem : i∈s.ids) (r : Row)
 (valid : Valid r) (bind : r.bound=(s.rows i).bound) (vault pending : Nat → Nat)
 (L : ∀ b,vault b+weight false b (s.rows i)=s.vault b+weight false b r)
 (N : ∀ b,pending b+weight true b (s.rows i)=s.unbooked b+weight true b r) :
 Correct (changeRow s i r vault pending) := by
 refine ⟨h.index,h.keys,h.distinct,?_,?_,?_,?_⟩
 · intro j;by_cases same : j=i <;> simp_all [changeRow,setRow,h.rows]
 · intro j l got;have old:=h.binding j l got
   by_cases same : j=i <;> simp_all [changeRow,setRow]
 · intro b;have eqn:=sumUpdate s.rows s.ids i r false b;have delta_ :=L b
   rw [singleton s h i mem] at eqn;rw [h.locks] at delta_
   change vault b=total (setRow s.rows i r) s.ids false b;omega
 · intro b;have eqn:=sumUpdate s.rows s.ids i r true b;have delta_ :=N b
   rw [singleton s h i mem] at eqn;rw [h.counts] at delta_
   change pending b=total (setRow s.rows i r) s.ids true b;omega

inductive Edit
 | receive (seed : Nat)
 | log
 | settle (which : Terminal)

def edit (s : State) (i : Nat) (op : Edit) : State :=
 if i∉s.ids then s else
 let r:=s.rows i
 match op with
 | .receive seed =>
   if r.vrf=.awaiting then changeRow s i (transition r (.receive seed)) s.vault (plus s.unbooked r.bound.bank 1) else s
 | .log =>changeRow s i (transition r .logSeed) s.vault s.unbooked
 | .settle t =>
   if close r t=r then s else
   changeRow s i (close r t) (minus s.vault r.bound.bank r.bound.lock)
     (if t=.refunded then s.unbooked else minus s.unbooked r.bound.bank 1)

theorem credit (r : Row) (t : Terminal) (moves : close r t≠r) :
 (close r t).booked>r.booked := by
 unfold close transition at *; split at moves <;> simp_all

theorem shape (r : Row) (t : Terminal) (moves : close r t≠r) :
 close r t={r with hub:=.done t,vrf:=.done t,pos:=.done t,hold:=false,booked:=r.booked+1} ∧
 r.hold=true ∧ r.vrf=(if t=.refunded then .awaiting else .received) := by
 cases t <;> simp only [close,transition] at moves ⊢ <;> split at moves <;> simp_all

theorem logWeight (r : Row) (mode : Bool) (b : Nat) : weight mode b (transition r .logSeed)=weight mode b r := by
 simp only [transition];split <;> cases mode <;> rfl

theorem editCorrect (s : State) (h : Correct s) (i : Nat) (op : Edit) : Correct (edit s i op) := by
 unfold edit;split
 · exact h
 · rename_i neg; have exists_ : i∈s.ids := Classical.byContradiction neg
   cases op with
   | receive seed =>
     dsimp only;split
     · rename_i yes
       apply patchCorrect s h i exists_ _ (preserved (h.rows i) _) (keepsKey _ _ (by simp))
       · intro b;simp [weight,atBank,transition,yes,locked]
       · intro b;by_cases same:(s.rows i).bound.bank=b <;> simp [plus,weight,atBank,outstanding,transition,yes,same]
     · exact h
   | log =>
     apply patchCorrect s h i exists_ _ (preserved (h.rows i) _) (sameLog _)
     all_goals intro b; rw [logWeight]
   | settle t =>
     dsimp only;split
     · exact h
     · rename_i moves
       apply patchCorrect s h i exists_ _ (closes (h.rows i) _) (sameClose _ _)
       · intro b;have cap:=totalHolds s h i exists_ false b
         rw [←h.locks] at cap
         obtain ⟨eqn,held,vrf⟩:=shape _ _ moves
         by_cases same:(s.rows i).bound.bank=b <;> simp_all [minus,weight,atBank,locked] <;> omega
       · intro b;have cap:=totalHolds s h i exists_ true b
         rw [←h.counts] at cap
         obtain ⟨eqn,held,vrf⟩:=shape _ _ moves
         cases t <;> by_cases same:(s.rows i).bound.bank=b <;> simp_all [minus,weight,atBank,outstanding] <;> omega
end PublicState

namespace PublicState
open Calls Requests Bindings
inductive Program
 | place (hub bank player consumer request stake reserved : Nat) (admitted : Bool)
 | receive (consumer request caller wrapper seed : Nat)
 | record (id : Nat)
 | close (id : Nat) (t : Terminal)
 | seq (a b : Program)
 | call (returns : Bool) (p : Program)
 | noop

def execute (s : State) : Program → State
 | .place h b p c q stake reserved admitted =>
   if admitted && stake≤reserved then openAt s ⟨h,b,c,q,p,reserved-stake⟩ else s
 | .receive c q caller wrapper seed =>
   if caller=wrapper then match s.b.byRequest c q with | none=>s | some id=>edit s id (.receive seed)
   else s
 | .record id =>edit s id .log
 | .close id t =>edit s id (.settle t)
 | .seq a b =>execute (execute s a) b
 | .call ok p =>if ok then execute s p else s
 | .noop =>s

theorem sequenceOk (s : State) (p : Program) (ok : Correct s) : Correct (execute s p) := by
 induction p generalizing s with
 | place =>simp only [execute];split <;> first | exact openCorrect _ _ ok | exact ok
 | receive =>simp only [execute];split
             · split <;> first | exact editCorrect _ ok _ _ | exact ok
             · exact ok
 | record | close =>exact editCorrect _ ok _ _
 | seq _ _ ih jh =>exact jh _ (ih s ok)
 | call success _ ih =>cases success <;> simp [execute,ok,ih s ok]
 | noop =>exact ok

-- Map the outcomes of the public entrypoints to nested CALL boundaries. A failing
-- enclosing call reverts every earlier successful subcall, including public counters.
def delivery (id : Nat) (hubReceived settlementSucceeded : Bool) :=
 Program.call hubReceived (.seq (.record id) (.call settlementSucceeded (.close id .settled)))

def wrapperCallback (s : State) (consumer request sender wrapper seed : Nat) (validWord delivered settled : Bool) :=
 match s.b.byRequest consumer request with
 | none => Program.noop
 | some id =>
   if sender=wrapper && validWord && (s.rows id).vrf=Request.awaiting then
     .seq (.receive consumer request sender wrapper seed) (delivery id delivered settled)
   else .noop

def retry (s : State) (id : Nat) (hubReceived settlement : Bool) :=
 if (s.rows id).vrf=.received then delivery id hubReceived settlement else .noop

def finalize (id : Nat) (ok : Bool) := Program.call ok (.seq (.record id) (.close id .settled))
def refund (id : Nat) (timeReached bankSucceeded : Bool) := Program.call (timeReached && bankSucceeded) (.close id .refunded)
def void (id : Nat) (eligible gas normal fallback : Bool) :=
 Program.call (eligible && gas && (normal || fallback))
   (.seq (.record id) (if normal then .close id .settled else .close id .voided))

theorem actualPublic {p : Program} :
 let s:=execute initial p
 (∀ b,s.vault b=total s.rows s.ids false b ∧ s.unbooked b=total s.rows s.ids true b) ∧
 s.ids.Nodup ∧ Inverse s.b ∧ (∀ i, (s.rows i).booked≤1) := by
 have h:=sequenceOk initial p initialOk
 exact ⟨fun b=>⟨h.locks b,h.counts b⟩,h.distinct,h.index,fun i=>(uniqueBooking (h.rows i)).1⟩

-- LP cash-out remains available while risk-in is paused, iff the ordinary LP
-- accounting checks and both external reads succeed and this Bank has no unbooked result.
def liquidityReady (s : State) (bank : Nat) (busy cashRead consumerRead covered accountsOk : Bool) :=
 !busy && cashRead && consumerRead && covered && accountsOk && s.unbooked bank=0
def newRisk (ready paused : Bool) := ready && !paused

theorem gateTracksAll (s : State) (ok : Correct s) (b : Nat) (busy cashRead consumerRead covered accountsOk : Bool) :
 liquidityReady s b busy cashRead consumerRead covered accountsOk=true ↔
 busy=false ∧ cashRead=true ∧ consumerRead=true ∧ covered=true ∧ accountsOk=true ∧ total s.rows s.ids true b=0 := by
 simp [liquidityReady,ok.counts,and_assoc]
end PublicState
#print axioms PublicState.actualPublic
#print axioms PublicState.gateTracksAll
