"""Lift the deployed Solidity round bodies over independent hash residues and a symbolic stake.

Requires the fixed release checkout and a new output directory. Only the pure bounded
outcome helpers are executed natively. Amount * factor / scale is retained as a term.
"""
from pathlib import Path
from itertools import product
import argparse
import ctypes
import json
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "protocol"))
from game_rules import GAMES, parameters, factor, hand, picks
from module_domains import verify as verify_bit_counts
from identity import REV
from decoder import decoder
from residues import certify
from preambles import verify as verify_preamble

HELPERS = {
    "CoinToss": [], "Dice": [], "Roulette": [],
    "Keno": ["_draw", "_gain"],
    "Plinko": ["_lowFactor", "_mediumFactor", "_highFactor", "_factor", "_bucket"],
    "Slots": ["_multiplier", "_symbol"],
    "SicBo": ["_totalCount", "_totalFactor", "_faceCount", "_rollFactor", "_die", "_dice"],
    "Baccarat": ["_cardValue", "_bankerDraws", "_outcome", "_factor"],
}
PARAMS = {
    "CoinToss": "bool isTails=p;", "Dice": "bool isOver=p; uint8 target=v; uint256 denom=isOver?100-target:target;",
    "Roulette": "uint40 numbers=p; uint256 pc=pop(numbers);",
    "Keno": "uint40 numbers=p; uint256 played=pop(numbers);",
    "Plinko": "uint8 risk=p;", "Slots": "", "SicBo": "uint8 kind=p; uint8 value=v;",
    "Baccarat": "uint8 side=p; uint256 factor=_factor(side);",
}
NATIVE = """
#include <array>
#include <bit>
#include <cstdint>
#include <cstdlib>
#include <tuple>
using uint8=std::uint8_t; using uint40=std::uint64_t; using uint256=std::uint64_t;
using T3=std::tuple<uint8,uint8,uint8>;
void require(bool p,const char*) {if(!p) std::abort();}
[[noreturn]] void revert(const char*) {std::abort();}
unsigned pop(uint40 n){return std::popcount(n);}
struct Ratio {uint256 f=0,d=1;};
struct Amount {};
struct Acc : Ratio {bool credited=false; void operator+=(Ratio q){require(!credited,"single credit"); credited=true; f=q.f; d=q.d;}};
Ratio operator*(Amount,uint256 f){return {f,1};}
Ratio operator*(uint256 f,Amount){return {f,1};}
Ratio mulDiv(Amount,uint256 f,uint256 d){require(d!=0,"nonzero denominator");return {f,d};}
uint256 mulDiv(uint256 x,uint256 f,uint256 d){return x*f/d;}
static uint256 words[8];
extern "C" void word(unsigned i, uint256 x){require(i<8,"slot"); words[i]=x;}
uint256 roll(uint256 bet,uint256 i,uint256 seed){require(bet==123 && i==21 && seed==456,"coordinates");return words[0];}
uint256 roll2(uint256 bet,uint256 i,uint256 j,uint256 seed){require(j<8,"slot");roll(bet,i,seed);return words[j];}
"""

def compact(s):
    return re.sub(r"\s+","",s)

def text_at(release, path):
    raw=subprocess.check_output(["git","-C",release,"show",REV+":"+path],text=True)
    return re.sub(r"/\*.*?\*/|//[^\n]*","",raw,flags=re.S)

def function(src,name):
    m=re.search(r"\bfunction\s+"+name+r"\s*\(([^)]*)\)[^{]*?returns\s*\(([^)]*)\)\s*\{",src)
    if not m: raise ValueError(name)
    start=m.end(); depth=1
    for i in range(start,len(src)):
        if src[i]=="{":depth+=1
        elif src[i]=="}":
            depth-=1
            if depth==0:return m[1],m[2].strip(),src[start:i]
    raise ValueError("unclosed function")

def native_expr(src,game):
    src=src.replace(game+"Params.","").replace("RNG.roll","roll").replace("Math.mulDiv","mulDiv")
    src=src.replace("uint8[15] memory available;","std::array<uint8,15> available{};")
    src=re.sub(r"(?<=\d)_(?=\d)","",src)
    return re.sub(r"\bunchecked\s*\{","{",src)

def native_helper(src,game,name):
    args,ret,body=function(src,name)
    body=native_expr(body,game)
    returns=ret.split(",")
    named=[x.split() for x in returns]
    if len(named)>1 or len(named[0])==2:
        declaration="".join(typ+" "+v+"{};" for typ,v in named)
        tupleval=named[0][1] if len(named)==1 else "{"+",".join(v for _,v in named)+"}"
        body=declaration+body+"\nreturn "+tupleval+";"
    typ="T3" if len(named)>1 else named[0][0]
    return f"{typ} {name}({args}) {{ {body} }}"

def build(release,work):
    total=NATIVE
    scope={}
    for game in GAMES:
        folder="src/modules/"+game.lower()+"/"+game
        src=text_at(release,folder+"Module.sol")
        params=text_at(release,folder+"Params.sol")
        _,_,body=function(src,"resolve")
        pre,mid=body.split("for (uint32 i = 0; i < n; i++) {")
        segment,tail=mid.split("if (StopLogic.shouldStop(")
        assert compact(tail)==compact("stakeSpec.stopGain, stakeSpec.stopLoss, usedTurnover, cumPayout)) { break; } } payoutGross = cumPayout; refundAmount = stake - usedTurnover;")
        assert segment.count("usedTurnover += amount;")==1 and segment.count("cumPayout +=")==1
        verify_preamble(game,pre,compact)
        scope[game]={"initialization":pre.strip(),"oneRoll":segment.strip(),"termination":tail.strip()}
        segment=segment.replace("usedTurnover += amount;","").replace("(uint8 a, uint8 b, uint8 c) = _dice","auto [a,b,c] = _dice")
        segment=native_expr(segment,game).replace("_popcount(","pop(")
        total+="\nnamespace "+game+" {\n"
        constants={}
        for name,expr in re.findall(r"\buint\d*\s+internal\s+constant\s+(\w+)\s*=\s*([^;]+);",src+"\n"+params):
            if name.startswith("POPCNT"):continue
            if name in constants:
                assert native_expr(expr,game)==constants[name]
                continue
            constants[name]=native_expr(expr,game)
            total+=f"constexpr uint256 {name}={native_expr(expr,game)};\n"
        total+=decoder(game,params,function,compact,native_helper)
        for name in HELPERS[game]: total+=native_helper(src,game,name)+"\n"
        total+='extern "C" void eval'+game+'(uint256 p,uint256 v,uint256 *f,uint256 *d) {\n'
        total+="uint256 betId=123,i=21,seed=456; Amount amount; Acc cumPayout;\n"+PARAMS[game]+segment
        total+="*f=cumPayout.f;*d=cumPayout.d;}\n"
        if game=="Keno": total+='extern "C" uint40 drawMask(){return _draw(123,21,456);}\n'
        if game=="Baccarat": total+='extern "C" uint8 winSide(){return _outcome(123,21,456);}\nextern "C" uint8 cardValue(uint8 j){return _cardValue(123,21,j,456);}\n'
        total+="}\n"
    certify(text_at,function,release,scope)
    (work/"extracted.cpp").write_text(total)
    (work/"round-bodies.json").write_text(json.dumps(scope,indent=2)+"\n")
    binary=work/"outcomes.so"
    subprocess.run(["clang++","-std=c++20","-O2","-Wall","-Werror=return-type","-shared","-fPIC",work/"extracted.cpp","-o",binary],check=True)
    return ctypes.CDLL(str(binary))

def check(release,work):
    work.mkdir()
    lib=build(release,work); U=ctypes.c_uint64
    lib.word.argtypes=[ctypes.c_uint,U]
    lib.drawMask.restype=U;lib.winSide.restype=ctypes.c_uint8
    report={"popcountAndKenoTable":verify_bit_counts(release)}
    def evaluate(game,params,draws,want):
        for i,x in enumerate(draws):lib.word(i,x)
        fn=getattr(lib,"eval"+game);fn.argtypes=[U,U,ctypes.POINTER(U),ctypes.POINTER(U)]
        f,d=U(),U()
        fn(params[0],params[1] if len(params)>1 else 0,ctypes.byref(f),ctypes.byref(d))
        assert d.value>0 and f.value*want[1]==want[0]*d.value,(game,params,draws,want,f.value,d.value)
    for game,radices in [("CoinToss",[2]),("Dice",[100]),("Plinko",[2]*8),("Slots",[8]*3),("SicBo",[6]*3)]:
        count=0
        for draws in product(*(range(n) for n in radices)):
            if game=="Plinko": o=sum(draws)
            elif game=="SicBo": o=tuple(d+1 for d in draws)
            elif game=="Slots": o=draws
            else: o=draws[0]+int(game=="Dice")
            for p in parameters(game):
                evaluate(game,p,draws,factor(game,p,o));count+=1
        report[game]=count
    lib.decodeWheel.argtypes=[ctypes.c_uint,U];lib.decodeWheel.restype=U
    encodings=parameters("Roulette")+[(2,j+64*i) for i in range(37) for j in range(i+1,37)]
    for k,v in encodings:
        assert lib.decodeWheel(k,v)==picks((k,v)),(k,v)
    report["Roulette"]={"typedCasesIncludingReversedSplits":len(encodings),
                       "rawMaskAndIgnoredOutsidePayload":"source identity; full-mask membership SMT UNSAT"}
    for i in range(37):
        for m in [1<<i, ((1<<37)-1) ^ (1<<i)]:
            evaluate("Roulette",(m,),[i],(37*int(bool(m&(1<<i))),m.bit_count()))
    count=0; seen=set()
    for digits in product(*(range(15-i) for i in range(5))):
        balls=list(range(15))
        for i,d in enumerate(digits):
            lib.word(i,d)
            j=i+d
            balls[i],balls[j]=balls[j],balls[i]
        mask=sum(1<<x for x in balls[:5])
        assert lib.drawMask()==mask
        seen.add(mask);count+=1
    report["Keno"]={"orderedResidues":count,"subsets":len(seen)}
    assert (count,len(seen))==(360360,3003)
    # ABI ranks 0..12 map to 1..9,0,0,0,0. Count all rank tuples
    # by point classes, after checking the rank equivalence at every slot.
    lib.cardValue.restype=ctypes.c_uint8
    lib.cardValue.argtypes=[ctypes.c_uint8]
    for j in range(6):
        for rank in range(13):
            lib.word(j,rank)
            assert lib.cardValue(j)==(rank+1 if rank<9 else 0)
    counts=[0,0,0]
    side_witness=set()
    for cards in product(range(10),repeat=6):
        for i,val in enumerate(cards):lib.word(i,9 if val==0 else val-1)
        expected=hand(cards)
        assert lib.winSide()==expected
        if expected not in side_witness:
            side_witness.add(expected)
            ranks=[9 if val==0 else val-1 for val in cards]
            for side in range(3): evaluate("Baccarat",(side,),ranks,factor("Baccarat",(side,),expected))
        counts[expected]+=4**cards.count(0)
    assert counts==[2153464,2212744,460601]
    report["Baccarat"]={"pointTuples":1000000,"weightedRanks":sum(counts),"wins":counts}
    (work/"results.json").write_text(json.dumps(report,indent=2)+"\n")

if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("release",type=Path);ap.add_argument("work",type=Path)
    args=ap.parse_args()
    if not __debug__:raise RuntimeError("checks require assertions enabled")
    check(args.release.resolve(),args.work.resolve())
