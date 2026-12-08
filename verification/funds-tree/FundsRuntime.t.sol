// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;

import {TerminalPayableProof, Position} from "./TerminalPayable.t.sol";

interface VaultCash {
    function withdrawDeposit(uint48 id, uint40 percent) external returns (uint128);
    function ownerOf(uint256 id) external view returns (address);
    function approve(address operator, uint256 id) external;
    function lockLiquidity(uint128 amount) external;
}
interface BankViews {
    function riskAssets() external view returns (uint256);
    function openHoldsOf(address who) external view returns (uint256);
}
interface Clock { function warp(uint256 t) external; }

contract FundsRuntimeProof is TerminalPayableProof {
    VaultCash constant nft = VaultCash(address(vault));
    BankViews constant views = BankViews(address(bank));
    uint48 constant firstLeaf = 1 << 40;
    uint40 constant one = 1e12;

    // First non-void open on the fixture. Keep the two established payable balances.
    function check_admission(uint112 extra, uint96 bankDonation, uint96 vaultDonation) public {
        uint256 stake = 10000;
        uint256 reserved = stake + uint256(extra);
        token.mint(address(bank), bankDonation);
        token.mint(address(vault), vaultDonation);
        uint256 bankBefore = token.balanceOf(address(bank));
        uint256 hubBefore = token.balanceOf(hub);
        uint256 gross = capital + stake;
        uint256 limit = gross - gross * 6000 / 10000;
        vm.prank(hub);
        (bool ok, bytes memory data) = address(router).call(
            abi.encodeCall(router.openPosition, (1, player, stake, reserved, bytes32(0), 200))
        );
        assert(ok == (reserved <= limit));
        if (ok) {
            uint256 id = abi.decode(data, (uint256));
            Position memory p = router.getPosition(id);
            assert(p.state == 1 && p.hub == hub && p.player == player && p.bank == address(bank));
            assert(p.stake == stake && p.reserved == reserved);
        } else {
            assert(keccak256(data) == keccak256(abi.encodeWithSignature("SolvencyViolation()")));
        }
        assert(vault.getReserve() == capital && token.balanceOf(address(vault)) == capital + vaultDonation);
        assert(token.balanceOf(address(bank)) == bankBefore + (ok ? stake : 0));
        assert(token.balanceOf(hub) == hubBefore - (ok ? stake : 0));
        assert(views.riskAssets() == (ok ? gross : capital));
        assert(bank.pendingStakeTotal() == (ok ? stake : 0) && bank.totalReserved() == (ok ? reserved : 0));
        assert(vault.lockedLiquidity() == (ok ? extra : 0) && views.openHoldsOf(player) == (ok ? 1 : 0));
        debts(prior);
    }

    function check_lpWithdrawal(uint40 percent, uint96 donation) public {
        vm.assume(percent > 0 && percent <= one);
        token.mint(address(vault), donation);
        Clock(address(vm)).warp(block.timestamp + 86400);
        uint256 cash = token.balanceOf(caller);
        uint256 expected = capital * percent / one;
        bytes memory ret = invoke(caller, address(vault), abi.encodeCall(nft.withdrawDeposit, (firstLeaf, percent)));
        assert(abi.decode(ret,(uint128)) == expected);
        assert(token.balanceOf(caller) == cash + expected && vault.getReserve() == capital - expected);
        assert(token.balanceOf(address(vault)) == capital - expected + donation);
        assert(bank.pendingStakeTotal() == 0 && vault.lockedLiquidity() == 0);
        (bool exists, bytes memory owner) = address(nft).staticcall(abi.encodeCall(nft.ownerOf,(firstLeaf)));
        assert(exists == (percent != one));
        if (exists) {
            assert(abi.decode(owner,(address)) == caller);
            vm.prank(caller);
            (bool ok, bytes memory reason) = address(nft).call(abi.encodeCall(nft.withdrawDeposit,(firstLeaf,one)));
            assert(!ok && keccak256(reason) == keccak256(abi.encodeWithSignature("LPUnavailable(uint8)",5)));
        }
        debts(prior);
    }

    function check_authority(address who) public {
        vm.assume(who != caller && who != address(bank) && who != address(vault) && who != address(0));
        invoke(caller,address(nft),abi.encodeCall(nft.approve,(who,firstLeaf)));
        Clock(address(vm)).warp(block.timestamp + 86400);
        vm.prank(who);
        (bool ok, bytes memory reason) = address(vault).call(abi.encodeCall(nft.withdrawDeposit,(firstLeaf,one)));
        assert(!ok && keccak256(reason) == keccak256(abi.encodeWithSignature("NotDepositOwner()")));
        vm.prank(who);
        (ok,reason) = address(vault).call(abi.encodeCall(nft.lockLiquidity,(1)));
        assert(!ok && keccak256(reason) == keccak256(abi.encodeWithSignature("OnlyBank()")));
        assert(vault.getReserve() == capital && vault.lockedLiquidity() == 0 && nft.ownerOf(firstLeaf) == caller);
        debts(prior);
    }
    function test_exactAdmissionThreshold() public {
        uint256 gross = capital + 10000;
        check_admission(uint112(gross - gross * 6000 / 10000 - 10000), 73, 29);
    }
    function test_oneBeyondAdmissionThreshold() public {
        uint256 gross = capital + 10000;
        check_admission(uint112(gross - gross * 6000 / 10000 - 9999), 73, 29);
    }
    function test_partialWithdrawal() public { check_lpWithdrawal(one / 3, 123); }
    function test_fullWithdrawal() public { check_lpWithdrawal(one, 123); }
    function test_approvedOperator() public { check_authority(peer); }
}
