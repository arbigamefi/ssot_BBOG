"""Match freshly rebuilt deployment runtimes with the sealed Base mainnet receipt inventory."""
import hashlib
import json
from pathlib import Path
import subprocess
from eth_hash.auto import keccak

REV = "579058d3fa8e615d71a6b6444996ed564ed4e5b1"
SEAL = "2f2ce745a28823f27ebb98fee040cf52dc0db9364ae9f1370298c81fb67a6d47"
LINK = "0x88Fb150BDc53A65fe94Dea0c9BA0a6dAf8C6e196"
CORE = dict(governanceTimelock="GovernanceTimelock", vrfHub="VRFHub", gameHub="GameHub",
            settlementRouter="SettlementRouter", poolRegistry="PoolRegistry", refRegistry="ReferralRegistry",
            refEngine="DefaultReferralEngine", poolBank_0="Bank", poolVault_0="LiquidityVault")

def identity(deployment, release, out, fixtures=None):
    manifest = (deployment / "EVIDENCE.sha256").read_bytes()
    if hashlib.sha256(manifest).hexdigest() != SEAL:
        raise ValueError("deployment manifest")
    members = {n.removeprefix("./"):h for h,n in (row.split(maxsplit=1) for row in manifest.decode().splitlines())}
    def sealed(n):
        data = (deployment/n).read_bytes()
        if hashlib.sha256(data).hexdigest() != members[n]:
            raise ValueError(n)
        return json.loads(data)
    snap = sealed("preflight-r3/deployments/latest-v16.json")
    rows = sealed("receipt-reconciliation-r3/runtime-checks.json")
    spec = json.loads(subprocess.check_output(["git","-C",release,"show",REV+":script/release/first-callback-domain-8453.json"]))
    fields = dict(snap, wrapperLink=LINK)
    result = {}
    for r in rows:
        k = r["key"]
        name = CORE.get(k, k.removeprefix("module")+"Module")
        data = json.loads((out/(name+".sol")/(name+".json")).read_text())["deployedBytecode"]
        code = bytearray.fromhex(data["object"].removeprefix("0x"))
        groups = spec["coreRuntimes"].get(name,{}).get("immutables",[])
        offsets = [sorted(item["start"] for item in g) for g in data.get("immutableReferences",{}).values()]
        if sorted(offsets) != sorted(sorted(g["offsets"]) for g in groups):
            raise ValueError(name+" immutable slots")
        for g in groups:
            f = g["value"]; value = fields[f] if f in fields else fields[f+"_0"]
            word = (int(value,0) if isinstance(value,str) else value).to_bytes(32,"big")
            for i in g["offsets"]:
                if code[i:i+32] != bytes(32): raise ValueError("nonblank immutable field")
                code[i:i+32] = word
        digest = "0x"+keccak(bytes(code)).hex()
        if not (r["matchesSnapshot"] and snap[k].lower()==r["address"].lower() and len(code)==r["runtimeBytes"]
                and digest==r["keccak256"]==snap["codeHash_"+k]): raise ValueError(k)
        if fixtures is not None and k == "vrfHub":
            path = fixtures / "VrfCode.sol"
            path.write_text("// SPDX-License-Identifier: UNLICENSED\npragma solidity 0.8.37;\n"
                            "library VrfCode { function runtime() internal pure returns (bytes memory) { return hex\""
                            + code.hex() + "\"; } }\n")
        result[k] = {"address":snap[k],"keccak256":digest,"bytes":len(code)}
    if len(result)!=17 or set(result)!=set(CORE)|set(spec["moduleCodeHashes"]): raise ValueError("inventory")
    return result

if __name__=="__main__":
    import sys
    print(json.dumps(identity(*map(Path,sys.argv[1:])),indent=2))
