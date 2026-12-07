"""Extend a copy of the sealed claim proof with authenticated Router and Vault code."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess

from eth_hash.auto import keccak


def require(test, message):
    if not test:
        raise ValueError(message)


def main():
    parser = argparse.ArgumentParser()
    for name in ("repo", "release", "output"):
        parser.add_argument(name, type=Path)
    a = parser.parse_args()
    base = a.repo / "dist/mainnet-stage-a-player-claims-2026-12-02"
    require(sha256((base / "EVIDENCE.sha256").read_bytes()).hexdigest() ==
            "a15fa1c060a576a17653651fe14bea2537b6ba1d7b6b6ed9402b3beffab52ebf", "claim seal")
    subprocess.run(["shasum", "-a", "256", "-c", "EVIDENCE.sha256"], cwd=base,
                   stdout=subprocess.DEVNULL, check=True)
    report = json.loads((base / "project/identity.json").read_text())
    rev = report["revision"]
    require(subprocess.check_output(["git", "-C", str(a.release), "rev-parse", "HEAD"], text=True).strip()
            == rev, "deployed revision")
    deploy = a.repo / "dist/base-mainnet-deployment-20261108T094225Z"
    manifest = {p.removeprefix("./"): h for h, p in (line.split(maxsplit=1) for line in
                (deploy / "EVIDENCE.sha256").read_text().splitlines())}

    def read(name):
        raw = (deploy / name).read_bytes()
        require(sha256(raw).hexdigest() == manifest[name], name)
        return json.loads(raw)

    snapshot = read("preflight-r3/deployments/latest-v16.json")
    rows = read("receipt-reconciliation-r3/runtime-checks.json")
    domains = json.loads(subprocess.check_output(["git", "-C", str(a.release), "show",
                        rev + ":script/release/first-callback-domain-8453.json"]))["coreRuntimes"]
    out = a.output
    shutil.copytree(base / "project", out)
    for p in out.rglob("*"):
        p.chmod(0o755 if p.is_dir() else 0o644)
    out.chmod(0o755)
    report["additionalRuntimes"] = {}
    for name, key in (("SettlementRouter", "settlementRouter"), ("LiquidityVault", "poolVault_0")):
        row, = [r for r in rows if r["key"] == key]
        domain = domains[name]
        artifact = a.release / f"out/{name}.sol/{name}.json"
        code = bytearray.fromhex(json.loads(artifact.read_text())["deployedBytecode"]["object"][2:])
        require("0x" + keccak(bytes(code)).hex() == domain["keccakWithImmutablesZeroed"], name)
        for group in domain["immutables"]:
            field = group["value"]
            val = snapshot[field] if field in snapshot else snapshot[field + "_0"]
            for pos in group["offsets"]:
                require(code[pos:pos + 32] == bytes(32), "unexpected immutable")
                code[pos:pos + 32] = int(val, 16).to_bytes(32, "big")
        require(row["matchesSnapshot"] and row["address"].lower() == snapshot[key].lower() and
                len(code) == row["runtimeBytes"] and "0x" + keccak(bytes(code)).hex() == row["keccak256"], key)
        (out / f"src/{name}Fixture.sol").write_text(
            "// SPDX-License-Identifier: UNLICENSED\npragma solidity 0.8.37;\n" +
            f'library {name}Fixture {{ function runtime() internal pure returns(bytes memory) {{ return hex"{code.hex()}"; }} }}\n')
        report["additionalRuntimes"][name] = row
    (out / "identity.json").write_text(json.dumps(report, indent=2) + "\n")
    with (out / "foundry.toml").open("a") as f:
        f.write("code_size_limit = 150000\n")
    for name in ("TerminalPayable.t.sol", "AllocationPayable.t.sol", "SettlementAmount.t.sol", "RouterHandoff.t.sol", "TurnoverSettlement.t.sol"):
        shutil.copyfile(Path(__file__).with_name(name), out / "test" / name)
    shutil.copyfile(Path(__file__).with_name("turnover.smt2"), out / "turnover.smt2")


if __name__ == "__main__":
    main()
