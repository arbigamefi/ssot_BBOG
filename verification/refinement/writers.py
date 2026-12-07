"""Enumerate storage writes and external/internal calls from solc's resolved AST.

Rows retain the statement and controlling predicates. Declaration IDs distinguish
a memory copy from a storage pointer with the same local name.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
from ast_inputs import parse

CONTRACTS=("GameHub","VRFHub","SettlementRouter","Bank","LiquidityVault","LiquidityTree")

def descendants(x):
    if isinstance(x,dict):
        if "nodeType" in x: yield x
        for child in x.values():yield from descendants(child)
    elif isinstance(x,list):
        for child in x:yield from descendants(child)

def inventory(source,asts):
    result={}
    decl={n["id"]:n for ast in asts.values() for n in descendants(ast) if "id" in n}
    for path,ast in asts.items():
        name=Path(path).stem
        if name not in CONTRACTS:continue
        raw=source[path]
        def excerpt(node):
            a,l,_=map(int,node["src"].split(":"))
            return " ".join(raw[a:a+l].decode().split())
        def storage(lv):
            kind=lv["nodeType"]
            if kind in ("IndexAccess","IndexRangeAccess"):return storage(lv["baseExpression"])
            if kind=="MemberAccess":return storage(lv["expression"])
            if kind=="TupleExpression":return any(storage(x) for x in lv["components"] if x)
            if kind=="Identifier":
                d=decl.get(lv["referencedDeclaration"],{})
                return d.get("stateVariable",False) or d.get("storageLocation")=="storage"
            return False
        functions={}
        contract=next(c for c in ast["nodes"] if c.get("name")==name and c["nodeType"]=="ContractDefinition")
        for f in contract["nodes"]:
            if f["nodeType"] not in ("FunctionDefinition","ModifierDefinition") or not f.get("body"):continue
            writes=[];calls=[];exits=[];aliases=[];assembly=[]
            def visit(n,guards=()):
                if not isinstance(n,dict):return
                kind=n.get("nodeType")
                if kind=="IfStatement":
                    cond=excerpt(n["condition"])
                    visit(n["condition"],guards)
                    visit(n["trueBody"],guards+(cond,));visit(n.get("falseBody"),guards+("!("+cond+")",))
                    return
                if kind in ("Assignment","UnaryOperation"):
                    lv=n.get("leftHandSide",n.get("subExpression"))
                    if (kind=="Assignment" or n["operator"] in ("++","--","delete")) and storage(lv):
                        writes.append({"lhs":excerpt(lv),"op":n["operator"],"full":excerpt(n),"if":guards})
                if kind=="VariableDeclarationStatement" and any(v and v.get("storageLocation")=="storage" for v in n["declarations"]):
                    aliases.append(excerpt(n))
                if kind=="FunctionCall":
                    e=n["expression"]; typ=e.get("typeDescriptions",{}).get("typeIdentifier","")
                    if "t_function_" in typ:calls.append({"to":excerpt(e),"if":guards,"code":excerpt(n)})
                if kind in ("RevertStatement","Return"):exits.append({"action":kind,"if":guards})
                if kind=="InlineAssembly":
                    assembly.append([d.get("functionName",{}).get("name") for d in descendants(n) if d.get("nodeType")=="YulFunctionCall"])
                for child in n.values():
                    if isinstance(child,list):
                        for item in child:visit(item,guards)
                    else:visit(child,guards)
            visit(f["body"])
            functions[f["name"] or f.get("kind","")]=dict(writes=writes,calls=calls,exits=exits,aliases=aliases,assembly=assembly,
                modifiers=[excerpt(m) for m in f.get("modifiers",[])])
        result[name]=dict(sourceSha256=hashlib.sha256(raw).hexdigest(),functions=functions)
    return result

def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("release",type=Path);ap.add_argument("solc",type=Path);ap.add_argument("output",type=Path)
    a=ap.parse_args();data=inventory(*parse(a.release,a.solc))
    assert set(data)==set(CONTRACTS)
    a.output.write_text(json.dumps(data,indent=2)+"\n")
if __name__=="__main__":main()
