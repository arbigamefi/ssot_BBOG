"""Complete pre-loop bindings used when lifting a symbolic stake; reject unrecognized instructions."""
def verify(game, body, norm):
    start = {
        "CoinToss":"bool isTails=CoinTossParams.decode(params);",
        "Dice":'(bool isOver,uint8 target)=DiceParams.decode(params); require(target>=1 && target<=99,"target");',
        "Roulette":'uint40 numbers=RouletteParams.decode(params); require(numbers!=0,"numbers=0"); require(numbers<(uint40(1)<<MODULO)-1,"numbers=all");',
        "Keno":'uint40 numbers=KenoParams.decode(params); require(numbers!=0,"numbers=0"); require(uint256(numbers)<((uint256(1)<<KenoParams.BIGGEST_NUMBER)-1),"numbers=all");',
        "Plinko":"uint8 risk=PlinkoParams.decode(params); _validateRisk(risk);",
        "Slots":"_validateProfile(SlotsParams.decode(params));",
        "SicBo":"(uint8 kind,uint8 value)=SicBoParams.decode(params); _validateBet(kind,value);",
        "Baccarat":"uint8 side=BaccaratParams.decode(params); uint256 factor=_factor(side);",
    }
    after={
        "Keno":'uint256 played=_popcount(numbers);require(played>0&&played<=KenoParams.MAX_NUMBERS_PLAYED,"played");',
        "Roulette":'uint256 pc=_popcount(numbers);require(pc>0,"pc=0");',
    }
    spec=start[game]+'''require(stakeSpec.amountPerRoll>0,"amount=0");
    uint32 n=stakeSpec.betCount;require(n>0,"betCount=0");require(randomWords.length>0,"rng");'''+after.get(game,"")+'''
    uint256 amount=stakeSpec.amountPerRoll;uint256 stake=amount*uint256(n);uint256 seed=randomWords[0];'''
    if game=="Dice": spec+="uint256 denom=isOver?uint256(100-target):uint256(target);"
    assert norm(body)==norm(spec+"uint256 usedTurnover=0;uint256 cumPayout=0;"),game
