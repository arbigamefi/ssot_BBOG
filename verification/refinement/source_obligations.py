"""Fail closed on the pinned source's effects that connect the history and tree models."""
import re

def norm(s):
    return "".join(s.split())

def verify(data):
    def method(c,f):return data[c]["functions"][f]
    def writes(c, pattern, table):
        seen={}
        for f,fn in data[c]["functions"].items():
            rows=[norm(w["full"]) for w in fn["writes"] if re.fullmatch(pattern,w["lhs"])]
            if rows: seen[f]=rows
        assert seen=={f:[norm(v) for v in vs] for f,vs in table.items()},(c,pattern,seen)
    writes("GameHub",r"b\.state",{"placeBet":["b.state=SSOTTypes.BetState.Held","b.state=SSOTTypes.BetState.PendingVRF"],
        "_recordRandom":["b.state=SSOTTypes.BetState.RandomReady"],"_finalize":["b.state=SSOTTypes.BetState.Settled"],
        "refund":["b.state=SSOTTypes.BetState.Refunded"],"voidBet":["b.state=SSOTTypes.BetState.Voided"]})
    writes("VRFHub",r"r\.(seed|state)|unbookedResultCount\[.*\]",{
        "fulfillRandomWords":["r.seed=words[0]","r.state=RequestState.Received","++unbookedResultCount[r.bank]"],
        "acknowledge":["r.state=RequestState.Terminal","--unbookedResultCount[r.bank]"],"cancel":["r.state=RequestState.Cancelled"],
        "acknowledgeVoid":["r.state=RequestState.Voided","--unbookedResultCount[r.bank]"]})
    writes("SettlementRouter",r"pos\.state",{"settlePosition":["pos.state=SSOTTypes.PositionState.Settled"],
        "refundPosition":["pos.state=SSOTTypes.PositionState.Refunded"],"voidPosition":["pos.state=SSOTTypes.PositionState.Voided"]})
    writes("Bank",r"holds\[.*\]|h\.open|_players\[.*\]\.openHolds",{"holdBet":["_players[player].openHolds+=1",
        "holds[betId]=Hold(player,stake,reserved,cutoff,true)"],"_applyHold":["h.open=false","_players[h.player].openHolds-=1"]})
    writes("LiquidityVault",r"lockedLiquidity",{"lockLiquidity":["lockedLiquidity=uint128(locked)"],"applySettlement":["lockedLiquidity-=released"]})
    writes("LiquidityTree",r"treeNode\[.*\]\.(updateId|amount)",{
        "_changeAmount":["treeNode[node].updateId=updateId_","treeNode[node].amount-=amount","treeNode[node].amount+=amount"],
        "_setAmount":["treeNode[node].updateId=updateId_","treeNode[node].amount=amount"]})
    def contains(c,f,expected):
        calls=[norm(call["code"]) for call in method(c,f)["calls"]]
        pos=-1
        for e in expected:
            pos=calls.index(norm(e),pos+1)
    def guards(c,f,*expected):
        found={norm(x) for ex in method(c,f)["exits"] for x in ex["if"]}
        assert {norm(s) for s in expected}<=found,(c,f,set(expected)-found)
    guards("GameHub","_validateRequest","betId==0 || requestId==0 || b.state==SSOTTypes.BetState.None || b.requestId!=requestId || request.hub!=address(this) || request.betId!=betId || request.bank!=b.bank || request.payer!=b.player")
    guards("GameHub","onRandomWords","msg.sender!=vrfHub","randomWords.length!=1","request.state!=IVRFHub.RequestState.Received || request.seed!=randomWords[0]")
    guards("GameHub","finalizeFromCallback","msg.sender!=address(this)")
    guards("GameHub","refund","block.timestamp<readyAt","IVRFHub(vrfHub).getRequest(b.requestId).state!=IVRFHub.RequestState.Awaiting")
    guards("VRFHub","requestRandomWords","requestIdForPosition[positionId]!=0","requestId==0 || _requests[requestId].state!=RequestState.None")
    guards("VRFHub","fulfillRandomWords","r.state!=RequestState.Awaiting || words.length!=1")
    guards("VRFHub","_requireTerminalPosition","pos.state!=terminal || pos.ownerHub!=r.hub || pos.bank!=r.bank || pos.player!=r.payer")
    guards("SettlementRouter","_requireOwnerHeldPosition","msg.sender!=pos.ownerHub","pos.state!=SSOTTypes.PositionState.Held")
    for methodHub,methodRouter,methodBank,methodVrf,state,request in [
        ("_finalize","settlePosition","settleBet","acknowledge","Settled","Received"),
        ("refund","refundPosition","refundBet","cancel","Refunded","Awaiting"),
        ("voidBet","voidPosition","voidBet","acknowledgeVoid","Voided","Received")]:
        fn=method("GameHub",methodHub)
        targets=[norm(c["to"]) for c in fn["calls"]]
        assert targets.index("ISettlementRouter(settlementRouter)."+methodRouter)<targets.index("IVRFHub(vrfHub)."+methodVrf)
        targets=[norm(c["to"]) for c in method("SettlementRouter",methodRouter)["calls"]]
        assert targets.index("_requireOwnerHeldPosition")<targets.index("IBank(pos.bank)."+methodBank)
        assert "_applyHold" in [c["to"] for c in method("Bank",methodBank)["calls"]]
        guards("Bank",methodBank,"!h.open")
        guards("VRFHub",methodVrf,"msg.sender!=r.hub","r.state!=RequestState."+request)
        contains("VRFHub",methodVrf,["_requireTerminalPosition(r,SSOTTypes.PositionState."+state+")"])
        assert set(method("Bank",methodBank)["modifiers"])=={"nonReentrant","onlySettlementRouter"}
    writes("SettlementRouter",r"nextPositionId|_positions\[.*\]",{"openPosition":[
        "nextPositionId=positionId+1","_positions[positionId]=SSOTTypes.Position({positionId:positionId,ownerHub:msg.sender,poolId:poolId,asset:p.asset,bank:p.bank,player:player,stake:stake,reserved:reserved,snapshotHash:snapshotHash,edgeBps:edgeBps,state:SSOTTypes.PositionState.Held})"]})
    writes("VRFHub",r"_requests\[.*\]|requestIdForPosition\[.*\]",{"requestRandomWords":[
        "requestIdForPosition[positionId]=requestId","_requests[requestId]=RequestInfo({bank:pos.bank,hub:msg.sender,betId:positionId,payer:pos.player,feePaid:msg.value,feeCharged:feeCharged,seed:0,state:RequestState.Awaiting})"]})
    writes("GameHub",r"b\.(requestId|bank|player|betId)",{"placeBet":[
        "b.betId=positionId","b.player=player","b.bank=bank_","b.requestId=requestId"]})
    guards("VRFHub","requestRandomWords","pos.positionId!=positionId || pos.ownerHub!=msg.sender || pos.state!=SSOTTypes.PositionState.Held || pos.player==address(0) || pos.bank==address(0) || router.settlementConsumer(pos.bank)!=address(this)")
    contains("GameHub","onRandomWords",["_validateRequest(betId,requestId,request)","_recordRandom(betId,requestId,request.seed)","_attemptCallbackSettlement(betId,request.seed)"])
    contains("GameHub","finalize",["_receivedRequest(betId)","_recordRandom(betId,bets[betId].requestId,request.seed)","_finalize(betId,request.seed)"])
    contains("GameHub","voidBet",["_receivedRequest(betId)","_recordRandom(betId,b.requestId,request.seed)","ISettlementRouter(settlementRouter).voidPosition(betId)","IVRFHub(vrfHub).acknowledgeVoid(b.requestId)"])
    guards("GameHub","voidBet","settled","block.timestamp<eligibleAt")
    for f in ("_addDeposit","withdrawDeposit"):
        guards("LiquidityVault",f,"status!=ILiquidityVaultBank.LPStatus.Ready")
    contains("Bank","_applyHold",["_vault.applySettlement(h.cutoff,(h.reserved-h.stake).toUint128(),h.stake.toUint128(),cost.toUint128())"])
    contains("LiquidityVault","_allocate",["_addLimit(amount,cutoff)","_allocationLeaf(cutoff,maxLoss)",
        "_push(1,LIQUIDITYNODES,LIQUIDITYLASTNODE,leaf,++updateId)",
        "_pushLazy(1,LIQUIDITYNODES,LIQUIDITYLASTNODE,LIQUIDITYNODES,leaf,amount,isSub,++updateId)"])
    for f in ("lockLiquidity","applySettlement"):
        assert set(method("LiquidityVault",f)["modifiers"])=={"onlyBank","nonReentrant"}
    for c in data:
        for fn in data[c]["functions"].values():
            for ops in fn["assembly"]:
                assert not {"delegatecall","callcode","sstore","tstore","selfdestruct"}.intersection(ops)
    return {"checkedContracts":sorted(data),"method":"compiler AST write inventory, guarding predicates and ordered calls"}
