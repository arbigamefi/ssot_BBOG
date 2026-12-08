"""Independent payout oracle in token base units, using the documented game rules and ADR-0013."""
from collections import Counter
from functools import lru_cache
from itertools import combinations, product
from math import comb
from eth_hash.auto import keccak

GAMES = ("CoinToss","Dice","Roulette","Keno","Plinko","SicBo","Slots","Baccarat")
RED = {1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36}
PLINKO = ((15264,13083,10902,9812,8722),(82714,34464,16542,6892,2067),(246153,61538,13186,3076,0))
TOTALS = Counter(map(sum, product(range(1,7), repeat=3)))
HAND = (22414,21813,104793)
D = 10_000

def mask(values):
    return sum(1 << i for i in values)

def picks(params):
    kind,v=params
    if kind==0: return v
    if kind==1: return 1<<v
    if kind==2: return mask((v%64,v//64))
    if kind==3: return mask(range(v,v+3))
    if kind==4: return mask((v,v+1,v+3,v+4))
    if kind==5: return mask(range(v,v+6))
    if kind==6: return mask(range(12*v-11,12*v+1))
    if kind==7: return mask(range(v,37,3))
    return mask((RED,set(range(1,37))-RED,range(1,37,2),range(2,37,2),range(1,19),range(19,37))[kind-8])

def parameters(game):
    if game=="CoinToss": return [(0,),(1,)]
    if game=="Dice": return list(product(range(2),range(1,100)))
    if game=="Keno": return [(mask(c),) for n in range(1,6) for c in combinations(range(15),n)]
    if game=="Roulette":
        return ([(0,1),(0,(1<<36)-1),(0,mask(RED))]+[(1,v) for v in range(37)]
                +[(2,i+64*j) for i,j in combinations(range(37),2)]
                +[(3,v) for v in range(1,35,3)]+[(4,v) for v in range(1,33) if v%3]
                +[(5,v) for v in range(1,32,3)]+list(product((6,7),range(1,4)))+[(k,0) for k in range(8,14)])
    if game=="SicBo": return ([(k,0) for k in range(3)]+list(product((3,5,6),range(1,7)))
                               +[(4,v) for v in range(4,18)])
    if game=="Slots": return [(0,)]
    return [(0,),(1,),(2,)]

def hand(cards):
    p=(cards[0]+cards[2])%10; b=(cards[1]+cards[3])%10
    if max(p,b)<8:
        draws=p<6
        c=cards[4]
        if draws: p=(p+c)%10
        table=(range(10),range(10),range(10),set(range(10))-{8},range(2,8),range(4,8),range(6,8),())
        if (c in table[b]) if draws else b<6: b=(b+cards[5])%10
    return 0 if p>b else 1 if b>p else 2

def baccarat_distribution():
    # Accumulate equivalent value tuples with their exact rank multiplicities.
    counts=[0,0,0]
    for c in product(range(10),repeat=6):
        counts[hand(c)]+=4**c.count(0)
    assert counts==[2153464,2212744,460601] and sum(counts)==13**6
    assert [13**6*D//x for x in counts]==list(HAND)
    return counts

@lru_cache(maxsize=30000)
def outcome(game,bet,i,seed):
    def roll(*draw):
        data=b"SSOT_RNG_V1"+b"".join(v.to_bytes(32,"big") for v in (bet,i,*draw,seed))
        return int.from_bytes(keccak(data),"big")
    if game=="CoinToss": return roll()%2
    if game=="Dice": return 1+roll()%100
    if game=="Roulette": return roll()%37
    if game=="Keno":
        balls=list(range(15))
        for j in range(5):
            k=j+roll(j)%(15-j)
            balls[k],balls[j]=balls[j],balls[k]
        return mask(balls[:5])
    if game=="Plinko": return sum(roll(j)%2 for j in range(8))
    if game=="SicBo": return tuple(1+roll(j)%6 for j in range(3))
    if game=="Slots": return tuple(roll(j)%8 for j in range(3))
    ranks = [roll(j)%13+1 for j in range(6)]
    return hand(tuple(r if r<=9 else 0 for r in ranks))

def kfactor(n,k):
    return comb(15,5)*D//((n+1)*comb(n,k)*comb(15-n,5-k))

def factor(game,p,o):
    # Return numerator and denominator before the final per-round floor.
    if game=="CoinToss": return (2 if p[0]==o else 0,1)
    if game=="Dice":
        over,t=p
        return (100 if (o>t)==bool(over) else 0,100-t if over else t)
    if game=="Roulette":
        m=picks(p)
        return (37 if m>>o&1 else 0,m.bit_count())
    if game=="Keno": return kfactor(p[0].bit_count(),(p[0]&o).bit_count()),D
    if game=="Plinko": return PLINKO[p[0]][min(o,8-o)],D
    if game=="Baccarat": return (HAND[o] if p[0]==o else 0),D
    if game=="Slots":
        h=len(set(o)); return ((64 if o[0]==7 else 16) if h==1 else 2 if h==2 else 0),1
    k,v=p; s=sum(o); triple=len(set(o))==1
    if k==0: f=20571*int(s<=10 and not triple)
    elif k==1: f=20571*int(s>=11 and not triple)
    elif k==2: f=360000*triple
    elif k==3: f=2160000*int(o==(v,v,v))
    elif k==4: f=(216*D//TOTALS[v])*int(s==v)
    elif k==5: f=135000*int(o.count(v)>=2)
    else: f=20000*o.count(v)
    return f,D

@lru_cache(maxsize=None)
def ceiling(game,p):
    if game=="CoinToss": return 2,1
    if game=="Dice": return 100,100-p[1] if p[0] else p[1]
    if game=="Roulette": return 37,picks(p).bit_count()
    if game=="Keno": return kfactor(p[0].bit_count(),p[0].bit_count()),D
    if game=="Plinko": return max(PLINKO[p[0]]),D
    if game=="Slots": return 64,1
    if game=="Baccarat": return HAND[p[0]],D
    return max(factor(game,p,o)[0] for o in product(range(1,7),repeat=3)),D

def settle(game,p,amount,n,gain,loss,bet,seed):
    gross=0
    for i in range(n):
        f,d=factor(game,p,outcome(game,bet,i,seed))
        gross+=amount*f//d
        profit=gross-(i+1)*amount
        if (gain and profit>=gain) or (loss and profit<=-loss): break
    return gross,(n-i-1)*amount
