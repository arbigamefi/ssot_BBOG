"""Check the production bit-count constants and Keno table over their complete admitted domains."""
import json
from pathlib import Path
import re
import subprocess
import sys

from game_rules import kfactor
from identity import REV

def verify(release):
    report={}
    for game,width in (("Roulette",37),("Keno",15)):
        path=f"src/modules/{game.lower()}/{game}Module.sol"
        src=subprocess.check_output(["git","-C",release,"show",REV+":"+path],text=True)
        if "return ((uint256(numbers) * POPCNT_MULT) & POPCNT_MASK) % POPCNT_MODULO;" not in src:
            raise ValueError("unexpected population-count operation")
        mult,mask,mod=[int(re.search(k+r"\s*=\s*(0x[0-9a-fA-F]+)\s*;",src)[1],16)
                       for k in ("POPCNT_MULT","POPCNT_MASK","POPCNT_MODULO")]
        occupied=0
        for i in range(width):
            column=mult<<i
            assert not (column & occupied) and column.bit_length()<=256
            assert (column & mask)%mod==1
            occupied|=column
        # All subsets add without carries; after the mask, modulo is additive
        # and any subset contains fewer than mod bits. No enumeration of 2^37 inputs.
        assert width < mod
        report[game]={"disjointColumns":width,"maxProductBits":occupied.bit_length(),"modulus":mod}
        if game=="Keno":
            tab={}
            for n,body in re.findall(r"if \(played == (\d+)\) \{([^}]+)\}",src):
                tab[int(n)]={int(k):int(v) for k,v in re.findall(r"if \(matchCount == (\d+)\) return (\d+);",body)}
            expected={n:{k:kfactor(n,k) for k in range(n+1)} for n in range(1,6)}
            assert tab==expected and all(max(row.values())==row[n] for n,row in tab.items())
            report[game]["verifiedFactors"]=sum(map(len,tab.values()))
    return report

if __name__=="__main__":
    print(json.dumps(verify(Path(sys.argv[1])),indent=2))
