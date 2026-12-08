// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;

import {TerminalPayableProof} from "./TerminalPayable.t.sol";
import {BankFixture} from "../src/BankFixture.sol";

contract DebtFrameProof is TerminalPayableProof {
    function addExisting(address p, uint96 extra) internal {
        uint256 balance = bank.playerPayable(p) + extra;
        vm.store(address(bank), keccak256(abi.encode(p, BankFixture.DEBTS)), bytes32(balance));
        vm.store(address(bank), bytes32(BankFixture.TOTAL), bytes32(bank.playerPayableTotal() + extra));
        token.mint(address(bank), extra);
    }

    // Existing debts are arbitrary backed amounts. The new position goes through the
    // public Router, Bank and Vault. The second creditor may be any distinct eligible address.
    function frame(address p, address q, uint96 existing, uint96 unrelated, uint8 terminal) internal {
        vm.assume(p != q && p != address(0) && p != address(bank) && p != address(vault));
        vm.assume(q != address(0) && q != address(bank) && q != address(vault));
        addExisting(p, existing);
        addExisting(q, unrelated);
        uint256 beforeP = bank.playerPayable(p);
        uint256 beforeQ = bank.playerPayable(q);
        uint256 beforeTotal = bank.playerPayableTotal();
        uint256 id = open(p, 50000);
        token.refuse(p, 2);
        Terms memory t = Terms(50000, 55000, 30000, 20000, 0, 0);
        uint256 due = terminal == 3 ? 20000 : 50000;
        invoke(hub, address(router), payload(terminal, id, t));
        assert(router.getPosition(id).state == terminal);
        assert(bank.playerPayable(p) == beforeP + due && bank.playerPayable(q) == beforeQ);
        assert(bank.playerPayableTotal() == beforeTotal + due);
        replay(id, terminal, t);
        token.refuse(p, 0);
        uint256 cash = token.balanceOf(p);
        bytes memory result = invoke(q, address(bank), abi.encodeCall(bank.claimPlayerPayable, (p)));
        assert(abi.decode(result, (uint256)) == beforeP + due && token.balanceOf(p) == cash + beforeP + due);
        assert(bank.playerPayable(p) == 0 && bank.playerPayable(q) == beforeQ);
        assert(bank.playerPayableTotal() == beforeTotal - beforeP);
        result = invoke(q, address(bank), abi.encodeCall(bank.claimPlayerPayable, (p)));
        assert(abi.decode(result, (uint256)) == 0 && bank.playerPayableTotal() == beforeTotal - beforeP);
    }

    function check_settleFrame(address p, address q, uint96 a, uint96 b) public {
        frame(p, q, a, b, 2);
    }

    function check_refundFrame(address p, address q, uint96 a, uint96 b) public {
        frame(p, q, a, b, 3);
    }

    function check_voidFrame(address p, address q, uint96 a, uint96 b) public {
        frame(p, q, a, b, 4);
    }

    function check_emptyClaim(address p, address by) public {
        vm.assume(bank.playerPayable(p) == 0);
        uint256 oldTotal = bank.playerPayableTotal();
        uint256 oldCash = token.balanceOf(address(bank));
        uint256 oldBalance = token.balanceOf(p);
        token.refuse(p, 2);
        bytes memory result = invoke(by, address(bank), abi.encodeCall(bank.claimPlayerPayable, (p)));
        assert(
            abi.decode(result, (uint256)) == 0 && bank.playerPayable(p) == 0 && bank.playerPayableTotal() == oldTotal
        );
        assert(token.balanceOf(p) == oldBalance && token.balanceOf(address(bank)) == oldCash);
    }

    function test_rolesAndExistingDebts() public {
        frame(peer, player, 300, 900, 2);
    }

    function test_emptyAddressAndCustodians() public {
        check_emptyClaim(address(0), caller);
        check_emptyClaim(address(bank), peer);
        check_emptyClaim(address(vault), player);
    }
}
