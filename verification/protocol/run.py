"""Rebuild the release, check the models and exercise the deployed runtimes offline."""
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

from identity import identity, REV
from module_domains import verify
from game_replay import run as games
from risk_query import discharge

HERE=Path(__file__).resolve().parent
TAR="9fbd49519001d26dbacc6083ef7a5759b13d3d0dd7e596e63a41990b5dc6ba36"

def require(ok,detail):
    if not ok: raise ValueError(detail)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for n in ("inputs","release","solc","work"):p.add_argument(n,type=Path)
    a=p.parse_args()
    inputs,release,solc,work=[getattr(a,n).resolve() for n in ("inputs","release","solc","work")]
    require(__debug__ and not sys.flags.optimize,"use ordinary Python with checks enabled")
    require(not any((parent/".env").exists() for parent in (work,*work.parents)),"isolated work directory")
    work.mkdir();os.chdir(work)
    reports=work/"reports"; reports.mkdir()
    env={k:os.environ[k] for k in ("HOME","PATH","LANG","PYTHONPATH") if k in os.environ}
    env.update(FOUNDRY_SOLC=str(solc),NO_COLOR="1",PYTHONDONTWRITEBYTECODE="1",PYTHON_DOTENV_DISABLED="1")
    def run(cmd,label,cwd=work,profile=None,exit_code=0):
        with (reports/(label+".log")).open("x") as log:
            rc=subprocess.run(cmd,cwd=cwd,env=env if profile is None else {**env,"FOUNDRY_PROFILE":profile},
                              stdout=log,stderr=subprocess.STDOUT).returncode
        require(rc in (exit_code if isinstance(exit_code,tuple) else (exit_code,)),f"{label}: exit {rc}")
        return (reports/(label+".log")).read_text()
    def save(name,data):
        (reports/(name+".json")).write_text(json.dumps(data,indent=2)+"\n")

    raw=inputs/"terminal.tar.gz"
    require(hashlib.sha256(raw.read_bytes()).hexdigest()==TAR,"Stage A predecessor")
    with tarfile.open(raw) as t:t.extractall(work/"predecessor",filter="data")
    packet=work/"predecessor/dist/mainnet-stage-a-terminal-payables-2026-12-02"
    runtime=work/"runtime";shutil.copytree(packet/"project",runtime)
    for f in [runtime,*runtime.rglob("*")]:f.chmod(f.stat().st_mode|0o200)
    for name in ("RewardFlow","RequestFlow","AdmissionFlow"):
        shutil.copyfile(HERE/(name+".t.sol"),runtime/"test"/(name+".t.sol"))

    proof_names={}
    for n in ("Range","Economics","Lifecycle"):
        src=HERE/(n+".lean")
        log=run(["lean","--trust=0",src],n)
        requested=re.findall(r"^#print axioms (\w+\.\w+)$",src.read_text(),re.M)
        actual=re.findall(r"^'([\w.]+)' (?:depends on axioms|does not depend on any axioms)",log,re.M)
        require(actual==requested and requested and "sorryAx" not in log,n)
        for deps in re.findall(r"depends on axioms: \[([^\]]*)\]",log):
            require(set(deps.split(", "))<={"propext","Quot.sound","Classical.choice"},deps)
        proof_names[n]=actual
    save("lean-inventory",proof_names)
    run([sys.executable,HERE/"release_suite.py",release,work/"release",solc],"release")
    source=work/"release/project"
    summary=json.loads((work/"release/summary.json").read_text())
    require(len(summary)==41 and sum(summary.values())==387,"release inventory")
    for f in ("results.log","inventory.log","source-manifest.json","summary.json"):
        shutil.copyfile(work/"release"/f,reports/("release-"+f))
    ids=identity(inputs/"deployment",release,source/"out",runtime/"src")
    save("identity",ids);save("module-domains",verify(release))

    def expectedFailure(project,path,contract,test,old,new,needle,profile=None):
        src=project/path
        before=src.read_text()
        require(before.count(old)==1,"negative control target")
        src.write_text(before.replace(old,new))
        try:
            log=run(["forge","test","--offline","--match-contract","^"+contract+"$","--match-test","^"+test+r"\(",
                     "-vv"],"control-"+contract,project,profile,1)
            require("[FAIL: "+needle+"] "+test+"()" in log and "0 passed; 1 failed" in log,contract)
        finally:src.write_text(before)
    def runtimeChecks():
        run(["forge","build","--offline","--ast"],"runtime-build",runtime)
        stats={}
        for contract,checks,tests in [
            ("AdmissionFlow",{"check_limit"},("test_positive","test_exactBuffer","test_oneOver","test_capRollback","test_otherPool")),
            ("RewardFlow",{"check_reward"},("testFuzz_reward","test_externalReceiver","test_bankReceiver","test_vaultReceiver")),
            ("RequestFlow",{"check_fees","check_terminal"},("testFuzz_fee","testFuzz_terminal","test_zeroSeed","test_void","test_refund"))]:
            path=reports/(contract+".json")
            match="^("+"|".join(sorted(checks))+r")\("
            solver_log=run(["halmos","--contract","^"+contract+"$","--match-test",match,"--loop","48","--solver-threads","3",
                 "--solver-command",packet/"inputs/solver.py","--solver-timeout-assertion","60s",
                 "--solver-timeout-branching","100ms","--panic-error-codes","*","--no-status","--json-output",path,"-vv"],
                contract,runtime,exit_code=(0,1) if contract=="AdmissionFlow" else 0)
            report=json.loads(path.read_text())
            rows=report["test_results"]["test/"+contract+".t.sol:"+contract]
            supplement=contract=="AdmissionFlow" and report["exitcode"]==1
            if supplement:
                require(len(rows)==1 and rows[0]["exitcode"]==2,"only a residual solver timeout is permitted")
                save("risk-division",discharge(solver_log,reports/"risk-residuals"))
            require((report["exitcode"]==0 or supplement) and {r["name"].split("(")[0] for r in rows}==checks,contract)
            for r in rows:
                require(r["exitcode"]==(2 if supplement else 0) and r["num_models"]==r["num_bounded_loops"]==r["num_paths"][2]==0
                        and r["num_paths"][1]>0,r["name"])
            stats[contract]={r["name"]:r["num_paths"] for r in rows}
            regex="^("+"|".join(tests)+r")\("
            log=run(["forge","test","--offline","--ast","--fuzz-runs","256","--fuzz-seed","0x8453","--match-contract",
                     "^"+contract+"$","--match-test",regex,"-vv"],contract+"-witnesses",runtime)
            require(set(re.findall(r"\[PASS\] (test\w+)\(",log))==set(tests),contract)
        expectedFailure(runtime,Path("test/RewardFlow.t.sol"),"RewardFlow","test_bankReceiver",
            "assert(book.syncXPHoldback(peer)==4*a-first && book.syncXPHoldback(peer)==0);",
            'require(book.syncXPHoldback(peer)==4*a-first-1,"control: lost vesting unit");',"control: lost vesting unit")
        expectedFailure(runtime,Path("test/RequestFlow.t.sol"),"RequestFlow","test_zeroSeed",
            "assert(vrf.getRequest(1).seed==seed);",'require(vrf.getRequest(1).seed==later,"control: overwrite first seed");',
            "control: overwrite first seed")
        return stats

    def governance():
        path=Path("test/unit/GovernanceClock.t.sol")
        shutil.copyfile(HERE/path.name,source/path)
        log=run(["forge","test","--offline","--match-contract","^GovernanceClock$","--fuzz-seed","0x8453","-vv"],
                "governance",source,"pr")
        require("7 passed; 0 failed; 0 skipped" in log,"governance tests")
        expectedFailure(source,path,"GovernanceClock","test_exactTwoClocks",
            "assertEq(applied,expected && edgeAge>=7 days);",
            'require(applied==(expected && edgeAge>7 days),"control: late edge");',"control: late edge","pr")
    with ThreadPoolExecutor(max_workers=3) as pool:
        model=pool.submit(games,ids,source/"out",reports/"games")
        runtime_job=pool.submit(runtimeChecks)
        admin=pool.submit(governance)
        model.result();stats=runtime_job.result();admin.result()
    save("result",{"result":"PASS","role":"implementation","revision":REV,
        "runtimes":len(ids),"theorems":sum(map(len,proof_names.values())),"runtimeProperties":stats,
        "expandedReleaseChecks":sum(summary.values()),"controls":3,
        "games":json.loads((reports/"games/summary.json").read_text())})
    print("PASS: integrated B/C/D replay")
if __name__=="__main__":main()
