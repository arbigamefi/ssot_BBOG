import VaultEntry
namespace DomainEvidence
open HeapTree RawPrefix Ledger Stamped PositionTree
-- The split is independent of its height. The concrete deployed 40-level case
-- with full public API receipts is in CutoffReceipt.t.sol.
def two : Nodes := .node ⟨20,3⟩ (.leaf ⟨10,2⟩) (.leaf ⟨10,3⟩)
def atOpen : State :=
 ⟨.node ⟨10,2⟩ (.leaf ⟨10,2⟩) (.leaf ⟨0,0⟩),[false],fun _=>.unused,Ledger.initial.2⟩
def opened := next atOpen (.open 7 8 9)
def later := {opened with nodes:=two,last:=[true]}
def after_ := next later (.finish 7 0 4)
def wealth (s : State) (p : List Bool) := amountAt (view s.nodes) p (root (view s.nodes))
theorem depositedAfterHold :
 wealth after_ [false]=18 ∧ wealth after_ [true]=10 := by
 simp [wealth,after_,later,opened,atOpen,two,next,update,execute,commands,put,settlement,
  choose,capacity,writesTree,Ledger.amount,applyPhysical,physical,prepare,commitLazy,
  Ownership.boundary,Ownership.fullRight,view,slot,touch,replace,distributeView,included,
  root,amountAt,HeapTree.left,HeapTree.right,HeapTree.install,PrefixAllocation.change,PrefixAllocation.portion,
  RawPrefix.suffix,rootSet,setRoot]
theorem compareDomain :
 let other:=update later [.settle later.last 1 8 0 4] later.last later.book
 wealth other [false]=14 ∧ wealth other [true]=14 := by
 simp [wealth,after_,later,opened,atOpen,two,next,update,execute,commands,put,settlement,
  choose,capacity,writesTree,Ledger.amount,applyPhysical,physical,prepare,commitLazy,
  Ownership.boundary,Ownership.fullRight,view,slot,touch,replace,distributeView,included,
  root,amountAt,HeapTree.left,HeapTree.right,HeapTree.install,PrefixAllocation.change,PrefixAllocation.portion,
  RawPrefix.suffix,rootSet,setRoot]
end DomainEvidence
#print axioms DomainEvidence.depositedAfterHold
#print axioms DomainEvidence.compareDomain
