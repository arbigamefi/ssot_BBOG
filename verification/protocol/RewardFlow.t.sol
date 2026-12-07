// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;
import {TerminalPayableProof, Award} from "./TerminalPayable.t.sol";

interface RewardBook {
    function setHoldbackVestingSeconds(uint256) external;
    function setMinPlayerTurnoverForUnlock(uint256) external;
    function unlockXPLocked(address,address) external returns (uint256);
    function syncXPHoldback(address) external returns (uint256);
    function claimXPAccrued(uint256,address) external returns (uint256);
    function claimProtocolFees(uint256,address) external returns (uint256);
    function xpLockedBySource(address,address) external view returns (uint256);
    function xpAccruedOf(address) external view returns (uint256);
    function xpHoldbackOf(address) external view returns (uint256);
    function externalPayablesTotal() external view returns (uint256);
}
interface Clock { function warp(uint256) external; }

contract RewardFlow is TerminalPayableProof {
    RewardBook constant book = RewardBook(address(bank));

    function check_reward(uint8 units, uint8 time, bool refuse, uint8 recipient) public {
        vm.assume(units>0 && recipient<=2);
        uint256 a = units;
        Clock(address(vm)).warp(1_000_000);
        invoke(governance,address(bank),abi.encodeCall(book.setHoldbackVestingSeconds,(256)));
        invoke(governance,address(bank),abi.encodeCall(book.setMinPlayerTurnoverForUnlock,(1_000_001)));
        uint256 id = open(player,1_000_000);
        Award[] memory awards = new Award[](1);
        awards[0] = Award(peer,player,a,2*a,4*a,bytes32(0));
        invoke(hub,address(router),abi.encodeCall(router.settlePosition,(id,0,0,0,a,awards)));
        assert(book.xpLockedBySource(peer,player)==2*a && book.xpLockedBySource(peer,caller)==0);
        assert(book.unlockXPLocked(peer,player)==0 && book.externalPayablesTotal()==7*a);
        invoke(governance,address(bank),abi.encodeCall(book.setMinPlayerTurnoverForUnlock,(1_000_000)));
        assert(book.unlockXPLocked(peer,caller)==0 && book.unlockXPLocked(peer,player)==2*a);
        assert(book.unlockXPLocked(peer,player)==0 && book.xpAccruedOf(peer)==3*a);
        Clock(address(vm)).warp(1_000_000+uint256(time));
        uint256 first=4*a*time/256;
        assert(book.syncXPHoldback(peer)==first && book.xpHoldbackOf(peer)==4*a-first);
        Clock(address(vm)).warp(1_000_256);
        assert(book.syncXPHoldback(peer)==4*a-first && book.syncXPHoldback(peer)==0);
        assert(book.xpAccruedOf(peer)==7*a && book.externalPayablesTotal()==7*a);

        address receiver = recipient==0 ? caller : recipient==1 ? address(bank) : address(vault);
        uint256 bankBefore = token.balanceOf(address(bank));
        uint256 cash = token.balanceOf(receiver);
        uint256 root = vault.getReserve();
        assert(book.claimXPAccrued(7*a, receiver)==0);
        if (refuse) {
            token.refuse(receiver,1);
            vm.prank(peer);
            (bool ok,)=address(bank).call(abi.encodeCall(book.claimXPAccrued,(7*a,receiver)));
            assert(!ok && book.xpAccruedOf(peer)==7*a && book.externalPayablesTotal()==7*a);
            assert(token.balanceOf(receiver)==cash && token.balanceOf(address(bank))==bankBefore);
            token.refuse(receiver,0);
        }
        invoke(peer,address(bank),abi.encodeCall(book.claimXPAccrued,(7*a,receiver)));
        assert(book.xpAccruedOf(peer)==0 && book.externalPayablesTotal()==0);
        invoke(governance,address(bank),abi.encodeCall(book.claimProtocolFees,(a,receiver)));
        assert(bank.protocolFeesPayable()==0 && vault.getReserve()==root);
        assert(token.balanceOf(address(bank))==bankBefore-(recipient==1 ? 0 : 8*a));
        assert(token.balanceOf(receiver)==cash+(recipient==1 ? 0 : 8*a));
        assert(abi.decode(invoke(peer,address(bank),abi.encodeCall(book.claimXPAccrued,(7*a,receiver))),(uint256))==0);
        debts(prior);
    }
    function testFuzz_reward(uint8 units,uint8 time,bool refused,uint8 recipient) public {
        check_reward(units==0 ? 1 : units,time,refused,recipient%3);
    }
    function test_externalReceiver() public {
        check_reward(255,255,true,0);
    }
    function test_bankReceiver() public { check_reward(1,0,true,1); }
    function test_vaultReceiver() public { check_reward(129,137,true,2); }
}
