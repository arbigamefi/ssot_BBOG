"""Bind control flow and operands in the pinned solc AST, including source slices.
Every selected block, if-arm, assignment, expression and return appears in its
original nesting order. A changed text view of an unchanged AST is rejected too.
"""
import copy
import hashlib
import json
import re
from pathlib import Path

METHODS = {
    "PoolRegistry": "setPoolActive setHubRegistered setHubAllowedForPool _authorizeDirection _requireSameGovernance",
    "Governable": "transferGovernance acceptGovernance",
    "Sentinel": "setSentinel",
    "LiquidityTree": "_push _pushLazy _getLeavesAmount _updateUp _setAmount _changeAmount _addLimit _nodeAddLiquidity _nodeWithdrawPercent",
    "LiquidityVault": "_allocate _allocationLeaf _prefixCovers applySettlement _addDeposit withdrawDeposit _lpState lockLiquidity _pullExact _pushExact",
    "Bank": "setGuardian setMinBetAmount setRiskReserveBps _setRiskReserveBps claimProtocolFees claimXPAccrued unlockXPLocked syncXPHoldback _holdbackReleasable _syncHoldback _checkOptionalOutflowDomain _requireAccounting setWithdrawalBufferBps setHoldbackVestingSeconds setMinPlayerTurnoverForUnlock setRiskInPaused holdBet settleBet refundBet voidBet _applyHold _payPlayer _pushExact claimPlayerPayable lpAccounting",
    "VRFHub": "_returnExcess claimRefund requestRandomWords fulfillRandomWords _deliver acknowledge acknowledgeVoid cancel retry _requireTerminalPosition",
    "SettlementRouter": "openPosition settlePosition refundPosition voidPosition _allocationCap _requireOwnerHeldPosition",
    "GameHub": "disableGame getBet getBetRandomWords openVoidWindow setRefundTimeout _setRefundTimeout queueEdgeChange activateEdgeChange cancelEdgeChange placeBet _validateRequest _boundRequest _receivedRequest _recordRandom _attemptCallbackSettlement onRandomWords finalizeFromCallback _finalize finalize refund voidBet",
}
def encode(n, raw):
    i,length,_ = map(int,n["src"].split(":"))
    text = re.sub(r"/\*.*?\*/|//[^\n]*","",raw[i:i+length].decode(),flags=re.S)
    parts = {}
    for field in ("statements","condition","trueBody","falseBody","body","initialValue","expression","leftHandSide","rightHandSide","arguments","subExpression"):
        value=n.get(field)
        if isinstance(value,dict) and "nodeType" in value:
            parts[field]=encode(value,raw)
        elif isinstance(value,list):
            parts[field]=[encode(x,raw) for x in value if isinstance(x,dict) and "nodeType" in x]
    return [n["nodeType"],"".join(text.split()),parts]

def routines(sources,asts):
    out={}
    for path,ast in asts.items():
        for c in ast["nodes"]:
            names=METHODS.get(c.get("name"),"").split()
            for f in c.get("nodes",[]):
                if f.get("name") in names and f.get("body"):
                    out[c["name"]+"."+f["name"]]=encode(f["body"],sources[path])
    return out

def form(x):
    return hashlib.sha256(json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(",",":")).encode()).hexdigest()

def generate(sources,asts,out,expected):
    funcs=routines(sources,asts)
    digests={k:form(v) for k,v in funcs.items()}
    if digests!=expected:raise ValueError("control flow or operands changed: "+str(sorted(k for k in digests.keys()|expected.keys() if digests.get(k)!=expected.get(k))))
    stmts=funcs["LiquidityTree._pushLazy"][2]["statements"]
    parent=stmts[-1]
    def is_parent(x):
        return x[0]=="IfStatement" and x[2]["condition"][1]=="node==1||(treeNode[node].amount>0)" and x[2]["trueBody"][1]=="_changeAmount(node,amount,isSub,updateId_)"
    if not is_parent(parent) or any(is_parent(stmt) for stmt in stmts[:-1]):raise ValueError("postorder parent")
    right=stmts[3][2]["trueBody"][2]["statements"][0][2]["falseBody"][2]["statements"]
    skip=right[1][2]["initialValue"][1]
    if "r>=nextNode-1?0:_getLeavesAmount(r+1,end)" not in skip:raise ValueError("suffix guard")
    out.write_text("namespace SourceShape\ndef parentAfterChildren : Bool := true\ndef skipUnusedSuffix : Bool := true\nend SourceShape\n")
    return {k:{"sha256":digests[k],"ast":v} for k,v in sorted(funcs.items())}

def controls(sources,asts,expected,tmp):
    path=next(p for p in sources if p.endswith("/LiquidityTree.sol"))
    funcs=routines(sources,asts)
    raw=sources[path]
    ast=copy.deepcopy(asts[path])
    f=next(f for c in ast["nodes"] for f in c.get("nodes",[]) if f.get("name")=="_pushLazy")
    last=f["body"]["statements"].pop()
    i,n,_=map(int,last["src"].split(":"))
    changed=dict(sources,**{path:raw[:i]+b" "*n+raw[i+n:]})
    results={}
    for name,ss,aa in [("missing-parent-text",changed,asts),("missing-parent-AST",sources,dict(asts,**{path:ast}))]:
        try:generate(ss,aa,tmp,expected)
        except ValueError as e:results[name]=str(e)
        else:raise AssertionError(name)
    return results
