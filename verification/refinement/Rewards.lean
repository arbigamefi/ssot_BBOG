import Bindings
namespace Rewards
open Bindings
structure Award where
 payee : Nat
 source : Nat
 accrued : Nat
 locked : Nat
 holdback : Nat
 deriving Inhabited
def cost (a : Award) := a.accrued+a.locked+a.holdback
structure Account where
 accrued : Nat := 0
 locked : Nat → Nat := fun _=>0
 holdback : Nat := 0
 lastSync : Nat := 0
 vestEnd : Nat := 0
 deriving Inhabited
structure Book where
 pf : Nat := 0
 xp : Nat := 0
 who : Nat → Account := fun _=>{}
 turnover : Nat → Nat := fun _=>0
 threshold : Nat := 0
 duration : Nat := 2592000
 buffer : Nat := 6000
 deriving Inhabited

def releasable (a : Account) (now : Nat) :=
 if a.lastSync=0 || a.vestEnd=0 || now≤a.lastSync then 0 else
 if a.vestEnd≤now then a.holdback else a.holdback*(now-a.lastSync)/(a.vestEnd-a.lastSync)
def sync (a : Account) (now : Nat) : Account :=
 if a.holdback=0 then
   if a.lastSync=0 then {a with lastSync:=now,vestEnd:=now} else a
 else let d:=releasable a now
      {a with accrued:=a.accrued+d,holdback:=a.holdback-d,lastSync:=now,
              vestEnd:=if d>0 && now≥a.vestEnd then now else a.vestEnd}
def add (s : Book) (a : Award) (now : Nat) : Book :=
 let o:=s.who a.payee
 let v:={o with accrued:=o.accrued+a.accrued,locked:=put o.locked a.source (o.locked a.source+a.locked)}
 let w:=if a.holdback=0 then v else
        let p:=sync v now
        {p with holdback:=p.holdback+a.holdback,vestEnd:=if p.holdback=0 || p.vestEnd≤now then now+s.duration else p.vestEnd,lastSync:=now}
 {s with xp:=s.xp+cost a,who:=put s.who a.payee w}
def record (s : Book) (fee used actor now : Nat) (awards : List Award) : Book :=
 awards.foldl (fun b a=>add b a now) {s with pf:=s.pf+fee,turnover:=put s.turnover actor (s.turnover actor+used)}
def unlock (s : Book) (p from_ : Nat) : Nat × Book :=
 let a:=s.who p
 let d:=a.locked from_
 if p=0 || from_=0 || s.turnover from_<s.threshold || d=0 then (0,s) else
 (d,{s with who:=put s.who p {a with accrued:=a.accrued+d,locked:=put a.locked from_ 0}})
def syncFor (s : Book) (p now : Nat) : Nat × Book :=
 let a:=s.who p
 (releasable a now,{s with who:=put s.who p (sync a now)})
inductive Kind | protocol | referral deriving DecidableEq
def available (s : Book) (p : Nat) : Kind → Nat
 | .protocol=>s.pf
 | .referral=>(s.who p).accrued
def retire (s : Book) (p d : Nat) : Kind → Book
 | .protocol=>{s with pf:=s.pf-d}
 | .referral=>{s with xp:=s.xp-d,who:=put s.who p {(s.who p) with accrued:=(s.who p).accrued-d}}

theorem postFee (s : Book) (p d : Nat) (enough : d≤s.pf) :
 (retire s p d .protocol).pf+d=s.pf ∧ (retire s p d .protocol).xp=s.xp := by simp [retire,Nat.sub_add_cancel enough]
theorem postAward (s : Book) (p d : Nat) (enough : d≤s.xp) (title : d≤(s.who p).accrued) :
 (retire s p d .referral).xp+d=s.xp ∧ ((retire s p d .referral).who p).accrued+d=(s.who p).accrued := by
 simp [retire,put,Nat.sub_add_cancel enough,Nat.sub_add_cancel title]
end Rewards
#print axioms Rewards.postFee
#print axioms Rewards.postAward
