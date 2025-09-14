"use client";

import { useEffect, useMemo, useState } from "react";
import { Web3 } from "web3";
import TOKEN_ARTIFACT from "../contracts/FixedRateToken.json";
import FACTORY_ARTIFACT from "../contracts/TokenFactory.json";

const TOKEN_ABI = TOKEN_ARTIFACT.abi; // <-- ini array
const FACTORY_ABI = FACTORY_ARTIFACT.abi; // <-- ini array

const DEFAULT_RPC =
  process.env.NEXT_PUBLIC_GANACHE_RPC || "http://127.0.0.1:8545";
const DEFAULT_FACTORY = process.env.NEXT_PUBLIC_FACTORY_ADDRESS || "";

function toError(e) {
  if (!e) return "Unknown error";
  if (typeof e === "string") return e;
  if (e?.message) return e.message;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

// BigInt helpers
function parseUnitsDecimal(s, decimals = 18) {
  const [i = "0", fRaw = ""] = String(s).trim().split(".");
  const f = fRaw.slice(0, decimals);
  const padded = f.padEnd(decimals, "0");
  const full = `${i}${padded}`;
  if (!/^\d+$/.test(full)) throw new Error("Nilai tidak valid");
  return BigInt(full || "0");
}
function formatUnits(bi, decimals = 18, maxFrac = 6) {
  bi = BigInt(bi || 0n);
  const s = bi.toString();
  const len = s.length;
  const whole = len > decimals ? s.slice(0, len - decimals) : "0";
  const frac = (
    len > decimals ? s.slice(len - decimals) : s.padStart(decimals, "0")
  ).replace(/0+$/, "");
  const shown = frac.slice(0, maxFrac);
  return shown.length ? `${whole}.${shown}` : whole;
}

export default function FactoryPage() {
  const [rpcUrl, setRpcUrl] = useState(DEFAULT_RPC);
  const [factoryAddr, setFactoryAddr] = useState(DEFAULT_FACTORY);
  const [web3, setWeb3] = useState(null);
  const [chainId, setChainId] = useState();
  const [accounts, setAccounts] = useState([]);
  const [status, setStatus] = useState("");

  const [factory, setFactory] = useState(null);
  const [tokenList, setTokenList] = useState([]);
  const [selectedToken, setSelectedToken] = useState("");
  const [token, setToken] = useState(null);

  // token meta
  const [tName, setTName] = useState("-");
  const [tSymbol, setTSymbol] = useState("-");
  const [tDecimals, setTDecimals] = useState(18);
  const [tRate, setTRate] = useState(0n); // tokensPerEth (units)
  const [tOwner, setTOwner] = useState("");
  const [contractEth, setContractEth] = useState(0n);

  // balances (per akun untuk token terpilih + ETH)
  const [ethBalances, setEthBalances] = useState({});
  const [tokenBalances, setTokenBalances] = useState({});

  // forms: create token
  const [newName, setNewName] = useState("");
  const [newSymbol, setNewSymbol] = useState("");
  const [newInitial, setNewInitial] = useState("1000000");
  const [newRateTokensPerEth, setNewRateTokensPerEth] = useState("1000"); // contoh: 1000 token / ETH

  // forms: buy/sell/transfer/owner
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [buyEth, setBuyEth] = useState("");
  const [sellTok, setSellTok] = useState("");
  const [transferTok, setTransferTok] = useState("");
  const [ownerSetRate, setOwnerSetRate] = useState(""); // tokens per ETH (human)
  const [ownerWithdrawEth, setOwnerWithdrawEth] = useState("");

  // Connect RPC
  const connect = async () => {
    setStatus("");
    try {
      const w3 = new Web3(rpcUrl);
      const [cid, accs] = await Promise.all([
        w3.eth.getChainId(),
        w3.eth.getAccounts(),
      ]);
      setWeb3(w3);
      setChainId(Number(cid));
      setAccounts(accs);
      setStatus(
        `Connected to ${rpcUrl} (chainId ${cid}), ${accs.length} akun.`
      );
    } catch (e) {
      setStatus(`Gagal connect: ${toError(e)}`);
      setWeb3(null);
      setAccounts([]);
    }
  };

  useEffect(() => {
    if (rpcUrl) connect(); /* auto connect */
  }, []); // eslint-disable-line

  function extractRevert(err) {
    const c = err?.cause || err;
    // Web3 v4/Ganache sering menaruh detail di field data
    const data = c?.data;
    if (data && typeof data === "object") {
      const key = Object.keys(data).find((k) => k.startsWith("0x"));
      if (key && data[key]?.reason) return data[key].reason;
      if (key && data[key]?.error) return data[key].error;
    }
    return c?.reason || c?.message || "execution reverted";
  }

  // Load Factory
  const loadFactory = async () => {
    try {
      if (!web3) throw new Error("Belum connect RPC");
      if (!/^0x[a-fA-F0-9]{40}$/.test(factoryAddr))
        throw new Error("Alamat factory tidak valid");

      // pastikan address memang KONTRAK, bukan EOA/salah chain
      const code = await web3.eth.getCode(factoryAddr);
      if (!code || code === "0x" || code === "0x0")
        throw new Error("Alamat ini bukan kontrak (getCode=0x)");

      const c = new web3.eth.Contract(FACTORY_ABI, factoryAddr);
      // sanity check: metode wajib ada
      await c.methods.tokensCount().call();
      setFactory(c);
      const tokens = await c.methods.getAllTokens().call();

      setTokenList(tokens);
      setStatus(`Factory loaded. ${tokens.length} token ditemukan.`);
    } catch (e) {
      setStatus(`Gagal load factory: ${extractRevert(e)}`);
      setFactory(null);
      setTokenList([]);
    }
  };

  // Create Token
  const createToken = async () => {
    try {
      if (!factory) throw new Error("Factory belum dimuat");
      if (!from) throw new Error("Pilih akun pembuat (From)");
      if (!newName || !newSymbol) throw new Error("Isi name & symbol");
      const initialSupplyInt = BigInt((newInitial || "0").toString()); // token utuh
      const rateUnits = parseUnitsDecimal(newRateTokensPerEth || "0", 18); // token units per 1 ETH
      if (rateUnits === 0n) throw new Error("Rate harus > 0");
      setStatus("Membuat token...");
      const receipt = await factory.methods
        .createToken(
          newName.trim(),
          newSymbol.trim(),
          initialSupplyInt.toString(),
          rateUnits.toString()
        )
        .send({ from });
      setStatus(`Token dibuat. Tx: ${receipt?.transactionHash || "-"}`);

      // refresh list
      const tokens = await factory.methods.getAllTokens().call();
      setTokenList(tokens);
    } catch (e) {
      setStatus(`Gagal create token: ${toError(e)}`);
    }
  };

  // Load Token terpilih
  const loadToken = async (addr) => {
    try {
      if (!web3) throw new Error("Belum connect RPC");
      if (!/^0x[a-fA-F0-9]{40}$/.test(addr))
        throw new Error("Alamat token tidak valid");
      const c = new web3.eth.Contract(TOKEN_ABI, addr);
      setToken(c);
      setSelectedToken(addr);
      const [nm, sm, dc, rate, owner] = await Promise.all([
        c.methods.name().call(),
        c.methods.symbol().call(),
        c.methods.decimals().call(),
        c.methods.tokensPerEth().call(),
        c.methods.owner().call(),
      ]);
      setTName(nm);
      setTSymbol(sm);
      setTDecimals(Number(dc));
      setTRate(BigInt(rate));
      setTOwner(owner);
      const bal = await web3.eth.getBalance(addr);
      setContractEth(BigInt(bal));
      await refreshBalances(c, Number(dc));
      setStatus(`Token loaded: ${nm} (${sm})`);
    } catch (e) {
      setStatus(`Gagal load token: ${toError(e)}`);
      setToken(null);
      setSelectedToken("");
    }
  };

  const refreshBalances = async (contract = token, dec = tDecimals) => {
    if (!web3 || !contract || accounts.length === 0) return;
    try {
      const nextEth = {};
      const nextTok = {};
      await Promise.all(
        accounts.map(async (a) => {
          const [eb, tb] = await Promise.all([
            web3.eth.getBalance(a),
            contract.methods.balanceOf(a).call(),
          ]);
          nextEth[a] = BigInt(eb);
          nextTok[a] = BigInt(tb);
        })
      );
      const cb = await web3.eth.getBalance(contract.options.address);
      setEthBalances(nextEth);
      setTokenBalances(nextTok);
      setContractEth(BigInt(cb));
      setStatus("Balances diperbarui.");
    } catch (e) {
      setStatus(`Gagal refresh balances: ${toError(e)}`);
    }
  };

  // Actions token
  const doBuy = async () => {
    try {
      if (!token) throw new Error("Pilih token");
      if (!from) throw new Error("Pilih akun pembeli (From)");
      const wei = parseUnitsDecimal(buyEth || "0", 18);
      if (wei === 0n) throw new Error("ETH harus > 0");
      setStatus("Membeli token...");
      const r = await token.methods.buy().send({ from, value: wei.toString() });
      setStatus(`Buy sukses. Tx: ${r?.transactionHash || "-"}`);
      await refreshBalances();
    } catch (e) {
      setStatus(`Gagal buy: ${toError(e)}`);
    }
  };

  const doSell = async () => {
    try {
      if (!token) throw new Error("Pilih token");
      if (!from) throw new Error("Pilih akun penjual (From)");
      const amt = parseUnitsDecimal(sellTok || "0", tDecimals);
      if (amt === 0n) throw new Error("Jumlah token harus > 0");
      setStatus("Menjual token...");
      const r = await token.methods.sell(amt.toString()).send({ from });
      setStatus(`Sell sukses. Tx: ${r?.transactionHash || "-"}`);
      await refreshBalances();
    } catch (e) {
      setStatus(`Gagal sell: ${toError(e)}`);
    }
  };

  const doTransfer = async () => {
    try {
      if (!token) throw new Error("Pilih token");
      if (!from || !to) throw new Error("Pilih from & to");
      const amt = parseUnitsDecimal(transferTok || "0", tDecimals);
      if (amt === 0n) throw new Error("Jumlah token harus > 0");
      setStatus("Transfer token...");
      const r = await token.methods.transfer(to, amt.toString()).send({ from });
      setStatus(`Transfer sukses. Tx: ${r?.transactionHash || "-"}`);
      await refreshBalances();
    } catch (e) {
      setStatus(`Gagal transfer: ${toError(e)}`);
    }
  };

  const doOwnerSetRate = async () => {
    try {
      if (!token) throw new Error("Pilih token");
      if (!from) throw new Error("Pilih akun (harus owner)");
      const newRateUnits = parseUnitsDecimal(ownerSetRate || "0", 18);
      if (newRateUnits === 0n) throw new Error("Rate harus > 0");
      setStatus("Mengubah rate tokensPerEth...");
      const r = await token.methods
        .setTokensPerEth(newRateUnits.toString())
        .send({ from });
      setStatus(`Rate diubah. Tx: ${r?.transactionHash || "-"}`);
      const rate = await token.methods.tokensPerEth().call();
      setTRate(BigInt(rate));
    } catch (e) {
      setStatus(`Gagal set rate: ${toError(e)}`);
    }
  };

  const doOwnerWithdraw = async () => {
    try {
      if (!token) throw new Error("Pilih token");
      if (!from) throw new Error("Pilih akun (harus owner)");
      const wei = parseUnitsDecimal(ownerWithdrawEth || "0", 18);
      setStatus("Withdraw ETH dari kontrak...");
      const r = await token.methods.withdrawETH(wei.toString()).send({ from });
      setStatus(`Withdraw sukses. Tx: ${r?.transactionHash || "-"}`);
      await refreshBalances();
    } catch (e) {
      setStatus(`Gagal withdraw: ${toError(e)}`);
    }
  };

  // UI Helpers
  const previewTokensFromBuy = useMemo(() => {
    if (!token || !buyEth) return "0";
    try {
      const wei = parseUnitsDecimal(buyEth, 18);
      // gunakan rumus yang sama agar realtime tanpa RPC:
      const out = (wei * tRate) / 1000000000000000000n; // 1e18
      return formatUnits(out, tDecimals, 6);
    } catch {
      return "0";
    }
  }, [token, buyEth, tRate, tDecimals]);

  const previewEthFromSell = useMemo(() => {
    if (!token || !sellTok) return "0";
    try {
      const amt = parseUnitsDecimal(sellTok, tDecimals);
      const wei = (amt * 1000000000000000000n) / (tRate || 1n);
      return formatUnits(wei, 18, 6);
    } catch {
      return "0";
    }
  }, [token, sellTok, tRate, tDecimals]);

  const renderAccountSelect = (value, onChange, id) => (
    <select
      id={id}
      className=" text-red-900"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">-- pilih akun --</option>
      {accounts.map((a) => (
        <option key={a} value={a}>
          {a}
        </option>
      ))}
    </select>
  );

  const renderTokenList = () => (
    <div className="list text-red-900">
      {tokenList.length === 0 && <div className="muted">Belum ada token.</div>}
      {tokenList.map((addr) => (
        <button
          key={addr}
          className={`pill ${selectedToken === addr ? "active" : ""}`}
          onClick={() => loadToken(addr)}
        >
          {addr}
        </button>
      ))}
    </div>
  );

  return (
    <main className="wrap text-red-900">
      <h1>Token Factory (Ganache + web3.js)</h1>

      <section className="card">
        <h2>1) Koneksi</h2>
        <div className="row">
          <div>
            <label>RPC URL</label>
            <input
              value={rpcUrl}
              className=" text-red-900"
              onChange={(e) => setRpcUrl(e.target.value)}
              placeholder="http://127.0.0.1:8545"
            />
          </div>
          <div>
            <label>Factory Address</label>
            <input
              className=" text-red-900"
              value={factoryAddr}
              onChange={(e) => setFactoryAddr(e.target.value)}
              placeholder="0x..."
            />
          </div>
          <div className="right">
            <label>&nbsp;</label>
            <button onClick={connect}>Reconnect</button>
            <button onClick={loadFactory} disabled={!web3}>
              Load Factory
            </button>
          </div>
        </div>
        <div style={{ marginTop: 8 }}>
          <b>Chain:</b> {chainId ?? "-"} &nbsp; | &nbsp;
          <b>Akun:</b> {accounts.length}
        </div>
      </section>

      <section className="card">
        <h2>2) Create Token</h2>
        <div className="row">
          <div>
            <label>Creator (From)</label>
            {renderAccountSelect(from, setFrom, "creator")}
          </div>
          <div>
            <label>Name</label>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="My Token"
            />
          </div>
          <div>
            <label>Symbol</label>
            <input
              value={newSymbol}
              onChange={(e) => setNewSymbol(e.target.value)}
              placeholder="MTK"
            />
          </div>
          <div>
            <label>Initial Supply (token)</label>
            <input
              value={newInitial}
              onChange={(e) => setNewInitial(e.target.value)}
              placeholder="1000000"
            />
          </div>
        </div>
        <div className="row">
          <div>
            <label>Rate (token per 1 ETH)</label>
            <input
              value={newRateTokensPerEth}
              onChange={(e) => setNewRateTokensPerEth(e.target.value)}
              placeholder="1000"
            />
          </div>
          <div className="right">
            <label>&nbsp;</label>
            <button
              onClick={createToken}
              disabled={!factory || !accounts.length}
            >
              Create Token
            </button>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>3) Daftar Token</h2>
        {renderTokenList()}
      </section>

      {!!token && (
        <>
          <section className="card">
            <h2>4) Detail Token Terpilih</h2>
            <div className="grid4">
              <div>
                <b>Name</b>
                <div>{tName}</div>
              </div>
              <div>
                <b>Symbol</b>
                <div>{tSymbol}</div>
              </div>
              <div>
                <b>Decimals</b>
                <div>{tDecimals}</div>
              </div>
              <div>
                <b>Owner</b>
                <div className="mono">{tOwner}</div>
              </div>
            </div>
            <div className="grid3" style={{ marginTop: 8 }}>
              <div>
                <b>Rate</b>
                <div>
                  {formatUnits(tRate, 18, 8)} {tSymbol} / ETH
                </div>
              </div>
              <div>
                <b>ETH Reserve</b>
                <div>{formatUnits(contractEth, 18, 6)} ETH</div>
              </div>
              <div className="right">
                <button
                  onClick={() => refreshBalances()}
                  disabled={!accounts.length}
                >
                  Refresh Balances
                </button>
              </div>
            </div>
          </section>

          <section className="card">
            <h2>5) Beli / Jual</h2>
            <div className="row">
              <div>
                <label>Buyer (From)</label>
                {renderAccountSelect(from, setFrom, "buyer")}
              </div>
              <div>
                <label>Beli pakai ETH</label>
                <input
                  value={buyEth}
                  onChange={(e) => setBuyEth(e.target.value)}
                  placeholder="0.5"
                />
                <small>
                  ≈ {previewTokensFromBuy} {tSymbol}
                </small>
              </div>
              <div className="right">
                <label>&nbsp;</label>
                <button onClick={doBuy} disabled={!token}>
                  Buy
                </button>
              </div>
            </div>

            <div className="row" style={{ marginTop: 8 }}>
              <div>
                <label>Seller (From)</label>
                {renderAccountSelect(from, setFrom, "seller")}
              </div>
              <div>
                <label>Jual {tSymbol}</label>
                <input
                  value={sellTok}
                  onChange={(e) => setSellTok(e.target.value)}
                  placeholder="100"
                />
                <small>≈ {previewEthFromSell} ETH</small>
              </div>
              <div className="right">
                <label>&nbsp;</label>
                <button onClick={doSell} disabled={!token}>
                  Sell
                </button>
              </div>
            </div>
          </section>

          <section className="card">
            <h2>6) Transfer {tSymbol}</h2>
            <div className="row">
              <div>
                <label>From</label>
                {renderAccountSelect(from, setFrom, "fromTransfer")}
              </div>
              <div>
                <label>To</label>
                {renderAccountSelect(to, setTo, "toTransfer")}
              </div>
              <div>
                <label>Jumlah ({tSymbol})</label>
                <input
                  value={transferTok}
                  onChange={(e) => setTransferTok(e.target.value)}
                  placeholder="50"
                />
              </div>
              <div className="right">
                <label>&nbsp;</label>
                <button onClick={doTransfer} disabled={!token}>
                  Transfer
                </button>
              </div>
            </div>
          </section>

          <section className="card">
            <h2>Owner Actions</h2>
            <p className="muted">
              Hanya akun owner kontrak yang bisa mengubah harga & menarik ETH.
            </p>
            <div className="row">
              <div>
                <label>Owner (From)</label>
                {renderAccountSelect(from, setFrom, "owner")}
              </div>
              <div>
                <label>Set Rate (token/ETH)</label>
                <input
                  value={ownerSetRate}
                  onChange={(e) => setOwnerSetRate(e.target.value)}
                  placeholder="1000"
                />
              </div>
              <div className="right">
                <label>&nbsp;</label>
                <button onClick={doOwnerSetRate} disabled={!token}>
                  Set Rate
                </button>
              </div>
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <div>
                <label>Withdraw ETH (ETH)</label>
                <input
                  value={ownerWithdrawEth}
                  onChange={(e) => setOwnerWithdrawEth(e.target.value)}
                  placeholder="1.0"
                />
              </div>
              <div className="right">
                <label>&nbsp;</label>
                <button onClick={doOwnerWithdraw} disabled={!token}>
                  Withdraw
                </button>
              </div>
            </div>
          </section>
        </>
      )}

      <section className="card">
        <h2>ETH & Token Balances</h2>
        {accounts.length === 0 ? (
          <p className="muted">Tidak ada akun.</p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>#</th>
                <th>Address</th>
                <th>ETH</th>
                <th>{tSymbol}</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a, i) => (
                <tr key={a}>
                  <td>{i}</td>
                  <td className="mono">{a}</td>
                  <td className="mono">
                    {formatUnits(ethBalances[a] || 0n, 18, 6)}
                  </td>
                  <td className="mono">
                    {token
                      ? formatUnits(tokenBalances[a] || 0n, tDecimals, 6)
                      : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="status">
        <b>Status:</b> {status || "-"}
      </section>

      <style jsx>{`
        .wrap {
          max-width: 1100px;
          margin: 32px auto;
          padding: 0 16px;
        }
        .card {
          border: 1px solid #e2e2e2;
          border-radius: 12px;
          padding: 16px;
          margin: 16px 0;
          background: #fff;
        }
        .row {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 12px;
          align-items: end;
        }
        .grid4 {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 12px;
        }
        .grid3 {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 12px;
        }
        .right {
          justify-self: end;
        }
        label {
          font-size: 12px;
          color: #666;
          margin-bottom: 4px;
          display: block;
        }
        input,
        select {
          width: 100%;
          padding: 8px 10px;
          border: 1px solid #ddd;
          border-radius: 8px;
        }
        button {
          padding: 10px 14px;
          border: 0;
          border-radius: 8px;
          background: #111;
          color: #fff;
          cursor: pointer;
        }
        button:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .tbl {
          width: 100%;
          border-collapse: collapse;
        }
        .tbl th,
        .tbl td {
          border-bottom: 1px solid #eee;
          padding: 8px;
          text-align: left;
        }
        .mono {
          font-family: ui-monospace, Menlo, Consolas, monospace;
        }
        .muted {
          color: #666;
        }
        .list {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .pill {
          padding: 6px 10px;
          border: 1px solid #ddd;
          border-radius: 999px;
          background: #fafafa;
        }
        .pill.active {
          background: #111;
          color: #fff;
          border-color: #111;
        }
        .status {
          padding: 12px 16px;
          background: #fafafa;
          border: 1px dashed #ddd;
          border-radius: 8px;
        }
        @media (max-width: 900px) {
          .row,
          .grid4,
          .grid3 {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </main>
  );
}
