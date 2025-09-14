// SPDX-License-Identifier: MIT
pragma solidity ^0.8.13;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

/**
 * FixedRateToken
 * - tokensPerEth: jumlah token (dalam smallest unit, 18 desimal) per 1 ETH (1e18 wei)
 *   Contoh: 1000 token/ETH -> tokensPerEth = 1000 * 1e18
 * - buy(): kirim ETH -> mint token sesuai rate
 * - sell(amount): burn token -> kirim ETH kembali sesuai rate (jika cadangan ETH cukup)
 */
contract FixedRateToken is ERC20, Ownable, ReentrancyGuard {
    uint256 public tokensPerEth; // token smallest units per 1 ETH

    event TokensBought(address indexed buyer, uint256 ethIn, uint256 tokensOut);
    event TokensSold(address indexed seller, uint256 tokensIn, uint256 ethOut);
    event TokensPerEthChanged(uint256 oldValue, uint256 newValue);

    constructor(
        string memory name_,
        string memory symbol_,
        address initialOwner,
        uint256 initialSupply,   // dalam "token utuh" (bukan smallest unit)
        uint256 tokensPerEth_    // token smallest units per 1 ETH
    ) ERC20(name_, symbol_) {
        require(initialOwner != address(0), "owner=0");
        require(tokensPerEth_ > 0, "rate=0");
        tokensPerEth = tokensPerEth_;
        _mint(initialOwner, initialSupply * 10 ** decimals());
        _transferOwnership(initialOwner);
    }

    // Preview konversi tanpa state change
    function previewBuy(uint256 weiAmount) public view returns (uint256 tokensOut) {
        tokensOut = (weiAmount * tokensPerEth) / 1 ether;
    }

    function previewSell(uint256 tokenAmount) public view returns (uint256 ethOut) {
        ethOut = (tokenAmount * 1 ether) / tokensPerEth;
    }

    // Beli token pakai ETH (mint)
    function buy() public payable nonReentrant {
        require(msg.value > 0, "send ETH");
        uint256 amountOut = previewBuy(msg.value);
        require(amountOut > 0, "too little ETH");
        _mint(msg.sender, amountOut);
        emit TokensBought(msg.sender, msg.value, amountOut);
    }

    // Jual token, terima ETH (burn)
    function sell(uint256 tokenAmount) external nonReentrant {
        require(tokenAmount > 0, "amount=0");
        uint256 ethOut = previewSell(tokenAmount);
        require(address(this).balance >= ethOut, "insufficient ETH reserve");
        _burn(msg.sender, tokenAmount);
        (bool ok, ) = payable(msg.sender).call{value: ethOut}("");
        require(ok, "ETH transfer failed");
        emit TokensSold(msg.sender, tokenAmount, ethOut);
    }

    // Ubah harga (token per ETH)
    function setTokensPerEth(uint256 newVal) external onlyOwner {
        require(newVal > 0, "rate=0");
        emit TokensPerEthChanged(tokensPerEth, newVal);
        tokensPerEth = newVal;
    }

    // Tarik cadangan ETH dari kontrak (mis. fee atau balancing likuiditas)
    function withdrawETH(uint256 amount) external onlyOwner nonReentrant {
        (bool ok, ) = payable(owner()).call{value: amount}("");
        require(ok, "withdraw failed");
    }

    // Kirim ETH langsung ke kontrak = auto-buy di harga saat ini
    receive() external payable {
        if (msg.value > 0) {
            uint256 amountOut = (msg.value * tokensPerEth) / 1 ether;
            _mint(msg.sender, amountOut);
            emit TokensBought(msg.sender, msg.value, amountOut);
        }
    }
}
