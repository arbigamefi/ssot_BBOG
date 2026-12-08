"""Replay the isolated proofs and reject incomplete or vacuous reports."""
import argparse
import json
from pathlib import Path
import re
import subprocess

BASE = "TerminalPayableProof"
AMOUNT = "SettlementAmountProof"
HANDOFF = "RouterHandoffProof"
# Each group is tied to its own contract, selected properties and solver budget.
GROUPS = {
    "refund": (BASE, ["check_refundDirect", "check_refundFalse", "check_refundRevert"], "z3", 30),
    "void": (BASE, ["check_void"], "z3", 30),
    "sequence": (BASE, ["check_newDebtAfterClaim"], "z3", 30),
    "allocations": ("AllocationPayableProof", ["check_settleWithAllocations"], "z3", 30),
    "controls": (BASE, ["control_grossInsteadOfNet", "control_fullStakeForPartialRefund",
                        "control_voidCreditedTwice"], "z3", 30),
    "handoff": (HANDOFF, ["check_forward"], "combined", 90),
    "bankDirect": (AMOUNT, ["check_amountDirect"], "z3", 90),
    "bankFalse": (AMOUNT, ["check_amountFalse"], "combined", 90),
    "bankRevert": (AMOUNT, ["check_amountRevert"], "combined", 90),
}
CONCRETE = {
    "forge": (BASE, "^test_", {
        "test_newDebtAfterClaim", "test_noCreditEventOnDirectPayment", "test_noCreditEventOnZeroRefusal",
        "test_refundCreditEvent", "test_refundFull", "test_refundPartial", "test_refundZero",
        "test_settleAtCost", "test_settleCreditEvent", "test_settleDirect", "test_settleWithFeeAndXP",
        "test_settleZero", "test_voidAccepting", "test_voidCreditEvent", "test_voidRefusing"}),
    "bank-witness": (AMOUNT, "^test_amount", {"test_amountDirect", "test_amountFalse", "test_amountRevert"}),
    "handoff-witness": (HANDOFF, "^test_forward", {"test_forwardEmpty", "test_forwardFeeAndXP"}),
}


def inspect(directory):
    summary = {"concrete": {}, "properties": {}}
    for group, (_, _, witnesses) in CONCRETE.items():
        log = (directory / f"{group}.log").read_text()
        found = re.findall(r"\[PASS\] (test_\w+)\(", log)
        if set(found) != witnesses or len(found) != len(witnesses) or f"{len(found)} tests passed, 0 failed, 0 skipped" not in log:
            raise ValueError(f"{group}: concrete inventory")
        summary["concrete"][group] = sorted(found)
    for group, (contract, names, _, _) in GROUPS.items():
        data = json.loads((directory / f"{group}.json").read_text())
        negative = group == "controls"
        contracts = data["test_results"]
        if len(contracts) != 1 or next(iter(contracts)).split(":")[-1] != contract or data["exitcode"] != int(negative):
            raise ValueError(f"{group}: contract or process status")
        rows = next(iter(contracts.values()))
        if len(rows) != len(names) or {r["name"].split("(")[0] for r in rows} != set(names):
            raise ValueError(f"{group}: property inventory")
        for row in rows:
            total, normal, blocked = row["num_paths"]
            if row["exitcode"] != int(negative) or blocked or row["num_bounded_loops"]:
                raise ValueError(f"{row['name']}: incomplete exploration or unexpected outcome")
            if negative:
                if row["num_models"] < 1 or not row["models"] or not all(m["is_valid"] is True for m in row["models"]):
                    raise ValueError("missing valid counterexample")
            elif normal < (1 if group == "sequence" else 2) or row["num_models"]:
                raise ValueError(f"{row['name']}: lacks a normal witness or has a counterexample")
            summary["properties"][row["name"]] = {
                "paths": total, "normal": normal, "blocked": blocked, "boundedLoops": row["num_bounded_loops"],
                "validCounterexamples": row["num_models"], "seconds": row["time"][0],
            }
    return summary


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("project", type=Path)
    parser.add_argument("reports", type=Path)
    parser.add_argument("--z3", required=True)
    args = parser.parse_args()
    project = args.project.resolve()
    if any((d / ".env").exists() for d in (project, *project.parents)):
        raise ValueError("use an isolated project with no ancestor .env")
    reports = args.reports.resolve()
    reports.mkdir()
    commands = []

    def run(cmd, filename, expected):
        commands.append(cmd)
        with (reports / filename).open("x") as dest:
            result = subprocess.run(cmd, cwd=project, stdout=dest, stderr=subprocess.STDOUT)
        if result.returncode != expected:
            raise ValueError(f"{filename}: exit {result.returncode}, expected {expected}")

    for group, (contract, pattern, _) in CONCRETE.items():
        run(["forge", "test", "--offline", "--match-contract", f"^{contract}$",
             "--match-test", pattern, "-vv"], f"{group}.log", 0)
    for group, (contract, names, solver, seconds) in GROUPS.items():
        binary = args.z3 if solver == "z3" else str(Path(__file__).resolve().with_name("solver.py"))
        cmd = ["halmos", "--contract", f"^{contract}$", "--match-test", "^(" + "|".join(names) + ")\\(",
               "--loop", "48", "--no-status", "--panic-error-codes", "*", "--solver-command", binary,
               "--solver-timeout-branching", "100ms", "--solver-timeout-assertion", f"{seconds}s"]
        if seconds == 90:
            cmd += ["--solver-threads", "3"]
        run(cmd + ["--json-output", str(reports / f"{group}.json"), "-vv"], f"{group}.log", int(group == "controls"))
    summary = inspect(reports)
    summary["commands"] = commands
    (reports / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")


if __name__ == "__main__":
    main()
