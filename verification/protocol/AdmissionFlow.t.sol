// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;
import {TerminalPayableProof,Position} from "./TerminalPayable.t.sol";

interface Cursor { function nextPositionId() external view returns(uint256); }
contract AdmissionFlow is TerminalPayableProof {
    function check_limit(uint112 s,uint112 r,bool alreadyTwo,bool otherPool) public {
        uint256 stake=s;uint256 reserve=r;
        uint256 oldId=open(player,10000);
        if(alreadyTwo) open(player,10000);
        uint256 priorStake=alreadyTwo ? 20000 : 10000;
        uint256 gross=capital+priorStake+stake;
        bool allowed=!otherPool && !alreadyTwo && stake>=10000 && reserve>=stake
            && gross<=2**108-1 && reserve+3*priorStake+gross*6000/10000<=gross;
        token.mint(hub,stake);
        uint256 cash=token.balanceOf(address(bank));
        uint256 cursor=Cursor(address(router)).nextPositionId();
        vm.prank(hub);
        (bool ok,bytes memory data)=address(router).call(abi.encodeCall(router.openPosition,
            (otherPool ? 2 : 1,player,stake,reserve,bytes32(uint256(27)),200)));
        assert(ok==allowed);
        if(ok){
            uint256 id=abi.decode(data,(uint256));
            Position memory p=router.getPosition(id);
            assert(id==cursor && p.bank==address(bank) && p.pool==1 && p.hub==hub && p.player==player);
            assert(p.reserved==reserve && p.stake==stake && p.snapshot==bytes32(uint256(27)));
        }
        assert(Cursor(address(router)).nextPositionId()==cursor+(ok ? 1 : 0));
        assert(token.balanceOf(address(bank))==cash+(ok ? stake : 0));
        assert(bank.pendingStakeTotal()==priorStake+(ok ? stake : 0));
        assert(bank.totalReserved()==priorStake*3+(ok ? reserve : 0));
        assert(vault.lockedLiquidity()==priorStake*2+(ok ? reserve-stake : 0));
        vm.prank(caller);
        (bool foreign,bytes memory reason)=address(router).call(abi.encodeCall(router.voidPosition,(oldId)));
        assert(!foreign && keccak256(reason)==keccak256(abi.encodeWithSignature("NotOwnerHub(uint256,address,address)",oldId,caller,hub)));
        assert(router.getPosition(oldId).state==1);debts(prior);
    }
    function test_positive() external {check_limit(10519,21719,false,false);}
    function test_exactBuffer() external {
        uint256 g=capital+20000;
        check_limit(10000,uint112(g-g*6000/10000-30000),false,false);
    }
    function test_oneOver() external {
        uint256 g=capital+20000;
        check_limit(10000,uint112(g-g*6000/10000-29999),false,false);
    }
    function test_capRollback() external {check_limit(10000,12000,true,false);}
    function test_otherPool() external {check_limit(10000,12000,false,true);}
}
