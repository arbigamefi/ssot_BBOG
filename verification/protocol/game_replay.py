"""Compare rule-derived payouts and reserves with the eight hash-verified modules in a private EVM."""
import argparse
from collections import Counter
from http.client import HTTPConnection
import json
from pathlib import Path
import socket
import subprocess
import time

from eth_hash.auto import keccak
from game_rules import GAMES,baccarat_distribution,ceiling,outcome,parameters,settle

def word(n):
    return n.to_bytes(32,"big")
def selector(s):
    return keccak(s.encode())[:4]
RESOLVE=selector("resolve(bytes,(uint256,uint32,uint256,uint256),uint256,uint256[])")
MAX=selector("maxPayout(bytes,(uint256,uint32,uint256,uint256))")
VALID=selector("validate(bytes,(uint256,uint32,uint256,uint256))")

def requests(game):
    ps=parameters(game)
    target={"CoinToss":2,"Dice":100,"Roulette":37,"SicBo":216,"Plinko":9,"Slots":512,"Baccarat":3}
    seeds={}
    if game in target:
        for seed in range(100000):
            seeds.setdefault(outcome(game,17,0,seed),seed)
            if len(seeds)==target[game]: break
        if len(seeds)!=target[game]: raise ValueError("outcome inventory")
    for index,p in enumerate(ps):
        amount=10007
        yield (p,amount,25,0,0,17,0,"reserve")
        if game=="Keno":
            # Every legal mask, plus every possible hit count for one representative per size.
            candidates=[(index,17)]
            if p[0]==(1<<p[0].bit_count())-1:
                hits={}
                for seed in range(200000):
                    hits.setdefault((p[0]&outcome(game,17,0,seed)).bit_count(),seed)
                    if len(hits)==p[0].bit_count()+1:break
                assert len(hits)==p[0].bit_count()+1
                candidates.extend((s,17) for s in hits.values())
        else:
            candidates=[(s,17) for s in seeds.values()]
        for seed,bet in candidates: yield p,amount,1,0,0,bet,seed,"resolve"
    for n in range(1,26):
        for i,g in enumerate((0,1,2,3)):
            p=ps[(n*113+i*19)%len(ps)]
            a=[10000,10001,1037009,2**87+31][i]
            gain=a*g if g&1 else 0
            loss=a if g&2 else 0
            seed=41*n+7*i
            yield p,a,n,gain,loss,317+n,seed,"resolve"

class Local:
    def __init__(self,out):
        with socket.socket() as s:
            s.bind(("127.0.0.1",0))
            self.port=s.getsockname()[1]
        self.log=(out/"anvil.log").open("x")
        self.process=subprocess.Popen(["anvil","--silent","--host","127.0.0.1","--port",str(self.port),
                                      "--chain-id","31337","--accounts","0"],stdout=self.log,stderr=self.log)
        self.conn=HTTPConnection("127.0.0.1",self.port,timeout=30)
    def call(self,ops):
        body=[{"id":i+1,"jsonrpc":"2.0","method":m,"params":p} for i,(m,p) in enumerate(ops)]
        self.conn.request("POST","/",json.dumps(body),{"Content-Type":"application/json"})
        reply=json.loads(self.conn.getresponse().read()); by_id={v["id"]:v for v in reply}
        if set(by_id)!=set(range(1,len(body)+1)):raise ValueError("batch result inventory")
        return [by_id[i]["result"] for i in range(1,len(body)+1)]
    def close(self):
        self.conn.close();self.process.terminate()
        try:self.process.wait(timeout=5)
        except subprocess.TimeoutExpired:self.process.kill();self.process.wait()
        self.log.close()

def run(ident,artifacts,out):
    out.mkdir()
    counters={}
    local=Local(out)
    try:
        for _ in range(150):
            if local.process.poll() is not None:raise ValueError("local Anvil startup")
            try:
                if local.call([("eth_chainId",[])])==["0x7a69"]:break
            except OSError:local.conn.close()
            time.sleep(0.05)
        else: raise ValueError("local chain id")
        for game in GAMES:
            name=game+"Module"; k="module"+game; address=ident[k]["address"]
            code=json.loads((artifacts/(name+".sol")/(name+".json")).read_text())["deployedBytecode"]["object"]
            assert "0x"+keccak(bytes.fromhex(code[2:])).hex()==ident[k]["keccak256"]
            local.call([("anvil_setCode",[address,code])])
            assert local.call([("eth_getCode",[address,"latest"])])==[code]
            ops=[]; expected=[]; cases=[]; stats=Counter()
            def flush():
                for raw,want,case in zip(local.call(ops),expected,cases,strict=True):
                    if bytes.fromhex(raw[2:])!=want:raise ValueError((game,case,raw,want.hex()))
                ops.clear();expected.clear();cases.clear()
            for p,a,n,g,l,bet,seed,action in requests(game):
                args=tuple(map(word,(a,n,g,l))); par=b"".join(map(word,p)); tail=word(len(par))+par
                if action=="reserve":
                    payload=word(5*32)+b"".join(args)+tail
                    f,d=ceiling(game,p)
                    operations=[(VALID+payload,b""),(MAX+payload,word(a*n*f//d))]
                    stats["legalParams"]+=1
                else:
                    gross,refund=settle(game,p,a,n,g,l,bet,seed)
                    f,d=ceiling(game,p)
                    assert gross+refund<=a*n*f//d and refund<=a*n
                    payload=b"".join((word(7*32),*args,word(bet),word(7*32+len(tail)),tail,word(1),word(seed)))
                    operations=[(RESOLVE+payload,word(gross)+word(refund))]
                    stats["resolve"]+=1
                    if refund:stats["earlyStop"]+=1
                for data,want in operations:
                    ops.append(("eth_call",[{"to":address,"data":"0x"+data.hex()},"latest"]))
                    expected.append(want);cases.append((p,a,n,g,l,bet,seed,action))
                if len(ops)>=64:flush()
            if ops:flush()
            assert stats["resolve"] and stats["earlyStop"]
            counters[game]=dict(stats)
            (out/(game+".json")).write_text(json.dumps(stats,indent=2)+"\n")
        counters["baccaratRankCombinations"]=baccarat_distribution()
        (out/"summary.json").write_text(json.dumps(counters,indent=2)+"\n")
    finally:local.close()

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for n in ("identity","artifacts","out"):p.add_argument(n,type=Path)
    a=p.parse_args();run(json.loads(a.identity.read_text()),a.artifacts,a.out)
