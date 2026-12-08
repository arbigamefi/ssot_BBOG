"""Inventory Bank debt writes in the same source set that rebuilt the deployed runtime."""
from pathlib import Path
import json
import subprocess

from eth_hash.auto import keccak


def inventory(release, solc):
    name = "src/core/Bank.sol"
    artifact = json.loads((release / "out/Bank.sol/Bank.json").read_text())
    meta = artifact["metadata"]
    sources = {}
    for path, pin in meta["sources"].items():
        if not path.endswith(".sol") or Path(path).is_absolute() or ".." in Path(path).parts:
            raise ValueError(path)
        raw = (release / path).read_bytes()
        if "0x" + keccak(raw).hex() != pin["keccak256"]:
            raise ValueError(path)
        sources[path] = {"content": raw.decode()}
    settings = dict(meta["settings"])
    settings.pop("compilationTarget")
    settings["outputSelection"] = {name: {"": ["ast"]}}
    req = {"language": "Solidity", "sources": sources, "settings": settings}
    data = json.loads(subprocess.check_output([solc, "--standard-json"], input=json.dumps(req).encode()))
    contract, = [c for c in data["sources"][name]["ast"]["nodes"] if c.get("name") == "Bank"]
    targets = {v["id"]: v["name"] for v in contract["nodes"]
               if v.get("name") in ("playerPayable", "playerPayableTotal")}
    if set(targets.values()) != {"playerPayable", "playerPayableTotal"}:
        raise ValueError("declarations")
    src = sources[name]["content"].encode()
    def snippet(node):
        start, length, _ = map(int, node["src"].split(":"))
        return src[start:start + length].decode()

    writes = {}
    def walk(node, parents, fn):
        if isinstance(node, list):
            for x in node:
                walk(x, parents, fn)
            return
        if not isinstance(node, dict):
            return
        typ = node.get("nodeType")
        if typ == "FunctionDefinition":
            fn = node["name"]
        if typ == "InlineAssembly":
            raise ValueError("unexpected assembly in Bank body")
        ref = targets.get(node.get("referencedDeclaration"))
        if typ == "Identifier" and ref:
            lhs, outer = node, parents[-1]
            if ref == "playerPayable":
                if outer["nodeType"] != "IndexAccess" or outer["baseExpression"]["id"] != node["id"]:
                    raise ValueError("debt mapping escaped indexing")
                lhs, outer = outer, parents[-2]
            if outer["nodeType"] == "UnaryOperation":
                raise ValueError("unexpected unary use of debt")
            if outer["nodeType"] == "Assignment" and lhs["id"] == outer["leftHandSide"]["id"]:
                writes.setdefault(fn, []).append(snippet(outer))
        for x in node.values():
            if isinstance(x, (list, dict)):
                walk(x, parents + [node], fn)
    walk(contract, [], None)
    expected = {
        "_payPlayer": ["playerPayable[player] += amount", "playerPayableTotal += amount"],
        "voidBet": ["playerPayable[player] += stake", "playerPayableTotal += stake"],
        "claimPlayerPayable": ["playerPayable[player] = 0", "playerPayableTotal -= amount"],
    }
    if writes != expected:
        raise ValueError(writes)
    return {"bankSourceKeccak": meta["sources"][name]["keccak256"], "directDebtWrites": writes,
            "scope": "Bank contract body; public-entry behavior independently checked on the deployed runtime"}
