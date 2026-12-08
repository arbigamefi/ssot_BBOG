import Rewards
import CommonHistory
import Claims
import HoldIdentity
import PhysicalHistory
namespace Network
open Calls Bindings PublicState Payments PoolHistory Withdrawal VaultEntry Geometry RawPrefix Stamped Ledger PositionTree
abbrev C := CashEntry.State
abbrev A := CashEntry.Accounts
structure Config where
 addresses : A
 routes : EntryHistory.Routes
 routerOf : Nat → Nat
 bankRouter : Nat → Nat
 vrfRouter : Nat → Nat
 rule : FromBet.Rule
 maxPayout : FromBet.Snapshot → Nat
 edge : Nat → Nat
 timeout : Nat → Nat
 poolExists : Nat → Bool
 minimum : Nat → Nat
 governance : Nat → Nat
 sentinel : Nat → Nat
 guardian : Nat → Nat
 registry : Nat
 registeredHub : Nat → Bool
 activePool : Nat → Bool
 roundLimit : Nat → FromBet.Game → Nat
-- Bank P/R are getters of its open Hold records; PP is historical credit less claims.
def holdsTotal (s : C) (b : Nat) (reserve : Bool) :=
 (s.books.funds.publicBook.ids.map fun i=>
  let r:=s.books.funds.publicBook.rows i
  if r.hold && r.bound.bank=b then s.books.funds.stakes i+(if reserve then r.bound.lock else 0) else 0).sum
structure State where
 c : C
 discharged : Claims.Amounts
 snapshots : Nat → Option FromBet.Snapshot
 bankPaused : Nat → Bool
 rewards : Nat → Rewards.Book
 ppTotal : Nat → Nat
 voidCohort : Nat → Nat → Nat
 edgeNow : Nat → Nat
 timeoutNow : Nat → Nat
 pendingEdge : Nat → Option (Nat × Nat)
 governor : Nat → Nat
 pendingGovernor : Nat → Nat
 currentGuardian : Nat → Nat
 currentSentinel : Nat → Nat
 riskBps : Nat → Nat
 minimumStake : Nat → Nat
 hubRegistered : Nat → Bool
 bankActive : Nat → Bool
 hubAllowed : Nat → Nat → Bool
 gameOff : Nat → FromBet.Game → Bool

def State.otherLiabilities (s : State) (b : Nat) := (s.rewards b).pf+(s.rewards b).xp

def initial (cfg : Config) (cash : CashEntry.Cash) : State :=
 ⟨⟨PoolHistory.start (fun _ _=>0),cash⟩,fun _ _=>0,fun _=>none,fun _=>false,fun _=>{},fun _=>0,fun _ _=>0,cfg.edge,cfg.timeout,fun _=>none,cfg.governance,fun _=>0,cfg.guardian,cfg.sentinel,fun _=>6000,cfg.minimum,cfg.registeredHub,cfg.activePool,cfg.routes.allowed,fun _ _=>false⟩
structure IO where
 busy : Bool
 bankRead : Bool
 bankBalance : Bool
 countRead : Bool
 vaultBalance : Bool
def reads (s : State) (b : Nat) (o : IO) : CashEntry.Queries :=
 ⟨o.busy,o.bankRead,o.bankBalance,o.countRead,o.vaultBalance,holdsTotal s.c b false,holdsTotal s.c b true,
 s.otherLiabilities b+s.ppTotal b⟩

def placePool (s : C) (a : A) (l : Link) (stake : Nat) : C :=
 ⟨⟨born s.books.funds l stake,setWallet s.books.wallets l.bank
   (hold (s.books.wallets l.bank) s.books.funds.publicBook.b.nextId stake (stake+l.lock))⟩,
   CashEntry.transfer s.token (a.tokenOf l.bank) l.payer l.bank stake⟩

def wordPool (s : C) (id : Nat) (seed : Option Nat) : C :=
 {s with books:={s.books with funds:=other s.books.funds id seed}}

def endPool (s : C) (i : Nat) (kind : Terminal) (net refund fees awards : Nat) (sent : Bool)
 (stake : Nat) (cash : CashEntry.Cash) : C :=
 let b:=(s.books.funds.publicBook.rows i).bound.bank
 let cost:=if kind=.settled then net+refund+fees+awards else stake
 ⟨⟨record s.books.funds i kind net refund sent,setWallet s.books.wallets b (finish (s.books.wallets b) i cost)⟩,cash⟩

def placeReady (s : C) (l : Link) :=
 let w:=s.books.wallets l.bank
 let id:=s.books.funds.publicBook.b.nextId
 0<root (view w.book.nodes) ∧ w.book.book id=.unused ∧ w.book.meta.locked+l.lock≤root (view w.book.nodes)

theorem atPlace (s : C) (a : A) (l : Link) (stake : Nat) (nonzero : l.request≠0)
 (fresh : s.books.funds.publicBook.b.byRequest l.consumer l.request=none) (allow : placeReady s l) :
 CommonHistory.Step s (placePool s a l stake) := by
 refine ⟨.step (.place _ _ _ fresh nonzero),?_⟩;intro b _
 by_cases same:b=l.bank
 · subst b;simp only [placePool,setWallet,if_true]
   refine ⟨_,.act (.lock _ _ _ allow.1) ?_ ?_⟩
   · exact ⟨allow.2.1,Nat.le_add_right _ _,by simpa [Nat.add_sub_cancel_left] using allow.2.2⟩
   · simpa [postSolvent,next,update,PositionTree.execute,commands,applyPhysical,nextMeta,physical,Nat.add_sub_cancel_left] using allow.2.2
 · simp only [placePool,setWallet,if_neg same];exact ⟨[],.ret _⟩

theorem atWord (s : C) (id : Nat) (w : Option Nat) : CommonHistory.Step s (wordPool s id w) :=
 ⟨.step (.receive _ _ _),fun _ _=>⟨[],.ret _⟩⟩

def endReady (s : C) (i cost : Nat) :=
 let b:=(s.books.funds.publicBook.rows i).bound.bank
 let w:=s.books.wallets b
 let input:=Input.finish i cost (w.epoch+1)
 epochAfter w input≤max64 ∧ postSolvent w.book input

theorem atEnd (s : C) (i : Nat) (t : Terminal) (net refund fees awards : Nat) (sent : Bool)
 (cash : CashEntry.Cash) (base : PoolHistory.History (PoolHistory.start (fun _ _=>0)) s.books)
 (tracked : i∈s.books.funds.publicBook.ids) (moves : Dispatch.close (s.books.funds.publicBook.rows i) t≠s.books.funds.publicBook.rows i)
 (cap : (if t=.settled then net+refund+fees+awards else s.books.funds.stakes i)≤
 s.books.funds.stakes i+(s.books.funds.publicBook.rows i).bound.lock)
 (allow : endReady s i (if t=.settled then net+refund+fees+awards else s.books.funds.stakes i)) :
 CommonHistory.Step s (endPool s i t net refund fees awards sent (s.books.funds.stakes i) cash) := by
 obtain ⟨h,held,sameStake,sameLock⟩:=HoldIdentity.sourceLock _ base i t tracked moves
 have capacity:=PublicState.totalHolds _ (HoldIdentity.fromEmpty _ base).2.1 i tracked false (s.books.funds.publicBook.rows i).bound.bank
 have live:=(PublicState.shape _ _ moves).2.1
 simp [PublicState.weight,PublicState.atBank,locked,live] at capacity
 rw [←(HoldIdentity.fromEmpty _ base).2.1.locks,←(linkedLocks _ base)] at capacity
 constructor
 · have op:=PoolHistory.Effect.finish s.books i t net refund fees awards sent h held sameLock tracked moves
   rw [sameStake] at op;exact .step op
 · intro b _;by_cases same:b=(s.books.funds.publicBook.rows i).bound.bank
   · subst b;simp only [endPool,setWallet,if_true]
     exact ⟨_,.act (.settle _ _ allow.1) ⟨h,held,sameLock ▸ capacity,by rw [sameLock,sameStake];exact cap⟩ allow.2⟩
   · simp only [endPool,setWallet,if_neg same];exact ⟨[],.ret _⟩
end Network
