"""Translate only the bounded Roulette decoder; all other deployed decoders are direct ABI bindings."""
import re
ABI={
    "CoinToss":"face=abi.decode(params,(bool));",
    "Dice":"(isOver,target)=abi.decode(params,(bool,uint8));",
    "Keno":"numbers=abi.decode(params,(uint40));",
    "Plinko":"risk=abi.decode(params,(uint8));","Slots":"profile=abi.decode(params,(uint8));",
    "SicBo":"(kind,value)=abi.decode(params,(uint8,uint8));","Baccarat":"side=abi.decode(params,(uint8));",
    "Roulette":"(uint8 kindRaw,uint40 payload)=abi.decode(params,(uint8,uint40)); Kind kind=Kind(kindRaw); numbers=_toBitmask(kind,payload);",
}
def decoder(game,params,function,norm,native_helper):
    assert norm(function(params,"decode")[2])==norm(ABI[game])
    if game!="Roulette":return ""
    # Rejects guard failures; call native decoder only for valid encodings below.
    kinds=re.search(r"enum Kind\s*\{([^}]+)\}",params)[1]
    assert [x.strip() for x in kinds.split(",")]==list("Bitmask Straight Split Street Corner SixLine Dozen Column Red Black Odd Even Low High".split())
    assert norm("function _requireNumber(uint40 n) internal pure {require(n < MODULO, \"n\");}") in norm(params)
    s="enum class Kind {"+kinds+"}; void _requireNumber(uint40 n){require(n<MODULO,\"n\");}\n"
    for name in ["_rangeMask","redMask","blackMask","oddMask","evenMask","lowMask","highMask","_toBitmask"]:
        s+=native_helper(params,game,name).replace("Kind.","Kind::")+"\n"
    body=norm(function(params,"_toBitmask")[2])
    assert "if(kind==Kind.Bitmask){returnpayload;}" in body
    for tag in "Red Black Odd Even Low High".split():
        assert f"if(kind==Kind.{tag})return{tag.lower()}Mask();" in body
    # Unlike Solidity, an uninitialized C++ local scalar is indeterminate.
    s=s.replace("uint40 m;","uint40 m{};")
    return s+'extern "C" uint40 decodeWheel(unsigned k, uint40 p){return _toBitmask(Kind(k),p);}\n'
