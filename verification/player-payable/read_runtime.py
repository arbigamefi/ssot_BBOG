"""Read public Bank bytecode through with-ops-rpc.sh, optionally at a peer's block."""

import argparse
import json
import os
from pathlib import Path
import sys
from urllib.request import Request, urlopen


BANK = "0x53b298116a6a4e73651e4625620d7386c3b01f7c"


def rpc(method, params):
    request = Request(os.environ["OPS_RPC_URL"], json.dumps({
        "jsonrpc": "2.0", "id": 1, "method": method, "params": params,
    }).encode(), {"Content-Type": "application/json"})
    try:
        with urlopen(request, timeout=25) as response:
            result = json.load(response)["result"]
        if result is None:
            raise ValueError()
        return result
    except Exception:
        sys.exit(f"{method}: no usable response")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--peer", type=Path)
    args = parser.parse_args()
    chain = int(rpc("eth_chainId", []), 16)
    head = rpc("eth_getBlockByNumber", ["finalized", False])
    peer = json.loads(args.peer.read_text()) if args.peer else {}
    number = peer.get("block", int(head["number"], 16))
    if chain != 8453 or number > int(head["number"], 16):
        sys.exit("chain or finality mismatch")
    tag = hex(number)
    block = rpc("eth_getBlockByNumber", [tag, False])
    code = rpc("eth_getCode", [BANK, tag])
    end = rpc("eth_getBlockByNumber", [tag, False])
    if (block["number"] != tag or end["number"] != tag or block["hash"] != end["hash"]
            or (peer and (peer["blockHash"] != block["hash"] or peer["code"] != code))):
        sys.exit("block or runtime mismatch")
    record = dict(chain=chain, bank=BANK, provider=os.environ["OPS_RPC_PROVIDER"],
                  block=number, blockHash=block["hash"], timestamp=int(block["timestamp"], 16),
                  finalizedHead=int(head["number"], 16), code=code)
    with args.output.open("x") as out:
        json.dump(record, out, indent=2)
        out.write("\n")
    print(record["provider"], number, block["hash"], (len(code) - 2) // 2, "bytes")


if __name__ == "__main__":
    main()
