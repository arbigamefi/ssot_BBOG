// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.37;

import {H1RuntimeProof} from "./H1Runtime.t.sol";

interface Snapshots {
    function snapshotState() external returns (uint256);
    function revertToState(uint256 id) external returns (bool);
}

contract H1Matrix is H1RuntimeProof {
    function verifyRange(uint8 side, bool loss) private {
        Snapshots snapshot = Snapshots(address(vm));
        uint256 initial = snapshot.snapshotState();
        for (uint256 amount = 1; amount <= 255; ++amount) {
            check_h1(side, uint8(amount), loss);
            assert(snapshot.revertToState(initial));
        }
    }
    function test_matrixAboveGain() public { verifyRange(0,false); }
    function test_matrixAboveLoss() public { verifyRange(0,true); }
    function test_matrixEqualGain() public { verifyRange(1,false); }
    function test_matrixEqualLoss() public { verifyRange(1,true); }
    function test_matrixBelowGain() public { verifyRange(2,false); }
    function test_matrixBelowLoss() public { verifyRange(2,true); }
}
