// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;

import {Vm} from "./PlayerPayable.t.sol";
import {RefEngineFixture} from "../src/RefEngineFixture.sol";
import {IReferralEngine, SSOTTypes} from "../src/engines/referral/IReferralEngine.sol";

contract ReferralRuntimeProof {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    IReferralEngine constant engine = IReferralEngine(address(uint160(0x000ba82971e06e59d424c960454e930da553d0918a)));
    address constant player = address(0x101);
    address constant first = address(0x202);
    address constant second = address(0x303);

    function setUp() public {
        vm.etch(address(engine),RefEngineFixture.runtime());
        assert(address(engine).codehash == 0xf0505760f8e870c7f22d8928d17d20b338671e5be7a7620b3b755b4ef0ce6eb7);
    }
    // A turnover that produces nonzero rewards and residues for all three levels.
    function check_awards(bool l1, bool l2, bool eligible, bool fullRefund) public view {
        uint256 used = fullRefund ? 0 : 1037009;
        IReferralEngine.AllocationInput memory args = IReferralEngine.AllocationInput(
            used,200,player,l1 ? first : address(0),l2 ? second : address(0),
            500,1300,1700,2500,100,eligible ? 100 : 99);
        (IReferralEngine.Allocation memory x, SSOTTypes.XPAward[] memory awards) = engine.allocate(args);
        uint256 e = used / 50;
        uint256 r0 = l1 ? e/20 : 0;
        uint256 r1 = l1 ? e*13/100 : 0;
        uint256 r2 = l1 && l2 ? e*17/100 : 0;
        assert(x.edge == e && x.operatorShare == e/2 && x.r0 == r0 && x.r1 == r1 && x.r2 == r2);
        assert(x.protocolFee == e/2-r0-r1-r2);
        uint256 n = fullRefund || !l1 ? 0 : l2 ? 3 : 2;
        assert(awards.length == n);
        for (uint256 j; j<n; ++j) {
            SSOTTypes.XPAward memory a = awards[j];
            address payee = j==0 ? player : j==1 ? first : second;
            uint256 amount = j==0 ? r0 : j==1 ? r1 : r2;
            uint256 held = j==0 ? 0 : amount/4;
            assert(a.sourcePlayer == player && a.payee == payee && a.holdback == held);
            assert(a.reason == (j==0 ? keccak256("REF_L0") : j==1 ? keccak256("REF_L1") : keccak256("REF_L2")));
            assert(a.accrued == (eligible || j==0 ? amount-held : 0));
            assert(a.locked == (eligible || j==0 ? 0 : amount-held));
        }
    }
    function test_twoPayees() public view { check_awards(true,true,true,false); }
    function test_missingL1() public view { check_awards(false,true,false,false); }
}
