"""Certify the random-word reduction used by the lifted round bodies at the pinned revision."""
import re
from z3 import BitVec, BitVecVal, LShR, SolverFor, ULT, ZeroExt, unsat

def norm(text):
    return re.sub(r"\s+", "", text)

def certify(text_at, function, release, bodies):
    rng=text_at(release,"src/libs/RNG.sol")
    assert 'bytesinternalconstantDOMAIN="SSOT_RNG_V1";' in norm(rng)
    for name,args in [("roll","DOMAIN,betId,i,seed"),("roll2","DOMAIN,betId,i,j,seed")]:
        _,_,body=function(rng,name)
        assert norm(body)==f"returnuint256(keccak256(abi.encodePacked({args})));"
    _,_,stop=function(text_at(release,"src/libs/StopLogic.sol"),"shouldStop")
    assert norm(stop)==norm("""if(stopGain>0){if(payoutGrossSoFar>=usedTurnover){
        if(payoutGrossSoFar-usedTurnover>=stopGain)return true;}}
        if(stopLoss>0){if(usedTurnover>=payoutGrossSoFar){
        if(usedTurnover-payoutGrossSoFar>=stopLoss)return true;}}return false;""")
    def exact(game,fn,expected):
        path="src/modules/"+game.lower()+"/"+game+"Module.sol"
        _,_,body=function(text_at(release,path),fn)
        if norm(body)!=norm(expected): raise ValueError((game,fn,"random projection changed"))
    exact("Baccarat","_cardValue","uint8 rank=uint8(RNG.roll2(betId,rollIndex,cardIndex,seed)%13); if(rank<=8)return rank+1; return 0;")
    exact("Slots","_symbol","return uint8(RNG.roll2(betId,rollIndex,reelIndex,seed)%SYMBOL_COUNT);")
    exact("Plinko","_bucket","for(uint8 row=0;row<ROWS;row++){bucket+=uint8(RNG.roll2(betId,rollIndex,uint256(row),seed)&1);}")
    exact("SicBo","_die","return uint8(RNG.roll2(betId,rollIndex,dieIndex,seed)%6)+1;")
    exact("Keno","_draw","""uint8[15] memory available;
        for(uint8 i=0;i<KenoParams.BIGGEST_NUMBER;){available[i]=i;unchecked{++i;}}
        uint256 result=0;uint256 remaining=KenoParams.BIGGEST_NUMBER;
        for(uint8 i=0;i<KenoParams.DRAW_COUNT;){
        uint256 r=RNG.roll2(betId,rollIndex,uint256(i),seed);
        uint256 randomIndex=(r%remaining)+uint256(i); uint8 selectedIndex=available[randomIndex];
        result|=(uint256(1)<<selectedIndex);
        if(randomIndex!=i){available[randomIndex]=available[i];}
        unchecked{--remaining;++i;}}return uint40(result);""")
    direct={"CoinToss":"bool rolledTails=(r%2)==1;", "Dice":"uint256 rolled=(r%100)+1;",
            "Roulette":"uint256 rolled=r%MODULO;"}
    for name,project in direct.items():
        body=bodies[name]["oneRoll"]
        assert norm("uint256 r=RNG.roll(betId,uint256(i),seed);"+project) in norm(body)
        assert len(re.findall(r"\br\b",body))==2
    # Both the bit-to-set correspondence and lookup are quantified over the full mask
    # and all admissible roll values. No independence of the hash outputs is needed.
    body=bodies["Roulette"]["oneRoll"]
    assert norm(body)==norm("""usedTurnover+=amount;uint256 r=RNG.roll(betId,uint256(i),seed);
        uint256 rolled=r%MODULO;if(((uint256(1)<<rolled)&uint256(numbers))!=0){
        cumPayout+=Math.mulDiv(amount,MODULO,pc);}""")
    m=BitVec("mask",37);out=BitVec("outcome",8)
    big=ZeroExt(219,m);i=ZeroExt(248,out)
    solver=SolverFor("QF_BV")
    solver.add(ULT(out,37), ((big & (BitVecVal(1,256)<<i))!=0) != ((LShR(big,i)&1)==1))
    assert solver.check()==unsat
    assert norm(bodies["Keno"]["oneRoll"])==norm("""usedTurnover+=amount;
        uint40 rolled=_draw(betId,uint256(i),seed); uint256 matchCount=_popcount(numbers&rolled);
        uint256 factor=_gain(played,matchCount);require(factor>0,"factor=0");
        cumPayout+=Math.mulDiv(amount,factor,FACTOR_PRECISION);""")
    # All complete extraction inputs are restricted to these sources. Check the argument
    # lists at every use, including higher helpers which forward the unchanged coordinates.
    allowed={
        "Baccarat": {"_cardValue(betId,rollIndex,"+str(j)+",seed)" for j in range(6)} | {"_outcome(betId,uint256(i),seed)"},
        "SicBo": {"_die(betId,rollIndex,"+str(j)+",seed)" for j in range(3)} | {"_dice(betId,uint256(i),seed)"},
        "Slots": {"_symbol(betId,uint256(i),"+str(j)+",seed)" for j in range(3)},
        "Keno":{"_draw(betId,uint256(i),seed)"}, "Plinko":{"_bucket(betId,uint256(i),seed)"},
    }
    for game,calls in allowed.items():
        code=bodies[game]["oneRoll"]
        if game in ("Baccarat","SicBo"):
            s=text_at(release,f"src/modules/{game.lower()}/{game}Module.sol")
            code+=function(s,"_outcome" if game=="Baccarat" else "_dice")[2]
        reduced=norm(code)
        for call in calls:
            assert call in reduced,call
            reduced=reduced.replace(call,"W")
        assert all(name not in reduced for name in ("seed","betId","rollIndex","uint256(i)"))
