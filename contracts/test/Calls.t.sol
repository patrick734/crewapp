// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {CallsFeeVault} from "../src/CallsFeeVault.sol";
import {Calls} from "../src/Calls.sol";

contract MockCoin is ERC20 {
    address public creator;

    constructor(address creator_) ERC20("Mock", "MOCK") {
        creator = creator_;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// A coin with no creator(): the whole fee goes to the vault.
contract PlainCoin is ERC20 {
    constructor() ERC20("Plain", "PLAIN") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract CallsTest is Test {
    CallsFeeVault vault;
    Calls calls;
    MockCoin coin;
    address creator = makeAddr("creator");
    address writer = makeAddr("writer");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");

    function setUp() public {
        vault = new CallsFeeVault(address(this), makeAddr("treasury"));
        calls = new Calls(address(this), payable(address(vault)), 100, 5000);
        coin = new MockCoin(creator);
        coin.mint(writer, 1_000_000 ether);
        vm.prank(writer);
        coin.approve(address(calls), type(uint256).max);
        vm.deal(bob, 100 ether);
        vm.deal(carol, 100 ether);
    }

    function _write(uint256 amount, uint256 strike, uint256 premium, uint256 life) internal returns (uint256) {
        vm.prank(writer);
        return calls.write(address(coin), amount, strike, premium, uint40(block.timestamp + life));
    }

    function test_buyAndExercise() public {
        uint256 id = _write(100_000 ether, 5 ether, 0.5 ether, 7 days);
        assertEq(coin.balanceOf(address(calls)), 100_000 ether);

        vm.prank(bob);
        vm.expectRevert(Calls.WrongValue.selector);
        calls.buy{value: 0.4 ether}(id);
        vm.prank(bob);
        calls.buy{value: 0.5 ether}(id);

        // 1% fee on 0.5: 0.0025 to the creator, 0.0025 to the vault; the writer gets 0.495.
        assertEq(calls.owed(writer), 0.495 ether);
        assertEq(calls.owed(creator), 0.0025 ether);
        assertEq(address(vault).balance, 0.0025 ether);
        assertEq(calls.getOption(id).holder, bob);

        vm.prank(carol);
        vm.expectRevert(Calls.NotHolder.selector);
        calls.exercise{value: 5 ether}(id);
        vm.prank(bob);
        vm.expectRevert(Calls.WrongValue.selector);
        calls.exercise{value: 4 ether}(id);

        vm.warp(block.timestamp + 6 days);
        vm.prank(bob);
        calls.exercise{value: 5 ether}(id);
        assertEq(coin.balanceOf(bob), 100_000 ether);
        assertEq(uint8(calls.getOption(id).state), uint8(Calls.State.Exercised));
        assertEq(calls.owed(writer), 5.495 ether);

        vm.expectRevert(Calls.WrongState.selector);
        calls.reclaim(id);

        calls.claim(writer);
        calls.claim(creator);
        assertEq(writer.balance, 5.495 ether);
        assertEq(creator.balance, 0.0025 ether);
        assertEq(address(calls).balance, 0);
        assertEq(calls.totalPremiums(), 0.5 ether);
        assertEq(calls.totalStrikes(), 5 ether);
    }

    function test_expiresBackToWriter() public {
        uint256 id = _write(1000 ether, 1 ether, 0.1 ether, 1 days);
        vm.prank(bob);
        calls.buy{value: 0.1 ether}(id);

        vm.expectRevert(Calls.TooEarly.selector);
        calls.reclaim(id);
        vm.warp(block.timestamp + 1 days);
        vm.prank(bob);
        vm.expectRevert(Calls.TooLate.selector);
        calls.exercise{value: 1 ether}(id);

        vm.prank(carol); // anyone may return the coins, and only to the writer
        calls.reclaim(id);
        assertEq(coin.balanceOf(writer), 1_000_000 ether);
        assertEq(uint8(calls.getOption(id).state), uint8(Calls.State.Expired));
        assertEq(calls.owed(writer), 0.099 ether); // the writer keeps the premium
    }

    function test_cancelAndUnboughtExpiry() public {
        uint256 a = _write(1000 ether, 1 ether, 0.1 ether, 1 days);
        uint256 b = _write(2000 ether, 1 ether, 0.1 ether, 1 days);

        vm.prank(bob);
        vm.expectRevert(Calls.NotWriter.selector);
        calls.cancel(a);
        vm.prank(writer);
        calls.cancel(a);
        vm.prank(bob);
        vm.expectRevert(Calls.WrongState.selector);
        calls.buy{value: 0.1 ether}(a);

        vm.warp(block.timestamp + 1 days);
        vm.prank(bob);
        vm.expectRevert(Calls.TooLate.selector);
        calls.buy{value: 0.1 ether}(b);
        calls.reclaim(b);
        assertEq(coin.balanceOf(writer), 1_000_000 ether);
        assertEq(coin.balanceOf(address(calls)), 0);
    }

    function test_moveToAnotherWallet() public {
        uint256 id = _write(1000 ether, 1 ether, 0.1 ether, 1 days);
        vm.prank(bob);
        calls.buy{value: 0.1 ether}(id);
        vm.prank(carol);
        vm.expectRevert(Calls.NotHolder.selector);
        calls.move(id, carol);
        vm.prank(bob);
        calls.move(id, carol);

        vm.prank(bob);
        vm.expectRevert(Calls.NotHolder.selector);
        calls.exercise{value: 1 ether}(id);
        vm.prank(carol);
        calls.exercise{value: 1 ether}(id);
        assertEq(coin.balanceOf(carol), 1000 ether);
        assertEq(calls.optionsHeld(bob).length, 1);
        assertEq(calls.optionsHeld(carol)[0], id);
    }

    function test_badTerms() public {
        vm.startPrank(writer);
        vm.expectRevert(Calls.BadTerms.selector);
        calls.write(address(coin), 0, 1 ether, 0.1 ether, uint40(block.timestamp + 1 days));
        vm.expectRevert(Calls.BadTerms.selector);
        calls.write(address(coin), 1 ether, 0, 0.1 ether, uint40(block.timestamp + 1 days));
        vm.expectRevert(Calls.BadTerms.selector);
        calls.write(address(coin), 1 ether, 1 ether, 0, uint40(block.timestamp + 1 days));
        vm.expectRevert(Calls.BadTerms.selector);
        calls.write(address(coin), 1 ether, 1 ether, 0.1 ether, uint40(block.timestamp + 59 minutes));
        vm.expectRevert(Calls.BadTerms.selector);
        calls.write(address(coin), 1 ether, 1 ether, 0.1 ether, uint40(block.timestamp + 91 days));
        vm.expectRevert(Calls.BadTerms.selector);
        calls.write(makeAddr("eoa"), 1 ether, 1 ether, 0.1 ether, uint40(block.timestamp + 1 days));
        vm.stopPrank();
        vm.expectRevert(Calls.BadOption.selector);
        calls.getOption(0);
    }

    function test_coinWithoutCreatorSendsWholeFeeToVault() public {
        PlainCoin plain = new PlainCoin();
        plain.mint(writer, 10 ether);
        vm.startPrank(writer);
        plain.approve(address(calls), 10 ether);
        uint256 id = calls.write(address(plain), 10 ether, 1 ether, 1 ether, uint40(block.timestamp + 1 days));
        vm.stopPrank();
        vm.prank(bob);
        calls.buy{value: 1 ether}(id);
        assertEq(address(vault).balance, 0.01 ether);
        assertEq(calls.owed(writer), 0.99 ether);
    }

    function test_ownerSettings() public {
        vm.expectRevert(Calls.InvalidConfig.selector);
        calls.setSettings(501, 5000);
        vm.expectRevert(Calls.InvalidConfig.selector);
        calls.setSettings(100, 10_001);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, bob));
        calls.setSettings(0, 0);
        calls.setSettings(0, 0);

        uint256 id = _write(1000 ether, 1 ether, 0.3 ether, 1 days);
        vm.prank(bob);
        calls.buy{value: 0.3 ether}(id);
        assertEq(calls.owed(writer), 0.3 ether);
        vm.expectRevert(Calls.NothingOwed.selector);
        calls.claim(creator);
    }

    /// Whatever the terms, the HYPE in = what writers, creators and the vault get, and the coins come out once.
    function testFuzz_accounting(uint96 amount, uint96 strike, uint96 premium, uint32 life, bool doExercise) public {
        amount = uint96(bound(amount, 1, 1_000_000 ether));
        strike = uint96(bound(strike, 1, 50 ether));
        premium = uint96(bound(premium, 1, 50 ether));
        life = uint32(bound(life, 1 hours, 90 days));
        uint256 id = _write(amount, strike, premium, life);
        vm.prank(bob);
        calls.buy{value: premium}(id);
        if (doExercise) {
            vm.prank(bob);
            calls.exercise{value: strike}(id);
        } else {
            vm.warp(block.timestamp + life);
            calls.reclaim(id);
        }
        uint256 paid = uint256(premium) + (doExercise ? strike : 0);
        assertEq(calls.owed(writer) + calls.owed(creator) + address(vault).balance, paid);
        assertEq(address(calls).balance, calls.owed(writer) + calls.owed(creator));
        assertEq(coin.balanceOf(address(calls)), 0);
        assertEq(coin.balanceOf(bob) + coin.balanceOf(writer), 1_000_000 ether);
    }
}
