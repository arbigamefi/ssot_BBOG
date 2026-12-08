"""Read a pinned commit via Git and run the deployment compiler's AST front end."""
import hashlib
import json
import subprocess
import tomllib
from pathlib import Path
REV = "579058d3fa8e615d71a6b6444996ed564ed4e5b1"

def git(repo,*args):
    return subprocess.check_output(["git","-C",repo,*args])

def parse(release,solc,layouts=None):
    lock = dict(l.split("=",1) for l in git(release,"show",REV+":deps.lock").decode().splitlines() if l and not l.startswith("#"))
    assert hashlib.sha256(solc.read_bytes()).hexdigest() in (lock["SOLC_MACOSX_AMD64_SHA256"],lock["SOLC_LINUX_AMD64_SHA256"])
    paths=git(release,"ls-tree","--name-only","-r",REV,"src").decode().splitlines()
    source={p:git(release,"show",REV+":"+p) for p in paths if p.endswith(".sol")}
    config=tomllib.loads(git(release,"show",REV+":foundry.toml").decode())["profile"]["default"]
    data={"language":"Solidity","sources":{p:{"content":b.decode()} for p,b in source.items()},
          "settings":{"remappings":config["remappings"],"evmVersion":"cancun","viaIR":True,"optimizer":{"enabled":True,"runs":500},"outputSelection":{"*":{"":["ast"],"*":["storageLayout"] if layouts is not None else []}}}}
    output=json.loads(subprocess.check_output([solc,"--base-path",release,"--standard-json"],input=json.dumps(data).encode()))
    errors=[x["formattedMessage"] for x in output.get("errors",[]) if x["severity"]=="error"]
    if errors: raise ValueError(errors)
    if layouts is not None:
        contracts={"Bank","GameHub","SettlementRouter","VRFHub","LiquidityVault"}
        storage={name:obj["storageLayout"] for path,vals in output["contracts"].items() if path in source for name,obj in vals.items() if name in contracts}
        assert storage.keys()==contracts
        layouts.write_text(json.dumps(storage,indent=2,sort_keys=True)+"\n")
    return source,{p:v["ast"] for p,v in output["sources"].items() if p in source}
