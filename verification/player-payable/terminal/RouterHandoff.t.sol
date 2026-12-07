// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;

import {TerminalPayableProof, Award} from "./TerminalPayable.t.sol";

/// Observe the actual Bank CALL after the Router's policy checks have returned.
contract BankCallRecorder {
    struct Observed {
        uint256 calls;
        address sender;
        uint256 id;
        uint256 gross;
        uint256 net;
        uint256 refund;
        uint256 fee;
        bytes32 awards;
    }

    function record() internal pure returns (Observed storage o) {
        bytes32 slot = keccak256("stage A isolated Bank call recorder");
        assembly { o.slot := slot }
    }

    function settleBet(uint256 id, uint256 gross, uint256 net, uint256 refund, uint256 fee, Award[] calldata awards)
        external
    {
        Observed storage o = record();
        ++o.calls;
        o.sender = msg.sender;
        o.id = id;
        o.gross = gross;
        o.net = net;
        o.refund = refund;
        o.fee = fee;
        o.awards = keccak256(abi.encode(awards));
    }

    function observed() external view returns (Observed memory) {
        return record();
    }
}

contract RouterHandoffProof is TerminalPayableProof {
    function check_forward(uint96 s, uint96 g, uint96 n, uint96 r, uint16 fee, uint16 xp) public {
        vm.assume(s >= 10000 && n <= g && r <= s && uint256(g) + r <= uint256(s) * 3);
        uint256 id = open(player, s);
        vm.etch(address(bank), type(BankCallRecorder).runtimeCode);
        Award[] memory awards = new Award[](xp == 0 ? 0 : 1);
        if (xp > 0) awards[0] = Award(peer, player, xp, 0, 0, 0);
        bytes memory data = abi.encodeCall(router.settlePosition, (id, g, n, r, fee, awards));
        vm.prank(hub);
        (bool ok,) = address(router).call(data);
        vm.assume(ok);
        BankCallRecorder.Observed memory o = BankCallRecorder(address(bank)).observed();
        assert(o.calls == 1 && o.sender == address(router) && o.id == id);
        assert(o.gross == g && o.net == n && o.refund == r && o.fee == fee);
        assert(o.awards == keccak256(abi.encode(awards)) && router.getPosition(id).state == 2);
        replay(id, 2, Terms(s, g, n, r, fee, xp));
        assert(BankCallRecorder(address(bank)).observed().calls == 1);
    }

    function test_forwardEmpty() public {
        check_forward(1000000, 1300000, 890000, 100000, 0, 0);
    }

    function test_forwardFeeAndXP() public {
        check_forward(1000000, 1200000, 880000, 100000, 700, 900);
    }
}
