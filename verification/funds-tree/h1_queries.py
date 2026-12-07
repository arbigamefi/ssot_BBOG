"""Discharge a fresh H1 query by exhaustively splitting a single eight-bit subexpression."""
from hashlib import sha256
from pathlib import Path
import re
import shutil

import z3
from z3.z3util import get_vars


def discharge(log, destination):
    plain = re.sub(r"\x1b\[[0-9;]*m", "", log)
    locations = re.findall(r"Timeout queries saved in:\s*(/[^\s]+)", plain)
    if len(locations) != 1:
        raise ValueError("missing unique fresh Halmos timeout directory")
    queries = sorted(Path(locations[0]).glob("*.smt2"))
    if not queries:
        raise ValueError("empty residual inventory")
    destination.mkdir()
    results = {}
    for q in queries:
        shutil.copyfile(q, destination / q.name)
        assertions = z3.parse_smt2_file(str(q))
        last = z3.simplify(assertions[-1], som=True, sort_sums=True)
        parts = [v for v in get_vars(last) if re.fullmatch(r"p_amount_uint8_[a-z0-9]+_[0-9]+", str(v))]
        if len(parts) != 1 or parts[0].size() != 256:
            raise ValueError(f"unsupported residual {q.name}")
        byte = z3.Extract(7, 0, parts[0])
        for value in range(256):
            expr = z3.substitute(last, (byte, z3.BitVecVal(value, 8)))
            if not z3.is_false(z3.simplify(expr, som=True, sort_sums=True)):
                raise ValueError(f"unresolved {q.name}, byte={value}")
        results[q.name] = {"sha256": sha256(q.read_bytes()).hexdigest(),
                           "originalAssertions": len(assertions), "contradictoryAssertion": len(assertions)-1,
                           "cases": 256, "subexpression":byte.sexpr()}
    return results
