// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;
import {Vm} from "./PlayerPayable.t.sol";
import {Position} from "./TerminalPayable.t.sol";
import {VrfCode} from "../src/VrfCode.sol";

struct Request {address bank; address hub; uint256 bet; address payer; uint256 paid; uint256 charged; uint256 seed; uint8 state;}
interface Vrf {
    function wrapper() external view returns(address);
    function getRequest(uint256) external view returns(Request memory);
    function requestRandomWords(uint256,uint32,uint16) external payable returns(uint256,uint256);
    function rawFulfillRandomWords(uint256,uint256[] calldata) external;
    function unbookedResultCount(address) external view returns(uint256);
    function totalRefundCredit() external view returns(uint256);
    function refundCreditOf(address) external view returns(uint256);
    function claimRefund() external returns(uint256);
    function retry(uint256) external returns(bool);
    function acknowledge(uint256) external;
    function acknowledgeVoid(uint256) external;
    function cancel(uint256) external;
}
interface FundsVm {function deal(address,uint256) external;}
contract PositionBook {
    mapping(uint256=>Position) public positions;
    address constant vrf=0xf047Cf59c3d978423B04D7901A101C1034A59607;
    function settlementConsumer(address) external pure returns(address){return vrf;}
    function getPosition(uint256 id) external view returns(Position memory){return positions[id];}
    function mark(uint256 id,address hub,address bank,address payer,uint8 state) external {
        positions[id]=Position(id,hub,1,address(1),bank,payer,10000,20000,bytes32(0),200,state);
    }
}
contract PricedProvider {
    uint256 private count;
    function calculateRequestPriceNative(uint32,uint32) external pure returns(uint256){return 19;}
    function requestRandomWordsInNative(uint32,uint16,uint32,bytes calldata) external payable returns(uint256){
        require(msg.value==19);return ++count;
    }
}
contract Payer {
    bool public accepts;
    function enable() external {accepts=true;}
    receive() external payable {require(accepts);}
}

contract RequestFlow {
    Vm constant vm=Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    Vrf constant vrf=Vrf(0xf047Cf59c3d978423B04D7901A101C1034A59607);
    PositionBook constant book=PositionBook(0x9Fca973a600b2Ecb471aDea4c7bF83BA9BBe5327);
    address constant hubA=address(0x1010);
    address constant hubB=address(0x2020);
    address constant bankA=address(0xba01);
    address constant bankB=address(0xba02);
    address constant bob=address(0xb0b);
    Payer alice;
    function setUp() public {
        vm.etch(address(vrf),VrfCode.runtime());
        vm.etch(vrf.wrapper(),type(PricedProvider).runtimeCode);
        vm.etch(address(book),type(PositionBook).runtimeCode);
        alice=new Payer();
        FundsVm(address(vm)).deal(address(this),2**100);
        FundsVm(address(vm)).deal(hubA,2**100);
        FundsVm(address(vm)).deal(hubB,2**100);
        book.mark(1,hubA,bankA,address(alice),1);
        book.mark(2,hubB,bankB,bob,1);
    }
    function deliver(uint256 id,uint256 seed) private {
        uint256[] memory words=new uint256[](1);
        words[0]=seed;
        address provider=vrf.wrapper();
        vm.prank(provider);vrf.rawFulfillRandomWords(id,words);
    }
    function check_fees(uint96 change,uint96 next) public {
        vm.assume(change>0);
        vm.prank(hubA);(uint256 id,uint256 fee)=vrf.requestRandomWords{value:uint256(change)+19}(1,2447746,1);
        assert(id==1 && fee==19 && vrf.getRequest(id).payer==address(alice));
        assert(vrf.refundCreditOf(address(alice))==change && address(vrf).balance==change);
        vm.prank(hubB);
        (bool short,)=address(vrf).call{value:18}(abi.encodeCall(vrf.requestRandomWords,(2,2447746,1)));
        assert(!short && vrf.totalRefundCredit()==change);
        vm.prank(hubB);vrf.requestRandomWords{value:uint256(next)+19}(2,2447746,1);
        uint256 bobDue=vrf.refundCreditOf(bob);
        assert((bobDue==0 || bobDue==next) && bob.balance+bobDue==next);
        assert(address(vrf).balance==uint256(change)+bobDue && vrf.totalRefundCredit()==uint256(change)+bobDue);
        vm.prank(bob);assert(vrf.claimRefund()==bobDue && bob.balance==next);
        vm.prank(address(alice));(bool ok,)=address(vrf).call(abi.encodeCall(vrf.claimRefund,()));
        assert(!ok && vrf.totalRefundCredit()==change && vrf.refundCreditOf(address(alice))==change);
        alice.enable();vm.prank(address(alice));assert(vrf.claimRefund()==change);
        vm.prank(address(alice));assert(vrf.claimRefund()==0 && address(alice).balance==change);
        assert(vrf.totalRefundCredit()==0 && address(vrf).balance==0);
    }
    function check_terminal(uint256 seed,uint256 later,uint8 kind) public {
        vm.assume(kind<3);
        vm.prank(hubA);vrf.requestRandomWords{value:19}(1,2447746,1);
        vm.prank(hubB);vrf.requestRandomWords{value:19}(2,2447746,1);
        deliver(2,later);
        assert(vrf.unbookedResultCount(bankB)==1);
        if(kind==0){
            book.mark(1,hubA,bankA,address(alice),3);
            vm.prank(hubA);vrf.cancel(1);
        } else {
            deliver(1,seed);deliver(1,later);
            assert(vrf.unbookedResultCount(bankA)==1 && !vrf.retry(1));
            assert(vrf.getRequest(1).seed==seed);
            book.mark(1,hubA,bankA,address(alice),kind==1 ? 2 : 4);
            bytes memory confirm=kind==1 ? abi.encodeCall(vrf.acknowledge,(1)) : abi.encodeCall(vrf.acknowledgeVoid,(1));
            vm.prank(hubB);(bool alien,)=address(vrf).call(confirm);
            assert(!alien && vrf.unbookedResultCount(bankA)==1);
            vm.prank(hubA);(bool own,)=address(vrf).call(confirm);
            assert(own);
        }
        deliver(1,later);
        assert(vrf.getRequest(1).state==(kind==0 ? 4 : kind==1 ? 3 : 5));
        assert(vrf.getRequest(1).seed==(kind==0 ? 0 : seed));
        assert(vrf.unbookedResultCount(bankA)==0 && vrf.unbookedResultCount(bankB)==1);
        assert(vrf.getRequest(2).state==2 && vrf.getRequest(2).seed==later);
        (bool again,)=address(vrf).call(abi.encodeCall(vrf.retry,(1)));
        assert(!again);
    }
    function testFuzz_fee(uint96 c,uint96 n) external {check_fees(c==0 ? 1 : c,n);}
    function testFuzz_terminal(uint256 a,uint256 b,uint8 k) external {check_terminal(a,b,k%3);}
    function test_zeroSeed() external {check_terminal(0,1,1);}
    function test_void() external {check_terminal(17,11,2);}
    function test_refund() external {check_terminal(23,17,0);}
}
