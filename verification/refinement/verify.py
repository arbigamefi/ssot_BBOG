"""Replay the fixed-source games, compiler projection, Lean proofs and false-claim controls offline."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from unittest.mock import patch
from ast_inputs import parse, REV
from writers import inventory
from source_obligations import verify
from effects import generate
import source_shape
from source_bindings import check as bind
import game_lift
from identity import identity

ORDER="GameRounds Calls Dispatch Bindings TerminalProgram TerminalCalls PrefixAllocation HeapTree RawPrefix Ownership Stamped Ledger Frontier Requests PublicState Payments EntryHistory StorageHistory Tree LastUsed Unissued Allocation PositionTree Indices Selectors Withdrawal Epochs VaultEntry DomainEvidence PoolHistory SourceShape Geometry Owners HoldIdentity FromBet CashEntry Claims CommonHistory HeapWrites RangeScan PhysicalHistory SourceSlots Rewards Network Machine Settlement PublicExecution Outflow Frames Witness".split()
SRC=Path(__file__).resolve().parent
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()

def run(args):
    if not __debug__:raise ValueError("enable Python assertions")
    work=args.work.resolve()
    work.mkdir()
    leanout=work/"lean"
    leanout.mkdir()
    seal=args.predecessor/"EVIDENCE.sha256"
    assert digest(seal)=="bf1716d14ea5c1179ee773fd46609e05b9930c8f27c09a236d19f769295f5eb5"
    members={n.removeprefix("./"):h for h,n in (s.split(maxsplit=1) for s in seal.read_text().splitlines())}
    for file in ("game_rules.py","module_domains.py","identity.py"):
        assert digest(SRC.parent/"protocol"/file)==members["verification/protocol/"+file]
    hashes=identity(args.predecessor/"inputs/deployment",args.release,args.artifacts)
    (work/"identity.json").write_text(json.dumps(hashes,indent=2)+"\n")
    source,asts=parse(args.release,args.solc,work/"storage-layout.json")
    (work/"source-bindings.json").write_text(json.dumps(bind(args.release,source,asts),indent=2)+"\n")
    data=inventory(source,asts)
    (work/"writer-inventory.json").write_text(json.dumps(data,indent=2)+"\n")
    checks=verify(data)
    generate(source,asts,leanout/"TerminalProgram.lean")
    shapes=json.loads((SRC/"shape-baseline.json").read_text())
    decoded=source_shape.generate(source,asts,leanout/"SourceShape.lean",shapes)
    (work/"source-branches.json").write_text(json.dumps(decoded,indent=2)+"\n")
    flowControls=source_shape.controls(source,asts,shapes,work/"changed-shape.lean")
    for module in ORDER:
        if module=="Tree":
            tree=SRC.parent/"funds-tree/Tree.lean"
            assert digest(tree)=="cd90ee661252aa833c3bc55a6e5b867f16714ee501fe76e97100c9d6133c43ca"
            shutil.copyfile(tree,leanout/"Tree.lean")
        elif module not in ("SourceShape","TerminalProgram"):shutil.copyfile(SRC/(module+".lean"),leanout/(module+".lean"))
    env=dict(os.environ,LEAN_PATH=str(leanout))
    leanVersion=subprocess.check_output([args.lean,"--version"],text=True).strip()
    assert "4.19.0" in leanVersion
    all_theorems=[]
    for module in ORDER:
        ln=subprocess.run([args.lean,"--trust=0","-o",module+".olean",module+".lean"],cwd=leanout,env=env,capture_output=True,text=True)
        (work/(module+".log")).write_text(ln.stdout+ln.stderr)
        if ln.returncode or "sorryAx" in ln.stdout+ln.stderr:raise ValueError(module)
        for line in ln.stdout.splitlines():
            if "axiom" in line: all_theorems.append(line)
    game_lift.check(args.release,work/"games")
    controls=dict(flowControls)
    with (work/"model-witnesses.log").open("w") as result:
        subprocess.run([args.lean,"--run","Witness.lean"],cwd=leanout,env=env,stdout=result,stderr=subprocess.STDOUT,check=True,timeout=90)
    for label,src,old,new in [
        ("diceEquality","DiceModule.sol","rolled <= target","rolled < target"),
        ("bankerFixedSlot","BaccaratModule.sol","rollIndex, 5, seed","rollIndex, playerDraws ? 5 : 4, seed")]:
        original=game_lift.text_at
        def changed(release,name):
            text=original(release,name)
            if name.endswith(src):
                assert text.count(old)==1
                return text.replace(old,new)
            return text
        with patch.object(game_lift,"text_at",changed):
            try: game_lift.check(args.release,work/label)
            except (AssertionError,ValueError) as ex:controls[label]=repr(ex)[:250]
            else:raise ValueError("accepted negative control "+label)
    # Perturb the case order/rounding and re-run the same source-level obligation.
    for module,old,new in [
        ("TerminalProgram",".unlock,.hold,.vrf,.count",".hold,.vrf,.count"),
        ("RawPrefix","let avail := root r - suffix r p","let avail := root r")]:
        variant=work/("negative-"+module)
        variant.mkdir()
        src=(leanout/(module+".lean")).read_text()
        assert old in src
        (variant/(module+".lean")).write_text(src.replace(old,new))
        if module=="TerminalProgram":
            subprocess.run([args.lean,"--trust=0","-o",module+".olean",module+".lean"],env=env,cwd=variant,check=True)
            shutil.copyfile(leanout/"TerminalCalls.lean",variant/"TerminalCalls.lean")
        target="TerminalCalls" if module=="TerminalProgram" else module
        result=subprocess.run([args.lean,"--trust=0",target+".lean"],env=dict(env,LEAN_PATH=str(variant)+os.pathsep+str(leanout)),cwd=variant,capture_output=True,text=True)
        assert result.returncode and "error:" in result.stdout
        (variant/"kernel.log").write_text(result.stdout+result.stderr)
        controls[module]="kernel rejected modified source"
    for module,old,new in [
        ("DomainEvidence","nodes:=two,last:=[true]","nodes:=two,last:=[true],book:=fun _=>.held ⟨[true],8,9⟩"),
        ("EntryHistory","[.hub,.pos,.unlock,.hold,.vrf]","[.hub,.unlock,.pos,.hold,.vrf]"),
        ("VaultEntry",".epoch=2 := by apply stampAfterAdd",".epoch=0 := by apply stampAfterAdd"),
        ("PublicState","(plus s.unbooked r.bound.bank 1)","s.unbooked"),
        ("HeapWrites","if SourceShape.parentAfterChildren then rootStore updated d e sub top_ else updated","if false then rootStore updated d e sub top_ else updated"),
        ("SourceSlots","holds:=put2 r.holds l.bank id false","holds:=r.holds"),
        ("Machine","snap.edge>snap.maxEdge ||",""),
        ("Rewards","pf:=s.pf-d","pf:=s.pf"),
        ("Frames","⟨.held,0,0,[]⟩ else","⟨.stable .pending,0,0,[]⟩ else"),
        ("PublicExecution","voidCohort:=put2 s.n.voidCohort hub b (now % 2^64)","voidCohort:=s.n.voidCohort"),
        ("PublicExecution","s.n.governor h=s.n.governor cfg.registry && s.n.pendingGovernor h=0","s.n.governor h=s.n.governor cfg.registry"),
        ("Claims","put2 s.discharged b p (s.chain.books.funds.payable b p)","s.discharged")]:
        label="checkpoint-"+module
        if old.endswith("pendingGovernor h=0"):label+="-pending-governance"
        variant=work/label
        variant.mkdir()
        sourceText=(leanout/(module+".lean")).read_text()
        assert sourceText.count(old)==(2 if module=="HeapWrites" else 1),(module,old)
        (variant/(module+".lean")).write_text(sourceText.replace(old,new))
        result=subprocess.run([args.lean,"--trust=0",module+".lean"],env=env,cwd=variant,capture_output=True,text=True)
        assert result.returncode and "error:" in result.stdout,(module,result.stdout)
        (variant/"kernel.log").write_text(result.stdout+result.stderr)
        controls[label]="kernel rejected the altered obligation"
    (work/"result.json").write_text(json.dumps({"release":REV,"contracts":len(hashes),"compiler":digest(args.solc),
        "kernel":leanVersion,"sourceEffects":checks,"kernelReports":all_theorems,"controls":controls},indent=2)+"\n")

if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    for key in ["release","predecessor","artifacts","solc","lean","work"]:ap.add_argument("--"+key,type=Path,required=True)
    args=ap.parse_args()
    run(args)
