// SPDX-License-Identifier: GPL-3.0
pragma solidity 0.8.37;
import {Test} from "forge-std/Test.sol";
import {Bank} from "../../src/core/Bank.sol";
import {LiquidityVault} from "../../src/core/LiquidityVault.sol";
import {BlacklistToken} from "../mocks/BlacklistToken.sol";
import {BankNFTRouterHarness} from "./BankNFTAccounting.t.sol";

contract GateReceiptTest is Test {
    BlacklistToken token;
    Bank bank;
    LiquidityVault vault;
    BankNFTRouterHarness router;
    address constant OWNER = address(123);
    address constant DONOR = address(456);

    function setUp() public {
        token = new BlacklistToken();
        router = new BankNFTRouterHarness();
        bank = new Bank(address(token), address(this), 6000, 6, 10000);
        vault = LiquidityVault(bank.vault());
        bank.setSettlementRouterOnce(address(router));
        bank.setRandomnessConsumerOnce(address(router));
        token.mint(address(this), 28);
        token.approve(address(vault), 28);
    }

    function test_pendingBlocksBothCashDirectionsOnThisBank() public {
        uint48 id = vault.addDepositFor(OWNER, 27);
        vm.warp(vault.withdrawAfter(id));
        uint48 next = vault.nextNode();
        router.setState(1, false, false);
        vm.expectRevert(abi.encodeWithSelector(LiquidityVault.LPUnavailable.selector, uint8(2)));
        vault.addDepositFor(OWNER, 1);
        vm.prank(OWNER);
        vm.expectRevert(abi.encodeWithSelector(LiquidityVault.LPUnavailable.selector, uint8(2)));
        vault.withdrawDeposit(id, 1e12);
        assertEq(vault.nextNode(), next);
        assertEq(vault.ownerOf(id), OWNER);
        assertEq(token.balanceOf(address(vault)), 27);
        Bank other = new Bank(address(token), address(this), 6000, 6, 10000);
        BankNFTRouterHarness otherRouter = new BankNFTRouterHarness();
        other.setSettlementRouterOnce(address(otherRouter));
        other.setRandomnessConsumerOnce(address(otherRouter));
        token.mint(address(this), 1);
        token.approve(other.vault(), 1);
        assertEq(LiquidityVault(other.vault()).addDepositFor(OWNER, 1), uint48(1) << 40);
        router.setState(0, false, false);
        assertEq(vault.addDepositFor(OWNER, 1), next);
    }

    function test_surplusStaysWhenTitlePays27() public {
        token.mint(DONOR, 73);
        vm.prank(DONOR);
        token.transfer(address(vault), 73);
        uint48 id = vault.addDepositFor(OWNER, 27);
        assertEq(token.balanceOf(address(vault)), 100);
        assertEq(vault.nodeWithdrawView(id), 27);
        vm.warp(vault.withdrawAfter(id));
        uint256 beforeOwner = token.balanceOf(OWNER);
        vm.prank(OWNER);
        assertEq(vault.withdrawDeposit(id, 1e12), 27);
        assertEq(token.balanceOf(OWNER), beforeOwner + 27);
        assertEq(token.balanceOf(address(vault)), 73);
        assertEq(vault.getReserve(), 0);
        assertEq(bank.getSSOT().vaultSurplus, 73);
    }
}
