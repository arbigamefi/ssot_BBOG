// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;

import {BankFixture} from "../src/BankFixture.sol";

interface Vm {
    function assume(bool condition) external;
    function etch(address target, bytes calldata code) external;
    function store(address target, bytes32 slot, bytes32 value) external;
    function load(address target, bytes32 slot) external view returns (bytes32);
    function prank(address caller) external;
}

interface IBankClaims {
    function playerPayable(address player) external view returns (uint256);
    function playerPayableTotal() external view returns (uint256);
    function claimPlayerPayable(address player) external returns (uint256);
}

/// An independent transfer ledger. Only the token is replaced in this verification.
contract TokenModel {
    error Blocked();
    mapping(address => uint256) public balanceOf;
    uint8 private refusal;

    function seed(address account, uint256 value) external { balanceOf[account] = value; }
    function setRefusal(uint8 mode) external { refusal = mode; }

    function transfer(address to, uint256 value) external returns (bool) {
        if (refusal == 1) return false;
        if (refusal == 2) revert Blocked();
        balanceOf[msg.sender] -= value;
        balanceOf[to] += value;
        return true;
    }
}

contract PlayerPayableProof {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    IBankClaims constant bank = IBankClaims(0x53b298116a6a4E73651E4625620D7386C3b01f7C);
    TokenModel constant token = TokenModel(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    address constant vault = 0xE23987bf055EdeB187440DeC0EF9A7C8042abb99;
    address constant peer = address(0x211);
    bytes32 constant guard = 0x9b779b17422d0df92223018b32b4d1fa46e071723d6817e2486d003becc55f00;

    struct State {
        address player;
        address caller;
        uint256 debt;
        uint256 total;
        uint256 cash;
        uint256 previousBalance;
    }

    function setUp() public {
        vm.etch(address(bank), BankFixture.runtime());
        assert(address(bank).codehash == 0x3983c8a2e88f9abcb28faae97d70df8418c479ec1ccb659a2e77db8f84a24b22);
        vm.store(address(bank), guard, bytes32(uint256(1)));
        vm.etch(address(token), type(TokenModel).runtimeCode);
    }

    function debtSlot(address player) internal pure returns (bytes32) {
        return keccak256(abi.encode(player, BankFixture.DEBTS));
    }

    function seed(State memory s) internal {
        vm.assume(s.player != address(0) && s.player != address(bank) && s.player != vault && s.player != peer);
        vm.assume(s.debt > 0 && s.total >= s.debt && s.cash >= s.total);
        vm.assume(s.previousBalance <= type(uint256).max - s.debt);
        vm.store(address(bank), debtSlot(s.player), bytes32(s.debt));
        vm.store(address(bank), debtSlot(peer), bytes32(s.total - s.debt));
        vm.store(address(bank), bytes32(BankFixture.TOTAL), bytes32(s.total));
        token.seed(address(bank), s.cash);
        token.seed(s.player, s.previousBalance);
        token.seed(vault, 17);
        observe(s, false);
    }

    function observe(State memory s, bool paid) internal view {
        uint256 delta = paid ? s.debt : 0;
        assert(bank.playerPayable(s.player) == s.debt - delta);
        assert(bank.playerPayableTotal() == s.total - delta);
        assert(bank.playerPayable(peer) == s.total - s.debt);
        assert(token.balanceOf(address(bank)) == s.cash - delta);
        assert(token.balanceOf(s.player) == s.previousBalance + delta);
        assert(token.balanceOf(vault) == 17);
        assert(vm.load(address(bank), guard) == bytes32(uint256(1)));
    }

    function claim(address caller, address player) internal returns (bool, bytes memory) {
        vm.prank(caller);
        return address(bank).call(abi.encodeCall(bank.claimPlayerPayable, (player)));
    }

    function expectPayment(State memory s, address caller, uint256 amount) internal {
        (bool ok, bytes memory data) = claim(caller, s.player);
        assert(ok && data.length == 32 && abi.decode(data, (uint256)) == amount);
        observe(s, true);
    }

    function check_success(State memory s) public {
        seed(s);
        expectPayment(s, s.caller, s.debt);
    }

    function check_refusal(State memory s, bool reverts) public {
        seed(s);
        token.setRefusal(reverts ? 2 : 1);
        (bool ok, bytes memory data) = claim(s.caller, s.player);
        bytes memory expected = reverts ? abi.encodeWithSelector(TokenModel.Blocked.selector)
            : abi.encodeWithSignature("SafeERC20FailedOperation(address)", address(token));
        assert(!ok && keccak256(data) == keccak256(expected));
        observe(s, false);
        token.setRefusal(0);
        expectPayment(s, peer, s.debt);
    }

    function check_repeat(State memory s, address again) public {
        seed(s);
        expectPayment(s, s.caller, s.debt);
        // A zero-debt call must still succeed if the token now rejects every transfer.
        token.setRefusal(2);
        expectPayment(s, again, 0);
    }

    function witness() internal pure returns (State memory) {
        return State(address(0x101), address(0x102), 1e6, 3e6, 7e6, 2e6);
    }

    function test_success() public { check_success(witness()); }
    function test_selfClaim() public {
        State memory s = witness();
        s.caller = s.player;
        check_success(s);
    }
    function test_falseReturn() public { check_refusal(witness(), false); }
    function test_tokenRevert() public { check_refusal(witness(), true); }
    function test_repeat() public { check_repeat(witness(), address(0x103)); }

    // Deliberately false postconditions. Select these explicitly for counterexample controls.
    function control_unreducedTotal(State memory s) public {
        check_success(s);
        assert(bank.playerPayableTotal() == s.total);
    }

    function control_paidCallerInstead(State memory s) public {
        vm.assume(s.player != s.caller);
        check_success(s);
        assert(token.balanceOf(s.player) == s.previousBalance);
    }

    function control_rejectedClaimErasedDebt(State memory s) public {
        seed(s);
        token.setRefusal(2);
        (bool ok,) = claim(s.caller, s.player);
        assert(!ok);
        assert(bank.playerPayable(s.player) == 0);
    }

    function control_secondPayment(State memory s) public {
        seed(s);
        expectPayment(s, s.caller, s.debt);
        (bool ok, bytes memory data) = claim(peer, s.player);
        assert(ok && data.length == 32);
        assert(abi.decode(data, (uint256)) == s.debt);
    }
}
