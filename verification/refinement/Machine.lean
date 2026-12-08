import Network
import SourceSlots
namespace Machine
open Calls Bindings PublicState Payments Network Withdrawal VaultEntry Geometry RawPrefix Stamped Ledger PositionTree PoolHistory
structure State (cfg : Config) where
 n : Network.State
 tab : SourceSlots.Table
 history : PoolHistory.History (PoolHistory.start (fun _ _=>0)) n.c.books
 logs : ∀ b,∃ j,Geometry.Invocation (VaultEntry.start (fun _=>0)) (n.c.books.wallets b) j
 raw : StorageHistory.Represents n.c.books.funds tab.slots
 keys : SourceSlots.IsBound tab n.c.books.funds cfg.routes.vrf
 positive : n.c.books.funds.publicBook.b.nextId≠0

def genesis (cfg : Config) (cash : CashEntry.Cash) : State cfg :=
 by
  refine ⟨Network.initial cfg cash,SourceSlots.empty,.empty _,?_,?_,?_,?_⟩
  · intro b;exact ⟨[],.ret _⟩
  · intro i l h;cases h
  · intro i l h;cases h
  · exact Nat.one_ne_zero

theorem reachable {cfg} (s : State cfg) (b : Nat) : Geometry.Sane (s.n.c.books.wallets b).book ∧ Good (s.n.c.books.wallets b).book := by
 obtain ⟨_,r⟩:=s.logs b;have shape:=Geometry.derives r Geometry.base
 exact ⟨shape.1,(fromConstructor _ shape.2).1⟩

def advance {cfg} (s : State cfg) (u : Network.State) (r : SourceSlots.Table)
 (step : CommonHistory.Step s.n.c u.c) (raw : StorageHistory.Represents u.c.books.funds r.slots)
 (keys : SourceSlots.IsBound r u.c.books.funds cfg.routes.vrf) (positive : u.c.books.funds.publicBook.b.nextId≠0) : State cfg :=
 ⟨u,r,.seq s.history step.shared,by
   intro b;obtain ⟨_,before⟩:=s.logs b;obtain ⟨_,after_⟩:=step.lp b (reachable s b).1
   exact ⟨_,.seq before after_⟩,raw,keys,positive⟩

def lp {cfg} (s : State cfg) (u : Network.State) (step : CommonHistory.Step s.n.c u.c)
 (stable : u.c.books.funds=s.n.c.books.funds) : State cfg :=
 advance s u s.tab step (stable.symm ▸ s.raw) (stable.symm ▸ s.keys) (stable.symm ▸ s.positive)

structure Opening where
 hub : Nat
 pool : Nat
 player : Nat
 now : Nat
 req : Nat
 game : FromBet.Game
 params : Nat
 units : Nat
 rounds : Nat
 gain : Nat
 loss : Nat
 -- Results of opaque callees (including validation, pricing, funding, USDC and fee refund).
 returned : Bool
 priceLimit : Nat
 paramsLength : Nat

def normalizedCap (current offered : Nat) := min 500 (if offered=0 then current else offered)

theorem admittedPrice (current offered : Nat) (valid : current≤500) :
 current≤normalizedCap current offered ↔ offered=0 ∨ current≤offered := by
 by_cases zero : offered=0 <;> simp [normalizedCap,zero,Nat.le_min,valid]

def bet (cfg : Config) (s : Network.State) (o : Opening) : FromBet.Snapshot :=
 let init:FromBet.Snapshot:=⟨o.game,o.params,o.units,o.rounds,o.gain,o.loss,s.edgeNow o.hub,
    o.now+s.timeoutNow o.hub,o.now,0,normalizedCap (s.edgeNow o.hub) o.priceLimit⟩
 {init with reserved:=cfg.maxPayout init}

def place {cfg} (s : State cfg) (o : Opening) : Option (State cfg) := Id.run do
 let snap:=bet cfg s.n o
 let b:=cfg.routes.poolBank o.pool
 let c:=cfg.routes.vrf o.hub
 let p:=o.units*o.rounds
 let r:=snap.reserved
 let l:Link:=⟨o.hub,b,c,o.req,o.player,r-p⟩
 let w:=s.n.c.books.wallets b
 let actual:=s.n.c.token (cfg.addresses.tokenOf b)
 let rootVal:=root (view w.book.nodes)
 let gross:=rootVal+holdsTotal s.n.c b false+p
 let rr:=holdsTotal s.n.c b true+r
 let active:=s.n.c.books.funds.publicBook.ids.filter fun i=>
   let row:=s.n.c.books.funds.publicBook.rows i
   row.hold && row.bound.bank=b
 if !o.returned || !cfg.poolExists o.pool || !s.n.bankActive o.pool || !s.n.hubRegistered o.hub || !s.n.hubAllowed o.pool o.hub || s.n.gameOff o.hub o.game || o.rounds>cfg.roundLimit o.hub o.game || cfg.routes.consumer b≠c || s.n.bankPaused b ||
    cfg.routerOf o.hub≠cfg.bankRouter b || cfg.vrfRouter c≠cfg.bankRouter b ||
    snap.edge>snap.maxEdge || o.priceLimit≥2^16 || o.paramsLength>64 || o.hub=0 || o.units=0 || o.units<s.n.minimumStake b || o.rounds=0 || o.rounds>25 ||
    o.player=0 || o.player=b || o.player=cfg.addresses.vaultOf b || r<p || p>actual o.player ||
    active.length≥128 || (active.filter fun i=>(s.n.c.books.funds.publicBook.rows i).bound.payer=o.player).length≥2 ||
    gross>2^108-1 || rr>gross || gross-rr<gross*s.n.riskBps b/10000 ||
    actual (cfg.addresses.vaultOf b)<rootVal || actual b<holdsTotal s.n.c b false+s.n.otherLiabilities b+s.n.ppTotal b ||
    snap.deadline>max64 then return none
 letI : Decidable (placeReady s.n.c l):=by unfold placeReady;infer_instance
 if h : l.request≠0 ∧ s.n.c.books.funds.publicBook.b.byRequest l.consumer l.request=none ∧
      placeReady s.n.c l then
   let id:=s.n.c.books.funds.publicBook.b.nextId
   let u:Network.State:={s.n with c:=placePool s.n.c cfg.addresses l p,snapshots:=put s.n.snapshots id (some snap)}
   let t:=SourceSlots.create s.tab id l p
   have born_:=SourceSlots.creation _ _ _ l p s.raw s.keys (HoldIdentity.fromEmpty _ s.history).2 h.2.1 h.1 s.positive rfl
   have pos:(born s.n.c.books.funds l p).publicBook.b.nextId≠0:=by
     have fresh:=h.2.1;have nq:=h.1
     simp [born,openAt,fresh,nq,Requests.insert]
   return some (advance s u t (atPlace _ _ _ _ h.1 h.2.1 h.2.2) born_.1 born_.2 pos)
 else return none

theorem overPriceRefused {cfg} (s : State cfg) (o : Opening)
 (over : s.n.edgeNow o.hub>normalizedCap (s.n.edgeNow o.hub) o.priceLimit) : place s o=none := by
 simp [place,bet,over,Id.run]

def word {cfg} (s : State cfg) (id : Nat) (l : Link) (val : Option Nat)
 (hit : s.n.c.books.funds.publicBook.b.byPosition id=some l) : State cfg := Id.run do
 let ok:=(HoldIdentity.fromEmpty _ s.history).2
 match val with
 | some x=>
   let u:Network.State:={s.n with c:=wordPool s.n.c id (some x)}
   have ix:=SourceSlots.otherIndex s.n.c.books.funds id (some x)
   if h : s.tab.slots.request l.consumer l.request=.awaiting then
     let slots:=SourceSlots.receiveWord s.tab.slots l.consumer l.request x
     return advance s u {s.tab with slots:=slots} (atWord _ _ _)
       (SourceSlots.validatedReceive _ _ _ _ _ s.raw ok hit h)
       (SourceSlots.steady _ _ _ _ _ s.keys ix rfl) (by change (other _ _ _).publicBook.b.nextId≠0;rw [ix];exact s.positive)
   return s
 | none=>
   let u:Network.State:={s.n with c:=wordPool s.n.c id none}
   have ix:=SourceSlots.otherIndex s.n.c.books.funds id none
   if h : s.tab.slots.request l.consumer l.request=.received ∧ s.tab.slots.hub l.hub id=.pending then
     let slots:=SourceSlots.recordWord s.tab.slots l.hub id
     return advance s u {s.tab with slots:=slots} (atWord _ _ _)
       (SourceSlots.validatedLog _ _ _ _ s.raw ok hit h.1 h.2)
       (SourceSlots.steady _ _ _ _ _ s.keys ix rfl) (by change (other _ _ _).publicBook.b.nextId≠0;rw [ix];exact s.positive)
   return s
end Machine
