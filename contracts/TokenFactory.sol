// SPDX-License-Identifier: MIT
pragma solidity ^0.8.13;

import "./FixedRateToken.sol";

contract TokenFactory {
    address[] public allTokens;

    event TokenCreated(
        address indexed token,
        address indexed owner,
        string name,
        string symbol,
        uint256 initialSupply,
        uint256 tokensPerEth
    );

    function createToken(
        string memory name_,
        string memory symbol_,
        uint256 initialSupply,   // token utuh
        uint256 tokensPerEth_    // token smallest units per 1 ETH
    ) external returns (address) {
        FixedRateToken t = new FixedRateToken(
            name_,
            symbol_,
            msg.sender,       // initialOwner = caller (user dari UI)
            initialSupply,
            tokensPerEth_
        );
        allTokens.push(address(t));
        emit TokenCreated(address(t), msg.sender, name_, symbol_, initialSupply, tokensPerEth_);
        return address(t);
    }

    function getAllTokens() external view returns (address[] memory) {
        return allTokens;
    }

    function tokensCount() external view returns (uint256) {
        return allTokens.length;
    }
}
