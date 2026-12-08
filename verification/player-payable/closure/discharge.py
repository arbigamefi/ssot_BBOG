"""Replay all twelve archived residual queries for the arithmetic-hint Halmos runs."""
from hashlib import sha256
import json
from pathlib import Path
import subprocess

import z3


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def prove_division(query):
    # The last assertion is a failing checked-multiply guard. Extracting the
    # divisor only chooses an instantiation of a universally quantified lemma.
    # Both implications below are separately checked by Z3 on the original AST.
    assertions = list(z3.parse_smt2_file(str(query)))
    comparison = assertions[-1].arg(0).arg(1)
    division = comparison.arg(0).arg(2)
    if division.decl().kind() != z3.Z3_OP_BUDIV:
        raise ValueError("expected the unsigned division in a refined query")
    u = division.arg(1)
    k = comparison.arg(1).as_long()
    if u.size() != 256 or k not in (200, 5000):
        raise ValueError("not an instance of StageA.feeDiv")
    zero = z3.BitVecVal(0, 256)
    c = z3.BitVecVal(k, 256)
    bound = z3.ULE(u, 2**96 - 1)
    # Exact statement of StageA.feeDiv under the EVM DIV zero-divisor convention.
    lemma = z3.Implies(bound, z3.Or(u == zero, z3.If(u == zero, zero, z3.UDiv(c * u, u)) == c))

    def unsat(xs):
        solver = z3.Solver()
        solver.set(timeout=30000)
        solver.add([z3.simplify(x, som=True, sort_sums=True) for x in xs])
        status = solver.check()
        if status != z3.unsat:
            raise ValueError(f"{query.name}: {status}")

    # A contradiction from a subset of assertions excludes the full path.
    # These suffixes retain the symbolic bounds and the original failing guard.
    prefix = assertions[-32:-1]
    unsat([*prefix, z3.Not(bound)])
    unsat([bound, lemma, assertions[-1]])
    return {"rate": k, "width": u.size(), "premise": "unsat", "violationWithLemma": "unsat"}


def replay(attempts, yices, z3_binary, lemma_input):
    lemma = subprocess.run([z3_binary, str(lemma_input)], check=True, capture_output=True, text=True, timeout=30)
    if lemma.stdout.strip() != "unsat":
        raise ValueError("turnover lemma")
    previous = json.loads((attempts / "additional-query-checks.json").read_text())
    rows = {}
    for mode in ("Direct", "False", "Revert"):
        path = attempts / ("route" + mode)
        raw = json.loads((path / "halmos.json").read_text())
        row, = next(iter(raw["test_results"].values()))
        queries = sorted((path / "unresolved").glob("*.smt2"))
        if (row["name"].split("(")[0] != "check_route" + mode or raw["exitcode"] != 1 or row["exitcode"] != 2
                or row["num_paths"][1] == 0 or row["num_paths"][2] or row["num_models"] or row["num_bounded_loops"]
                or len(queries) != 4):
            raise ValueError(f"unexpected archived result in {path.name}")
        for q in queries:
            key = str(q.relative_to(attempts))
            if digest(q) != previous[key]["sha256"]:
                raise ValueError(key)
            if previous[key]["status"] == "unknown":
                proof = prove_division(q)
            elif previous[key]["status"] == "unsat":
                result = subprocess.run([yices, str(q)], capture_output=True, text=True, timeout=120)
                if result.stdout.splitlines()[:1] != ["unsat"]:
                    raise ValueError(f"{key}: {result.stdout[:100]}")
                proof = {"solver": "yices", "result": "unsat"}
            else:
                raise ValueError(f"{key}: unrecognized archived solver status")
            rows[key] = {"sha256": digest(q), **proof}
    if set(rows) != set(previous) or sum("rate" in r for r in rows.values()) != 6:
        raise ValueError("residual inventory")
    return rows
