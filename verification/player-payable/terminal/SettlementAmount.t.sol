// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;

import {TerminalPayableProof, Award} from "./TerminalPayable.t.sol";

interface BankTerminal {
    function settleBet(uint256 id, uint256 gross, uint256 net, uint256 refund, uint256 fees, Award[] calldata awards)
        external;
    function refundBet(uint256 id, uint256 refund) external;
    function voidBet(uint256 id) external;
}

// This lemma starts after the owning Hub and Router have determined admissible terms.
contract SettlementAmountProof is TerminalPayableProof {
    BankTerminal constant terminal = BankTerminal(address(bank));

    function amount(uint96 s, uint96 g, uint96 n, uint96 r, uint8 mode) internal {
        vm.assume(s >= 10000 && n <= g && r <= s && uint256(g) + r <= uint256(s) * 3);
        uint256 id = open(player, s);
        token.refuse(player, mode);
        bytes memory settleCall = abi.encodeCall(terminal.settleBet, (id, g, n, r, 0, new Award[](0)));
        invoke(address(router), address(bank), settleCall);
        uint256 due = uint256(n) + r;
        uint256 credit = mode == 0 ? 0 : due;
        uint256 direct = due - credit;
        uint256 root = capital + uint256(s) - due;
        assert(vault.getReserve() == root && token.balanceOf(address(vault)) == root && vault.lockedLiquidity() == 0);
        assert(bank.totalReserved() == 0 && bank.pendingStakeTotal() == 0);
        (,,,, bool live) = bank.holds(id);
        assert(!live);
        debts(prior + credit);
        assert(token.balanceOf(player) == direct && token.balanceOf(address(bank)) == prior + other + credit);
        closed(id, settleCall);
        closed(id, abi.encodeCall(terminal.refundBet, (id, r)));
        closed(id, abi.encodeCall(terminal.voidBet, (id)));
        token.refuse(player, 2);
        vm.prank(caller);
        (bool ok, bytes memory err) = address(bank).call(abi.encodeCall(bank.claimPlayerPayable, (player)));
        assert(!ok && keccak256(err) == keccak256(abi.encodeWithSignature("Refused()")));
        debts(prior + credit);
        assert(token.balanceOf(player) == direct && token.balanceOf(address(bank)) == prior + other + credit);
        token.refuse(player, 0);
        claim(prior + credit);
        claim(0);
        closed(id, settleCall);
        debts(0);
        assert(token.balanceOf(player) == prior + due && token.balanceOf(address(bank)) == other);
        assert(token.balanceOf(peer) == 0 && token.balanceOf(caller) == 0);
        assert(vault.getReserve() == root && token.balanceOf(address(vault)) == root && vault.lockedLiquidity() == 0);
    }

    function closed(uint256 id, bytes memory data) internal {
        vm.prank(address(router));
        (bool ok, bytes memory err) = address(bank).call(data);
        assert(!ok && keccak256(err) == keccak256(abi.encodeWithSignature("BetNotOpen(uint256)", id)));
    }

    function check_amountDirect(uint96 s, uint96 g, uint96 n, uint96 r) public {
        amount(s, g, n, r, 0);
    }

    function check_amountFalse(uint96 s, uint96 g, uint96 n, uint96 r) public {
        amount(s, g, n, r, 1);
    }

    function check_amountRevert(uint96 s, uint96 g, uint96 n, uint96 r) public {
        amount(s, g, n, r, 2);
    }

    function test_amountDirect() public {
        amount(1000000, 1200000, 900000, 200000, 0);
    }

    function test_amountFalse() public {
        amount(1000000, 500000, 400000, 300000, 1);
    }

    function test_amountRevert() public {
        amount(1000000, 800000, 700000, 300000, 2);
    }
}
