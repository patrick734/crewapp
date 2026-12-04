// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {CallsFeeVault} from "../src/CallsFeeVault.sol";
import {Calls} from "../src/Calls.sol";

interface IOracle {
    function spot(address coin) external view returns (int24 tick, uint256 priceE18);
}

/// A call on real $ROOM on a fork of Elysium, priced from the pool's spot price. Skipped unless ELYSIUM_RPC_URL is set.
///   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract CallsFork -vv
contract CallsForkTest is Test {
    address constant ROOM = 0x431387f7f22370553B15cC561cD325CFd0b70ac1;
    address constant ROOM_CREATOR = 0xB08Abe37b9Dd68cc6916061f05b8e75C4c5B5f31;
    address constant ORACLE = 0xB6be33897B40B163753Ea0076ECf0c191Dd89C20;

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function test_roomCall() public {
        CallsFeeVault vault = new CallsFeeVault(address(this), makeAddr("treasury"));
        Calls calls = new Calls(address(this), payable(address(vault)), 100, 5000);
        address writer = makeAddr("writer");
        address buyer = makeAddr("buyer");
        uint256 amount = 10_000_000 ether;
        deal(ROOM, writer, amount);
        vm.deal(buyer, 100 ether);

        // Strike 20% above today's value of the coins, premium 5% of it.
        (, uint256 price) = IOracle(ORACLE).spot(ROOM);
        uint256 value = (amount * price) / 1e18;
        uint256 strike = (value * 120) / 100;
        uint256 premium = (value * 5) / 100;
        console2.log("10M ROOM worth (HYPE wei):", value);

        vm.startPrank(writer);
        IERC20(ROOM).approve(address(calls), amount);
        uint256 id = calls.write(ROOM, amount, strike, premium, uint40(block.timestamp + 7 days));
        vm.stopPrank();
        assertEq(calls.getOption(id).amount, amount);

        vm.prank(buyer);
        calls.buy{value: premium}(id);
        uint256 fee = premium / 100;
        assertEq(calls.owed(ROOM_CREATOR), fee / 2);
        assertEq(address(vault).balance, fee - fee / 2);

        vm.prank(buyer);
        calls.exercise{value: strike}(id);
        assertEq(IERC20(ROOM).balanceOf(buyer), amount);
        assertEq(calls.owed(writer), premium - fee + strike);
        calls.claim(ROOM_CREATOR);
        calls.claim(writer);
        assertEq(address(calls).balance, 0);
    }
}
