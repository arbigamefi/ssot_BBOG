import GameRounds
import EntryHistory
namespace FromBet
open Calls Bindings Payments EntryHistory
inductive Game | coin | dice | roulette | keno | plinko | slots | sicbo | baccarat deriving DecidableEq
structure Snapshot where
 game : Game
 params : Nat
 units : Nat
 rounds : Nat
 gain : Nat
 loss : Nat
 edge : Nat
 deadline : Nat
 requested : Nat
 reserved : Nat
 maxEdge : Nat

-- 'rule' is the fixed module's F03 single-round calculation (including integer
-- flooring), with the full encoded params, id, roll counter and 256-bit seed.
abbrev Rule := Game → Nat → Nat → Nat → Nat → Nat → Nat
def grossUnused (rule : Rule) (s : Snapshot) (id seed : Nat) :=
 let xs:=GameRounds.rounds (fun k _=>k) (fun i k=>rule s.game s.params id i k s.units) seed s.rounds
 GameRounds.run s.units s.gain s.loss xs 0 0
def due (rule : Rule) (s : Snapshot) (id seed : Nat) :=
 let g:=grossUnused rule s id seed
 (g.1-g.1*s.edge/10000,g.2)
structure Outcome where
 transferred : Bool
 completed : Bool
 protocolFee : Nat
 referralCost : Nat

def quote (rule : Rule) (s : Snapshot) (id seed : Nat) (o : Outcome) : Quote :=
 let pay:=due rule s id seed
 let gross:=grossUnused rule s id seed
 ⟨pay.1,pay.2,o.transferred,o.completed && gross.1+gross.2≤s.reserved &&
    pay.1+pay.2+o.protocolFee+o.referralCost≤s.reserved⟩
theorem anySeed (rule : Rule) (snap : Snapshot) (id seed : Nat) (o : Outcome) :
 let xs:=GameRounds.rounds (fun k _=>k) (fun i k=>rule snap.game snap.params id i k snap.units) seed snap.rounds
 let k:=GameRounds.first snap.units snap.gain snap.loss 0 0 xs
 let gross:=(xs.take k).sum
 let out:=quote rule snap id seed o
 out.net=gross-gross*snap.edge/10000 ∧ out.refund=(snap.rounds-k)*snap.units := by
 have h:=GameRounds.allSeeds (fun k _=>k) (fun i k=>rule snap.game snap.params id i k snap.units)
  seed snap.units snap.gain snap.loss snap.rounds
 simp only [quote,due,grossUnused,h,and_self]

structure State where
 funds : Payments.State
 bets : Nat → Option Snapshot

def start : State := ⟨Payments.initial,fun _=>none⟩
inductive Entry
 | place (h pool sender req reserve : Nat) (snap : Snapshot) (ok : Bool)
 | callback (consumer req caller seed : Nat) (single hubReturned : Bool) (o : Outcome)
 | retry (consumer req : Nat) (hubReturned : Bool) (o : Outcome)
 | finalize (hub id : Nat) (o : Outcome)
 | refund (hub id now : Nat) (o : Outcome)
 | voidBet (hub id now gasLeft cohortEnd : Nat) (o : Outcome) (fallback : Bool)

def use (s : State) (r : Routes) (m : Method) : State := {s with funds:=run s.funds (entry r s.funds m)}

def withRequest (s : State) (c req : Nat) (f : Nat → Snapshot → State) : State :=
 match s.funds.publicBook.b.byRequest c req with
 | none=>s
 | some id=> match s.bets id with | none=>s | some snap=>f id snap

def withSeed (s : State) (id : Nat) (f : Snapshot → Nat → State) : State :=
 match s.bets id,(s.funds.publicBook.rows id).seed with
 | some snap,some seed=>f snap seed
 | _,_=>s

def execute (rule : Rule) (s : State) (r : Routes) : Entry → State
 | .place h pool sender req reserve snap ok =>
   let next_:=use s r (.place h pool sender req (snap.units*snap.rounds) snap.reserved
      (ok && reserve=snap.reserved && snap.units>0 && snap.rounds>0 && snap.rounds≤25 && snap.edge≤10000))
   if next_.funds.publicBook.b.nextId=s.funds.publicBook.b.nextId then s
   else {next_ with bets:=Bindings.put s.bets s.funds.publicBook.b.nextId (some snap)}
 | .callback c req caller seed single good o=>withRequest s c req fun id snap=>
   use s r (.callback c req caller seed single good (quote rule snap id seed o))
 | .retry c req good o=>withRequest s c req fun id _=>withSeed s id fun snap seed=>
   use s r (.retry c req good (quote rule snap id seed o))
 | .finalize hub id o=>withSeed s id fun snap seed=>
   use s r (.finalize hub id (quote rule snap id seed o))
 | .refund hub id now o=> match s.bets id with
   | none=>s | some bet=>use s r (.refund hub id (bet.deadline≤now) ⟨0,0,o.transferred,o.completed⟩)
 | .voidBet hub id now gas cohort o fallback=>withSeed s id fun snap seed=>
   use s r (.voidBet hub id (snap.requested+(if snap.requested≤cohort then 86400 else 604800)≤now)
   (gas≥10605000 && gas-gas/64≥10005000) fallback (quote rule snap id seed o))


theorem useOk (s : State) (r : Routes) (m : Method) (ok : StateOK s.funds) :
 StateOK (use s r m).funds := anyFunds _ _ ok
theorem requestOk (s : State) (c req : Nat) (f : Nat → Snapshot → State) (ok : StateOK s.funds)
 (always : ∀ id snap,StateOK (f id snap).funds) : StateOK (withRequest s c req f).funds := by
 unfold withRequest;split <;> first | exact ok | split <;> first | exact ok | apply always
theorem seedOk (s : State) (id : Nat) (f : Snapshot → Nat → State) (ok : StateOK s.funds)
 (always : ∀ snap seed,StateOK (f snap seed).funds) : StateOK (withSeed s id f).funds := by
 unfold withSeed;split <;> first | apply always | exact ok

theorem stepOk (rule : Rule) (s : State) (r : Routes) (e : Entry) (ok : StateOK s.funds) :
 StateOK (execute rule s r e).funds := by
 cases e with
 | place =>simp only [execute];split <;> first | exact ok | exact useOk _ _ _ ok
 | callback =>apply requestOk _ _ _ _ ok;intros;apply useOk _ _ _ ok
 | retry =>apply requestOk _ _ _ _ ok;intros;apply seedOk _ _ _ ok;intros;apply useOk _ _ _ ok
 | finalize | voidBet =>apply seedOk _ _ _ ok;intros;apply useOk _ _ _ ok
 | refund =>simp only [execute];split <;> first | exact ok | exact useOk _ _ _ ok

inductive Program | entry (event : Entry) | seq (a b : Program) | frame (ok : Bool) (p : Program)
def history (rule : Rule) (r : Routes) (s : State) : Program → State
 | .entry e=>execute rule s r e
 | .seq a b=>history rule r (history rule r s a) b
 | .frame ok p=>if ok then history rule r s p else s

theorem full (rule : Rule) (r : Routes) (p : Program) (i : Nat) :
 let s:=(history rule r start p).funds
 (s.paid i).length≤1 ∧ (∀ b,s.publicBook.vault b=PublicState.total s.publicBook.rows s.publicBook.ids false b ∧
 s.publicBook.unbooked b=PublicState.total s.publicBook.rows s.publicBook.ids true b) := by
 have all (s : State) (p : Program) (before : StateOK s.funds) : StateOK (history rule r s p).funds := by
   induction p generalizing s with
   | entry e=>exact stepOk _ _ _ _ before
   | seq _ _ ih jh=>exact jh _ (ih _ before)
   | frame ok p ih=>cases ok <;> simp [history,before,ih s before]
 have h:=all start p ⟨PublicState.initialOk,by intro i;rfl,by intros;rfl⟩
 exact ⟨by rw [h.2.1 i];exact (uniqueBooking (h.1.rows i)).1,fun b=>⟨h.1.locks b,h.1.counts b⟩⟩

theorem capped (rule : Rule) (snap : Snapshot) (i seed : Nat) (o : Outcome)
 (success : (quote rule snap i seed o).bankReturned=true) :
 (grossUnused rule snap i seed).1+(grossUnused rule snap i seed).2≤snap.reserved ∧
 (due rule snap i seed).1+(due rule snap i seed).2+o.protocolFee+o.referralCost≤snap.reserved := by
 simp only [quote,Bool.and_eq_true,decide_eq_true_eq] at success
 exact ⟨success.1.2,success.2⟩
end FromBet
#print axioms FromBet.anySeed
#print axioms FromBet.full
