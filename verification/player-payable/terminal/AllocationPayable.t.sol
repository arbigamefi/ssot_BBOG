// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;

import {TerminalPayableProof} from "./TerminalPayable.t.sol";

contract AllocationPayableProof is TerminalPayableProof {
    // A one-USDC position with a 0.1-USDC refund has a 9,000-unit operator cap at a 2% edge.
    function check_settleWithAllocations(uint32 net, uint16 fee, uint16 xp, bool blocked) public {
        vm.assume(net <= 2_900_000 && xp > 0 && uint256(fee) + xp <= 9_000);
        vm.assume(uint256(net) + 100_000 + fee + xp <= 3_000_000);
        scenario(2, Terms(1_000_000, 2_900_000, net, 100_000, fee, xp), blocked ? 2 : 0);
    }
}
