"""Bind method arguments, producer/consumer identities, callback destinations and NFT cash checks."""
from pathlib import Path
import hashlib
import re
from writers import descendants

def norm(x):return "".join(re.sub(r"/\*.*?\*/|//[^\n]*","",x,flags=re.S).split())

def check(release,sources,asts):
    methods={}
    for path,tree in asts.items():
        data=sources[path]
        for d in tree["nodes"]:
            if d["nodeType"]!="ContractDefinition":continue
            for f in d["nodes"]:
                if f["nodeType"] not in ("FunctionDefinition","ModifierDefinition") or not f.get("body"): continue
                start,count,_=map(int,f["body"]["src"].split(":"))
                methods[d["name"],f["name"]]=norm(data[start:start+count].decode())
    report={}
    def chain(c,f,*words):
        text=methods[c,f];end=0
        for w in words:
            here=text.find(norm(w),end)
            if here<0:raise ValueError((c,f,w))
            end=here+len(norm(w))
        report[c+"."+f]=list(words)
    chain("GameHub","placeBet","pool_=_pool(poolId)","player=msg.sender","bank_=pool_.bank","ISettlementRouter(settlementRouter).openPosition(poolId,player,stake,reserved,snapshotHash,houseEdge)","b=bets[positionId]","b.player=player","b.bank=bank_","b.refundDeadline=","vrfHub).requestRandomWords{value:msg.value}(positionId,cb,3)","b.requestId=requestId","PendingVRF")
    chain("SettlementRouter","openPosition","registry.isRegisteredHub(msg.sender)","registry.isHubAllowedForPool(poolId,msg.sender)","p=registry.pool(poolId)","positionId=nextPositionId","nextPositionId=positionId+1","ownerHub:msg.sender","bank:p.bank","player:player","IBank(p.bank).holdBet(positionId,player,stake,reserved,snapshotHash,msg.sender)")
    chain("SettlementRouter","bindRandomnessConsumer","settlementConsumer[msg.sender]!=address(0)","IBank(msg.sender).settlementRouter()!=address(this)","IVRFHub(consumer).settlementRouter()!=address(this)","settlementConsumer[msg.sender]=consumer")
    chain("SettlementRouter","unbookedResultCount","consumer=settlementConsumer[bank]","IVRFHub(consumer).unbookedResultCount(bank)")
    chain("VRFHub","requestRandomWords","pos=router.getPosition(positionId)","pos.ownerHub!=msg.sender","router.settlementConsumer(pos.bank)!=address(this)","requestIdForPosition[positionId]!=0","requestId==0||_requests[requestId].state!=RequestState.None","requestIdForPosition[positionId]=requestId","_requests[requestId]=RequestInfo(")
    chain("VRFHub","_deliver","words[0]=r.seed","abi.encodeCall(IRandomWordsReceiver.onRandomWords,(requestId,words))","hub=r.hub","delivered:=call(budget,hub,0,add(data,32),mload(data),0,0)")
    chain("GameHub","_attemptCallbackSettlement","abi.encodeCall(this.finalizeFromCallback,(betId,seed))","call(","address(),0,add(data,32),mload(data),0,0")
    chain("VRFHub","_requireTerminalPosition","pos=ISettlementRouter(settlementRouter).getPosition(r.betId)","pos.state!=terminal||pos.ownerHub!=r.hub||pos.bank!=r.bank||pos.player!=r.payer")
    chain("Bank","holdBet","holds[betId].player!=address(0)","cutoff=_vault.getLastDepositId()","holds[betId]=Hold(player,stake,reserved,cutoff,true)","_vault.lockLiquidity((reserved-stake).toUint128())")
    chain("LiquidityVault","getLastDepositId","return nextNode-1;")
    chain("Bank","settleBet","h=holds[betId]","if(!h.open)","_applyHold(h,betId,cost)","playerOwed=payoutNet+refundAmount","if(playerOwed>0)_payPlayer(betId,h.player,playerOwed)")
    chain("Bank","refundBet","h=holds[betId]","if(!h.open)","_applyHold(h,betId,","_payPlayer(betId,h.player,")
    chain("Bank","voidBet","h=holds[betId]","if(!h.open)","stake=h.stake","player=h.player","_applyHold(h,betId,stake)","playerPayable[player]+=stake","playerPayableTotal+=stake")
    chain("Bank","_applyHold","_vault.applySettlement(h.cutoff,(h.reserved-h.stake).toUint128(),h.stake.toUint128(),cost.toUint128())","h.open=false")
    chain("LiquidityVault","_allocationLeaf","last=nextNode-1","if(cutoff==last)return cutoff","return _prefixCovers(cutoff,maxLoss)?cutoff:last")
    chain("LiquidityVault","_allocate","if(maxLoss==0){_addLimit(amount,cutoff);return;}","leaf=_allocationLeaf(cutoff,maxLoss)","_push(1,LIQUIDITYNODES,LIQUIDITYLASTNODE,leaf,++updateId)","LIQUIDITYNODES,leaf,amount,isSub,++updateId")
    chain("LiquidityVault","withdrawDeposit","owner=ownerOf(id)","if(owner!=msg.sender)","if(percent==0||percent>ONE)","_lpState()","if(status!=","block.timestamp<withdrawAfter[id]","free=getReserve()-lockedLiquidity","assets=_nodeWithdrawPercent(id,percent)","assets==0&&percent!=ONE","if(assets>free)","if(percent==ONE)","delete withdrawAfter[id]","_burn(id)","deadline=(block.timestamp+WITHDRAW_COOLDOWN).toUint64()","withdrawAfter[id]=deadline","if(assets!=0)_pushExact(owner,assets)")
    chain("LiquidityVault","_pushExact","beforeCash=token.balanceOf(address(this))","beforeReceiver=token.balanceOf(to)","token.safeTransfer(to,amount)","afterCash=token.balanceOf(address(this))","afterReceiver=token.balanceOf(to)","afterCash>beforeCash||beforeCash-afterCash!=amount||afterReceiver<beforeReceiver||afterReceiver-beforeReceiver!=amount")
    chain("LiquidityTree","_nodeWithdrawPercent","treeNode[leaf].updateId==0","_push(1,LIQUIDITYNODES,LIQUIDITYLASTNODE,leaf,++updateId)","withdrawAmount=uint128(treeNode[leaf].amount.mul(percent))","_updateUp(leaf,withdrawAmount,true,++updateId)")
    chain("LiquidityTree","_nodeAddLiquidity","_updateUp(nextNode,amount,false,++updateId)","resNode=nextNode","nextNode++")
    chain("LiquidityTree","_setAmount","treeNode[node].amount!=amount","treeNode[node].updateId=updateId_","treeNode[node].amount=amount")
    chain("LiquidityTree","_changeAmount","if(isSub&&treeNode[node].amount<amount)return;","treeNode[node].updateId=updateId_","treeNode[node].amount-=amount","treeNode[node].amount+=amount")
    chain("LiquidityVault","_addDeposit","riskInPaused()","_lpState()","_pullExact(msg.sender,assets)","id=_nodeAddLiquidity(assets)","withdrawAfter[id]=deadline","_safeMint(owner,id)")
    chain("Bank","lpAccounting","_reentrancyGuardEntered()","balanceOf(address(this))","router.unbookedResultCount(address(this))")
    chain("LiquidityVault","_lpState","lpAccounting()","LPStatus.Unavailable","reserved-pending!=lockedLiquidity","lockedLiquidity>root","balanceOf(address(this))","cash<root","LPStatus.Unavailable")
    chain("LiquidityTree","__liquidityTree_init","nextNode=LIQUIDITYNODES","updateId++")
    chain("LiquidityTree","_updateUp","_changeAmount(child,amount,isSub,updateId_)","if(child!=1)","_updateUp(_getParent(child),amount,isSub,updateId_)")
    chain("LiquidityTree","_push","if(node==leaf)","lChild=node*2","rChild=node*2+1","sumAmounts==0","uint128((amount*lAmount)/sumAmounts)","if(lAmount>0)_setAmount(lChild,setLAmount,updateId_)","if(rAmount>0)_setAmount(rChild,amount-setLAmount,updateId_)","_push(lChild,start,mid,leaf,updateId_)","_push(rChild,mid+1,end,leaf,updateId_)")
    chain("LiquidityTree","_pushLazy","node==1&&!isSub&&treeNode[node].amount==0","if((start==l&&end==r)||(start==end))","if(treeNode[node].amount>0)","_pushLazy(node*2,start,mid,l,r,amount,isSub,updateId_)","r>=nextNode-1?0:_getLeavesAmount(r+1,end)","if(sumAmounts==0)","(amount*lAmount).div(sumAmounts)/FixedMath.ONE","forLeftAmount,isSub,updateId_","amount-forLeftAmount,isSub,updateId_")
    chain("LiquidityTree","nodeWithdrawView","leaf<LIQUIDITYNODES||leaf>LIQUIDITYLASTNODE","if(treeNode[leaf].updateId==0)return 0","_getPushView(1,LIQUIDITYNODES,LIQUIDITYLASTNODE,leaf,treeNode[1].amount)")
    chain("LiquidityTree","_addLimit","lastUsedNode=nextNode-1","_push(1,LIQUIDITYNODES,LIQUIDITYLASTNODE,leaf,++updateId)","_isNeedUpdateWholeLeaves(","leaf=lastUsedNode","_push(1,LIQUIDITYNODES,LIQUIDITYLASTNODE,leaf,++updateId)","_pushLazy(")
    chain("LiquidityVault","applySettlement","_requireCovered()","cutoff<LIQUIDITYNODES||cutoff>=nextNode","released>lockedLiquidity","uint256(cost)>uint256(stake)+released","lockedLiquidity-=released","_allocate(cutoff,released,loss,true)","_pushExact(bank,loss)","protocolCapital=profit","_pullExact(bank,profit)","_allocate(cutoff,released,profit,false)","getReserve()<lockedLiquidity")
    chain("GameHub","onRandomWords","msg.sender!=vrfHub","randomWords.length!=1","request=IVRFHub(vrfHub).getRequest(requestId)","betId=request.betId","_validateRequest(betId,requestId,request)","request.seed!=randomWords[0]","_recordRandom(betId,requestId,request.seed)","_attemptCallbackSettlement(betId,request.seed)")
    chain("GameHub","_validateRequest","b=bets[betId]","b.requestId!=requestId","request.hub!=address(this)","request.betId!=betId","request.bank!=b.bank","request.payer!=b.player")
    chain("GameHub","voidBet","_receivedRequest(betId)","if(block.timestamp<eligibleAt)","_recordRandom(betId,b.requestId,request.seed)","g<VOID_SETTLEMENT_GAS+VOID_RESERVE_GAS+VOID_CALL_OVERHEAD","g-g/64<VOID_SETTLEMENT_GAS+VOID_CALL_OVERHEAD","settled:=call(VOID_SETTLEMENT_GAS,address()","if(settled)return false","ISettlementRouter(settlementRouter).voidPosition(betId)","IVRFHub(vrfHub).acknowledgeVoid(b.requestId)")
    chain("GameHub","refund","b=bets[betId]","b.refundDeadline","block.timestamp<readyAt","getRequest(b.requestId).state!=IVRFHub.RequestState.Awaiting","refundPosition(betId,b.stake)","cancel(b.requestId)")
    chain("VRFHub","fulfillRandomWords","r=_requests[requestId]","r.state!=RequestState.Awaiting||words.length!=1","return;","r.seed=words[0]","r.state=RequestState.Received","++unbookedResultCount[r.bank]","_deliver(requestId,r)")
    chain("VRFHub","retry","r=_requests[requestId]","r.state!=RequestState.Received","_deliver(requestId,r)","r.state==RequestState.Terminal")
    chain("Bank","_payPlayer","beforeCash=_assetToken.balanceOf(address(this))","beforePlayer=_assetToken.balanceOf(player)","paid=_assetToken.trySafeTransfer(player,amount)","afterCash=_assetToken.balanceOf(address(this))","afterPlayer=_assetToken.balanceOf(player)","beforeCash-afterCash!=amount","afterPlayer-beforePlayer!=amount","return;","afterCash!=beforeCash||afterPlayer!=beforePlayer","playerPayable[player]+=amount","playerPayableTotal+=amount")
    dependencies={
      "lib/chainlink-brownie-contracts/contracts/src/v0.8/vrf/dev/VRFV2PlusWrapperConsumerBase.sol":[
       "address vrfWrapperAddr=address(i_vrfV2PlusWrapper);if(msg.sender!=vrfWrapperAddr){revert OnlyVRFWrapperCanFulfill(msg.sender,vrfWrapperAddr);}fulfillRandomWords(_requestId,_randomWords);"],
      "lib/openzeppelin-contracts/contracts/token/ERC721/ERC721.sol":[
       "return spender!=address(0)&&(owner==spender||isApprovedForAll(owner,spender)||_getApproved(tokenId)==spender);",
       "address previousOwner=_update(to,tokenId,_msgSender());if(previousOwner!=from)",
       "_checkAuthorized(from,auth,tokenId);","_approve(address(0),tokenId,address(0),false);","_owners[tokenId]=to;"],
    }
    for p,ops in dependencies.items():
        raw=(release/p).read_bytes();text=norm(raw.decode())
        assert all(norm(x) in text for x in ops),p
        report[p]={"sha256":hashlib.sha256(raw).hexdigest(),"operations":ops}
    return report
