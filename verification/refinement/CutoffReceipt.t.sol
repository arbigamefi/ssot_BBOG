// SPDX-License-Identifier: GPL-3.0
pragma solidity 0.8.37;

import {Test} from "forge-std/Test.sol";
import {Bank} from "../../src/core/Bank.sol";
import {LiquidityVault} from "../../src/core/LiquidityVault.sol";
import {SSOTTypes} from "../../src/core/interfaces/SSOTTypes.sol";
import {BlacklistToken} from "../mocks/BlacklistToken.sol";
import {BankNFTRouterHarness} from "./BankNFTAccounting.t.sol";

contract CutoffReceiptTest is Test {
    address constant A = address(0xA);
    address constant B = address(0xB);

    function test_savedCutoffSurvivesMintAndOwnerWithdrawal() external {
        BlacklistToken token = new BlacklistToken();
        BankNFTRouterHarness router = new BankNFTRouterHarness();
        Bank bank = new Bank(address(token), address(this), 6000, 6, 10000);
        LiquidityVault vault = LiquidityVault(bank.vault());
        bank.setSettlementRouterOnce(address(router));
        bank.setRandomnessConsumerOnce(address(router));
        token.mint(address(this), 38e6);
        token.approve(address(vault), 30e6);
        token.approve(address(bank), 8e6);
        // Twenty at admission keeps the deployed 60% risk buffer. Reduce A to ten
        // during the open position so the two leaves each have ten at settlement.
        assertEq(vault.updateId(), 1);
        uint48 first = vault.addDepositFor(A, 20e6);
        (uint64 stamp, uint128 raw) = vault.treeNode(first);
        assertEq(stamp, 2);
        assertEq(raw, 20e6);
        router.open(bank, 7, address(0xBEEF), 8e6, 9e6, address(this));
        (,,,uint48 saved,bool live) = bank.holds(7);
        assertTrue(live);
        assertEq(saved, first);
        uint48 second = vault.addDepositFor(B, 10e6);
        vm.warp(vault.withdrawAfter(first));
        vm.prank(A);
        assertEq(vault.withdrawDeposit(first, 5e11), 10e6);
        assertEq(vault.nodeWithdrawView(first), 10e6);
        assertEq(vault.nodeWithdrawView(second), 10e6);
        router.finish(bank, 7, 0, 0, 0, 0, new SSOTTypes.XPAward[](0));
        assertTrue(bank.getSSOT().accountingValid);
        assertEq(vault.nodeWithdrawView(first), 18e6);
        assertEq(vault.nodeWithdrawView(second), 10e6);
        vm.prank(A);
        vault.transferFrom(A, B, first);
        vm.warp(vault.withdrawAfter(first));
        uint256 before = token.balanceOf(B);
        vm.startPrank(B);
        assertEq(vault.withdrawDeposit(first, 1e12), 18e6);
        assertEq(vault.withdrawDeposit(second, 1e12), 10e6);
        vm.stopPrank();
        assertEq(token.balanceOf(B) - before, 28e6);
        assertEq(vault.getReserve(), 0);
        assertEq(vault.lockedLiquidity(), 0);
        // Open a second hold after both old titles burned; the next
        // settlement belongs entirely to the newly minted leaf.
        token.mint(address(this), 28e6);
        token.approve(address(vault), 20e6);
        token.approve(address(bank), 8e6);
        uint48 third = vault.addDepositFor(A, 20e6);
        assertEq(third, second + 1);
        router.open(bank, 8, address(0xBEEF), 8e6, 9e6, address(this));
        (,,,uint48 nextCut,bool active) = bank.holds(8);
        assertTrue(active);
        assertEq(nextCut, third);
        router.finish(bank, 8, 0, 0, 0, 0, new SSOTTypes.XPAward[](0));
        assertEq(vault.nodeWithdrawView(first), 0);
        assertEq(vault.nodeWithdrawView(second), 0);
        assertEq(vault.nodeWithdrawView(third), 28e6);
        assertEq(vault.getReserve(), 28e6);
        assertTrue(bank.getSSOT().accountingValid);
    }
}
