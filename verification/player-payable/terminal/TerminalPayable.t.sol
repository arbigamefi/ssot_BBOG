// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;

import {BankFixture} from "../src/BankFixture.sol";
import {SettlementRouterFixture} from "../src/SettlementRouterFixture.sol";
import {LiquidityVaultFixture} from "../src/LiquidityVaultFixture.sol";
import {Vm, IBankClaims} from "./PlayerPayable.t.sol";

struct Award {
    address payee;
    address source;
    uint256 accrued;
    uint256 locked;
    uint256 holdback;
    bytes32 reason;
}

struct Position {
    uint256 id;
    address hub;
    uint64 pool;
    address asset;
    address bank;
    address player;
    uint256 stake;
    uint256 reserved;
    bytes32 snapshot;
    uint16 edge;
    uint8 state;
}

interface Router {
    function openPosition(uint64, address, uint256, uint256, bytes32, uint16) external returns (uint256);
    function settlePosition(uint256, uint256, uint256, uint256, uint256, Award[] calldata) external;
    function refundPosition(uint256, uint256) external;
    function voidPosition(uint256) external;
    function getPosition(uint256) external view returns (Position memory);
}

interface Bank is IBankClaims {
    function setSettlementRouterOnce(address) external;
    function setRandomnessConsumerOnce(address) external;
    function setRiskReserveBps(uint256) external;
    function setMinBetAmount(uint256) external;
    function pendingStakeTotal() external view returns (uint256);
    function totalReserved() external view returns (uint256);
    function protocolFeesPayable() external view returns (uint256);
    function xpAccruedTotal() external view returns (uint256);
    function holds(uint256) external view returns (address, uint256, uint256, uint48, bool);
}

interface Vault {
    function addDepositFor(address, uint256) external returns (uint48);
    function getReserve() external view returns (uint128);
    function lockedLiquidity() external view returns (uint128);
}

library Accounts {
    address internal constant BANK = 0x53b298116a6a4E73651E4625620D7386C3b01f7C;
    address internal constant HUB = 0xEca9e683DD667d9BfF7906764e627a770657416D;
    address internal constant ROUTER = 0x9Fca973a600b2Ecb471aDea4c7bF83BA9BBe5327;
    address internal constant TOKEN = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
}

contract AdmissionReads {
    function isRegisteredHub(address h) external pure returns (bool) {
        return h == Accounts.HUB;
    }

    function isHubAllowedForPool(uint64 p, address h) external pure returns (bool) {
        return p == 1 && h == Accounts.HUB;
    }

    function pool(uint64 p) external pure returns (address, address, uint8, bool) {
        return (Accounts.TOKEN, Accounts.BANK, 1, p == 1);
    }

    function settlementRouter() external pure returns (address) {
        return Accounts.ROUTER;
    }

    function unbookedResultCount(address) external pure returns (uint256) {
        return 0;
    }
}

/// Exact token with explicit allowances and recipient-specific refusal.
contract AssetLedger {
    error Refused();
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    address blocked;
    uint8 mode;

    function mint(address to, uint256 n) external {
        balanceOf[to] += n;
    }

    function refuse(address who, uint8 how) external {
        blocked = who;
        mode = how;
    }

    function approve(address spender, uint256 n) external returns (bool) {
        allowance[msg.sender][spender] = n;
        return true;
    }

    function transferFrom(address from, address to, uint256 n) external returns (bool) {
        uint256 limit = allowance[from][msg.sender];
        if (limit != type(uint256).max) allowance[from][msg.sender] = limit - n;
        return move(from, to, n);
    }

    function transfer(address to, uint256 n) external returns (bool) {
        return move(msg.sender, to, n);
    }

    function move(address from, address to, uint256 n) internal returns (bool) {
        if (to == blocked && mode != 0) {
            if (mode == 1) return false;
            revert Refused();
        }
        balanceOf[from] -= n;
        balanceOf[to] += n;
        return true;
    }
}

interface RecordedEvents {
    struct Log {
        bytes32[] topics;
        bytes data;
        address emitter;
    }
    function recordLogs() external;
    function getRecordedLogs() external returns (Log[] memory);
}

contract TerminalPayableProof {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    Bank constant bank = Bank(Accounts.BANK);
    Router constant router = Router(Accounts.ROUTER);
    Vault constant vault = Vault(0xE23987bf055EdeB187440DeC0EF9A7C8042abb99);
    AssetLedger constant token = AssetLedger(Accounts.TOKEN);
    address constant hub = Accounts.HUB;
    address constant governance = 0xFf4ba483647a7316d5e091D08946a3441775A954;
    address constant registry = 0x8eB2aF628db86D68848F0a169C6D70F9baD99c04;
    address constant consumer = 0xf047Cf59c3d978423B04D7901A101C1034A59607;
    address constant player = address(0x101);
    address constant peer = address(0x202);
    address constant caller = address(0x303);
    uint256 constant prior = 10000;
    uint256 constant other = 12000;
    uint256 constant capital = 1 << 104;
    bytes32 constant guard = 0x9b779b17422d0df92223018b32b4d1fa46e071723d6817e2486d003becc55f00;

    struct Terms {
        uint256 stake;
        uint256 gross;
        uint256 net;
        uint256 refund;
        uint256 fee;
        uint256 xp;
    }

    function invoke(address sender, address target, bytes memory callData) internal returns (bytes memory result) {
        vm.prank(sender);
        (bool ok, bytes memory data) = target.call(callData);
        assert(ok);
        return data;
    }

    function setUp() public {
        vm.etch(address(bank), BankFixture.runtime());
        vm.etch(address(router), SettlementRouterFixture.runtime());
        vm.etch(address(vault), LiquidityVaultFixture.runtime());
        assert(address(bank).codehash == 0x3983c8a2e88f9abcb28faae97d70df8418c479ec1ccb659a2e77db8f84a24b22);
        assert(address(router).codehash == 0x0f7d8fb5284920d25a52dbbe7d8a8f4739a5122c38d84fe7fef8658d07b597dc);
        assert(address(vault).codehash == 0xa19f46fc81ca95944358b84160b052813a67ba2b069eb91f498f5eba10a5b082);
        vm.etch(registry, type(AdmissionReads).runtimeCode);
        vm.etch(consumer, type(AdmissionReads).runtimeCode);
        vm.etch(address(token), type(AssetLedger).runtimeCode);
        // Constructor fields used by these entry points. No position, payable or tree node is injected.
        vm.store(address(bank), 0, bytes32(uint256(uint160(governance))));
        vm.store(address(bank), guard, bytes32(uint256(1)));
        vm.store(address(vault), guard, bytes32(uint256(1)));
        vm.store(address(vault), 0, bytes32((uint256(1) << 48) | (uint256(1) << 40)));
        vm.store(address(router), 0, bytes32(uint256(1)));
        invoke(governance, address(bank), abi.encodeCall(bank.setRiskReserveBps, (6000)));
        invoke(governance, address(bank), abi.encodeCall(bank.setMinBetAmount, (10000)));
        invoke(governance, address(bank), abi.encodeCall(bank.setSettlementRouterOnce, (address(router))));
        invoke(governance, address(bank), abi.encodeCall(bank.setRandomnessConsumerOnce, (consumer)));
        invoke(address(bank), address(token), abi.encodeCall(token.approve, (address(vault), type(uint256).max)));
        token.mint(caller, capital);
        invoke(caller, address(token), abi.encodeCall(token.approve, (address(vault), capital)));
        bytes memory result = invoke(caller, address(vault), abi.encodeCall(vault.addDepositFor, (caller, capital)));
        assert(abi.decode(result, (uint48)) == uint48(1 << 40) && vault.getReserve() == capital);
        token.mint(hub, capital);
        invoke(hub, address(token), abi.encodeCall(token.approve, (address(bank), type(uint256).max)));
        assert(bank.playerPayableTotal() == 0);
        uint256 first = open(player, prior);
        uint256 second = open(peer, other);
        invoke(hub, address(router), abi.encodeCall(router.voidPosition, (first)));
        invoke(hub, address(router), abi.encodeCall(router.voidPosition, (second)));
        debts(prior);
    }

    function open(address who, uint256 stake) internal returns (uint256 id) {
        // The debt theorem starts at an admitted position. Concrete witnesses require a successful open.
        bytes memory request = abi.encodeCall(router.openPosition, (1, who, stake, 3 * stake, bytes32(0), 200));
        vm.prank(hub);
        (bool ok, bytes memory data) = address(router).call(request);
        vm.assume(ok);
        id = abi.decode(data, (uint256));
        assert(router.getPosition(id).state == 1);
        (address owner, uint256 s, uint256 reserved,, bool live) = bank.holds(id);
        assert(live && owner == who && s == stake && reserved == 3 * stake);
    }

    function debts(uint256 due) internal view {
        assert(bank.playerPayable(player) == due);
        assert(bank.playerPayable(peer) == other);
        assert(bank.playerPayableTotal() == other + due);
    }

    // State enum at the Router is Held=1, Settled=2, Refunded=3, Voided=4.
    function payload(uint8 state, uint256 id, Terms memory t) internal pure returns (bytes memory) {
        if (state == 3) return abi.encodeCall(router.refundPosition, (id, t.refund));
        if (state == 4) return abi.encodeCall(router.voidPosition, (id));
        Award[] memory awards = new Award[](t.xp == 0 ? 0 : 1);
        if (awards.length != 0) awards[0] = Award(peer, player, t.xp, 0, 0, 0);
        return abi.encodeCall(router.settlePosition, (id, t.gross, t.net, t.refund, t.fee, awards));
    }

    function replay(uint256 id, uint8 state, Terms memory t) internal {
        bytes memory reason = abi.encodeWithSignature("BadPositionState(uint256,uint8,uint8)", id, state, uint8(1));
        for (uint8 attempt = 2; attempt <= 4; ++attempt) {
            bytes memory callData = payload(attempt, id, t);
            vm.prank(hub);
            (bool ok, bytes memory data) = address(router).call(callData);
            assert(!ok && keccak256(data) == keccak256(reason));
        }
    }

    function claim(uint256 amount) internal {
        bytes memory data = invoke(caller, address(bank), abi.encodeCall(bank.claimPlayerPayable, (player)));
        assert(abi.decode(data, (uint256)) == amount);
    }

    function scenario(uint8 state, Terms memory t, uint8 mode) internal {
        uint256 id = open(player, t.stake);
        assert(bank.pendingStakeTotal() == t.stake && bank.totalReserved() == 3 * t.stake);
        assert(vault.lockedLiquidity() == 2 * t.stake);
        uint256 owed = state == 2 ? t.net + t.refund : (state == 3 ? t.refund : t.stake);
        uint256 credit = state == 4 || mode != 0 ? owed : 0;
        uint256 direct = owed - credit;
        token.refuse(player, mode);
        invoke(hub, address(router), payload(state, id, t));
        assert(router.getPosition(id).state == state);
        (,,,, bool live) = bank.holds(id);
        assert(!live && bank.pendingStakeTotal() == 0 && bank.totalReserved() == 0 && vault.lockedLiquidity() == 0);
        uint256 costs = owed + t.fee + t.xp;
        uint256 root = capital + t.stake - costs;
        assert(vault.getReserve() == root && token.balanceOf(address(vault)) == root);
        assert(bank.protocolFeesPayable() == t.fee && bank.xpAccruedTotal() == t.xp);
        uint256 cash = other + prior + credit + t.fee + t.xp;
        debts(prior + credit);
        assert(token.balanceOf(player) == direct && token.balanceOf(address(bank)) == cash);
        replay(id, state, t);
        token.refuse(player, 2);
        vm.prank(caller);
        (bool ok, bytes memory reason) = address(bank).call(abi.encodeCall(bank.claimPlayerPayable, (player)));
        assert(!ok && keccak256(reason) == keccak256(abi.encodeWithSelector(AssetLedger.Refused.selector)));
        debts(prior + credit);
        assert(token.balanceOf(address(bank)) == cash && token.balanceOf(player) == direct);
        token.refuse(player, 0);
        claim(prior + credit);
        token.refuse(player, 2);
        claim(0);
        replay(id, state, t);
        debts(0);
        assert(token.balanceOf(player) == prior + owed && token.balanceOf(caller) == 0 && token.balanceOf(peer) == 0);
        assert(token.balanceOf(address(bank)) == other + t.fee + t.xp);
        assert(vault.getReserve() == root && token.balanceOf(address(vault)) == root && vault.lockedLiquidity() == 0);
    }

    function settle(uint96 s, uint96 g, uint96 n, uint96 r, uint8 mode) internal {
        vm.assume(s >= 10000 && n <= g && r <= s && uint256(g) + r <= uint256(s) * 3);
        scenario(2, Terms(s, g, n, r, 0, 0), mode);
    }

    function refund(uint96 s, uint96 r, uint8 mode) internal {
        vm.assume(s >= 10000 && r <= s);
        scenario(3, Terms(s, 0, 0, r, 0, 0), mode);
    }

    function check_settleDirect(uint96 s, uint96 g, uint96 n, uint96 r) public {
        settle(s, g, n, r, 0);
    }

    function check_settleFalse(uint96 s, uint96 g, uint96 n, uint96 r) public {
        settle(s, g, n, r, 1);
    }

    function check_settleRevert(uint96 s, uint96 g, uint96 n, uint96 r) public {
        settle(s, g, n, r, 2);
    }

    function check_refundDirect(uint96 s, uint96 r) public {
        refund(s, r, 0);
    }

    function check_refundFalse(uint96 s, uint96 r) public {
        refund(s, r, 1);
    }

    function check_refundRevert(uint96 s, uint96 r) public {
        refund(s, r, 2);
    }

    function check_void(uint96 s, bool refused) public {
        vm.assume(s >= 10000);
        scenario(4, Terms(s, 0, 0, 0, 0, 0), refused ? 1 : 0);
    }

    function check_newDebtAfterClaim(uint96 s) public {
        vm.assume(s >= 10000);
        claim(prior);
        debts(0);
        uint256 id = open(player, s);
        invoke(hub, address(router), abi.encodeCall(router.voidPosition, (id)));
        debts(s);
        claim(s);
        debts(0);
        invoke(caller, address(bank), abi.encodeCall(bank.claimPlayerPayable, (peer)));
        assert(bank.playerPayableTotal() == 0 && bank.playerPayable(peer) == 0);
        assert(token.balanceOf(player) == prior + uint256(s) && token.balanceOf(peer) == other);
        assert(token.balanceOf(address(bank)) == 0);
    }

    function eventWitness(uint8 state, Terms memory t, uint8 mode, uint256 credit) internal {
        RecordedEvents logs = RecordedEvents(address(vm));
        logs.recordLogs();
        scenario(state, t, mode);
        RecordedEvents.Log[] memory entries = logs.getRecordedLogs();
        uint256 creates;
        uint256 payments;
        for (uint256 i; i < entries.length; ++i) {
            RecordedEvents.Log memory e = entries[i];
            if (e.emitter != address(bank)) continue;
            if (e.topics[0] == keccak256("PlayerPayableCreated(uint256,address,uint256)")) {
                ++creates;
                assert(e.topics.length == 3 && uint256(e.topics[1]) == 3);
                assert(address(uint160(uint256(e.topics[2]))) == player && abi.decode(e.data, (uint256)) == credit);
            }
            if (e.topics[0] == keccak256("PlayerPayablePaid(address,address,uint256)")) {
                ++payments;
                assert(e.topics.length == 3 && address(uint160(uint256(e.topics[1]))) == player);
                assert(
                    address(uint160(uint256(e.topics[2]))) == caller && abi.decode(e.data, (uint256)) == prior + credit
                );
            }
        }
        assert(creates == (credit == 0 ? 0 : 1) && payments == 1);
    }

    function test_newDebtAfterClaim() public {
        check_newDebtAfterClaim(57000);
    }

    function test_settleCreditEvent() public {
        eventWitness(2, Terms(1000000, 2500000, 2200000, 300000, 700, 900), 1, 2500000);
    }

    function test_refundCreditEvent() public {
        eventWitness(3, Terms(1000000, 0, 0, 460000, 0, 0), 2, 460000);
    }

    function test_voidCreditEvent() public {
        eventWitness(4, Terms(1000000, 0, 0, 0, 0, 0), 0, 1000000);
    }

    function test_noCreditEventOnDirectPayment() public {
        eventWitness(2, Terms(1000000, 550000, 500000, 300000, 0, 0), 0, 0);
    }

    function test_noCreditEventOnZeroRefusal() public {
        eventWitness(3, Terms(1000000, 0, 0, 0, 0, 0), 2, 0);
    }

    // Intentionally false oracles, each reached only after validating the setup and terminal call.
    function control_grossInsteadOfNet(uint96 s) public {
        vm.assume(s >= 10000);
        uint256 id = open(player, s);
        token.refuse(player, 1);
        invoke(hub, address(router), payload(2, id, Terms(s, s, s - 1, 0, 0, 0)));
        debts(prior + uint256(s) - 1);
        assert(bank.playerPayable(player) == prior + uint256(s));
    }

    function control_fullStakeForPartialRefund(uint96 s) public {
        vm.assume(s >= 10000);
        uint256 id = open(player, s);
        token.refuse(player, 2);
        invoke(hub, address(router), abi.encodeCall(router.refundPosition, (id, s - 1)));
        debts(prior + uint256(s) - 1);
        assert(bank.playerPayable(player) == prior + uint256(s));
    }

    function control_voidCreditedTwice(uint96 s) public {
        vm.assume(s >= 10000);
        uint256 id = open(player, s);
        invoke(hub, address(router), abi.encodeCall(router.voidPosition, (id)));
        replay(id, 4, Terms(s, 0, 0, 0, 0, 0));
        debts(prior + uint256(s));
        assert(bank.playerPayableTotal() == prior + other + 2 * uint256(s));
    }

    function test_settleWithFeeAndXP() public {
        scenario(2, Terms(1000000, 2500000, 2200000, 300000, 700, 900), 1);
    }

    function test_settleDirect() public {
        settle(1000000, 2500000, 2200000, 300000, 0);
    }

    function test_settleAtCost() public {
        settle(1000000, 1300000, 900000, 100000, 2);
    }

    function test_settleZero() public {
        settle(1000000, 0, 0, 0, 1);
    }

    function test_refundPartial() public {
        refund(1000000, 600000, 1);
    }

    function test_refundFull() public {
        refund(1000000, 1000000, 2);
    }

    function test_refundZero() public {
        refund(1000000, 0, 0);
    }

    function test_voidAccepting() public {
        check_void(1000000, false);
    }

    function test_voidRefusing() public {
        check_void(1000000, true);
    }
}
