#!/usr/bin/env python3
"""Discharge unchanged Halmos safety queries; leave SAT models and final status to Z3."""
from pathlib import Path
import os
import subprocess
import sys


def bitvector_check(query):
    import bitwuzla
    text = query.read_text().rstrip()
    # Only omit model printing. Refuse any other suffix or additional solver command.
    if not text.endswith("(check-sat)\n(get-model)") or text.count("(check-sat)") != 1 or text.count("(get-model)") != 1:
        raise ValueError("unexpected Halmos SMT query")
    parser = bitwuzla.Parser(bitwuzla.TermManager(), bitwuzla.Options(), "smt2")
    parser.parse(text.removesuffix("(get-model)"), parse_file=False)


def unsatisfiable(cmd, seconds):
    try:
        result = subprocess.run(cmd, capture_output=True, timeout=seconds)
    except subprocess.TimeoutExpired:
        return False
    # Yices may report a second line because the input also requests a model on UNSAT.
    return result.stdout.splitlines()[:1] == [b"unsat"]


if __name__ == "__main__":
    query = Path(sys.argv[-1])
    if sys.argv[1] == "--bitvector":
        bitvector_check(query)
    elif (unsatisfiable(["yices-smt2", str(query)], 2) or
          unsatisfiable([sys.executable, __file__, "--bitvector", str(query)], 20 if ".refined." in query.name else 3)):
        print("unsat")
    else:
        os.execvp("z3", ["z3", str(query)])
