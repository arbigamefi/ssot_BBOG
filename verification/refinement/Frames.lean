import PublicExecution
namespace Frames
open Machine Network PublicExecution Bindings Calls
structure State (cfg : Config) where
 protocol : Machine.State cfg
 credits : Nat → Nat → Nat
 opening : Nat → Nat → Bool := fun _ _=>false

def start (cfg : Config) (cash : CashEntry.Cash) : State cfg := ⟨genesis cfg cash,fun _ _=>0,fun _ _=>false⟩

def target (cfg : Config) : Method → Option Nat
 | .openBet o=>some o.hub
 | .callback c .. | .retry c ..=>some c
 | .finalize h .. | .refund h .. | .voidBet h ..=>some h
 | .mint b .. | .withdraw b ..=>some (cfg.addresses.vaultOf b)
 | .payReward b .. | .claim b ..=>some b
 | _=>none

def guards (cfg : Config) (locked : List Nat) (m : Method) :=
 match target cfg m with | none=>true | some a=>!locked.contains a

def bankFree (cfg : Config) (locked : List Nat) (r : Returns) (b : Nat) :=
 {r with bank:=r.bank && !locked.contains b,vault:=r.vault && !locked.contains (cfg.addresses.vaultOf b)}
def withPosition {cfg} (s : State cfg) (locks : List Nat) (i : Nat) (r : Returns) :=
 match s.protocol.tab.position i with | none=>r | some p=>bankFree cfg locks r p.bank
def childChecks {cfg} (s : State cfg) (locks : List Nat) (c q : Nat) (d : Delivery) :=
 match s.protocol.tab.receivedBy c q with
 | none=>d
 | some r=>{d with hubExit:=d.hubExit && !locks.contains r.hub,terminal:=bankFree cfg locks d.terminal r.bank}

def observed {cfg} (s : State cfg) (locked : List Nat) : Method → Method
 | .openBet o=>let b:=cfg.routes.poolBank o.pool
               .openBet {o with returned:=o.returned && !locked.contains b && !locked.contains (cfg.addresses.vaultOf b) && !locked.contains (cfg.routes.vrf o.hub)}
 | .callback c q who xs d=>.callback c q who xs (childChecks s locked c q d)
 | .retry c q d=>.retry c q (childChecks s locked c q d)
 | .finalize h i r=>.finalize h i (withPosition s locked i r)
 | .refund h i t r=>.refund h i t (withPosition s locked i r)
 | .voidBet h i t g r f=>.voidBet h i t g (withPosition s locked i r) (withPosition s locked i f)
 | .mint b p h d now io accept post=>.mint b p h d now {io with busy:=io.busy || locked.contains b} accept post
 | .withdraw b id who pct now io post=>.withdraw b id who pct now {io with busy:=io.busy || locked.contains b} post
 | m=>m

-- Program.call is a public transaction; its optional result distinguishes revert from a
-- committed state. Hooks execute with the actual guarded receiver addresses in scope.
inductive Phase | held | stable (phase : _root_.Calls.Hub) deriving DecidableEq
structure BetView where
 phase : Phase
 request : Nat
 requested : Nat
 words : List Nat
 deriving DecidableEq

def betView {cfg} (s : State cfg) (hub id : Nat) : Option BetView := do
 let t:=s.protocol.tab
 let p←t.position id
 if p.hub≠hub then none else
 if s.opening hub id then some ⟨.held,0,0,[]⟩ else
 let req←t.requestOf hub id
 let snap←s.protocol.n.snapshots id
 let c:=cfg.routes.vrf hub
 return ⟨.stable (t.slots.hub hub id),req,snap.requested,(t.slots.random c req).toList⟩

def beginChange {cfg} (s : State cfg) (h i : Nat) : State cfg :=
 {s with opening:=put2 s.opening h i true}
def finishChange {cfg} (s before : State cfg) (h i : Nat) : State cfg :=
 {s with opening:=put2 s.opening h i (before.opening h i)}

theorem beforeRequestBinding {cfg} (s : State cfg) (h i : Nat) (pos : SourceSlots.Position)
 (found : s.protocol.tab.position i=some pos) (auth : pos.hub=h) :
 betView (beginChange s h i) h i=some ⟨.held,0,0,[]⟩ := by
 simp [betView,beginChange,found,auth,put2,put]

inductive Calls
 | seeBet (hub id : Nat) (expected : Option BetView)
 | seeRequest (c req : Nat) (state : _root_.Calls.Request)
 | call (m : Method)
 | bind (a b : Calls)
 | caught (p : Calls)
 | frame (ret : Bool) (p : Calls)
 | safeMint (b payer owner d now : Nat) (io : Network.IO) (post : Option Nat) (hook : Calls)
 | placeWithChange (o : Opening) (value required charged remaining : Nat) (hook : Calls)
 | claimChange (consumer caller : Nat) (hook : Calls)

def run {cfg} (s : State cfg) (locked : List Nat) : Calls → Option (State cfg)
 | .seeBet h i expected=>if betView s h i=expected then some s else none
 | .seeRequest c q expected=>if s.protocol.tab.slots.request c q=expected then some s else none
 | .call m=>if guards cfg locked m then (one s.protocol (observed s locked m)).map (fun v=>{s with protocol:=v}) else none
 | .bind a b=>(run s locked a).bind fun u=>run u locked b
 | .caught p=>some ((run s locked p).getD s)
 | .frame ret p=>if ret then run s locked p else none
 | .safeMint b payer who d now io post hook=>do
   let m:=Method.mint b payer who d now io true post
   if !guards cfg locked m then none else
   let p←one s.protocol (observed s locked m)
   run {s with protocol:=p} (cfg.addresses.vaultOf b::locked) hook
 | .placeWithChange o value required charged remaining hook=>do
   let c:=cfg.routes.vrf o.hub
   if locked.contains o.hub || locked.contains c || locked.contains (cfg.routes.poolBank o.pool) ||
     locked.contains (cfg.addresses.vaultOf (cfg.routes.poolBank o.pool)) || value<required || charged≠required then none else
   let p←place s.protocol o
   let stored:State cfg:={s with protocol:=p}
   let excess:=value-charged
   if excess=0 then some stored else
   let i:=s.protocol.n.c.books.funds.publicBook.b.nextId
   let returned:=if remaining≤75000 then none else run (beginChange stored o.hub i) (c::o.hub::locked) hook
   match returned with
   | some completed=>some (finishChange completed stored o.hub i)
   | none=>some {stored with credits:=put2 stored.credits c o.player (stored.credits c o.player+excess)}
 | .claimChange c who hook=>do
   if locked.contains c then none else
   let due:=s.credits c who
   if due=0 then some s else
   run {s with credits:=put2 s.credits c who 0} (c::locked) hook

def after_ (cfg : Config) (cash : CashEntry.Cash) (p : Calls) :=
 let begin_:=start cfg cash
 (run begin_ [] p).getD begin_

theorem guarded (cfg : Config) (s : State cfg) (locks : List Nat) (m : Method) (a : Nat)
 (dst : target cfg m=some a) (inside : a∈locks) : run s locks (.call m)=none := by simp [run,guards,dst,inside]

theorem bindsRevert {cfg} (s : State cfg) (locks : List Nat) (child : Calls) :
 run s locks (.caught (.frame false child))=some s :=rfl

theorem allHistories (cfg : Config) (cash : CashEntry.Cash) (p : Calls) (b i : Nat) :
 let s:=(after_ cfg cash p).protocol
 let f:=s.n.c.books.funds
 (f.paid i).length≤1 ∧ f.publicBook.unbooked b=PublicState.total f.publicBook.rows f.publicBook.ids true b ∧
 (s.n.c.books.wallets b).book.meta.locked=PublicState.total f.publicBook.rows f.publicBook.ids false b ∧
 (∀ l,f.publicBook.b.byPosition i=some l → SourceSlots.bound s.tab cfg.routes.vrf l.hub i=some l ∧
    Bindings.read s.tab.slots i l=f.publicBook.rows i) ∧
 (∃ heap,PhysicalHistory.RawRun (VaultEntry.start (fun _=>0)) (fun _=>⟨0,0⟩) (s.n.c.books.wallets b) heap ∧
 Stamped.inspect 40 heap=(s.n.c.books.wallets b).book.nodes ∧
 Owners.sumLive (Stamped.inspect 40 heap) 1 (s.n.c.books.wallets b).book.meta.owners
   (RawPrefix.root (Stamped.view (Stamped.inspect 40 heap)))=RawPrefix.root (Stamped.view (Stamped.inspect 40 heap))) := by
 let s:=(after_ cfg cash p).protocol
 have ok:=(HoldIdentity.fromEmpty _ s.history).2
 obtain ⟨j,r⟩:=s.logs b
 exact ⟨by rw [ok.2.1 i];exact (uniqueBooking (ok.1.rows i)).1,ok.1.counts b,
  (PoolHistory.linkedLocks _ s.history b).trans (ok.1.locks b),fun l hit=>⟨SourceSlots.lookup _ _ _ s.keys i l hit,s.raw _ _ hit⟩,
   PhysicalHistory.ownedAfterPhysical _ r⟩
end Frames
#print axioms Frames.allHistories
#print axioms Frames.guarded
