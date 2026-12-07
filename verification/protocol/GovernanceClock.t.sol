// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;
import {Test} from "forge-std/Test.sol";
import {GameHub} from "../../src/core/GameHub.sol";
import {GovernanceTimelock} from "../../src/access/GovernanceTimelock.sol";

contract GovernanceClock is Test {
    address constant safe=0x7F0c244e1701B069727670745FD047179Ef8691d;
    address constant guardian=0x52Aeb30572dD5B6dEA62359f54A910575245aDCA;
    uint256 constant start=1_800_000_000;
    GovernanceTimelock tl;
    GameHub hub;

    function setUp() public {
        address[] memory proposers=new address[](1);
        address[] memory cancellers=new address[](1);
        address[] memory executors=new address[](1);
        proposers[0]=safe; cancellers[0]=guardian;
        tl=new GovernanceTimelock(72 hours,proposers,cancellers,executors);
        hub=new GameHub(0x9Fca973a600b2Ecb471aDea4c7bF83BA9BBe5327,
            0xf047Cf59c3d978423B04D7901A101C1034A59607,0x3D8ec50DB786592FA9BdDC6B8e0E58010D6Ca80e,
            0x0ba82971E06E59D424c960454E930da553D0918A,address(tl),3600,200,1000,2000,500,3000);
        assertEq(address(tl).codehash,0xcb9c773592883f73362aeccb0cf60c97d15550b4de3d0bb64fcae4c504427830);
        assertEq(address(hub).codehash,0x89f60da25f09a22776669fe72aa75acfe18ee661d4ac6bf61f56f97eb54cbe8d);
        vm.warp(start);
    }
    function runClock(uint16 bps,uint32 lag,uint32 edgeAge,bool cancelled) private {
        bytes memory data=abi.encodeCall(hub.queueEdgeChange,(bps));
        bytes32 id=tl.hashOperation(address(hub),0,data,bytes32(0),bytes32(0));
        vm.prank(safe);tl.schedule(address(hub),0,data,bytes32(0),bytes32(0),72 hours);
        if(cancelled){vm.prank(guardian);tl.cancel(id);}
        vm.warp(start+uint256(lag));
        (bool ok,)=address(tl).call(abi.encodeCall(tl.execute,(address(hub),0,data,bytes32(0),bytes32(0))));
        bool expected=!cancelled && lag>=72 hours && bps>=1 && bps<=500;
        assertEq(ok,expected);
        assertEq(tl.isOperationDone(id),expected);
        assertEq(hub.defaultHouseEdgeBps(),200);
        vm.warp(start+uint256(lag)+edgeAge);
        (bool applied,)=address(hub).call(abi.encodeCall(hub.activateEdgeChange,()));
        assertEq(applied,expected && edgeAge>=7 days);
        assertEq(hub.defaultHouseEdgeBps(),applied ? bps : 200);
        (bool repeat,)=address(hub).call(abi.encodeCall(hub.activateEdgeChange,()));
        assertFalse(repeat);
    }
    function testFuzz_clocks(uint16 bps,uint32 lag,uint32 age,bool cancelled) public {
        runClock(bps%504,lag%600000,age%1209601,cancelled);
    }
    function test_boundary72hMinusOne() public {runClock(450,259199,604800,false);}
    function test_boundarySevenDaysMinusOne() public {runClock(450,259200,604799,false);}
    function test_exactTwoClocks() public {runClock(450,259200,604800,false);}
    function test_zeroEdgeRejected() public {runClock(0,259200,604800,false);}
    function test_excessEdgeRejected() public {runClock(501,259200,604800,false);}
    function test_cancelled() public {runClock(450,259200,604800,true);}
}
