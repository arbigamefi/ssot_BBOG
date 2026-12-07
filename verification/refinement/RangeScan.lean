import HeapWrites
namespace RangeScan
open HeapTree Stamped RawPrefix Ledger
-- Starting at leaf target+1, the right endpoint of each proper level is odd.
-- The loop therefore reads the right sibling exactly when the target ends in 0.
def scan (bal : Nat → Nat) : Nat → Nat → Nat → Nat
 | 0,_,_=>0
 | n+1,l,r=>
   if l>r then 0 else (if l%2=1 then bal l else 0)+(if r%2=0 then bal r else 0)+
    scan bal n ((l+l%2)/2) ((r-(if r%2=0 then 1 else 0))/2)

def down (i : Nat) (p : List Bool) := p.foldl (fun x b=>2*x+b.toNat) i
def finish (i n : Nat) := (i+1)*2^n-1

def siblings (bal : Nat → Nat) (i : Nat) : List Bool → Nat
 | []=>0
 | b::p=>siblings bal (2*i+b.toNat) p + (if b then 0 else bal (2*i+1))

theorem bound (i : Nat) (p : List Bool) : down i p≤finish i p.length := by
 have h:=Indices.bound p
 simp only [down,Indices.heapAddress,finish,Nat.add_mul,Nat.one_mul];omega

theorem scanPast (bal : Nat → Nat) (n l r : Nat) (h : l>r) : scan bal n l r=0 := by
 cases n <;> simp [scan,h]

theorem appended (i : Nat) (p : List Bool) (b : Bool) :
 down i (p++[b])=2*down i p+b.toNat := by simp [down,List.foldl_append]

theorem siblingLast (bal : Nat → Nat) (i : Nat) (p : List Bool) (b : Bool) :
 siblings bal i (p++[b])=siblings bal i p+(if b then 0 else bal (2*down i p+1)) := by
 induction p generalizing i with
 | nil=>simp [siblings,down]
 | cons a p ih=>simp only [List.cons_append,siblings,ih,down,List.foldl_cons];omega

@[elab_as_elim] theorem snoc {P : List Bool → Prop} (p : List Bool) (nil : P []) (append_singleton : ∀ q b,P q → P (q++[b])) : P p := by
 have walk : ∀ q : List Bool,P q.reverse := by
   intro q;induction q with
   | nil=>exact nil
   | cons b q ih=>rw [List.reverse_cons];exact append_singleton _ b ih
 simpa using walk p.reverse
theorem all (bal : Nat → Nat) (i : Nat) (p : List Bool) :
 scan bal p.length (down i p+1) (finish i p.length)=siblings bal i p := by
 induction p using snoc with
 | nil=>rfl
 | append_singleton p b ih=>
   have hi:=bound i p
   have ends:finish i (p.length+1)=2*finish i p.length+1:=by
     simp only [finish,Nat.pow_succ];have pos:0<(i+1)*2^p.length:=Nat.mul_pos (by omega) (Nat.pow_pos (by decide : 0<2))
     rw [←Nat.mul_assoc];omega
   simp only [appended,siblingLast,List.length_append,List.length_singleton,ends,scan]
   cases b
   · simp only [Bool.toNat_false,Nat.add_zero,Bool.false_eq_true,↓reduceIte]
     rw [if_neg (by omega)];simp [show (2*down i p+1)%2=1 by omega,
       show (2*finish i p.length+1)%2=1 by omega,
       show (2*down i p+1+1)/2=down i p+1 by omega,
       show (2*finish i p.length+1)/2=finish i p.length by omega,ih]
     omega
   · simp only [Bool.toNat_true,Bool.true_eq,↓reduceIte,Nat.add_zero]
     by_cases edge:down i p=finish i p.length
     · rw [if_pos (by omega)];have z:=scanPast bal p.length (down i p+1) (finish i p.length) (by omega)
       rw [ih] at z;exact z.symm
     · rw [if_neg (by omega)];simp [show (2*down i p+1+1)%2=0 by omega,
          show (2*finish i p.length+1)%2=1 by omega,
          show (2*down i p+1+1)/2=down i p+1 by omega,
          show (2*finish i p.length+1)/2=finish i p.length by omega,ih]

def fromMap (bal : Nat → Slot) (i : Nat) : Store :=fun q=>bal (down i q)
theorem collapsed (p : List Bool) (h : Ownership.fullRight p=true) : Ownership.boundary p=.whole := by
 cases p with | nil=>rfl | cons b p=>cases b <;> simp_all [Ownership.fullRight,Ownership.boundary]

theorem structural (bal : Nat → Slot) (i : Nat) (p : List Bool) :
 suffix (view (inspect p.length (fromMap bal i))) (Ownership.boundary p)=siblings (fun k=>(bal k).amount) i p := by
 induction p generalizing i with
 | nil=>rfl
 | cons b p ih=>
   have childMap (b : Bool) : child (fromMap bal i) b=fromMap bal (2*i+b.toNat) :=rfl
   cases b
   · simp only [List.length_cons,inspect,Ownership.boundary,view,suffix,siblings,childMap,ih,viewRoot,HeapWrites.inspectSlot]
     rfl
   · simp only [List.length_cons,inspect,Ownership.boundary,view,siblings,childMap]
     split
     · rename_i full;rw [←ih,collapsed p full];cases p <;> rfl
     · simp [suffix,ih]

theorem actualSuffix (bal : Nat → Slot) (i : Nat) (p : List Bool) :
 scan (fun k=>(bal k).amount) p.length (down i p+1) (finish i p.length)=
 suffix (view (inspect p.length (fromMap bal i))) (Ownership.boundary p) := by rw [all,structural]
end RangeScan
#print axioms RangeScan.actualSuffix
