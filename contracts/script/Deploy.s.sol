// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {CallsFeeVault} from "../src/CallsFeeVault.sol";
import {Calls} from "../src/Calls.sol";

/**
 * Deploys Calls on Elysium mainnet: the fee vault and the options contract. The fee on premiums is FEE_BPS (1%), split
 * CREATOR_SHARE_BPS (half) to the coin's creator and the rest to the vault.
 *
 *   forge script script/Deploy.s.sol --rpc-url <elysium rpc> --broadcast --account <keystore>
 */
contract Deploy is Script {
    function run() external returns (CallsFeeVault vault, Calls calls) {
        if (block.chainid != 99901 && !vm.envOr("ALLOW_OTHER_CHAIN", false)) {
            revert("Not Elysium mainnet (chain 99901)");
        }
        vm.startBroadcast();
        address owner = vm.envOr("OWNER", msg.sender);
        address treasury = vm.envOr("TREASURY", owner);
        vault = new CallsFeeVault(owner, treasury);
        calls = new Calls(owner, payable(address(vault)), uint16(vm.envOr("FEE_BPS", uint256(100))), uint16(vm.envOr("CREATOR_SHARE_BPS", uint256(5000))));
        vm.stopBroadcast();
        console2.log("CallsFeeVault:", address(vault));
        console2.log("Calls:        ", address(calls));
        console2.log("Owner:", owner, "Treasury:", treasury);
        console2.log("Deployed at block (approx):", block.number);
    }
}
