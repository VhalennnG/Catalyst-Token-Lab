const TokenFactory = artifacts.require("TokenFactory");

module.exports = async function (deployer) {
  await deployer.deploy(TokenFactory);
  const factory = await TokenFactory.deployed();
  console.log("TokenFactory deployed:", factory.address);
};
