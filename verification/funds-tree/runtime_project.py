"""Prepare the artifact-bound runtime project from the sealed Stage A input."""
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
from eth_hash.auto import keccak

REVISION = "579058d3fa8e615d71a6b6444996ed564ed4e5b1"
HERE = Path(__file__).resolve().parent
TARGET = "0xf0505760f8e870c7f22d8928d17d20b338671e5be7a7620b3b755b4ef0ce6eb7"


def prepare(stage_a, release, destination, solc):
    if destination.exists() or any((d/".env").exists() for d in (destination,*destination.parents)):
        raise ValueError("a fresh isolated project is required")
    if sha256((stage_a/"EVIDENCE.sha256").read_bytes()).hexdigest() != "c713e947b753710c054848eaa2cd3e94a57fc7f11617319a8ec4d20176c65ed6":
        raise ValueError("Stage A terminal seal")
    subprocess.run(["shasum","-a","256","-c","EVIDENCE.sha256"],cwd=stage_a,check=True,stdout=subprocess.DEVNULL)
    if subprocess.check_output(["git","-C",release,"rev-parse","HEAD"],text=True).strip() != REVISION:
        raise ValueError("deployment revision")
    source = stage_a/"project"
    shutil.copytree(source,destination)
    for path in [destination,*destination.rglob("*")]:
        path.chmod(path.stat().st_mode | 0o200)
    for name in ("FundsRuntime","H1Runtime","ReferralRuntime"):
        shutil.copyfile(HERE/(name+".t.sol"),destination/"test"/(name+".t.sol"))
    for n in ("src/engines/referral/IReferralEngine.sol","src/core/interfaces/SSOTTypes.sol"):
        dst=destination/n
        dst.parent.mkdir(exist_ok=True,parents=True)
        dst.write_bytes(subprocess.check_output(["git","-C",release,"show",REVISION+":"+n]))
    artifact=json.loads((release/"out/DefaultReferralEngine.sol/DefaultReferralEngine.json").read_text())
    obj=artifact["deployedBytecode"]["object"].removeprefix("0x")
    if len(obj)!=2148*2 or "0x"+keccak(bytes.fromhex(obj)).hex()!=TARGET:
        raise ValueError("referral engine deployment hash")
    (destination/"src/RefEngineFixture.sol").write_text(
        '// SPDX-License-Identifier: UNLICENSED\npragma solidity 0.8.37;\n'
        'library RefEngineFixture { function runtime() internal pure returns(bytes memory) { return hex"'+obj+'"; } }\n')
    cfg=destination/"foundry.toml"
    cfg.write_text("\n".join("solc = "+json.dumps(str(solc)) if l.startswith("solc = ") else l
                            for l in cfg.read_text().splitlines())+"\n")
