"""One offline entry point for Stage A. All mutable outputs go to a new work directory."""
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

from eth_hash.auto import keccak
from discharge import replay
from source_frame import inventory

HERE = Path(__file__).resolve().parent
REV = "579058d3fa8e615d71a6b6444996ed564ed4e5b1"
DEPLOY = "base-mainnet-deployment-20261108T094225Z"
PACKETS = {
    "claims": ("mainnet-stage-a-player-claims-2026-12-02", "aa5de4a63551dac72205030daab668008970c6083610bcc9fee64e9e11c042e8",
               "a15fa1c060a576a17653651fe14bea2537b6ba1d7b6b6ed9402b3beffab52ebf"),
    "terminal": ("mainnet-stage-a-terminal-payables-2026-12-02", "9fbd49519001d26dbacc6083ef7a5759b13d3d0dd7e596e63a41990b5dc6ba36",
                 "c713e947b753710c054848eaa2cd3e94a57fc7f11617319a8ec4d20176c65ed6"),
}
REGRESSIONS = {
    "test_knownResultPauseAndFailedPlayerTransferStillTerminalizeThenClaimOnce",
    "test_ackFailureRollsBackRealBankCashCountersAndVaultTree",
    "test_custodyFundingFailureRollsBackBothProfitAndLossWithoutPlayerDebt",
    "test_inexactPlayerPaymentAndMutatingFalseReturnMustRollbackNotCreateDebt",
    "test_fullAndPartialRefundRetireOriginalPrincipalExactlyOnce", "test_voidAccountingIdentities",
    "test_voidAndClaimWhilePaused", "test_exactCountAndExclusivePaths", "test_voidEvents",
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def save(path, value):
    path.write_text(json.dumps(value, indent=2) + "\n")


def restore(tar, view, name, tar_hash, seal):
    require(sha(tar) == tar_hash, f"archive digest: {name}")
    with tarfile.open(tar) as t:
        require(all(m.isfile() or m.isdir() for m in t), "archive member type")
        t.extractall(view, filter="data")
    path = view / "dist" / name
    manifest = path / "EVIDENCE.sha256"
    require(sha(manifest) == seal, "evidence seal")
    members = {}
    for line in manifest.read_text().splitlines():
        h, n = line.split(maxsplit=1)
        require(sha(path / n) == h, n)
        members[str(Path(n))] = h
    require(set(members) | {"EVIDENCE.sha256"} ==
            {str(f.relative_to(path)) for f in path.rglob("*") if f.is_file()}, "coverage")
    return path


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--packet", required=True, type=Path)
    p.add_argument("--release", required=True, type=Path)
    p.add_argument("--solc", required=True, type=Path)
    p.add_argument("--work", required=True, type=Path)
    args = p.parse_args()
    packet, release, solc, work = [path.resolve() for path in (args.packet, args.release, args.solc, args.work)]
    require(not any((d / ".env").exists() for d in (work, *work.parents)), "choose a work path outside .env ancestors")
    work.mkdir()
    reports = work / "results"
    reports.mkdir()
    env = {k: os.environ[k] for k in ("PATH", "HOME", "LANG", "PYTHONPATH") if k in os.environ}
    env.update(NO_COLOR="1", PYTHONDONTWRITEBYTECODE="1", PYTHON_DOTENV_DISABLED="1", FOUNDRY_SOLC=str(solc))
    z3 = shutil.which("z3", path=env["PATH"])
    yices = shutil.which("yices-smt2", path=env["PATH"])
    require(z3 and yices, "missing SMT solver")

    def run(cmd, log, cwd=work, extra=None):
        with (reports / log).open("x") as f:
            subprocess.run(cmd, cwd=cwd, env=env | (extra or {}), stdout=f, stderr=subprocess.STDOUT, check=True)
        return (reports / log).read_text()

    def git(*cmd):
        return subprocess.check_output(["git", "-C", str(release), *cmd], env=env)

    require(git("rev-parse", "HEAD").decode().strip() == REV, "release revision")
    view = work / "inputs"
    view.mkdir()
    # The existing preparation programs only run git show against this input view.
    (view / ".git").write_text("gitdir: " + git("rev-parse", "--absolute-git-dir").decode().strip() + "\n")
    old = {k: restore(packet / "archives" / (k + ".tar.gz"), view, *info) for k, info in PACKETS.items()}
    deploy = packet / "archives" / DEPLOY
    require(sha(deploy / "EVIDENCE.sha256") ==
            "2f2ce745a28823f27ebb98fee040cf52dc0db9364ae9f1370298c81fb67a6d47", "deployment evidence seal")
    shutil.copytree(deploy, view / "dist" / DEPLOY)
    require(sha(solc) == json.loads((old["claims"] / "project/identity.json").read_text())["solcSha256"], "compiler")
    for group, base in old.items():
        project = work / group
        argv = [sys.executable, base / "inputs/prepare.py", view, release]
        if group == "claims":
            argv += [solc, base / "readings/infura.json", base / "readings/alchemy.json"]
        run(argv + [project], f"prepare-{group}.log")
        expected = base / "project"
        members = {f.relative_to(expected) for f in expected.rglob("*") if f.is_file()}
        require(members == {f.relative_to(project) for f in project.rglob("*") if f.is_file()}, "project inventory")
        for member in members:
            a = (expected / member).read_bytes()
            b = (project / member).read_bytes()
            if str(member) == "foundry.toml":
                a, b = [re.sub(rb'(?m)^solc = ".*"$', b'solc = "<pinned>"', x) for x in (a, b)]
            require(a == b, str(member))

    versions = {}
    for tool, flag in (("lean", "--version"), ("halmos", "--version"), ("forge", "--version"),
                       ("z3", "--version"), ("yices-smt2", "--version")):
        versions[tool] = subprocess.check_output([tool, flag], env=env, cwd=work, text=True).strip()
    require("4.19.0" in versions["lean"], "pinned Lean toolchain")
    save(reports / "versions.json", versions)
    lean = run(["lean", "--trust=0", HERE / "StageA.lean"], "lean.log")
    names = {"feeDiv", "history", "otherDebt", "onceClosed", "firstCloses", "repeatClaim"}
    deps = re.findall(r"'StageA\.(\w+)' depends on axioms: \[([^\]]*)\]", lean)
    require({n for n, _ in deps} == names and all(set(a.split(", ")) <= {"propext", "Quot.sound"} for _, a in deps),
            "theorem or axiom inventory")
    save(reports / "source-frame.json", inventory(release, solc))
    rows = replay(old["terminal"] / "attempts", yices, z3, work / "terminal/turnover.smt2")
    save(reports / "residuals.json", rows)

    frame = work / "frame"
    shutil.copytree(work / "terminal", frame)
    shutil.copyfile(HERE / "DebtFrame.t.sol", frame / "test/DebtFrame.t.sol")
    units = work / "release-tests"
    units.mkdir()
    (units / "foundry.toml").write_bytes(git("show", REV + ":foundry.toml"))
    for n, expected in json.loads((packet / "archives/integration-sources.json").read_text()).items():
        require(n.endswith(".sol") and not Path(n).is_absolute() and ".." not in Path(n).parts, n)
        raw = (release / n).read_bytes() if n.startswith("lib/") else git("show", REV + ":" + n)
        require("0x" + keccak(raw).hex() == expected, n)
        (units / n).parent.mkdir(parents=True, exist_ok=True)
        (units / n).write_bytes(raw)

    def prior(k):
        flag = "--solver" if k == "claims" else "--z3"
        run([sys.executable, old[k] / "inputs/run.py", work / k, reports / k, flag, z3], f"{k}.log")

    def actual_frame():
        concrete = run(["forge", "test", "--offline", "--match-contract", "^DebtFrameProof$",
                        "--match-test", "^test_(rolesAndExistingDebts|emptyAddressAndCustodians)", "-vv"],
                       "frame-witnesses.log", frame)
        require("2 tests passed, 0 failed, 0 skipped" in concrete, "frame concrete inventory")
        names = ["emptyClaim", "settleFrame", "refundFrame", "voidFrame"]
        for name in names:
            report = reports / (name + ".json")
            run(["halmos", "--contract", "^DebtFrameProof$", "--match-test", "^check_" + name,
                 "--solver-command", old["terminal"] / "inputs/solver.py", "--loop", "48",
                 "--solver-threads", "3", "--solver-timeout-assertion", "60s", "--solver-timeout-branching", "100ms",
                 "--panic-error-codes", "*", "--no-status", "--json-output", report, "-vv"], name + ".log", frame)
            result = json.loads(report.read_text())
            row, = result["test_results"]["test/DebtFrame.t.sol:DebtFrameProof"]
            require(result["exitcode"] == row["exitcode"] == 0 and row["name"].split("(")[0] == "check_" + name
                    and row["num_paths"][1] > 0 and row["num_paths"][2] == row["num_models"] == row["num_bounded_loops"] == 0, name)

    def integration():
        unitlog = run(["forge", "test", "--offline", "--match-path", "test/unit/{BankNFTAccounting,VoidBet}.t.sol",
                       "--match-test", "^(" + "|".join(sorted(REGRESSIONS)) + ")", "-vv"], "regressions.log", units)
        require(set(re.findall(r"\[PASS\] (test_\w+)\(", unitlog)) == REGRESSIONS, "release regressions")
        inv = run(["forge", "test", "--offline", "--match-path", "test/invariants/BankInvariants.t.sol", "-vv"],
                  "invariants.log", units, {"FOUNDRY_PROFILE": "pr"})
        expected = {"noValueAfterLastDeposit", "rootCapitalIsHeldByLiveNfts", "totalTokenConservation",
                    "twoCustodianAccountingAndPositionMirror"}
        require(set(re.findall(r"\[PASS\] invariant_(\w+)", inv)) == expected and "runs: 256, calls: 65536" in inv
                and "[PASS] test_nonVacuousDepositHoldSettleRefundWithdrawalTrace()" in inv, "Bank invariants")

    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = [pool.submit(prior, "claims"), pool.submit(prior, "terminal"),
                pool.submit(actual_frame), pool.submit(integration)]
        for job in jobs:
            job.result()
    save(reports / "result.json", {"status": "PASS", "revision": REV, "role": "implementation replay",
         "wholeSettlementRoutes": ["direct", "false", "revert"], "residualsClosed": len(rows),
         "leanTheorems": sorted(names), "independentReview": "pending"})
    print("PASS: Stage A implementation replay; see results/result.json")


if __name__ == "__main__":
    main()
