"""Verify release inputs and materialize the isolated, offline Halmos project."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess

from eth_hash.auto import keccak


REVISION = "579058d3fa8e615d71a6b6444996ed564ed4e5b1"
BANK_HASH = "0x3983c8a2e88f9abcb28faae97d70df8418c479ec1ccb659a2e77db8f84a24b22"
HERE = Path(__file__).resolve().parent


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(raw):
    return "0x" + keccak(raw).hex()


def main():
    parser = argparse.ArgumentParser()
    for name in ("repo", "checkout", "solc", "infura", "alchemy", "output"):
        parser.add_argument(name, type=Path)
    a = parser.parse_args()
    paths = [a.repo, a.checkout, a.solc, a.infura, a.alchemy, a.output]
    require(all(p.is_absolute() for p in paths), "use absolute paths")
    sealed = a.repo / "dist/base-mainnet-deployment-20261108T094225Z"
    manifest = {path.removeprefix("./"): h for h, path in
                (line.split(maxsplit=1) for line in (sealed / "EVIDENCE.sha256").read_text().splitlines())}

    def sealed_json(name):
        raw = (sealed / name).read_bytes()
        require(sha256(raw).hexdigest() == manifest[name], name)
        return json.loads(raw)

    snap = sealed_json("preflight-r3/deployments/latest-v16.json")
    row, = [x for x in sealed_json("receipt-reconciliation-r3/runtime-checks.json") if x["key"] == "poolBank_0"]
    domain = json.loads(subprocess.check_output(["git", "-C", str(a.repo), "show",
                                                REVISION + ":script/release/first-callback-domain-8453.json"]))
    bank = domain["coreRuntimes"]["Bank"]
    first, second = [json.loads(p.read_text()) for p in (a.infura, a.alchemy)]
    require(first["provider"] == "infura" and second["provider"] == "alchemy", "provider identity")
    for key in ("chain", "bank", "block", "blockHash", "code"):
        require(first[key] == second[key], key)
    require(first["chain"] == snap["chainId"] == 8453 and
            first["block"] <= min(first["finalizedHead"], second["finalizedHead"]), "chain/finality")
    require(first["bank"].lower() == row["address"].lower() == snap["poolBank_0"].lower(), "Bank address")
    code = bytes.fromhex(first["code"].removeprefix("0x"))
    require(row["matchesSnapshot"] and digest(code) == row["keccak256"] == BANK_HASH, "runtime hash")
    require(len(code) == bank["runtimeBytes"] == row["runtimeBytes"], "runtime size")
    normalized = bytearray(code)
    for group in bank["immutables"]:
        value = snap[group["value"] + "_0"]
        word = (int(value, 16) if isinstance(value, str) else value).to_bytes(32, "big")
        for pos in group["offsets"]:
            require(code[pos:pos + 32] == word, f"immutable {pos}")
            normalized[pos:pos + 32] = bytes(32)
    require(digest(normalized) == bank["keccakWithImmutablesZeroed"], "certified normalized runtime")
    revision = subprocess.check_output(["git", "-C", str(a.checkout), "rev-parse", "HEAD"], text=True).strip()
    require(revision == REVISION, "release checkout")
    artifact = json.loads((a.checkout / "out/Bank.sol/Bank.json").read_text())
    meta = artifact["metadata"]
    require(bytes.fromhex(artifact["deployedBytecode"]["object"][2:]) == normalized, "release artifact")
    compiler = subprocess.check_output([str(a.solc), "--version"], text=True)
    require("0.8.37+commit.f401782d" in compiler, "compiler version")
    settings = meta["settings"].copy()
    del settings["compilationTarget"]
    require(settings["optimizer"] == {"enabled": True, "runs": 500} and settings["viaIR"]
            and settings["evmVersion"] == "cancun", "compiler settings")
    settings["outputSelection"] = {"src/core/Bank.sol": {"Bank": ["storageLayout", "evm.deployedBytecode"]}}
    sources = {}
    for name, details in meta["sources"].items():
        require(name.endswith(".sol") and ".." not in Path(name).parts and not Path(name).is_absolute(), "source path")
        raw = (a.checkout / name).read_bytes()
        require(digest(raw) == details["keccak256"], name)
        sources[name] = {"content": raw.decode()}
    request = {"language": "Solidity", "sources": sources, "settings": settings}
    result = json.loads(subprocess.check_output([str(a.solc), "--standard-json"], input=json.dumps(request).encode()))
    contract = result["contracts"]["src/core/Bank.sol"]["Bank"]
    bytecode = contract["evm"]["deployedBytecode"]
    require(bytes.fromhex(bytecode["object"]) == normalized, "rebuilt Bank")
    offsets = sorted(tuple(sorted(ref["start"] for ref in group)) for group in bytecode["immutableReferences"].values())
    require(offsets == sorted(tuple(sorted(g["offsets"])) for g in bank["immutables"]), "compiler immutable offsets")
    slots = {v["label"]: int(v["slot"]) for v in contract["storageLayout"]["storage"]}
    directory = a.output
    directory.mkdir()
    (directory / "src").mkdir()
    (directory / "test").mkdir()
    (directory / "src/BankFixture.sol").write_text(
        "// SPDX-License-Identifier: UNLICENSED\npragma solidity 0.8.37;\nlibrary BankFixture {\n"
        f"    uint256 internal constant DEBTS = {slots['playerPayable']};\n"
        f"    uint256 internal constant TOTAL = {slots['playerPayableTotal']};\n"
        f'    function runtime() internal pure returns (bytes memory) {{ return hex"{code.hex()}"; }}\n}}\n')
    (directory / "foundry.toml").write_text(
        "[profile.default]\nsolc = " + json.dumps(str(a.solc)) +
        '\nevm_version = "cancun"\nvia_ir = true\noptimizer = true\noptimizer_runs = 500\noffline = true\n')
    shutil.copyfile(HERE / "PlayerPayable.t.sol", directory / "test/PlayerPayable.t.sol")
    report = dict(chain=8453, block=first["block"], blockHash=first["blockHash"], bank=row["address"],
                  codehash=digest(code), runtimeBytes=len(code), normalizedHash=digest(normalized),
                  immutableGroups=len(offsets), immutableWords=sum(map(len, offsets)), checkedSources=len(sources),
                  revision=revision, solcSha256=sha256(a.solc.read_bytes()).hexdigest(),
                  playerPayableSlot=slots["playerPayable"], totalSlot=slots["playerPayableTotal"])
    (directory / "identity.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report))


if __name__ == "__main__":
    main()
