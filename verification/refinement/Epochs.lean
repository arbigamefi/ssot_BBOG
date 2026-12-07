import Withdrawal
namespace Epochs
open HeapTree Stamped Withdrawal
-- Positive update ID is the vendor existence bit used by nodeWithdrawView. A
-- closed NFT can retain an initialized leaf; ERC721 determines whether it is owned.
def initialized (t : Nodes) (p : Path) := 0<(readSlot t p).epoch

theorem installedEpoch (s : Slot) (a e : Nat) (old : 0<s.epoch) (pos : 0<e) :
 0<(install s a e).epoch := by unfold install;split <;> assumption

theorem keepReplace (t : Nodes) (q : Path) (s : Slot) (kept : 0<(slot t).epoch → 0<s.epoch)
 (old : initialized t q) : initialized (replace t s) q := by
 cases t <;> cases q <;> first | exact kept old | cases ‹Bool› <;> exact old

theorem pushKeeps (t : Nodes) (p q : Path) (e : Nat) (pos : 0<e) (old : initialized t q) :
 initialized (prepare t p e) q := by
 induction p generalizing t q with
 | nil =>cases t <;> simpa [prepare] using old
 | cons b p ih =>
   cases t with
   | leaf =>simpa [prepare] using old
   | node v l r =>
     cases q with
     | nil => cases b <;> simpa [prepare,initialized,readSlot,slot] using old
     | cons c q =>
       cases b <;> cases c <;> simp only [prepare,Bool.false_eq_true,Bool.true_eq,↓reduceIte,initialized,readSlot] at old ⊢
       all_goals first | apply ih | skip
       all_goals apply keepReplace _ _ _ (fun h=>installedEpoch _ _ _ h pos) old

theorem keepsTouch (s : Slot) (d e : Nat) (loss : Bool) (old : 0<s.epoch) (pos : 0<e) :
 0<(touch s d loss e).epoch := by unfold touch;split <;> assumption

theorem pnlKeeps (t : Nodes) (p : RawPrefix.EndAt) (q : Path) (d e : Nat) (sub : Bool)
 (pos : 0<e) (old : initialized t q) : initialized (commitLazy t p d sub e) q := by
 induction p generalizing t q d with
 | whole => cases t <;> exact keepReplace _ _ _ (fun h=>keepsTouch _ _ _ _ h pos) old
 | left p ih =>
   cases t with
   | leaf =>exact keepReplace _ _ _ (fun h=>keepsTouch _ _ _ _ h pos) old
   | node v l r =>cases q with
     | nil =>exact keepsTouch _ _ _ _ old pos
     | cons c q =>cases c <;> first | exact ih _ _ _ old | exact old
 | right p ih =>
   cases t with
   | leaf =>exact keepReplace _ _ _ (fun h=>keepsTouch _ _ _ _ h pos) old
   | node v l r =>
     simp only [commitLazy];split <;> cases q with
     | nil =>exact keepsTouch _ _ _ _ old pos
     | cons c q => cases c <;> first | exact old | exact ih _ _ _ old | exact keepReplace _ _ _ (fun h=>keepsTouch _ _ _ _ h pos) old

theorem added (t : Nodes) (p : Path) (d e : Nat) (pos : 0<e) :
 initialized (Ledger.up t p d e false) p := by
 induction p generalizing t with
 | nil => cases t <;> exact pos
 | cons b p ih =>cases t with
   | leaf =>cases b <;> exact pos
   | node v l r =>cases b <;> exact ih _

theorem upKeeps (t : Nodes) (p q : Path) (d e : Nat) (sub : Bool) (old : initialized t q) (pos : 0<e) :
 initialized (Ledger.up t p d e sub) q := by
 have ch (s : Slot) (h : 0<s.epoch) : 0<(Ledger.delta s d e sub).epoch := by unfold Ledger.delta;split <;> assumption
 induction p generalizing t q with
 | nil => cases t <;> exact keepReplace _ _ _ (ch _) old
 | cons b p ih =>
   cases t with
   | leaf =>exact keepReplace _ _ _ (ch _) old
   | node v l r =>cases q with
     | nil =>cases b <;> exact ch _ old
     | cons c q =>cases b <;> cases c <;> first | exact ih _ _ old | exact old
end Epochs
#print axioms Epochs.added
#print axioms Epochs.pnlKeeps
#print axioms Epochs.pushKeeps
#print axioms Epochs.upKeeps
