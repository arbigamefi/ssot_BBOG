"""Check an exact bit-vector instance of Economics.riskDivision against a fresh Halmos query."""
import hashlib
from pathlib import Path
import re
import shutil
import z3
from z3.z3util import get_vars

def discharge(log,dest):
    plain=re.sub(r"\x1b\[[0-9;]*m","",log)
    folder,=re.findall(r"Timeout queries saved in:\s*(/\S+)",plain)
    queries=sorted(Path(folder).glob("*.smt2"))
    if not queries:raise ValueError("empty timeout inventory")
    dest.mkdir()
    out={}
    for q in queries:
        raw=z3.parse_smt2_file(str(q))
        last=z3.simplify(raw[-1],som=True,sort_sums=True)
        stake,=get_vars(last)
        if stake.size()!=256 or not re.fullmatch(r"p_s_uint112_[a-z0-9]+_[0-9]+",str(stake)):
            raise ValueError("not the stake operand")
        for pending in (10000,20000):
            gross=2**104+pending+z3.ZeroExt(144,z3.Extract(111,0,stake))
            bad=z3.simplify(z3.UDiv(6000*gross,gross)!=6000,som=True,sort_sums=True)
            if z3.eq(bad,last):break
        else:raise ValueError("unexpected failing assertion")
        proof=z3.Solver()
        proof.set(timeout=10000)
        proof.add(z3.Or(gross==0,z3.UGE(gross,2**113)))
        if proof.check()!=z3.unsat:raise ValueError("division hypotheses")
        shutil.copyfile(q,dest/q.name)
        out[q.name]={"sha256":hashlib.sha256(q.read_bytes()).hexdigest(),"assertions":len(raw),
                     "guard":"checked product 6000 * gross / gross","priorStake":pending,
                     "premise":"0 < gross < 2^113, negation unsat","lemma":"Economics.riskDivision"}
    return out
