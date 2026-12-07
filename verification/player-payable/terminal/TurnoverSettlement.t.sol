// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;

import {TerminalPayableProof} from "./TerminalPayable.t.sol";

contract TurnoverSettlementProof is TerminalPayableProof {
    // mul512's high word is zero for both fee-cap products. The exact integer bounds and
    // remainders are discharged separately in turnover.smt2 before accepting these checks.
    function settleWithLemma(uint96 s, uint96 g, uint96 n, uint96 r, uint8 mode) internal {
        vm.assume(s >= 10000 && r <= s && n <= g && uint256(g) + r <= 3 * uint256(s));
        uint256 turnover = uint256(s) - r;
        uint256 grossEdge = turnover * 200 / 10000;
        vm.assume(mulmod(turnover, 200, type(uint256).max) == turnover * 200);
        vm.assume(grossEdge <= type(uint96).max);
        vm.assume(mulmod(grossEdge, 5000, type(uint256).max) == grossEdge * 5000);
        settle(s, g, n, r, mode);
    }

    function check_routeDirect(uint96 s, uint96 g, uint96 n, uint96 r) public {
        settleWithLemma(s, g, n, r, 0);
    }

    function check_routeFalse(uint96 s, uint96 g, uint96 n, uint96 r) public {
        settleWithLemma(s, g, n, r, 1);
    }

    function check_routeRevert(uint96 s, uint96 g, uint96 n, uint96 r) public {
        settleWithLemma(s, g, n, r, 2);
    }
}
