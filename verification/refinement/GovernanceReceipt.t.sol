// SPDX-License-Identifier: GPL-3.0
pragma solidity 0.8.37;
import {GameHubRouterTest} from "./GameHubRouter.t.sol";
import {CoinTossModule} from "../../src/modules/cointoss/CoinTossModule.sol";
import {GameHub} from "../../src/core/GameHub.sol";
import {VRFHub} from "../../src/core/VRFHub.sol";
import {LiquidityVault} from "../../src/core/LiquidityVault.sol";
import {SSOTTypes} from "../../src/core/interfaces/SSOTTypes.sol";
import {ILiquidityVaultBank} from "../../src/core/interfaces/ILiquidityVaultBank.sol";

contract RefundReader {
    GameHub immutable hub;
    VRFHub immutable consumer;
    uint256 immutable id;
    constructor(GameHub h, VRFHub c, uint256 expected) { hub=h; consumer=c; id=expected; }
    receive() external payable {
        SSOTTypes.Bet memory b=hub.getBet(id);
        require(b.state==SSOTTypes.BetState.Held && b.requestId==0 && b.vrfRequestedAt==0);
        require(hub.getBetRandomWords(id).length==0 && consumer.requestIdForPosition(id)!=0);
    }
}

contract GovernanceReceiptTest is GameHubRouterTest {
    function test_coinClaimAfterGovernanceHandoverAndLPExit() public {
        bytes32 game = keccak256("COIN");
        vm.startPrank(gov);
        bank.setRiskReserveBps(6000);
        gameHub.registerGame(game, address(new CoinTossModule()), 25, 2_447_746);
        vm.stopPrank();
        (uint256 fee,) = gameHub.quoteVRFFee(game, 1, tx.gasprice);
        vm.prank(player);
        uint256 id = gameHub.placeBet{value:fee}(game, 1, abi.encode(true), SSOTTypes.StakeSpec(10e6,1,0,0),address(0),10000);
        uint256[] memory words=new uint256[](1);
        words[0]=1;
        assertTrue(wrapper.fulfillTo(address(vrf),gameHub.getBet(id).requestId,words));
        assertEq(bank.protocolFeesPayable(),100000);
        assertEq(asset.balanceOf(address(bank)),100000);
        address incoming=address(404);
        vm.prank(gov);
        bank.transferGovernance(incoming);
        vm.prank(incoming);
        bank.acceptGovernance();
        vm.prank(gov);
        vm.expectRevert();
        bank.claimProtocolFees(100000,gov);
        vm.prank(incoming);
        assertEq(bank.claimProtocolFees(100000,incoming),100000);
        assertEq(asset.balanceOf(incoming),100000);
        assertEq(asset.balanceOf(address(bank)),0);
        assertEq(bank.protocolFeesPayable(),0);
        (,,ILiquidityVaultBank.LPStatus gate)=bank.lpAccounting();
        assertEq(uint256(gate),uint256(ILiquidityVaultBank.LPStatus.Ready));
        LiquidityVault v=LiquidityVault(bank.vault());
        uint48 leaf=uint48(1)<<40;
        vm.warp(v.withdrawAfter(leaf));
        uint256 before=asset.balanceOf(gov);
        vm.prank(gov);
        assertEq(v.withdrawDeposit(leaf,1e12),499990300000);
        assertEq(asset.balanceOf(gov)-before,499990300000);
        assertEq(v.totalSupply(),0);
    }

    function test_coinPlayerLimitUsesCurrentEdgeAndPreservesSnapshot() public {
        bytes32 game=keccak256("COIN_LIMIT");
        vm.startPrank(gov);
        gameHub.registerGame(game,address(new CoinTossModule()),25,2_447_746);
        gameHub.queueEdgeChange(300);
        vm.stopPrank();
        vm.warp(block.timestamp+7 days);
        gameHub.activateEdgeChange();
        (uint256 fee,)=gameHub.quoteVRFFee(game,1,tx.gasprice);
        SSOTTypes.StakeSpec memory stake=SSOTTypes.StakeSpec(10e6,1,0,0);
        uint256 head=router.nextPositionId();
        vm.startPrank(player);
        vm.expectRevert();
        gameHub.placeBet{value:fee}(game,1,abi.encode(true),stake,address(0),299);
        assertEq(router.nextPositionId(),head);
        uint256 first=gameHub.placeBet{value:fee}(game,1,abi.encode(true),stake,address(0),300);
        uint256 second=gameHub.placeBet{value:fee}(game,1,abi.encode(true),stake,address(0),0);
        vm.stopPrank();
        assertEq(gameHub.getBet(first).maxHouseEdgeBps,300);
        assertEq(gameHub.getBet(second).maxHouseEdgeBps,300);
        assertEq(gameHub.getBet(second).houseEdgeBps,300);
    }

    function test_standingRegistrationDuringHandoverAndOldBetAfterDelisting() public {
        address nextGov=address(404);
        vm.prank(gov);
        gameHub.transferGovernance(nextGov);
        assertTrue(poolRegistry.isRegisteredHub(address(gameHub)));
        (uint256 fee,)=gameHub.quoteVRFFee(GAME_STAKE,1,tx.gasprice);
        vm.prank(player);
        uint256 id=gameHub.placeBet{value:fee}(GAME_STAKE,1,"",SSOTTypes.StakeSpec(10e6,1,0,0),address(0),0);
        vm.prank(gov);
        poolRegistry.setHubRegistered(address(gameHub),false);
        uint256[] memory words=new uint256[](1);
        words[0]=17;
        assertTrue(wrapper.fulfillTo(address(vrf),gameHub.getBet(id).requestId,words));
        assertEq(uint256(gameHub.getBet(id).state),uint256(SSOTTypes.BetState.Settled));
    }

    function test_registryChecksPendingGovernorBeforeReadmission() public {
        address nextGov=address(404);
        vm.startPrank(gov);
        poolRegistry.setHubRegistered(address(gameHub),false);
        poolRegistry.setHubRegistered(address(gameHub),true);
        poolRegistry.setHubRegistered(address(gameHub),false);
        gameHub.transferGovernance(nextGov);
        vm.expectRevert();
        poolRegistry.setHubRegistered(address(gameHub),true);
        vm.stopPrank();
        assertFalse(poolRegistry.isRegisteredHub(address(gameHub)));
        vm.prank(nextGov);
        gameHub.acceptGovernance();
        vm.startPrank(gov);
        vm.expectRevert();
        poolRegistry.setHubRegistered(address(gameHub),true);
        poolRegistry.transferGovernance(nextGov);
        vm.stopPrank();
        vm.startPrank(nextGov);
        poolRegistry.acceptGovernance();
        poolRegistry.setHubRegistered(address(gameHub),true);
        vm.stopPrank();
        assertTrue(poolRegistry.isRegisteredHub(address(gameHub)));
    }

    function test_changeHookReadsHeldBeforeRequestBinding() public {
        uint256 id=router.nextPositionId();
        RefundReader observer=new RefundReader(gameHub,vrf,id);
        address who=address(observer);
        asset.mint(who,10e6);
        vm.deal(who,10 ether);
        vm.startPrank(who);
        asset.approve(address(gameHub),10e6);
        (uint256 fee,)=gameHub.quoteVRFFee(GAME_STAKE,1,tx.gasprice);
        assertEq(gameHub.placeBet{value:fee+1000}(GAME_STAKE,1,"",SSOTTypes.StakeSpec(10e6,1,0,0),address(0),10000),id);
        vm.stopPrank();
        assertEq(vrf.refundCreditOf(who),0);
        assertEq(who.balance,10 ether-fee);
        SSOTTypes.Bet memory b=gameHub.getBet(id);
        assertEq(uint256(b.state),uint256(SSOTTypes.BetState.PendingVRF));
        assertEq(b.requestId,vrf.requestIdForPosition(id));
        assertGt(b.requestId,0);
    }
}
