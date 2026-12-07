import Std

namespace Funds

structure Hold where
  stake : Nat
  lock : Nat

def stakes : List Hold → Int
  | [] => 0
  | h :: t => (h.stake : Int) + stakes t

def locks : List Hold → Int
  | [] => 0
  | h :: t => (h.lock : Int) + locks t

theorem sumsAppend (a b : List Hold) :
    stakes (a++b) = stakes a + stakes b ∧ locks (a++b) = locks a + locks b := by
  induction a with
  | nil => simp [stakes,locks]
  | cons h t ih => simp [stakes,locks,ih.1,ih.2,Int.add_assoc]

theorem sumsNonnegative (hs : List Hold) : 0 ≤ stakes hs ∧ 0 ≤ locks hs := by
  induction hs with
  | nil => simp [stakes,locks]
  | cons h t ih => simp only [stakes,locks]; constructor <;> omega

structure Book where
  holds : List Hold
  bank : Int
  vault : Int
  root : Int
  pending : Int
  reserved : Int
  locked : Int
  pf : Int
  xp : Int
  pp : Int

def bankSurplus (s : Book) := s.bank - s.pending - s.pf - s.xp - s.pp
def vaultSurplus (s : Book) := s.vault - s.root

def good (s : Book) : Prop :=
  s.pending = stakes s.holds ∧ s.locked = locks s.holds ∧ s.reserved = s.pending+s.locked ∧
  s.locked ≤ s.root ∧ s.root+s.pending ≤ 2^108-1 ∧ 0 ≤ s.pf ∧ 0 ≤ s.xp ∧ 0 ≤ s.pp ∧
  0 ≤ bankSurplus s ∧ 0 ≤ vaultSurplus s

def closeBook (s : Book) (remaining : List Hold) (h : Hold) (paid debt fee award : Nat) : Book :=
    let delta : Int := h.stake - ((paid:Int)+debt+fee+award)
    let protocol := if s.root = 0 ∧ delta > 0 then delta else 0
    {s with
      holds := remaining, bank := s.bank-delta+protocol-paid,
      vault := s.vault+delta-protocol, root := s.root+delta-protocol,
      pending := s.pending-h.stake, reserved := s.reserved-h.stake-h.lock,
      locked := s.locked-h.lock, pf := s.pf+fee+protocol, xp := s.xp+award, pp := s.pp+debt}

-- Each rule describes a committed transition in USDC minimum units. Admission,
-- tranche ownership and caller checks are separate implementation obligations.
inductive Step : Book → Book → Prop where
  | deposit (s : Book) (n : Nat) (capacity : s.root+s.pending+n ≤ 2^108-1) :
    Step s {s with vault := s.vault+n, root := s.root+n}
  | withdraw (s : Book) (n : Nat) (liquid : (n : Int) ≤ s.root-s.locked) :
    Step s {s with vault := s.vault-n, root := s.root-n}
  | donate (s : Book) (b v : Nat) :
    Step s {s with bank := s.bank+b, vault := s.vault+v}
  | hold (s : Book) (h : Hold) (capacity : s.root+s.pending+h.stake ≤ 2^108-1)
      (liquid : s.locked+h.lock ≤ s.root) :
    Step s {s with
      holds := h::s.holds, bank := s.bank+h.stake, pending := s.pending+h.stake,
      reserved := s.reserved+h.stake+h.lock, locked := s.locked+h.lock}
  | finish (s : Book) (before after : List Hold) (h : Hold) (atId : s.holds = before++h::after)
      (paid debt fee award : Nat)
      (costLimit : (paid:Int)+debt+fee+award ≤ (h.stake:Int)+h.lock) :
    Step s (closeBook s (before++after) h paid debt fee award)
  | payout (s : Book) (fee award debt : Nat) (hf : (fee:Int) ≤ s.pf)
      (hx : (award:Int) ≤ s.xp) (hp : (debt:Int) ≤ s.pp) :
    Step s {s with bank := s.bank-fee-award-debt, pf := s.pf-fee, xp := s.xp-award, pp := s.pp-debt}
  | unchanged (s : Book) : Step s s

theorem preserves {s t : Book} (pre : good s) (op : Step s t) : good t := by
  cases op with
  | finish before after h atId paid debt fee award limit =>
    have orig := sumsAppend before (h::after)
    have kept := sumsAppend before after
    simp only [stakes,locks] at orig
    simp only [good,closeBook,bankSurplus,vaultSurplus] at pre ⊢
    rw [atId] at pre
    split <;> omega
  | hold h hc hl =>
    simp only [good,bankSurplus,vaultSurplus,stakes,locks] at pre ⊢
    omega
  | unchanged => exact pre
  | _ => simp only [good,bankSurplus,vaultSurplus] at pre ⊢; omega

def empty : Book := ⟨[],0,0,0,0,0,0,0,0,0⟩

inductive Reachable : Book → Prop where
  | init : Reachable empty
  | next : Reachable s → Step s t → Reachable t

theorem history {s : Book} (h : Reachable s) : good s := by
  induction h with
  | init => simp [good,empty,stakes,locks,bankSurplus,vaultSurplus]
  | next _ step ih => exact preserves ih step

theorem donationCannotIncreaseRisk (s : Book) (b v : Nat) :
    let t := {s with bank := s.bank+b, vault := s.vault+v}
    t.root+t.pending = s.root+s.pending ∧ t.reserved = s.reserved ∧
    bankSurplus t = bankSurplus s+b ∧ vaultSurplus t = vaultSurplus s+v := by
  dsimp [bankSurplus,vaultSurplus]; omega

-- A cap on all three referral rates and downward rounding keep their sum within
-- the operator's half. Missing levels can be represented by a zero effective rate.
theorem referralBudget (e a b c : Nat) (rates : a+b+c ≤ 3500) :
    e*a/10000 + e*b/10000 + e*c/10000 ≤ e*5000/10000 := by
  apply (Nat.le_div_iff_mul_le (by decide : 0 < 10000)).2
  have ha := Nat.div_mul_le_self (e*a) 10000
  have hb := Nat.div_mul_le_self (e*b) 10000
  have hc := Nat.div_mul_le_self (e*c) 10000
  have h := Nat.mul_le_mul_left e (show a+b+c ≤ 5000 by omega)
  simp only [Nat.mul_add] at h
  simp only [Nat.add_mul]; omega

theorem feeConservation (e a b c : Nat) (rates : a+b+c ≤ 3500) :
    let op := e*5000/10000
    let rewards := e*a/10000 + e*b/10000 + e*c/10000
    (e-op) + (op-rewards) + rewards = e := by
  have h := referralBudget e a b c rates
  have h' : e*5000/10000 ≤ e := Nat.div_le_of_le_mul (by
    simpa [Nat.mul_comm] using Nat.mul_le_mul_right e (show 5000 ≤ 10000 by decide))
  dsimp; omega

end Funds
#print axioms Funds.history
#print axioms Funds.donationCannotIncreaseRisk
#print axioms Funds.referralBudget
#print axioms Funds.feeConservation
