# Token Factory (Ganache + Next.js + web3.js v4)

UI + smart contract sederhana untuk:

- **Membuat token ERC-20** via **TokenFactory** (user menentukan `name`, `symbol`, **rate token/ETH**, dan **initial supply**).
- **Beli/Jual token** dengan kurs tetap (fixed-rate).
- **Transfer token** antar akun Ganache.
- Monitoring saldo **ETH** dan **token** per akun.

> ⚠️ **Status saat ini (Known limitations)**
>
> - Pembuatan token dari UI **belum sepenuhnya stabil**. Beberapa kombinasi (saldo akun 0, ABI yang salah, alamat factory salah) masih menyebabkan **gagal create token**.
> - Perlu **perbaikan UX** (validasi & pesan error), **penanganan gas** (gas headroom), dan **auto update** daftar token via event `TokenCreated`.
> - Kontrak masih **dev-mode** (tanpa fee/spread & tanpa manajemen likuiditas yang matang). Jangan gunakan di mainnet.

---

## 1) Prasyarat

- **Node.js** 18+
- **Truffle** & **Ganache**

  ```bash
  npm i -g truffle
  # Ganache CLI (opsional; bisa pakai Ganache GUI)
  npm i -g ganache
  ```

- **Dependencies project**

  ```bash
  npm i
  ```

---

## 2) Menjalankan Ganache

### Opsi A — Ganache CLI

Jalankan dengan saldo awal yang besar agar akun bisa kirim transaksi:

```bash
ganache --port 8545 --chain.chainId 1337 \
  --wallet.totalAccounts 10 --wallet.defaultBalance 1000
```

### Opsi B — Ganache GUI

Buat **New Workspace** → set **Default Balance** (mis. **1000**) → start.

> Pastikan RPC: `http://127.0.0.1:8545`, ChainId: `1337` (atau `5777`), dan **setidaknya 1 akun** punya saldo > 0.

Konfigurasi **truffle-config.js**.

## Opsi 1 — paling fleksibel (pakai `*`)

> Cocok kalau kamu sering reset/ubah chainId/networkId di Ganache.

```js
// truffle-config.js
module.exports = {
  networks: {
    development: {
      host: "127.0.0.1",
      port: 8545,
      network_id: "*", // terima berapa pun networkId (1337/5777/8080, dll)
      gas: 8_000_000, // optional: headroom untuk deploy
      gasPrice: 0, // optional: Ganache biasa nol biaya
    },
  },
  compilers: {
    solc: {
      version: "0.8.13",
      settings: { optimizer: { enabled: true, runs: 200 } },
    },
  },
};
```

## Opsi 2 — kamu memang pakai **8080**

> Pastikan Ganache benar-benar jalan dengan networkId/chainId **8080**.

```js
module.exports = {
  networks: {
    development: {
      host: "127.0.0.1",
      port: 8545,
      network_id: "8080",
      gas: 8_000_000,
      gasPrice: 0,
    },
  },
  compilers: {
    solc: {
      version: "0.8.13",
      settings: { optimizer: { enabled: true, runs: 200 } },
    },
  },
};
```

> Catatan:
>
> - **`network_id`** di Truffle harus cocok dengan **networkId** node kamu.
>   Kalau kamu tidak yakin, set saja ke `"*"` (opsi 1).
> - Beberapa versi Ganache lama pakai default **5777** untuk networkId; versi baru sering **1337**.
> - Setelah mengubah config, lakukan:
>
>   ```bash
>   truffle migrate --reset --network development
>   truffle networks  # untuk melihat alamat kontrak yang ter-deploy
>   ```

---

## 3) Compile & Deploy Kontrak

Kontrak inti:

- `contracts/FixedRateToken.sol`
  ERC-20 dengan **fixed rate** (fungsi `buy()`, `sell()`, `setTokensPerEth()`, `withdrawETH()`).
- `contracts/TokenFactory.sol`
  Factory untuk menerbitkan token baru.

Migration:

- `migrations/3_deploy_factory.js`

  ```js
  const TokenFactory = artifacts.require("TokenFactory");
  module.exports = async function (deployer) {
    await deployer.deploy(TokenFactory);
    const factory = await TokenFactory.deployed();
    console.log("TokenFactory deployed:", factory.address);
  };
  ```

Deploy ke Ganache:

```bash
truffle migrate --reset --network development
```

Catat **alamat TokenFactory** dari output di atas.

> Cek ulang di console bila perlu:
>
> ```bash
> truffle console --network development
> truffle(development)> (await TokenFactory.deployed()).address
> ```

---

## 4) Menjalankan Frontend (Next.js)

Buat file **`.env.local`**:

```dotenv
NEXT_PUBLIC_GANACHE_RPC=http://127.0.0.1:8545
NEXT_PUBLIC_FACTORY_ADDRESS=0x...alamat_TokenFactory_hasil_migrate...
```

Jalankan app:

```bash
npm run dev
```

Buka: **[http://localhost:3000/factory](http://localhost:3000/factory)**

Langkah di UI:

1. Pastikan **RPC URL** benar → klik **Reconnect**.
   Status harus menunjukkan **Chain** dan jumlah **Akun**.
2. Masukkan **Factory Address** (alamat penuh `0x` + 40 hex) → **Load Factory**.
   Jika sukses: “Factory loaded. X token ditemukan.”
3. Di bagian **Create Token**, pilih **Creator (From)**, isi **Name**, **Symbol**, **Initial Supply**, dan **Rate (token/ETH)** → **Create Token**.
   Token baru akan muncul di **Daftar Token**.
4. Klik token di daftar untuk membuka panel **Buy/Sell/Transfer**.

---

## 5) Struktur Proyek (ringkas)

```
contracts/
  FixedRateToken.sol
  TokenFactory.sol
migrations/
  1_initial_migration.js
  2_deploy_contracts.js      # (jika ada)
  3_deploy_factory.js
build/contracts/
  FixedRateToken.json        # artifact hasil compile (punya field "abi")
  TokenFactory.json
app/factory/page.js          # UI utama (Next.js App Router)
lib/abis.js                  # (opsional) ABI minimal
```

---

## 6) Catatan Implementasi (web3.js v4)

- Gunakan **ABI array**, bukan artifact object utuh:

  ```diff
  - import FACTORY_ABI from '../contracts/TokenFactory.json';
  + import FACTORY_ARTIFACT from '../../build/contracts/TokenFactory.json';
  + const FACTORY_ABI = FACTORY_ARTIFACT.abi;

  - import TOKEN_ABI from '../contracts/FixedRateToken.json';
  + import TOKEN_ARTIFACT from '../../build/contracts/FixedRateToken.json';
  + const TOKEN_ABI = TOKEN_ARTIFACT.abi;
  ```

- Buat instance kontrak:

  ```js
  import { Web3 } from "web3";
  const web3 = new Web3(process.env.NEXT_PUBLIC_GANACHE_RPC);
  const factory = new web3.eth.Contract(FACTORY_ABI, FACTORY_ADDRESS);
  ```

---

## 7) Troubleshooting

### A. ETH semua akun = 0 (gas habis → tx gagal)

**Gejala:** di tabel “ETH & Token Balances” kolom ETH = `0` untuk semua akun, `createToken()` gagal.

**Solusi:** jalankan Ganache dengan **defaultBalance** tinggi (lihat bagian 2), lalu **Reconnect**. Pastikan **From** yang dipilih punya saldo.

Tambahkan guard di UI (opsional):

```js
const balWei = await web3.eth.getBalance(from);
if (BigInt(balWei) === 0n) {
  setStatus("Saldo ETH akun 0. Restart Ganache dengan defaultBalance > 0.");
  return;
}
```

---

### B. Error `abis.filter is not a function`

**Sebab:** mengoper **artifact object** langsung (bukan `abi` array) ke `new web3.eth.Contract(...)`.

**Solusi:** impor **`.abi`** dari file artifact `build/contracts/*.json`. Lihat bagian 6.

---

### C. “Gagal load factory: Alamat ini bukan kontrak”

**Sebab:** address bukan kontrak/EOA/salah chain (hasil `getCode` = `0x`).

**Solusi:** pakai alamat **TokenFactory** hasil `truffle migrate` terbaru.
Ganache di-reset → alamat berubah → migrasi lagi & update `.env.local`.

Tambahkan verifikasi sebelum load:

```js
const code = await web3.eth.getCode(factoryAddr);
if (!code || code === "0x") throw new Error("Alamat ini bukan kontrak");
```

---

### D. “Error happened while trying to execute a function inside a smart contract”

Error generik saat `send()`. Umumnya karena:

- **Saldo 0** (tidak ada gas) → lihat A.
- **ABI tidak cocok** (pakai ABI lama atau salah kontrak) → pastikan impor dari `build/contracts/*.json`.
- **Alamat factory salah** → lihat C.
- **Revert constructor/logic** (mis. `rate = 0`) → pastikan **Rate > 0**.

**Tips debugging (di UI):**

```js
function extractRevert(err) {
  const c = err?.cause || err;
  const data = c?.data;
  if (data && typeof data === "object") {
    const key = Object.keys(data).find((k) => k.startsWith("0x"));
    if (key && data[key]?.reason) return data[key].reason;
    if (key && data[key]?.error) return data[key].error;
  }
  return c?.reason || c?.message || "execution reverted";
}
```

Gunakan **dry-run + estimateGas**:

```js
const method = factory.methods.createToken(name, symbol, initial, rateUnits);
await method.call({ from }); // tangkap revert reason lebih awal
const estGas = await method.estimateGas({ from });
const receipt = await method.send({
  from,
  gas: Math.floor(Number(estGas) * 1.2) + 100000,
});
```

---

## 8) Roadmap / Kekurangan & Rencana Perbaikan

- [ ] **Stabilisasi Create Token**

  - Validasi saldo ETH sebelum `send()`.
  - Verifikasi **alamat factory** via `getCode`.
  - Import ABI konsisten dari `build/contracts`.
  - Tambahkan **headroom gas** & tampilkan **revert reason**.

- [ ] **UX**

  - Auto-subscribe event `TokenCreated` → daftar token update real-time.
  - Simpan konfigurasi (`RPC`, `Factory`) di localStorage.
  - Notifikasi tx + link ke explorer (bila pakai chain dengan explorer).

- [ ] **Keamanan & Ekonomi**

  - Tambah **fee/spread** untuk buy/sell.
  - Batasi/atur **likuiditas ETH** agar `sell()` tidak mudah gagal.
  - (Opsional) Ganti ke **Clones (ERC-1167)** untuk gas efisien.

- [ ] **Wallet**

  - Tambahkan dukungan **MetaMask** (signer `window.ethereum`) selain node Ganache unlocked.

---

## 9) Skrip yang berguna

```bash
# Compile kontrak
truffle compile

# Deploy ulang ke Ganache
truffle migrate --reset --network development

# Jalankan Next.js
npm run dev
```

---

## 10) Catatan Keamanan

Proyek ini untuk **pengembangan lokal**. Jangan gunakan di jaringan publik/mainnet tanpa audit:

- Tidak ada mekanisme anti-front-running, fee, atau guard ekonomi lainnya.
- Hak owner (ubah rate, tarik ETH) bisa menyebabkan kerugian user di lingkungan produksi.

---
