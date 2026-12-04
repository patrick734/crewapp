// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @notice Montra coins expose the wallet that launched them.
interface ICreatorToken {
    function creator() external view returns (address);
}

/**
 * @title Calls
 * @notice Covered call options on Montra coins, paid in HYPE.
 *
 *         A writer locks coins in an option and sets its terms: the strike (the HYPE it takes to buy all the locked coins),
 *         the premium (the HYPE it takes to buy the option) and the expiry. Anyone can buy the option for the premium,
 *         which goes to the writer less a fee. Until the expiry, the option's holder can pay the strike and receive the
 *         locked coins; the strike goes to the writer. If the holder doesn't, the coins go back to the writer after the
 *         expiry.
 *
 *         Every option is fully backed by the coins it locks, so nothing depends on a price feed and nothing is
 *         liquidated. The fee (`feeBps`, 1% at launch, at most 5%) is taken only from premiums: `creatorShareBps` of it
 *         goes to the coin's creator and the rest to the fee vault. Writers' and creators' HYPE is credited and claimed
 *         with `claim`, so no one can block a trade by refusing HYPE. The owner can change only the fee and the
 *         creator's share.
 */
contract Calls is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint16 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 500;
    uint256 public constant MIN_LIFE = 1 hours;
    uint256 public constant MAX_LIFE = 90 days;

    enum State {
        Open, // written, waiting for a buyer
        Bought, // someone holds it and may exercise until the expiry
        Exercised, // the holder paid the strike and took the coins
        Cancelled, // the writer took the coins back before anyone bought it
        Expired // it ran out; the coins went back to the writer
    }

    struct Option {
        address coin;
        address writer;
        address holder; // zero until it's bought
        uint40 writtenAt;
        uint40 expiry;
        State state;
        uint256 amount; // coins locked
        uint256 strike; // HYPE to exercise (for all `amount`)
        uint256 premium; // HYPE to buy the option
    }

    address payable public immutable feeVault;
    uint16 public feeBps;
    uint16 public creatorShareBps;

    Option[] private _options;
    mapping(address coin => uint256[]) private _byCoin;
    mapping(address writer => uint256[]) private _byWriter;
    mapping(address wallet => uint256[]) private _held; // every option the wallet bought or was sent; it may have moved on

    mapping(address wallet => uint256) public owed;
    mapping(address wallet => uint256) public earned;
    uint256 public totalPremiums;
    uint256 public totalStrikes;

    event Written(uint256 indexed id, address indexed coin, address indexed writer, uint256 amount, uint256 strike, uint256 premium, uint40 expiry);
    event Bought(uint256 indexed id, address indexed holder, uint256 premium, uint256 toWriter, uint256 toCreator, uint256 toVault);
    event Moved(uint256 indexed id, address indexed from, address indexed to);
    event Exercised(uint256 indexed id, address indexed holder, uint256 strike);
    event Cancelled(uint256 indexed id);
    event Expired(uint256 indexed id);
    event Claimed(address indexed wallet, uint256 amount);
    event SettingsSet(uint16 feeBps, uint16 creatorShareBps);

    error InvalidConfig();
    error BadOption();
    error BadTerms();
    error WrongState();
    error WrongValue();
    error TooLate();
    error TooEarly();
    error NotWriter();
    error NotHolder();
    error NothingOwed();
    error TransferFailed();

    constructor(address owner_, address payable feeVault_, uint16 feeBps_, uint16 creatorShareBps_) Ownable(owner_) {
        if (feeVault_ == address(0)) revert InvalidConfig();
        feeVault = feeVault_;
        _set(feeBps_, creatorShareBps_);
    }

    // --------------------------------------------------------------- options

    /// @notice Locks `amount` of `coin` (approve it first) in a new option: the holder may buy them all for `strike` HYPE
    ///         until `expiry`, and the option costs `premium` HYPE to buy.
    function write(address coin, uint256 amount, uint256 strike, uint256 premium, uint40 expiry) external nonReentrant returns (uint256 id) {
        if (coin.code.length == 0) revert BadTerms();
        if (amount == 0 || strike == 0 || premium == 0) revert BadTerms();
        if (expiry < block.timestamp + MIN_LIFE || expiry > block.timestamp + MAX_LIFE) revert BadTerms();
        uint256 before = IERC20(coin).balanceOf(address(this));
        IERC20(coin).safeTransferFrom(msg.sender, address(this), amount);
        uint256 got = IERC20(coin).balanceOf(address(this)) - before;
        if (got == 0) revert BadTerms();

        id = _options.length;
        _options.push(
            Option({
                coin: coin,
                writer: msg.sender,
                holder: address(0),
                writtenAt: uint40(block.timestamp),
                expiry: expiry,
                state: State.Open,
                amount: got,
                strike: strike,
                premium: premium
            })
        );
        _byCoin[coin].push(id);
        _byWriter[msg.sender].push(id);
        emit Written(id, coin, msg.sender, got, strike, premium, expiry);
    }

    /// @notice Buys option `id`: send exactly its premium. You can then exercise it until the expiry, or send it on.
    function buy(uint256 id) external payable nonReentrant {
        Option storage o = _get(id);
        if (o.state != State.Open) revert WrongState();
        if (block.timestamp >= o.expiry) revert TooLate();
        if (msg.value != o.premium) revert WrongValue();
        o.state = State.Bought;
        o.holder = msg.sender;
        _held[msg.sender].push(id);
        totalPremiums += msg.value;

        (uint256 fee, uint256 toCreator) = feeOn(o.coin, msg.value);
        uint256 toWriter = msg.value - fee;
        owed[o.writer] += toWriter;
        earned[o.writer] += toWriter;
        if (toCreator != 0) {
            address creator = _creatorOf(o.coin);
            owed[creator] += toCreator;
            earned[creator] += toCreator;
        }
        emit Bought(id, msg.sender, msg.value, toWriter, toCreator, fee - toCreator);
        if (fee - toCreator != 0) _sendHype(feeVault, fee - toCreator);
    }

    /// @notice Sends option `id`, which you hold, to `to`. They can then exercise it.
    function move(uint256 id, address to) external nonReentrant {
        Option storage o = _get(id);
        if (o.state != State.Bought) revert WrongState();
        if (msg.sender != o.holder) revert NotHolder();
        if (block.timestamp >= o.expiry) revert TooLate();
        if (to == address(0) || to == msg.sender) revert BadTerms();
        o.holder = to;
        _held[to].push(id);
        emit Moved(id, msg.sender, to);
    }

    /// @notice Exercises option `id`, which you hold: send exactly its strike and receive the locked coins.
    function exercise(uint256 id) external payable nonReentrant {
        Option storage o = _get(id);
        if (o.state != State.Bought) revert WrongState();
        if (msg.sender != o.holder) revert NotHolder();
        if (block.timestamp >= o.expiry) revert TooLate();
        if (msg.value != o.strike) revert WrongValue();
        o.state = State.Exercised;
        owed[o.writer] += msg.value;
        earned[o.writer] += msg.value;
        totalStrikes += msg.value;
        emit Exercised(id, msg.sender, msg.value);
        IERC20(o.coin).safeTransfer(msg.sender, o.amount);
    }

    /// @notice The writer takes back the coins of an option nobody has bought.
    function cancel(uint256 id) external nonReentrant {
        Option storage o = _get(id);
        if (o.state != State.Open) revert WrongState();
        if (msg.sender != o.writer) revert NotWriter();
        o.state = State.Cancelled;
        emit Cancelled(id);
        IERC20(o.coin).safeTransfer(o.writer, o.amount);
    }

    /// @notice After the expiry, sends an unexercised option's coins back to its writer. Anyone can call it.
    function reclaim(uint256 id) external nonReentrant {
        Option storage o = _get(id);
        if (o.state != State.Open && o.state != State.Bought) revert WrongState();
        if (block.timestamp < o.expiry) revert TooEarly();
        o.state = State.Expired;
        emit Expired(id);
        IERC20(o.coin).safeTransfer(o.writer, o.amount);
    }

    /// @notice Sends `wallet` the HYPE it's owed (premiums and strikes as a writer, fee shares as a coin creator). Anyone
    ///         can call it; the HYPE only goes to `wallet`.
    function claim(address wallet) external nonReentrant returns (uint256 amount) {
        amount = owed[wallet];
        if (amount == 0) revert NothingOwed();
        owed[wallet] = 0;
        emit Claimed(wallet, amount);
        _sendHype(wallet, amount);
    }

    // ------------------------------------------------------------------ views

    /// @notice The fee on a premium of `premium` for an option on `coin`, and how much of it goes to the coin's creator.
    function feeOn(address coin, uint256 premium) public view returns (uint256 fee, uint256 toCreator) {
        fee = (premium * feeBps) / BPS;
        if (_creatorOf(coin) != address(0)) toCreator = (fee * creatorShareBps) / BPS;
    }

    function optionCount() external view returns (uint256) {
        return _options.length;
    }

    function getOption(uint256 id) external view returns (Option memory) {
        return _get(id);
    }

    function getOptions(uint256[] calldata ids) external view returns (Option[] memory out) {
        out = new Option[](ids.length);
        for (uint256 i; i < ids.length; ++i) out[i] = _get(ids[i]);
    }

    function optionsForCoin(address coin) external view returns (uint256[] memory) {
        return _byCoin[coin];
    }

    function optionsBy(address writer) external view returns (uint256[] memory) {
        return _byWriter[writer];
    }

    /// @notice Every option `wallet` bought or was sent. Check `holder`: it may have sent some on.
    function optionsHeld(address wallet) external view returns (uint256[] memory) {
        return _held[wallet];
    }

    // ------------------------------------------------------------------ owner

    /// @notice Changes the fee on premiums and the coin creator's share of it. Options already bought are unaffected.
    function setSettings(uint16 feeBps_, uint16 creatorShareBps_) external onlyOwner {
        _set(feeBps_, creatorShareBps_);
    }

    // --------------------------------------------------------------- internal

    function _set(uint16 feeBps_, uint16 creatorShareBps_) private {
        if (feeBps_ > MAX_FEE_BPS || creatorShareBps_ > BPS) revert InvalidConfig();
        feeBps = feeBps_;
        creatorShareBps = creatorShareBps_;
        emit SettingsSet(feeBps_, creatorShareBps_);
    }

    function _get(uint256 id) private view returns (Option storage) {
        if (id >= _options.length) revert BadOption();
        return _options[id];
    }

    function _creatorOf(address coin) private view returns (address) {
        try ICreatorToken(coin).creator() returns (address c) {
            return c;
        } catch {
            return address(0);
        }
    }

    function _sendHype(address to, uint256 amount) private {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
