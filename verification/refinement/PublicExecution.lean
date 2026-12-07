import Settlement
namespace PublicExecution
open Machine Network CashEntry Calls Bindings RawPrefix Stamped Ledger Geometry PositionTree Withdrawal VaultEntry PoolHistory
theorem depositUnchanged (s : C) (a : A) (b from_ owner d now : Nat) (q : Queries) (paused accept : Bool) (after_ : Option Nat) :
 (CashEntry.deposit s a b from_ owner d now q paused accept after_).state.books.funds=s.books.funds := by
 simp only [CashEntry.deposit];split <;> rfl
theorem exitUnchanged (s : C) (a : A) (b id owner pct now : Nat) (q : Queries) (after_ : Option (Nat × Nat)) :
 (CashEntry.exit s a b id owner pct now q after_).state.books.funds=s.books.funds := by
 simp only [CashEntry.exit];split <;> rfl

def mint {cfg} (s : Machine.State cfg) (b from_ owner amount now : Nat) (io : Network.IO) (receiver : Bool)
 (after_ : Option Nat) : Option (Machine.State cfg) :=
 let q:=Network.reads s.n b io
 let tx:=CashEntry.deposit s.n.c cfg.addresses b from_ owner amount now q (s.n.bankPaused b) receiver after_
 if tx.ok then some (Machine.lp s {s.n with c:=tx.state}
   (CommonHistory.depositStep _ _ _ _ _ _ _ _ _ _ _ (Machine.reachable s b).2)
   (depositUnchanged ..)) else none

def withdraw {cfg} (s : Machine.State cfg) (b id who pct now : Nat) (io : Network.IO) (after_ : Option (Nat × Nat)) :
 Option (Machine.State cfg) :=
 let q:=Network.reads s.n b io
 let tx:=CashEntry.exit s.n.c cfg.addresses b id who pct now q after_
 if tx.ok then some (Machine.lp s {s.n with c:=tx.state}
   (CommonHistory.exitStep _ _ _ _ _ _ _ _ _ (Machine.reachable s b).2) (exitUnchanged ..)) else none

def thirdParty {cfg} (s : Machine.State cfg) (asset sender to d : Nat) : Option (Machine.State cfg) :=
 let c:=externalTransfer s.n.c asset sender to d
 if c.ok then some (Machine.lp s {s.n with c:=c.state}
    (CommonHistory.unchanged _ _ (by simp only [c,externalTransfer];split <;> rfl))
    (by simp only [c,externalTransfer];split <;> rfl)) else none

def claim {cfg} (s : Machine.State cfg) (b p caller : Nat) (obs : Claims.Balance) : Option (Machine.State cfg) :=
 let before:Claims.State:=⟨s.n.c,s.n.discharged⟩
 match h:Claims.claim cfg.addresses before b p caller obs with
 | none=>none
 | some (d,v)=>
   let after_:Network.State:={s.n with c:=v.chain,discharged:=v.discharged,ppTotal:=put s.n.ppTotal b (s.n.ppTotal b-d)}
   let preserved:=(Claims.claimCloses _ _ _ _ _ _ _ _ h).2.2.1
   some (Machine.lp s after_ (CommonHistory.unchanged _ _ preserved) (congrArg PoolHistory.State.funds preserved))

def nft {cfg} (s : Machine.State cfg) (b : Nat) (w : Wallet) (i : Input)
 (call : VaultEntry.Call (CashEntry.wallet cfg.addresses s.n.c b) w i) (type_ : lpOnly i)
 (num : Geometry.guarded (CashEntry.wallet cfg.addresses s.n.c b).book i)
 (capital : Good (CashEntry.wallet cfg.addresses s.n.c b).book → postSolvent (CashEntry.wallet cfg.addresses s.n.c b).book i) :
 Machine.State cfg :=
 let c:=depositWallet s.n.c b w s.n.c.token
 Machine.lp s {s.n with c:=c} (CommonHistory.lpStep _ _ _ _ _ _ call type_ num capital (Machine.reachable s b).2) rfl

def move {cfg} (s : Machine.State cfg) (b id from_ sender to : Nat) (receiver : Bool) : Option (Machine.State cfg) :=
 let w:=CashEntry.wallet cfg.addresses s.n.c b
 if h : w.book.meta.owners id=some from_ ∧ from_≠0 ∧ to≠0 ∧ allowedTransfer w id from_ sender=true ∧ receiver=true then
   some (nft s b _ _ (.move _ _ _ _ h.1 ⟨h.2.1,h.2.2.1⟩ h.2.2.2.1) trivial trivial (fun g=>g.solvent))
 else none

def approve {cfg} (s : Machine.State cfg) (b id sender to : Nat) : Option (Machine.State cfg) := do
 let w:=CashEntry.wallet cfg.addresses s.n.c b
 match h:w.book.meta.owners id with
 | none=>none
 | some owner=>if auth:sender=owner ∨ w.operators owner sender=true then
     some (nft s b _ _ (.approve id sender to owner h auth) trivial trivial (fun g=>g.solvent)) else none

def operator {cfg} (s : Machine.State cfg) (b sender to : Nat) (value : Bool) : Option (Machine.State cfg) :=
 if h:to≠0 then some (nft s b _ _ (.operator sender to value h) trivial trivial (fun g=>g.solvent)) else none

-- These public writes share the surrounding transaction and are rolled back with it.
-- Void cohorts live in each GameHub, keyed by the Bank returned by the pool registry.
def openWindow {cfg} (s : Machine.State cfg) (hub pool caller now : Nat) : Option (Machine.State cfg) :=
 let b:=cfg.routes.poolBank pool
 if caller=0 || !cfg.poolExists pool || (caller≠s.n.governor hub && caller≠s.n.currentSentinel hub && caller≠s.n.currentGuardian b) ||
    s.n.c.books.funds.publicBook.unbooked b=0 then none
 else some {s with n:={s.n with voidCohort:=put2 s.n.voidCohort hub b (now % 2^64)}}

theorem windowWritesOnly {cfg} (s u : Machine.State cfg) (hub pool caller now : Nat)
 (ok : openWindow s hub pool caller now=some u) :
 u.n.voidCohort=put2 s.n.voidCohort hub (cfg.routes.poolBank pool) (now % 2^64) ∧
 u.n.snapshots=s.n.snapshots ∧ u.tab=s.tab := by
 simp only [openWindow] at ok
 split at ok
 · cases ok
 · cases ok;exact ⟨rfl,rfl,rfl⟩

def optionalDomain {cfg} (s : Machine.State cfg) (b : Nat) :=
 let rb:=s.n.rewards b
 let w:=s.n.c.books.wallets b
 let l:=root (view w.book.nodes)
 let p:=holdsTotal s.n.c b false
 let r:=holdsTotal s.n.c b true
 let g:=l+p
 let cash:=s.n.c.token (cfg.addresses.tokenOf b)
 cash b≥p+rb.pf+rb.xp+s.n.ppTotal b && cash (cfg.addresses.vaultOf b)≥l &&
 r≥p && r-p=w.book.meta.locked && w.book.meta.locked≤l && g<2^108 &&
 g≥r && g-r≥g*rb.buffer/10000

def payout {cfg} (s : Machine.State cfg) (bank caller receiver amount : Nat) (k : Rewards.Kind) (o : Claims.Balance) :
 Option (Nat × Machine.State cfg) := do
 let b:=s.n.rewards bank
 if caller=0 || receiver=0 || (k=.protocol && caller≠s.n.governor bank) then none else
 let balance:=Rewards.available b caller k
 if amount=0 || balance=0 then some (0,s) else
 if amount>balance || !optionalDomain s bank || !o.transferred then none else
 let cash:=s.n.c.token (cfg.addresses.tokenOf bank)
 if o.bankBefore≠cash bank || o.playerBefore≠cash receiver || cash bank<amount then none else
 if bank=receiver then
   if o.bankAfter≠cash bank || o.playerAfter≠cash receiver then none else
   return (amount,{s with n:={s.n with rewards:=put s.n.rewards bank (Rewards.retire b caller amount k)}})
 else
   if !Claims.acceptedCash o amount then none else
   let c:={s.n.c with token:=CashEntry.transfer s.n.c.token (cfg.addresses.tokenOf bank) bank receiver amount}
   let updated:={s.n with c:=c,rewards:=put s.n.rewards bank (Rewards.retire b caller amount k)}
   return (amount,Machine.lp s updated (CommonHistory.unchanged _ _ rfl) rfl)

inductive Method
 | openBet (o : Opening)
 | callback (c req sender : Nat) (words : List Nat) (observed : Delivery)
 | retry (c req : Nat) (observed : Delivery)
 | finalize (hub id : Nat) (obs : Returns)
 | refund (hub id time : Nat) (obs : Returns)
 | voidBet (hub id time gas : Nat) (child fallback : Returns)
 | mint (b payer holder d now : Nat) (io : Network.IO) (accept : Bool) (post : Option Nat)
 | withdraw (b id who pct now : Nat) (io : Network.IO) (post : Option (Nat × Nat))
 | transfer (b id owner caller to : Nat) (received : Bool)
 | approve (b id caller to : Nat)
 | operator (b caller to : Nat) (yes : Bool)
 | tokenTransfer (asset sender to d : Nat)
 | claim (bank player caller : Nat) (obs : Claims.Balance)
 | payReward (bank caller receiver amount : Nat) (kind : Rewards.Kind) (obs : Claims.Balance)
 | unlockXP (bank payee sourcePlayer : Nat)
 | syncXP (bank payee time : Nat)
 | poolActive (pool caller : Nat) (active : Bool)
 | hubRegistered (hub caller : Nat) (active : Bool)
 | hubAllowed (pool hub caller : Nat) (active : Bool)
 | disableGame (hub caller : Nat) (g : FromBet.Game)
 | transferGov (target caller nextGov : Nat)
 | acceptGov (target caller : Nat)
 | setGuardian (bank caller guardian : Nat)
 | setSentinel (target caller sentinel : Nat)
 | setRiskBps (bank caller bps : Nat)
 | setMinimum (bank caller value : Nat)
 | setBuffer (bank caller bps : Nat)
 | setVesting (bank caller seconds : Nat)
 | setThreshold (bank caller units : Nat)
 | openVoidWindow (hub pool caller time : Nat)
 | setTimeout (hub caller seconds : Nat)
 | queueEdge (hub caller bps time : Nat)
 | activateEdge (hub time : Nat)
 | cancelEdge (hub caller : Nat)
 | pause (bank caller : Nat) (newValue : Bool)

def regAuth {cfg} (s : Machine.State cfg) (caller : Nat) (enable : Bool) :=
 caller≠0 && (caller=s.n.governor cfg.registry || (!enable && caller=s.n.currentSentinel cfg.registry))

def one {cfg} (s : Machine.State cfg) : Method → Option (Machine.State cfg)
 | .openBet o=>place s o
 | .callback c req sender xs obs=>if cfg.routes.wrapper c=sender then some (callback s c req sender xs obs) else none
 | .retry c req obs=>Machine.retry s c req obs
 | .finalize hub id r=>Machine.finalize s hub id r
 | .refund hub id now r=>Machine.refund s hub id now r
 | .voidBet hub id now gas r f=>Machine.voidCall s hub id now gas r f
 | .mint b from_ who d now io accept post=>mint s b from_ who d now io accept post
 | .withdraw b id who pct now io post=>withdraw s b id who pct now io post
 | .transfer b id from_ caller to accept=>move s b id from_ caller to accept
 | .approve b id from_ to=>approve s b id from_ to
 | .operator b from_ to yes=>operator s b from_ to yes
 | .claim b who caller obs=>claim s b who caller obs
 | .tokenTransfer token from_ to d=>thirdParty s token from_ to d
 | .payReward b p to d k obs=>(payout s b p to d k obs).map Prod.snd
 | .unlockXP b p sp=>some {s with n:={s.n with rewards:=put s.n.rewards b (Rewards.unlock (s.n.rewards b) p sp).2}}
 | .syncXP b p now=>some {s with n:={s.n with rewards:=put s.n.rewards b (Rewards.syncFor (s.n.rewards b) p (now%2^64)).2}}
 | .poolActive pool caller active=>if cfg.poolExists pool && regAuth s caller active then
     some {s with n:={s.n with bankActive:=put s.n.bankActive pool active}} else none
 | .hubRegistered h caller active=>if h≠0 && regAuth s caller active &&
     (!active || (s.n.governor h=s.n.governor cfg.registry && s.n.pendingGovernor h=0)) then some {s with n:={s.n with hubRegistered:=put s.n.hubRegistered h active}} else none
 | .hubAllowed pool h caller active=>if cfg.poolExists pool && s.n.hubRegistered h && regAuth s caller active then
     some {s with n:={s.n with hubAllowed:=put2 s.n.hubAllowed pool h active}} else none
 | .disableGame h caller g=>if caller≠0 && (caller=s.n.governor h || caller=s.n.currentSentinel h) &&
     cfg.roundLimit h g>0 && !s.n.gameOff h g then
     some {s with n:={s.n with gameOff:=put s.n.gameOff h (fun gm=>if gm=g then true else s.n.gameOff h gm)}} else none
 | .transferGov dst caller n=>if caller≠0 && caller=s.n.governor dst && n≠0 then
        some {s with n:={s.n with pendingGovernor:=put s.n.pendingGovernor dst n}} else none
 | .acceptGov dst caller=>if caller≠0 && caller=s.n.pendingGovernor dst then
        some {s with n:={s.n with governor:=put s.n.governor dst caller,pendingGovernor:=put s.n.pendingGovernor dst 0}} else none
 | .setGuardian b caller who=>if caller≠0 && caller=s.n.governor b then some {s with n:={s.n with currentGuardian:=put s.n.currentGuardian b who}} else none
 | .setSentinel dst caller who=>if caller≠0 && caller=s.n.governor dst then some {s with n:={s.n with currentSentinel:=put s.n.currentSentinel dst who}} else none
 | .setRiskBps b caller x=>if caller≠0 && caller=s.n.governor b && x≤10000 then some {s with n:={s.n with riskBps:=put s.n.riskBps b x}} else none
 | .setMinimum b caller x=>if caller≠0 && caller=s.n.governor b && x>0 then some {s with n:={s.n with minimumStake:=put s.n.minimumStake b x}} else none
 | .setBuffer b caller bps=>if caller=s.n.governor b && bps≤10000 then some {s with n:={s.n with rewards:=put s.n.rewards b {(s.n.rewards b) with buffer:=bps}}} else none
 | .setVesting b caller t=>if caller=s.n.governor b && t>0 && t≤31536000 then some {s with n:={s.n with rewards:=put s.n.rewards b {(s.n.rewards b) with duration:=t}}} else none
 | .setThreshold b caller t=>if caller=s.n.governor b && t≤10000000*10^6 then some {s with n:={s.n with rewards:=put s.n.rewards b {(s.n.rewards b) with threshold:=t}}} else none
 | .openVoidWindow h pool caller now=>openWindow s h pool caller now
 | .setTimeout h caller t=>if caller=s.n.governor h && 60≤t && t≤86400 then
     some {s with n:={s.n with timeoutNow:=put s.n.timeoutNow h t}} else none
 | .queueEdge h caller bps now=>if caller=s.n.governor h && 0<bps && bps≤500 then
     some {s with n:={s.n with pendingEdge:=put s.n.pendingEdge h (some (bps,(now+604800)%2^64))}} else none
 | .activateEdge h now=>do
     let (bps,at_)←s.n.pendingEdge h
     if at_=0 || now<at_ then none else some {s with n:={s.n with edgeNow:=put s.n.edgeNow h bps,pendingEdge:=put s.n.pendingEdge h none}}
 | .cancelEdge h caller=>if (caller=s.n.governor h || caller=s.n.currentSentinel h) && ((s.n.pendingEdge h).map Prod.snd).getD 0≠0 then
     some {s with n:={s.n with pendingEdge:=put s.n.pendingEdge h none}} else none
 | .pause b caller value=>if caller≠0 && (caller=s.n.governor b || (value && (caller=s.n.currentSentinel b || caller=s.n.currentGuardian b))) then some {s with n:={s.n with bankPaused:=put s.n.bankPaused b value}} else none

theorem pendingHubCannotRegister {cfg} (s : Machine.State cfg) (h caller : Nat) (pending : s.n.pendingGovernor h≠0) :
 one s (.hubRegistered h caller true)=none := by simp [one,pending]

inductive Program
 | entry (m : Method)
 | bind (first next_ : Program)
 | caught (inner : Program)
 | frame (returns : Bool) (child : Program)
def run {cfg} (s : Machine.State cfg) : Program → Option (Machine.State cfg)
 | .entry m=>one s m
 | .bind a b=>(run s a).bind fun u=>run u b
 | .caught p=>some ((run s p).getD s)
 | .frame ok p=>if ok then run s p else none

def after_ (cfg : Config) (cash : CashEntry.Cash) (p : Program) :=
 let s:=genesis cfg cash
 (run s p).getD s

theorem history (cfg : Config) (cash : CashEntry.Cash) (p : Program) (b i : Nat) :
 let s:=after_ cfg cash p
 let f:=s.n.c.books.funds
 (f.paid i).length≤1 ∧ s.n.c.books.funds.publicBook.unbooked b=PublicState.total f.publicBook.rows f.publicBook.ids true b ∧
 (s.n.c.books.wallets b).book.meta.locked=PublicState.total f.publicBook.rows f.publicBook.ids false b ∧
 (∀ l,f.publicBook.b.byPosition i=some l → SourceSlots.bound s.tab cfg.routes.vrf l.hub i=some l ∧
    Bindings.read s.tab.slots i l=f.publicBook.rows i) ∧
 (∃ heap,PhysicalHistory.RawRun (VaultEntry.start (fun _=>0)) (fun _=>⟨0,0⟩) (s.n.c.books.wallets b) heap ∧
  inspect 40 heap=(s.n.c.books.wallets b).book.nodes ∧
  Owners.sumLive (inspect 40 heap) 1 (s.n.c.books.wallets b).book.meta.owners (root (view (inspect 40 heap)))=root (view (inspect 40 heap))) := by
 let s:=after_ cfg cash p
 have ok:=(HoldIdentity.fromEmpty _ s.history).2
 obtain ⟨j,r⟩:=s.logs b
 exact ⟨by rw [ok.2.1 i];exact (uniqueBooking (ok.1.rows i)).1,ok.1.counts b,
  (linkedLocks _ s.history b).trans (ok.1.locks b),fun l hit=>⟨SourceSlots.lookup _ _ _ s.keys i l hit,s.raw _ _ hit⟩,
   PhysicalHistory.ownedAfterPhysical _ r⟩

theorem holder (cfg : Config) (cash : CashEntry.Cash) (p : Program) (b id who : Nat)
 (current : ((after_ cfg cash p).n.c.books.wallets b).book.meta.owners id=some who) :
 let w:=((after_ cfg cash p).n.c.books.wallets b)
 ∃ j,Geometry.Invocation (start (fun _=>0)) w j ∧
 displayed w id=amountAt (j.foldl abstractNext (observeState PositionTree.initial)).tree (VaultEntry.leaf id)
   (root (j.foldl abstractNext (observeState PositionTree.initial)).tree) := by
 obtain ⟨j,r⟩:=(after_ cfg cash p).logs b
 exact ⟨j,r,(Geometry.entitlement _ r id who current).1⟩
end PublicExecution
#print axioms PublicExecution.history
#print axioms PublicExecution.holder

namespace PublicExecution
open Machine Network
inductive Result | unit | money (amount : Nat) | flag (value : Bool) deriving DecidableEq
def receipt {cfg} (s : Machine.State cfg) (m : Method) : Option (Result × Machine.State cfg) := do
 let u←one s m
 let value:=match m with
 | .payReward b caller _ d k _=>.money (if Rewards.available (s.n.rewards b) caller k=0 then 0 else d)
 | .unlockXP b p sp=>.money (Rewards.unlock (s.n.rewards b) p sp).1
 | .syncXP b p now=>.money (Rewards.syncFor (s.n.rewards b) p (now%2^64)).1
 | .openBet _=>Result.money s.n.c.books.funds.publicBook.b.nextId
 | .mint b ..=>.money (s.n.c.books.wallets b).book.meta.nextId
 | .retry c q _=>.flag (u.tab.slots.request c q=.done .settled)
 | .voidBet hub id ..=>.flag (u.tab.slots.hub hub id=.done .voided)
 | .withdraw b _ who ..=>.money (u.n.c.token (cfg.addresses.tokenOf b) who-s.n.c.token (cfg.addresses.tokenOf b) who)
 | .claim b p _ _=>.money (Claims.owed ⟨s.n.c,s.n.discharged⟩ b p)
 | _=>.unit
 return (value,u)

theorem caughtAtEntry {cfg} (s : Machine.State cfg) (child : Program) :
 run s (.caught (.frame false child))=some s :=rfl
end PublicExecution
#print axioms Machine.exactReturn
#print axioms PublicExecution.caughtAtEntry
