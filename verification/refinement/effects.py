"""Emit the terminal writes in deployed source order, following the compiler-resolved calls."""
from pathlib import Path
from writers import descendants

def generate(source, asts, output):
    contracts={}
    for path,ast in asts.items():
        name=Path(path).stem
        for c in ast["nodes"]:
            if c.get("nodeType")=="ContractDefinition" and c["name"]==name:
                for f in c["nodes"]:
                    if f.get("nodeType")=="FunctionDefinition" and f.get("body"):
                        contracts[name,f["name"]]=(source[path],f["body"])
    routes=[("_finalize","settlePosition","settleBet","acknowledge","settled"),
            ("refund","refundPosition","refundBet","cancel","refunded"),
            ("voidBet","voidPosition","voidBet","acknowledgeVoid","voided")]
    rows=[]
    for hub,router,bank,ack,t in routes:
        graph={("GameHub",hub):{router:("SettlementRouter",router),ack:("VRFHub",ack)},
               ("SettlementRouter",router):{bank:("Bank",bank)},("Bank",bank):{"_applyHold":("Bank","_applyHold")},
               ("Bank","_applyHold"):{"applySettlement":("LiquidityVault","applySettlement")}}
        def walk(contract,func):
            data,body=contracts[contract,func]
            def snippet(n):
                off,size,_=map(int,n["src"].split(":"));return "".join(data[off:off+size].decode().split())
            steps=[]
            for n in descendants(body):
                off=int(n["src"].split(":")[0])
                if n["nodeType"] in ("UnaryOperation","Assignment"):
                    v=snippet(n)
                    effect={"b.state=SSOTTypes.BetState.":"hub","pos.state=SSOTTypes.PositionState.":"pos",
                            "h.open=false":"hold","lockedLiquidity-=released":"unlock",
                            "r.state=RequestState.":"vrf","--unbookedResultCount[r.bank]":"count"}
                    for prefix,name in effect.items():
                        if v.startswith(prefix): steps.append((off,[name]))
                if n["nodeType"]=="FunctionCall":
                    obj=n["expression"]; name=obj.get("memberName",obj.get("name"))
                    call=graph.get((contract,func),{}).get(name)
                    if call:steps.append((off,walk(*call)))
            return [e for _,events in sorted(steps) for e in events]
        events=walk("GameHub",hub)
        assert sorted(events)==sorted(["hub","pos","hold","unlock","vrf"]+([] if t=="refunded" else ["count"])),(hub,events)
        rows.append(" | ."+t+" => ["+",".join("."+e for e in events)+"]")
    output.write_text("import Calls\nnamespace TerminalProgram\ninductive Effect | hub | pos | hold | unlock | vrf | count deriving DecidableEq\ndef operations : Calls.Terminal → List Effect\n"+"\n".join(rows)+"\nend TerminalProgram\n")
