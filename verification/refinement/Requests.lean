import Bindings
namespace Requests
open Calls Bindings Dispatch

structure Book where
 nextId : Nat
 byPosition : Nat → Option Link
 byRequest : Nat → Nat → Option Nat

def zero : Book := ⟨1,fun _=>none,fun _ _=>none⟩
def insert (s : Book) (l : Link) : Book :=
 if s.byRequest l.consumer l.request=none && l.request≠0 then
   ⟨s.nextId+1,put s.byPosition s.nextId (some l),put2 s.byRequest l.consumer l.request (some s.nextId)⟩
 else s

def Inverse (s : Book) := (∀ i l, s.byPosition i=some l → i<s.nextId ∧ s.byRequest l.consumer l.request=some i) ∧
 (∀ consumer req i, s.byRequest consumer req=some i → ∃ l, s.byPosition i=some l ∧ l.consumer=consumer ∧ l.request=req)

theorem insertPreserves (s : Book) (l : Link) (inv : Inverse s) : Inverse (insert s l) := by
 unfold insert; split
 · rename_i ok; simp only [Bool.and_eq_true,decide_eq_true_eq] at ok
   constructor
   · intro i k entry; change put s.byPosition s.nextId (some l) i=some k at entry
     by_cases same : i=s.nextId
     · subst i; simp [put] at entry; subst k; simp [put,put2]
     · have old:=inv.1 i k (by simpa [put,same] using entry)
       refine ⟨by change i<s.nextId+1; omega,?_⟩
       by_cases c : k.consumer=l.consumer
       · have r : k.request≠l.request := by intro eqn; have hit:=old.2; rw [c,eqn,ok.1] at hit; contradiction
         simpa [put,put2,c,r] using (c ▸ old.2)
       · simpa [put,put2,c] using old.2
   · intro c q i entry
     change put2 s.byRequest l.consumer l.request (some s.nextId) c q=some i at entry
     by_cases cc : c=l.consumer <;> by_cases rr : q=l.request
     · subst c; subst q; simp [put,put2] at entry; subst i; exact ⟨l,by simp [put],rfl,rfl⟩
     all_goals have old : s.byRequest c q=some i := by simpa [put,put2,cc,rr] using entry
     all_goals obtain ⟨k,hk,hc,hr⟩:=inv.2 c q i old
     all_goals have past:= (inv.1 i k hk).1
     all_goals exact ⟨k,by simp [put,Nat.ne_of_lt past,hk],hc,hr⟩
 · exact inv

inductive Openings : Book → Prop where
 | start : Openings zero
 | opened {s} : Openings s → (l : Link) → Openings (insert s l)
 | rolledBack {s trial} : Openings s → Openings trial → Openings s

theorem fromDeployment {s} (runs : Openings s) : Inverse s := by
 induction runs with
 | start => simp [Inverse,zero]
 | opened _ l ih => exact insertPreserves _ _ ih
 | rolledBack _ _ ih _ => exact ih

theorem uniqueUsed {s} (runs : Openings s) {i j l k} (pi : s.byPosition i=some l)
 (pj : s.byPosition j=some k) (distinct : j≠i) :
 k.consumer≠l.consumer ∨ k.request≠l.request := by
 have inv:=fromDeployment runs
 have a:=(inv.1 i l pi).2; have b:=(inv.1 j k pj).2
 by_cases c : k.consumer=l.consumer
 · right; intro r; rw [c,r,a] at b; cases b; exact distinct rfl
 · exact Or.inl c

def uses (s : Book) (keyOf : Nat → Link) : Invocation → Prop
 | .entry i _ => s.byPosition i=some (keyOf i)
 | .thenDo a b => uses s keyOf a ∧ uses s keyOf b
 | .frame _ c => uses s keyOf c

theorem observed {s} (history : Openings s) (keyOf : Nat → Link) (c : Invocation)
 (domain : uses s keyOf c) (j : Nat) (tracked : s.byPosition j=some (keyOf j)) (store : Storage) :
 project keyOf (storageRun keyOf store c) j=invoke (project keyOf store) (boundRun keyOf c) j := by
 induction c generalizing store j with
 | entry i a =>
   by_cases same : j=i
   · subst j; simp only [storageRun,project,change,boundRun,invoke,ite_true]
     exact readOwn _ _ _ _ (boundAt _ _ _ rfl)
   · simp only [storageRun,project,boundRun,invoke,if_neg same,change]
     exact readOther _ _ _ _ _ _ same (uniqueUsed history domain tracked same)
 | thenDo a b ih jh =>
   simp only [storageRun,boundRun,invoke]
   rw [jh domain.2 j tracked]
   have frame (x y : World) (act : Invocation) (eq_ : x j=y j) : invoke x act j=invoke y act j := by
     induction act generalizing x y with
     | entry id act => by_cases z : j=id <;> simp_all [invoke]
     | thenDo u v hu hv => exact hv _ _ (hu _ _ eq_)
     | frame ok act h => cases ok <;> simp only [invoke, ↓reduceIte, Bool.false_eq_true, Bool.true_eq] <;> first | exact eq_ | exact h x y eq_
   exact frame _ _ _ (ih domain.1 j tracked store)
 | frame yes a ih => cases yes <;> simp_all [storageRun,boundRun,invoke,uses]

end Requests
#print axioms Requests.fromDeployment
#print axioms Requests.uniqueUsed
#print axioms Requests.observed
