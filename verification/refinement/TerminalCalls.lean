import TerminalProgram
namespace TerminalCalls
open Calls TerminalProgram
structure Frame where
 r : Row
 locked : Nat
 count : Nat

def store (t : Terminal) (s : Frame) : Effect → Frame
 | .hub => {s with r:={s.r with hub:=.done t}}
 | .pos => {s with r:={s.r with pos:=.done t}}
 | .hold => {s with r:={s.r with hold:=false,booked:=s.r.booked+1}}
 | .unlock => {s with locked:=s.locked-s.r.bound.lock}
 | .vrf => {s with r:={s.r with vrf:=.done t}}
 | .count => {s with count:=s.count-1}

def complete (t : Terminal) (s : Frame) (ok : Bool) :=
 if ok then (operations t).foldl (store t) s else s

theorem rollback (s : Frame) (t : Terminal) : complete t s false=s := rfl
theorem committed (r : Row) (t : Terminal) (L N : Nat) (h b p q : Nat)
 (valid : (transition r (.finish t h b p q)).booked>r.booked) :
 let s:=complete t ⟨r,L,N⟩ true
 s.r=transition r (.finish t h b p q) ∧ s.locked=L-r.bound.lock ∧
 s.count=(if t=.refunded then N else N-1) := by
 cases t <;> simp [transition,complete,operations,List.foldl,store] at valid ⊢ <;> split at valid <;> simp_all

end TerminalCalls
#print axioms TerminalCalls.committed
#print axioms TerminalCalls.rollback
