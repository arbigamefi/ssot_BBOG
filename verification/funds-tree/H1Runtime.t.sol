// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;

import {TerminalPayableProof, Award} from "./TerminalPayable.t.sol";
import {VaultCash, Clock} from "./FundsRuntime.t.sol";

interface LeafRead { function nodeWithdrawView(uint48 id) external view returns (uint128); }

contract H1RuntimeProof is TerminalPayableProof {
    // Open with one LP, add the second LP, mature and withdraw 75% of the
    // first leaf. Its remaining value is now exactly one quarter of capital.
    function check_h1(uint8 side, uint8 amount, bool loss) public {
        vm.assume(side <= 2 && amount > 0);
        uint48 first = 1 << 40;
        uint256 unit = capital / 4;
        uint256 stake = 10000;
        uint256 k = unit - 1 + side;
        bytes memory ret = invoke(hub,address(router),abi.encodeCall(router.openPosition,
            (1,player,stake,stake+k,bytes32(0),200)));
        uint256 id = abi.decode(ret,(uint256));
        (,,,uint48 cutoff,bool live) = bank.holds(id);
        assert(live && cutoff == first);
        token.mint(peer,unit);
        invoke(peer,address(token),abi.encodeCall(token.approve,(address(vault),unit)));
        ret = invoke(peer,address(vault),abi.encodeCall(vault.addDepositFor,(peer,unit)));
        uint48 second = abi.decode(ret,(uint48));
        assert(second == first+1 && vault.lockedLiquidity() == k);
        Clock(address(vm)).warp(block.timestamp+86400);
        invoke(caller,address(vault),abi.encodeCall(VaultCash.withdrawDeposit,(first,uint40(750000000000))));
        LeafRead balances = LeafRead(address(vault));
        assert(balances.nodeWithdrawView(first) == unit && balances.nodeWithdrawView(second) == unit);
        uint256 payout = loss ? stake + amount : stake - amount;
        invoke(hub,address(router),abi.encodeCall(router.settlePosition,
            (id,payout,payout,0,0,new Award[](0))));
        uint256 root = loss ? 2*unit-amount : 2*unit+amount;
        uint256 firstAfter = side <= 1 ? root-unit : root/2;
        assert(balances.nodeWithdrawView(first) == firstAfter);
        assert(balances.nodeWithdrawView(second) == root-firstAfter);
        assert(vault.getReserve() == root && vault.lockedLiquidity() == 0);
        assert(token.balanceOf(address(vault)) == root && token.balanceOf(player) == payout);
        debts(prior);
    }
    function test_equalProfit() public { check_h1(1,3,false); }
    function test_equalLoss() public { check_h1(1,3,true); }
    function test_shortProfit() public { check_h1(2,3,false); }
    function test_shortLoss() public { check_h1(2,3,true); }
    function test_aboveProfit() public { check_h1(0,3,false); }
    function test_aboveLoss() public { check_h1(0,3,true); }
}
