import Machine
namespace Machine
open Calls Bindings PublicState Payments Network Withdrawal VaultEntry RawPrefix Stamped Ledger PositionTree PoolHistory
-- Opaque external return values are attached to their own frame. A failed ack
-- rolls back the Bank and Vault effects even when they returned successfully.
structure Returns where
 module : Bool
 allocation : Bool
 router : Bool
 bank : Bool
 vault : Bool
 accounting : Bool
 ack : Bool
 receiver : Claims.Balance
 fees : Nat
 awards : List Rewards.Award
 now : Nat

def endCash (s : Network.State) (cfg : Config) (l : Link) (stake cost : Nat)
 (kind : Terminal) (due : Nat) (ret : Returns) : Option CashEntry.Cash := do
 let a:=cfg.addresses
 let token:=a.tokenOf l.bank
 let vault:=a.vaultOf l.bank
 let root_:=root (view (s.c.books.wallets l.bank).book.nodes)
 if !ret.vault || s.c.token token vault<root_ then none else
 let loss:=cost-stake
 let profit:=if root_=0 then 0 else stake-cost
 if s.c.token token vault<loss || s.c.token token l.bank<profit || root_+profit>2^108-1 then none else
 let mid:=CashEntry.transfer (CashEntry.transfer s.c.token token vault l.bank loss) token l.bank vault profit
 if kind=.voided || due=0 then some mid
 else Claims.pay {s.c with token:=mid} a l.bank l.payer due true ret.receiver

def owedAt {cfg} (s : State cfg) (hub i : Nat) (kind : Terminal) : Option Nat := do
 let l←SourceSlots.bound s.tab cfg.routes.vrf hub i
 let snap←s.n.snapshots i
 let pair:=FromBet.due cfg.rule snap i ((Bindings.read s.tab.slots i l).seed.getD 0)
 return if kind=.settled then pair.1+pair.2 else s.n.c.books.funds.stakes i

def Credited {cfg} (s u : State cfg) (hub i : Nat) (kind : Terminal) :=
 ∃ payment,u.n.c.books.funds.paid i=payment::s.n.c.books.funds.paid i ∧
 owedAt s hub i kind=some payment.due ∧ payment.reason=kind ∧
 payment.payer=(s.n.c.books.funds.publicBook.rows i).bound.payer ∧
 payment.bank=(s.n.c.books.funds.publicBook.rows i).bound.bank

def closeChecked {cfg} (s : State cfg) (hub i : Nat) (kind : Terminal) (ret : Returns) :
 Option {u : State cfg // Credited s u hub i kind} := Id.run do
 match el:SourceSlots.bound s.tab cfg.routes.vrf hub i,es:s.n.snapshots i with
 | some l,some snap=> do
   let p:=s.n.c.books.funds.stakes i
   let vrf:=l.consumer
   if !ret.router || !ret.bank || !ret.accounting || !ret.ack ||
       hub≠l.hub || cfg.routerOf hub≠cfg.bankRouter l.bank || cfg.vrfRouter vrf≠cfg.bankRouter l.bank then return none
   let real:=Bindings.read s.tab.slots i l
   if kind=.settled && (real.hub≠.ready || real.seed.isNone || !ret.module || !ret.allocation) then return none
   let value:=FromBet.grossUnused cfg.rule snap i (real.seed.getD 0)
   let net:=if kind=.settled then value.1-value.1*snap.edge/10000 else 0
   let refund:=if kind=.settled then value.2 else p
   let fee:=if kind=.settled then ret.fees else 0
   let grants:=if kind=.settled then ret.awards else []
   let xp:=(grants.map Rewards.cost).sum
   if grants.length>32 || grants.any (fun a=>a.payee=0 || (a.locked>0 && a.source=0)) then return none
   let due:=if kind=.settled then net+refund else p
   let cost:=if kind=.settled then net+refund+fee+xp else p
   if kind=.settled && (value.2>p || value.1+value.2>snap.reserved ||
      fee+xp>(p-value.2)*snap.edge/10000*5000/10000) then return none
   let some cash:=endCash s.n cfg l p cost kind due ret | return none
   let sent:=kind≠.voided && (due=0 || ret.receiver.transferred)
   if h : s.n.c.books.funds.publicBook.b.byPosition i=some l ∧ Dispatch.close real kind≠real then
     have same:=s.raw i l h.1
     have move : Dispatch.close (s.n.c.books.funds.publicBook.rows i) kind≠s.n.c.books.funds.publicBook.rows i:=by
       rw [←same];exact h.2
     have ok:=(HoldIdentity.fromEmpty _ s.history).2
     have mem: i∈s.n.c.books.funds.publicBook.ids:=(ok.1.keys _).2 ⟨_,h.1⟩
     letI : Decidable (endReady s.n.c i cost):=by unfold endReady postSolvent;infer_instance
     if checked : cost≤p+(s.n.c.books.funds.publicBook.rows i).bound.lock ∧ endReady s.n.c i cost then
       let c:=endPool s.n.c i kind net refund fee xp sent p cash
       let protocolCapital:=if root (view (s.n.c.books.wallets l.bank).book.nodes)=0 then p-cost else 0
       let credit:=if sent then s.n.ppTotal else put s.n.ppTotal l.bank (s.n.ppTotal l.bank+due)
       let u:Network.State:={s.n with c:=c,ppTotal:=credit,rewards:=put s.n.rewards l.bank (Rewards.record (s.n.rewards l.bank) (fee+protocolCapital) (if kind=.settled then p-refund else 0) l.payer ret.now grants)}
       let slots:=SourceSlots.terminal s.tab.slots i l kind
       have ix:=SourceSlots.finalIndex s.n.c.books.funds i net refund kind sent
       let next_:=advance s u {s.tab with slots:=slots}
         (atEnd _ _ _ _ _ _ _ _ _ s.history mem move checked.1 checked.2)
         (SourceSlots.validatedTerminal _ _ i l kind net refund sent s.raw ok h.1 h.2)
         (SourceSlots.steady _ _ _ _ _ s.keys ix.1 ix.2)
         (by change (record _ _ _ _ _ _).publicBook.b.nextId≠0;rw [ix.1];exact s.positive)
       have correct : Credited s next_ hub i kind:=by
         unfold Credited
         change ∃ payment,(record _ i kind net refund sent).paid i=payment::_ ∧ _
         simp only [record,mem,move,ne_eq,not_false_eq_true,decide_true,Bool.and_self,if_true,Bindings.put]
         refine ⟨_,rfl,?_,rfl,rfl,rfl⟩
         cases kind <;> simp [owedAt,el,es,FromBet.due,net,refund,p,value,real]
       return some ⟨next_,correct⟩
     else return none
   else return none
 | _,_=>return none

def closePosition {cfg} (s : State cfg) (hub i : Nat) (kind : Terminal) (ret : Returns) :=
 (closeChecked s hub i kind ret).map Subtype.val

theorem exactReturn {cfg} (s u : State cfg) (hub i : Nat) (kind : Terminal) (ret : Returns)
 (success : closePosition s hub i kind ret=some u) : Credited s u hub i kind := by
 unfold closePosition at success
 cases eqn:closeChecked s hub i kind ret with
 | none=>simp [eqn] at success
 | some result=>simp [eqn] at success;exact success ▸ result.property

def logSeed {cfg} (s : State cfg) (c req hub i seed : Nat) : Option (State cfg) := do
 let l←SourceSlots.bound s.tab cfg.routes.vrf hub i
 if c≠cfg.routes.vrf hub || l.request≠req || s.tab.slots.random c req≠some seed ||
    s.tab.slots.request c req≠.received then none
 else if h:s.n.c.books.funds.publicBook.b.byPosition i=some l then
   if s.tab.slots.hub hub i=.pending || s.tab.slots.hub hub i=.ready then some (word s i l none h) else none
 else none

structure Delivery where
 vrfGas : Nat
 hubGas : Nat
 hubExit : Bool
 selfExit : Bool
 terminal : Returns

def deliver {cfg} (s : State cfg) (c req : Nat) (d : Delivery) : State cfg := Id.run do
 let some r:=s.tab.receivedBy c req | return s
 let some seed:=s.tab.slots.random c req | return s
 if d.vrfGas≤55000 || !d.hubExit then return s
 let some logged:=logSeed s c req r.hub r.id seed | return s
 if d.hubGas≤25000 || !d.selfExit then return logged
 return (closePosition logged r.hub r.id .settled d.terminal).getD logged

def callback {cfg} (s : State cfg) (c req sender : Nat) (words : List Nat) (d : Delivery) : State cfg := Id.run do
 if cfg.routes.wrapper c≠sender || s.tab.slots.request c req≠.awaiting then return s
 let [seed]:=words | return s
 let some r:=s.tab.receivedBy c req | return s
 let some l:=SourceSlots.bound s.tab cfg.routes.vrf r.hub r.id | return s
 if l.consumer≠c || l.request≠req then return s
 if hit:s.n.c.books.funds.publicBook.b.byPosition r.id=some l then
   return deliver (word s r.id l (some seed) hit) c req d
 return s

def retry {cfg} (s : State cfg) (c req : Nat) (d : Delivery) : Option (State cfg) :=
 if s.tab.slots.request c req=.received then some (deliver s c req d) else none

def canLog {cfg} (s : State cfg) (hub i : Nat) : Option (State cfg) := do
 let l←SourceSlots.bound s.tab cfg.routes.vrf hub i
 let seed←s.tab.slots.random l.consumer l.request
 logSeed s l.consumer l.request hub i seed

def finalize {cfg} (s : State cfg) (hub i : Nat) (r : Returns) : Option (State cfg) := do
 let logged←canLog s hub i
 closePosition logged hub i .settled r

def refund {cfg} (s : State cfg) (hub i now : Nat) (r : Returns) : Option (State cfg) := do
 let snap←s.n.snapshots i
 if now<snap.deadline then none else closePosition s hub i .refunded r

def voidCall {cfg} (s : State cfg) (hub i now gas : Nat) (child fallback : Returns) : Option (State cfg) := do
 let l←SourceSlots.bound s.tab cfg.routes.vrf hub i
 let snap←s.n.snapshots i
 let logged←canLog s hub i
 if now<snap.requested+(if snap.requested≤s.n.voidCohort hub l.bank then 86400 else 604800) ||
    gas<10605000 || gas-gas/64<10005000 then none else
 match closePosition logged hub i .settled child with
 | some done_=>some done_
 | none=>closePosition logged hub i .voided fallback

end Machine
