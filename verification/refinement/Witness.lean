import Frames
namespace Witness
open PublicExecution Machine Network
def cfg : Config :=
 ⟨⟨fun _=>1,fun b=>b+100⟩,⟨id,fun _ _=>true,fun h=>h+1,fun b=>b+11,fun _=>999⟩,
  fun _=>1000,fun _=>1000,fun _=>1000,fun _ _ _ _ _ _=>0,fun _=>24,fun _=>100,fun _=>3600,fun _=>true,fun _=>1,fun _=>1000,fun _=>1001,fun _=>1002,99,fun _=>true,fun _=>true,fun _ _=>25⟩
def cash (asset p : Nat) := if asset=1 ∧ (p=200 ∨ p=201) then 1000 else 0
def healthy : Network.IO := ⟨false,true,true,true,true⟩
def a := genesis cfg cash
def donated := (thirdParty a 1 200 110 73).getD a
def funded := (mint donated 10 201 300 27 1 healthy true (some 100)).getD donated
def paid := (withdraw funded 10 (2^40) 300 (10^12) 86401 healthy (some (73,27))).getD funded
set_option maxRecDepth 8000
set_option maxHeartbeats 6000000
def surplus := paid.n.c.token 1 300=27 && paid.n.c.token 1 110=73
end Witness


namespace Witness
open Machine PublicExecution Network
def enough := (mint a 10 201 300 100 1 healthy true (some 100)).getD a
def opening : Opening := ⟨20,10,200,4,91,.dice,50,8,1,0,0,true,0,32⟩
def placed := (place enough opening).getD enough
def blocked : Returns := ⟨true,true,true,true,true,true,false,⟨0,0,0,0,true⟩,0,[],5⟩
def delayed : Delivery := ⟨1000000,1000000,true,true,blocked⟩
def pending := callback placed 21 91 999 [77] delayed
def resumed := ((Machine.retry pending 21 91 {delayed with terminal:={blocked with ack:=true}}).getD pending)
def testGate :=
 placed.n.c.books.funds.publicBook.ids.length=1 && pending.n.c.books.funds.publicBook.unbooked 10=1 &&
 (mint pending 10 201 300 1 5 healthy true (some 101)).isNone &&
 (mint pending 11 201 300 1 5 healthy true (some 1)).isSome &&
 (withdraw pending 10 (2^40) 300 (10^12) 86402 healthy (some (0,100))).isNone &&
 resumed.n.c.books.funds.publicBook.unbooked 10=0 &&
 (mint resumed 10 201 300 1 5 healthy true (some 109)).isSome &&
 ((callback placed 21 91 998 [77] delayed).n.c.books.funds.publicBook.unbooked 10=0)

def badcfg := {cfg with rule:=fun _ _ _ _ _ _=>102}
def tooLarge :=
 let st:=genesis badcfg cash
 let live:=(mint st 10 201 300 100 1 healthy true (some 100)).getD st
 let opened:=(place live opening).getD live
 let kept:=callback opened 21 91 999 [77] {delayed with terminal:={blocked with ack:=true}}
 (kept.n.c.books.funds.paid 1).isEmpty && kept.tab.slots.random 21 91=some 77 && kept.n.c.books.funds.publicBook.unbooked 10=1

def voided :=
 (voidCall pending 20 1 604805 11000000 blocked {blocked with ack:=true}).getD pending
def debt := Claims.owed ⟨voided.n.c,voided.n.discharged⟩ 10 200
def claimAmount :=
 let bank:=voided.n.c.token 1 10
 let wallet:=voided.n.c.token 1 200
 let refusal:Claims.Balance:=⟨bank,wallet,bank,wallet,false⟩
 let ok:Claims.Balance:=⟨bank,wallet,bank-8,wallet+8,true⟩
 let rejected:=PublicExecution.claim voided 10 200 301 refusal
 let done_:=PublicExecution.claim voided 10 200 301 ok
 let after_:=done_.getD voided
 let repeated:=(PublicExecution.claim after_ 10 200 444 refusal).getD after_
 debt=8 && rejected.isNone && done_.isSome && repeated.n.c.token 1 200=wallet+8 &&
 Claims.owed ⟨repeated.n.c,repeated.n.discharged⟩ 10 200=0 && (repeated.n.c.books.funds.paid 1).length=1

def cutoffRun :=
 let c:={cfg with maxPayout:=fun _=>9}
 let s:=genesis c cash
 let deposit1:=(mint s 10 201 301 20 1 healthy true (some 20)).getD s
 let open1:=(place deposit1 opening).getD deposit1
 let second:=(mint open1 10 201 302 10 5 healthy true (some 30)).getD open1
 let id:=2^40
 let half:=(withdraw second 10 id 301 (5*10^11) 86402 healthy (some (20,10))).getD second
 let finished:=callback half 21 91 999 [1] {delayed with terminal:={blocked with ack:=true}}
 let sold:=(move finished 10 id 301 301 302 true).getD finished
 let first:=(withdraw sold 10 id 302 (10^12) 172803 healthy (some (10,18))).getD sold
 let burned:=(withdraw first 10 (id+1) 302 (10^12) 172803 healthy (some (0,28))).getD first
 let newly:=(mint burned 10 201 301 20 172804 healthy true (some 20)).getD burned
 let nextBet:=(place newly {opening with now:=172805,req:=92}).getD newly
 let last:=callback nextBet 21 92 999 [2] {delayed with terminal:={blocked with ack:=true}}
 let w:=last.n.c.books.wallets 10
 (first.n.c.token 1 302=18 && burned.n.c.token 1 302=28 && w.book.meta.owners id=none &&
  w.book.meta.owners (id+1)=none && w.book.meta.owners (id+2)=some 301 && VaultEntry.displayed w (id+2)=28)

def nestedRevert :=
 let world:=(run pending (.caught (.frame false (.entry (.retry 21 91 {delayed with terminal:={blocked with ack:=true}}))))).getD pending
 (world.n.c.books.funds.paid 1).isEmpty && world.tab.slots.random 21 91=some 77 &&
 world.n.c.books.funds.publicBook.unbooked 10=1 && world.n.c.token 1 110=pending.n.c.token 1 110

def rolesAndReads :=
 let m:=Method.pause 10 1002 true
 let st:=(one enough m).getD enough
 let out:=(one st (.pause 10 1000 false)).getD st
 (one st (.pause 10 1002 false)).isNone &&
 (mint st 10 201 300 1 5 healthy true (some 101)).isNone &&
 (withdraw st 10 (2^40) 300 (10^12) 86403 healthy (some (0,100))).isSome &&
 (mint out 10 201 300 1 5 healthy true (some 101)).isSome &&
 (mint out 10 201 300 1 5 {healthy with busy:=true} true (some 101)).isNone &&
 (withdraw out 10 (2^40) 300 (10^12) 86403 {healthy with countRead:=false} (some (0,100))).isNone

def nativeRefund :=
 let s:Frames.State cfg:=⟨enough,fun _ _=>0,fun _ _=>false⟩
 let hook:=Frames.Calls.call (.openBet opening)
 let opened:=(Frames.run s [] (.placeWithChange opening 11 7 7 100000 hook)).getD s
 let failed:=Frames.run opened [] (.claimChange 21 200 (.frame false hook))
 let good:=Frames.run opened [] (.claimChange 21 200 (.caught hook))
 let paid_:=(good.getD opened)
 opened.credits 21 200=4 && opened.protocol.n.c.books.funds.publicBook.ids.length=1 &&
 failed.isNone && good.isSome && paid_.credits 21 200=0

def window :=
 let before:=voidCall pending 20 1 86404 11000000 blocked {blocked with ack:=true}
 let opened:=(one pending (.openVoidWindow 20 10 1002 10)).getD pending
 let done_:=voidCall opened 20 1 86404 11000000 blocked {blocked with ack:=true}
 let rolled:=(run pending (.caught (.frame false (.entry (.openVoidWindow 20 10 1002 10))))).getD pending
 before.isNone && done_.isSome && (one pending (.openVoidWindow 20 10 2222 10)).isNone &&
 (one placed (.openVoidWindow 20 10 1000 10)).isNone &&
 rolled.n.voidCohort 20 10=0 && opened.n.voidCohort 21 10=0 && opened.n.voidCohort 20 11=0

def interposedRefund :=
 let s:Frames.State cfg:=⟨enough,fun _ _=>0,fun _ _=>false⟩
 let inside:=Frames.Calls.bind (.seeBet 20 1 (some ⟨.held,0,0,[]⟩)) (.seeRequest 21 91 .awaiting)
 let tx:=Frames.Calls.bind (.placeWithChange opening 11 7 7 100000 inside) (.seeBet 20 1 (some ⟨.stable .pending,91,4,[]⟩))
 let after_:=(Frames.run s [] tx).getD s
 let wrong:=Frames.Calls.seeBet 20 1 (some ⟨.stable .pending,91,4,[]⟩)
 let refused:=(Frames.run s [] (.placeWithChange opening 11 7 7 100000 wrong)).getD s
 after_.credits 21 200=0 && after_.protocol.n.c.books.funds.publicBook.ids.length=1 && refused.credits 21 200=4

def settings :=
 let q:=(one placed (.queueEdge 20 1000 200 5)).getD placed
 let t:=(one q (.setTimeout 20 1000 7200)).getD q
 let active:=(one t (.activateEdge 20 604805)).getD t
 let old:=active.n.snapshots 1
 let latest:=Machine.bet cfg active.n {opening with now:=604805}
 let second:=place t {opening with req:=92,units:=12}
 let dual:=second.any (fun u=>(u.n.snapshots 1).any (fun fst=>(u.n.snapshots 2).any (fun snd=>
    fst.requested=snd.requested && fst.deadline=3604 && snd.deadline=7204)))
 (one t (.activateEdge 20 604804)).isNone && old.isSome && old.any (fun snap=>snap.edge=100 && snap.deadline=3604) &&
 dual && latest.edge=200 && latest.deadline=612005 && (one q (.cancelEdge 20 1001)).isSome

def feeAndXP :=
 let cc:={cfg with maxPayout:=fun _=>40000000}
 let st:=genesis cc (fun asset p=>if asset=1 && (p=200 || p=201) then 200000000 else 0)
 let v:=(mint st 10 201 300 100000000 1 healthy true (some 100000000)).getD st
 let live:=(place v {opening with game:=.coin,units:=20000000}).getD v
 let pay:={blocked with ack:=true,fees:=100000}
 let f:=callback live 21 91 999 [1] {delayed with terminal:=pay}
 let tx:=fun caller who d (obs : Claims.Balance)=>payout f 10 caller who d .protocol obs
 let good:=tx 1000 303 100000 ⟨100000,0,0,100000,true⟩
 let self:=tx 1000 10 100000 ⟨100000,100000,100000,100000,true⟩
 let closed:=(good.getD (0,f)).2
 let afterSelf:=(self.getD (0,f)).2
 let withdrawn:=withdraw closed 10 (2^40) 300 (10^12) 86402 healthy (some (0,119900000))
 let awards:List Rewards.Award:=[⟨303,200,30000,20000,50000⟩]
 let xp:=callback live 21 91 999 [1] {delayed with terminal:={pay with fees:=0,awards:=awards}}
 let unlocked:=(one xp (.unlockXP 10 303 200)).getD xp
 let synced:=(one unlocked (.syncXP 10 303 2592005)).getD unlocked
 let paidXP:=payout synced 10 303 304 100000 .referral ⟨100000,0,0,100000,true⟩
 f.n.c.token 1 10=100000 && (f.n.rewards 10).pf=100000 &&
 (tx 201 303 100000 ⟨100000,0,0,100000,true⟩).isNone &&
 (tx 1000 303 100000 ⟨100000,0,100000,0,false⟩).isNone &&
 good.isSome && closed.n.c.token 1 10=0 && (closed.n.rewards 10).pf=0 && withdrawn.isSome &&
 self.isSome && afterSelf.n.c.token 1 10=100000 && (afterSelf.n.rewards 10).pf=0 &&
 (synced.n.rewards 10).xp=100000 && paidXP.isSome && ((paidXP.getD (0,synced)).2.n.rewards 10).xp=0

-- Same economics as the fixed-source Coin Toss interval (2% edge, winning 10 USDC bet).
def productionFee :=
 let cc:={cfg with maxPayout:=fun _=>20000000,rule:=fun _ _ _ _ _ units=>units*2,edge:=fun _=>200}
 let st:=genesis cc (fun asset p=>if asset=1 && p=201 then 500000000000 else if asset=1 && p=200 then 100000000 else 0)
 let v:=(mint st 10 201 300 500000000000 1 healthy true (some 500000000000)).getD st
 let live:=(place v {opening with game:=.coin,units:=10000000}).getD v
 let r:={blocked with ack:=true,fees:=100000,receiver:=⟨19700000,90000000,100000,109600000,true⟩}
 let f:=callback live 21 91 999 [1] {delayed with terminal:=r}
 let newGov:=(one f (.transferGov 10 1000 400)).getD f
 let accepted:=(one newGov (.acceptGov 10 400)).getD newGov
 let obs:Claims.Balance:=⟨100000,0,0,100000,true⟩
 let claimed:=payout accepted 10 400 400 100000 .protocol obs
 let u:=(claimed.getD (0,accepted)).2
 let end_:=withdraw u 10 (2^40) 300 (10^12) 86402 healthy (some (0,499990300000))
 f.n.c.token 1 10=100000 && (f.n.rewards 10).pf=100000 &&
 (payout newGov 10 400 400 100000 .protocol obs).isNone && (payout accepted 10 1000 400 100000 .protocol obs).isNone &&
 claimed.isSome && u.n.c.token 1 10=0 && (u.n.rewards 10).pf=0 &&
 end_.any (fun x=>x.n.c.token 1 300=499990300000 && (x.n.c.books.wallets 10).book.meta.owners (2^40)=none)

def rotatedRoles :=
 let g:=(one pending (.setGuardian 10 1000 402)).getD pending
 let s:=(one g (.setSentinel 20 1000 0)).getD g
 (one s (.openVoidWindow 20 10 1002 15)).isNone && (one s (.openVoidWindow 20 10 0 15)).isNone &&
 (one s (.openVoidWindow 20 10 402 15)).isSome && (one s (.pause 10 1002 true)).isNone &&
 (one s (.pause 10 402 true)).isSome && (one s (.pause 10 402 false)).isNone

def admissionAfterGovernance :=
 let paused:=(one enough (.poolActive 10 1001 false)).getD enough
 let restored:=(one paused (.poolActive 10 1000 true)).getD paused
 let stopped:=(one placed (.disableGame 20 1001 .dice)).getD placed
 let live:=callback stopped 21 91 999 [8] {delayed with terminal:={blocked with ack:=true}}
 let delisted:=(one restored (.hubRegistered 20 1001 false)).getD restored
 (place paused opening).isNone && (one paused (.poolActive 10 1001 true)).isNone &&
 (place restored opening).isSome && (place delisted opening).isNone &&
 (place stopped {opening with req:=92,units:=12}).isNone && (live.n.c.books.funds.paid 1).length=1

def admitAfterHandover :=
 let ongoing:=(one enough (.transferGov 20 1000 402)).getD enough
 let betDuring:=place ongoing opening
 let held:=betDuring.getD ongoing
 let retired:=(one held (.hubRegistered 20 1000 false)).getD held
 let terminal:=callback retired 21 91 999 [17] {delayed with terminal:={blocked with ack:=true}}
 let dropped:=(one enough (.hubRegistered 20 1000 false)).getD enough
 let changing:=(one dropped (.transferGov 20 1000 402)).getD dropped
 let accepted:=(one changing (.acceptGov 20 402)).getD changing
 let proposing:=(one accepted (.transferGov 99 1000 402)).getD accepted
 let shared:=(one proposing (.acceptGov 99 402)).getD proposing
 let restored:=(one shared (.hubRegistered 20 402 true)).getD shared
 betDuring.isSome && (terminal.n.c.books.funds.paid 1).length=1 &&
 (one dropped (.hubRegistered 20 1000 true)).isSome && (one changing (.hubRegistered 20 1000 true)).isNone &&
 (one changing (.hubRegistered 20 1001 false)).isSome && (place changing opening).isNone &&
 (one accepted (.hubRegistered 20 1000 true)).isNone && (one shared (.hubRegistered 20 1000 true)).isNone &&
 (place restored opening).isSome

def playerPrice :=
 let proposal:=(one enough (.queueEdge 20 1000 300 5)).getD enough
 let now_:=(one proposal (.activateEdge 20 604805)).getD proposal
 let quoted:=fun limit=>place now_ {opening with game:=.coin,now:=604805,priceLimit:=limit}
 (quoted 299).isNone &&
 (quoted 300).any (fun u=>(u.n.snapshots 1).any (fun x=>x.maxEdge=300 && x.edge=300)) &&
 (quoted 0).any (fun u=>(u.n.snapshots 1).any (fun x=>x.maxEdge=300)) &&
 (quoted 501).any (fun u=>(u.n.snapshots 1).any (fun x=>x.maxEdge=500)) &&
 (place now_ {opening with paramsLength:=65}).isNone

def runChecks : IO Unit := do
 for (label,ok) in [("donation-73-title-27",surplus),("same-bank-unbooked-and-recovery",testGate),
                      ("reject-102-against-24",tooLarge),("claim-to-player-once",claimAmount),
                      ("old-cutoff-burn-reissue",cutoffRun),("outer-rollback-restores-all",nestedRevert),
                      ("pause-direction-busy-read",rolesAndReads),("native-refund-held-locks",nativeRefund),("refund-hook-sees-held",interposedRefund),("authorized-bank-void-window",window),("governance-bet-snapshots",settings),("fee-xp-liquidation-and-owner-exit",feeAndXP),("mainnet-code-coin-fee-trace",productionFee),("current-role-authorization",rotatedRoles),("runtime-registry-old-bet",admissionAfterGovernance),("registry-rechecks-pending-governor",admitAfterHandover),("player-edge-limit",playerPrice)] do
   unless ok do throw (IO.userError label)
   IO.println s!"PASS {label}"
end Witness
def main : IO Unit := Witness.runChecks
