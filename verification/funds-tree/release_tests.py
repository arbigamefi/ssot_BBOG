"""Rebuild and run the deployed release's funds and tree suites in a fresh offline project."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess

REVISION = "579058d3fa8e615d71a6b6444996ed564ed4e5b1"
SUITES = {
    "unit": """BankNFTAccounting BankGuardianAndTurnoverBound BankHoldbackSchedule BankObservability
        LiquidityVaultAdversarial LiquidityVaultAllocation AzuroTreeProperties
        AzuroRangeSumEquivalence AzuroUnusedSuffixEquivalence LiquidityVaultChainedDifferential
        VaultPrefixThresholdCandidate VaultPrefixAllocationRegression NftAccountingCompositionReview
        ReferralRegistry HouseEdgeAllocationV16 SettlementRouter PoolRegistry StakeFunding CallbackDomainP5
        NftPreInclusionOrdering NftPreInclusionProfitOrdering GameHubRouter""".split(),
    "invariants": ["BankInvariants", "SettlementRouterInvariants"],
    "diff": ["AuditTreeDifferential"],
}
LIBRARIES = {"FORGE_STD": "forge-std", "OPENZEPPELIN_CONTRACTS": "openzeppelin-contracts",
             "CHAINLINK_BROWNIE_CONTRACTS": "chainlink-brownie-contracts"}


def digest(buf):
    return hashlib.sha256(buf).hexdigest()


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("release", type=Path)
    p.add_argument("work", type=Path)
    p.add_argument("solc", type=Path)
    a = p.parse_args()
    release, work, solc = [x.resolve() for x in (a.release, a.work, a.solc)]
    if any((x / ".env").exists() for x in (work, *work.parents)):
        raise ValueError("choose an isolated directory")
    work.mkdir()
    os.chdir(work)
    project = work / "project"
    project.mkdir()
    env = {k: os.environ[k] for k in ("PATH", "HOME", "LANG") if k in os.environ}
    env.update(FOUNDRY_PROFILE="pr", FOUNDRY_SOLC=str(solc), NO_COLOR="1")
    def git(*args):
        return subprocess.check_output(["git", "-C", release, *args], env=env)
    if git("rev-parse", "HEAD").decode().strip() != REVISION:
        raise ValueError("deployment commit")
    def source(n):
        return git("show", REVISION + ":" + n)
    pins = dict(line.split("=",1) for line in source("deps.lock").decode().splitlines()
                if line and not line.startswith("#"))
    if pins["FOUNDRY_COMMIT"] not in subprocess.check_output(["forge","--version"],env=env,text=True):
        raise ValueError("Foundry release")
    if digest(solc.read_bytes()) not in (pins["SOLC_MACOSX_AMD64_SHA256"],pins["SOLC_LINUX_AMD64_SHA256"]):
        raise ValueError("solc release")
    for key, name in LIBRARIES.items():
        rel = Path("lib", name, pins[key + "_SUBTREE"])
        src = release / rel
        dst = project / rel
        chunks = []
        for path in sorted(src.rglob("*"), key=lambda x: str(x.relative_to(src)).encode()):
            if path.is_file():
                raw = path.read_bytes()
                sub = path.relative_to(src)
                chunks.append(f"{digest(raw)}  ./{sub}\n".encode())
                target = dst / sub
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(raw)
        if digest(b"".join(chunks)) != pins[key + "_SHA256"]:
            raise ValueError(f"library {name}")
    (project / "foundry.toml").write_bytes(source("foundry.toml"))
    selected = {f"test/{group}/{name}.t.sol" for group,names in SUITES.items() for name in names}
    queue = list(selected)
    files = {}
    while queue:
        n = queue.pop()
        if n in files:
            continue
        raw = source(n)
        files[n] = digest(raw)
        target = project / n
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_bytes(raw)
        for dep in re.findall(rb'^\s*import\s+(?:[^;]*?\s+from\s+)?["\']([^"\']+)["\']\s*;',raw,re.M):
            dep = dep.decode()
            if dep.startswith("."):
                path = (target.parent / dep).resolve().relative_to(project).as_posix()
                if not path.startswith("lib/"):
                    queue.append(path)
    (work / "source-manifest.json").write_text(json.dumps(dict(sorted(files.items())),indent=2))
    cmd = ["forge","test","--offline","--fuzz-seed","0x8453"]
    def run(flags, name):
        with (work / (name + ".log")).open("x") as f:
            subprocess.run(cmd + flags, cwd=project, env=env, stdout=f, stderr=subprocess.STDOUT, check=True)
    run(["--list","--json"],"inventory")
    run(["--json"],"results")
    inventory=json.loads((work/"inventory.log").read_text())
    results=json.loads((work/"results.log").read_text())
    all_results={}
    for n in sorted(selected):
        expected={(c,t) for c,names in inventory[n].items() for t in names}
        seen=set()
        for suite,data in results.items():
            path,c=suite.rsplit(":",1)
            if path!=n: continue
            for signature,row in data["test_results"].items():
                if row["status"]!="Success": raise ValueError(signature)
                seen.add((c,signature.split("(")[0]))
                if row.get("invariant_count"):
                    predicates = row["invariant_predicate_results"]
                    campaign = row["kind"]["Invariant"]
                    if (len(predicates) != row["invariant_count"] or campaign["runs"] != 256
                            or campaign["calls"] != 65536 or campaign["reverts"] != 0):
                        raise ValueError(f"invariant campaign: {suite}")
                    for predicate in predicates:
                        if predicate["status"] != "Success":
                            raise ValueError(predicate["name"])
                        seen.add((c, predicate["name"]))
        if not expected or seen != expected:
            raise ValueError((n,expected-seen,seen-expected))
        all_results[n]=len(seen)
    (work/"summary.json").write_text(json.dumps(all_results,indent=2)+"\n")
    print(sum(all_results.values()), "release test entries passed across",len(all_results),"suite files")

if __name__ == "__main__":
    main()
