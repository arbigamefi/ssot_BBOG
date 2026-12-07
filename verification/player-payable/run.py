"""Run the positive suite and falsify explicitly selected negative controls offline."""

import argparse
import json
from pathlib import Path
import re
import subprocess


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("project", type=Path)
    parser.add_argument("reports", type=Path)
    parser.add_argument("--solver", required=True)
    args = parser.parse_args()
    project = args.project.resolve()
    if any((directory / ".env").exists() for directory in (project, *project.parents)):
        raise ValueError("the verification project needs an isolated directory with no ancestor .env")
    reports = args.reports.resolve()
    reports.mkdir()
    identity = json.loads((project / "identity.json").read_text())
    common = ["halmos", "--contract", "PlayerPayableProof", "--no-status", "--solver-command", args.solver,
              "--solver-timeout-assertion", "30s", "--solver-timeout-branching", "5s", "--panic-error-codes", "*"]
    summary = {"identity": identity, "commands": [], "results": {}}

    def run(cmd, log):
        summary["commands"].append(cmd)
        with (reports / log).open("x") as out:
            return subprocess.run(cmd, cwd=project, stdout=out, stderr=subprocess.STDOUT, timeout=300).returncode

    if run(["forge", "test", "--offline", "--match-contract", "PlayerPayableProof",
            "--match-test", "^test_", "-vv"], "forge.log") != 0:
        raise ValueError("concrete witnesses failed")
    witnesses = set(re.findall(r"\[PASS\] (test_\w+)\(", (reports / "forge.log").read_text()))
    if witnesses != {"test_success", "test_selfClaim", "test_falseReturn", "test_tokenRevert", "test_repeat"}:
        raise ValueError("missing concrete witnesses")
    summary["witnesses"] = sorted(witnesses)
    groups = {"proof": {"check_success", "check_refusal", "check_repeat"},
              "controls": {"control_unreducedTotal", "control_paidCallerInstead",
                           "control_rejectedClaimErasedDebt", "control_secondPayment"}}
    for group, names in groups.items():
        positive = group == "proof"
        report = reports / f"{group}.json"
        cmd = common + ["--match-test", "^check_" if positive else "^control_",
                        "--json-output", str(report), "-vvvv" if positive else "-vv"]
        exitcode = run(cmd, f"{group}.log")
        data = json.loads(report.read_text())
        rows = next(iter(data["test_results"].values()))
        if (len(data["test_results"]) != 1 or len(rows) != len(names)
                or {r["name"].split("(")[0] for r in rows} != names
                or (exitcode == 0) != positive or (data["exitcode"] == 0) != positive):
            raise ValueError(f"unexpected {group} inventory or status")
        for row in rows:
            name = row["name"].split("(")[0]
            total, normal, blocked = row["num_paths"]
            required_normal = 2 if name == "check_refusal" else 1
            if (blocked or row["num_bounded_loops"] or
                    (positive and (normal < required_normal or row["exitcode"] != 0 or row["num_models"] != 0)) or
                    (not positive and (row["exitcode"] != 1 or not row["models"] or
                                       not all(m.get("is_valid") is True for m in row["models"])))):
                raise ValueError(f"unexpected solver outcome: {row['name']}")
            summary["results"][row["name"]] = dict(exitcode=row["exitcode"], explored=total, normal=normal,
                                                     blocked=blocked, models=row["num_models"],
                                                     boundedLoops=row["num_bounded_loops"])
    (reports / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(f"{len(witnesses)} concrete witnesses; 3 symbolic checks; 4 falsified controls")


if __name__ == "__main__":
    main()
