"""Offline replay of deterministic Lean proofs, runtime properties and release regressions."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile

from h1_queries import discharge
from runtime_project import prepare, REVISION, TARGET

HERE = Path(__file__).resolve().parent
GROUPS = {
    "FundsRuntime": ({"admission","lpWithdrawal","authority"},
                    {"exactAdmissionThreshold","oneBeyondAdmissionThreshold","partialWithdrawal","fullWithdrawal","approvedOperator"}),
    "H1Runtime": ({"h1"}, {"equalProfit","equalLoss","shortProfit","shortLoss","aboveProfit","aboveLoss"}),
    "ReferralRuntime": ({"awards"},{"twoPayees","missingL1"}),
}
SHA = "9fbd49519001d26dbacc6083ef7a5759b13d3d0dd7e596e63a41990b5dc6ba36"
DEPLOYMENT = "2f2ce745a28823f27ebb98fee040cf52dc0db9364ae9f1370298c81fb67a6d47"


def require(test, message):
    if not test:
        raise ValueError(message)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for n in ("inputs","release","solc","work"):
        parser.add_argument(n,type=Path)
    args=parser.parse_args()
    inputs,release,solc,work=[getattr(args,n).resolve() for n in ("inputs","release","solc","work")]
    require(not any((d/".env").exists() for d in (work,*work.parents)), "isolated work directory")
    work.mkdir()
    os.chdir(work)
    reports=work/"reports"
    reports.mkdir()
    env={k:os.environ[k] for k in ("HOME","LANG","PATH","PYTHONPATH") if k in os.environ}
    env.update(NO_COLOR="1",PYTHONDONTWRITEBYTECODE="1",PYTHON_DOTENV_DISABLED="1",FOUNDRY_SOLC=str(solc))
    archive=inputs/"terminal.tar.gz"
    require(sha(archive)==SHA and sha(inputs/"EVIDENCE.sha256")==DEPLOYMENT,"release and Stage A seals")
    manifest={n.removeprefix("./"):h for h,n in (l.split(maxsplit=1) for l in (inputs/"EVIDENCE.sha256").read_text().splitlines())}
    checks=inputs/"runtime-checks.json"
    require(sha(checks)==manifest["receipt-reconciliation-r3/runtime-checks.json"],"deployment runtime record")
    identity,=[r for r in json.loads(checks.read_text()) if r["key"]=="refEngine"]
    require(identity["matchesSnapshot"] and identity["keccak256"]==TARGET and identity["runtimeBytes"]==2148
            and identity["address"].lower()=="0x0ba82971e06e59d424c960454e930da553d0918a","engine")
    with tarfile.open(archive) as t:
        t.extractall(work/"inputs",filter="data")
    stage=work/"inputs/dist/mainnet-stage-a-terminal-payables-2026-12-02"
    project=work/"runtime"
    prepare(stage,release,project,solc)
    def run(cmd,label,cwd=work,expected=0):
        f=reports/(label+".log")
        with f.open("x") as out:
            p=subprocess.run(cmd,env=env,cwd=cwd,stdout=out,stderr=subprocess.STDOUT)
        require(p.returncode in (expected if isinstance(expected,tuple) else (expected,)), f"{label} exited {p.returncode}")
        return f.read_text()
    def lean():
        for name in ("Tree","Funds"):
            script=HERE/(name+".lean")
            expected=set(re.findall(r"^#print axioms (\w+\.\w+)$",script.read_text(),re.M))
            log=run(["lean","--trust=0",script],name)
            actual=set(re.findall(r"^'([\w.]+)' (?:depends on axioms|does not depend on any axioms)",log,re.M))
            require(expected and expected==actual and "sorryAx" not in log and "error:" not in log,name)
            for deps in re.findall(r"depends on axioms: \[([^\]]+)\]",log):
                require(set(deps.split(", ")) <= {"Quot.sound","Classical.choice","propext"},"unexpected axiom")
    def runtime():
        # Compile once with the AST before any concrete test can reuse an AST-less build.
        run(["forge","build","--offline","--ast"],"build",project)
        stats={}
        for contract,(checks,witnesses) in GROUPS.items():
            report=reports/(contract+".json")
            cls=contract+"Proof"
            match="^check_("+"|".join(sorted(checks))+r")\("
            solver_log=run(["halmos","--contract","^"+cls+"$","--match-test",match,"--loop","48","--solver-threads","3",
                 "--solver-command",stage/"inputs/solver.py","--solver-timeout-assertion","60s",
                 "--solver-timeout-branching","100ms","--panic-error-codes","*","--no-status","--json-output",
                 report,"-vv"],contract,project,(0,1) if contract=="H1Runtime" else 0)
            d=json.loads(report.read_text())
            rows=d["test_results"]["test/"+contract+".t.sol:"+cls]
            if contract=="H1Runtime" and d["exitcode"]==1:
                require(len(rows)==1 and rows[0]["exitcode"]==2,"not a solver timeout")
                discharged=discharge(solver_log,reports/"H1-residuals")
                (reports/"H1-discharge.json").write_text(json.dumps(discharged,indent=2)+"\n")
            else:
                require(d["exitcode"]==0 and all(r["exitcode"]==0 for r in rows),"solver status")
            require(len(rows)==len(checks) and
                    {r["name"].split("(")[0][6:] for r in rows}==checks,contract+" inventory")
            for row in rows:
                require(row["num_models"]==row["num_bounded_loops"]==row["num_paths"][2]==0
                        and row["num_paths"][1]>0,row["name"])
            eg="^test_("+"|".join(sorted(witnesses))+r")\("
            log=run(["forge","test","--offline","--ast","--match-contract","^"+cls+"$","--match-test",eg,"-vv"],
                    contract+"-witnesses",project)
            require(set(re.findall(r"\[PASS\] test_(\w+)\(",log))==witnesses,"concrete inventory")
            stats[contract]={r["name"]:r["num_paths"] for r in rows}
        controls = (
            ("FundsRuntime","test_exactAdmissionThreshold","assert(ok == (reserved <= limit));",
             'require(ok == (reserved < limit), "control: strict threshold");',"control: strict threshold"),
            ("H1Runtime","test_equalProfit","assert(balances.nodeWithdrawView(first) == firstAfter);",
             'require(balances.nodeWithdrawView(first) == (side == 1 ? root/2 : firstAfter), "control: equality routed to all");',
             "control: equality routed to all"),
        )
        negative=work/"controls"
        prepare(stage,release,negative,solc)
        for contract,test,correct,wrong,reason in controls:
            path=negative/"test"/(contract+".t.sol")
            original=path.read_text()
            require(original.count(correct)==1,"negative control target")
            path.write_text(original.replace(correct,wrong))
            log=run(["forge","test","--offline","--match-contract","^"+contract+"Proof$",
                     "--match-test","^"+test+r"\(","-vv"],"control-"+contract,negative,1)
            require(("[FAIL: "+reason+"] "+test+"()") in log and "0 passed; 1 failed" in log,reason)
        shutil.copyfile(HERE/"H1Matrix.t.sol",project/"test/H1Matrix.t.sol")
        matrix=run(["forge","test","--offline","--match-contract","^H1Matrix$","--match-test","^test_matrix","-vv"],
                   "H1-matrix",project)
        require(set(re.findall(r"\[PASS\] test_matrix(\w+)\(",matrix))==
                {a+b for a in ("Above","Equal","Below") for b in ("Gain","Loss")} and
                "6 tests passed, 0 failed, 0 skipped" in matrix,"finite 3 x 255 x 2 H1 inventory")
        return stats
    def regressions():
        run([sys.executable,HERE/"release_tests.py",release,work/"release",solc],"release")
        summary=(work/"release/summary.json")
        for n in ("summary.json","source-manifest.json","inventory.log","results.log"):
            shutil.copyfile(work/"release"/n,reports/("release-"+n))
        return json.loads(summary.read_text())
    with ThreadPoolExecutor(max_workers=3) as pool:
        jobs=[pool.submit(f) for f in (lean,runtime,regressions)]
        _,runtime_rows,release_rows=[j.result() for j in jobs]
    summary={"result":"PASS","role":"implementation","revision":REVISION,"runtimePaths":runtime_rows,
             "releaseTestsByFile":release_rows,"scope":"See README.zh-CN.md for formal domains and outstanding obligations."}
    (reports/"result.json").write_text(json.dumps(summary,indent=2)+"\n")
    print("PASS: offline funds and tree replay")

if __name__=="__main__":
    main()
