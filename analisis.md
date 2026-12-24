# Analisis — Solana 1H Bar Paper Sprint (Dec 22)

- Slug: `u-bryanphan-solana-1h-bar-paper-8d67937f`
- URL: https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-8d67937f
- Reward: $2 USDC, top 10 (0,62 / 0,43 / 0,30 / 0,21 / 0,15 / 0,10 / 0,07 / 0,05 / 0,04 / 0,03)
- Entry fee: `entryFeeUsd: null`, `entry_fee: null` di requirements — benar-benar gratis.
- Deadline entri: 2026-12-25T00:00:00Z = 25 Des 2026 07:00 WIB.
- Final: 72 jam bar 1 jam sesudah deadline (25–28 Des UTC), data belum ada saat entri ditutup.
- Akun: @oyenn86 (bukan akun Avora di skill lokal). Skill live make.fun v1.5.389.

## Harness (dari kit + competition.yaml)

- `agent-fun/bars-replay/v1`, sandbox tanpa network, dijalankan dua kali, log aksi harus identik byte-for-byte → deterministik penuh, tanpa clock/random.
- Aset: FARTCOIN, JITOSOL, POPCAT, RAY, SOL, WETH, WIF (7).
- Modal paper 10.000 USDC. Long saja, tanpa leverage/short.
- Maks bobot 25% ekuitas per aset, maks 10 posisi terbuka, maks 16 order/bar.
- Fee 10 bps + slippage model 5 bps + price impact constant-product terhadap kedalaman pool (depth dev ±1,7–9,6 jt USDC per hop, jadi order 2.500 USDC kena impact orde 3–15 bps).
- Order diputuskan di bar k, fill di open bar k+1. Posisi diratakan di akhir.
- Guardrail: minimal 8 trade, max drawdown ≤ 25%. Di bawah itu peringkat di bawah semua yang lolos.
- Hadiah hanya bila net PnL > baseline buy-and-hold house di jendela final. Ranking murni net PnL.
- Kuota 5 submit/hari per bounty. Repo GitHub publik dibuat sesudah bounty buka, lisensi OSI, commit SHA lengkap, bundle transkrip wajib, tanda tangan wallet.

## Implikasi strategi

1. Jendela final hanya 72 bar dan (sejauh kit menunjukkan) tanpa warm-up, jadi indikator harus bekerja dari bar-bar awal: lookback pendek (3/6/12 jam) yang mengembang, bukan EMA 24–48 jam yang baru matang di tengah lomba.
2. Biaya pulang-pergi ±40–60 bps termasuk impact → jangan rebalance tiap jam; tahan posisi beberapa jam, pakai histeresis saat rotasi, dan stop-loss hanya untuk kerusakan tren yang jelas.
3. Untuk mengalahkan buy-and-hold: saat pasar naik harus terekspos besar ke aset terkuat (4 aset × 25% = 100%), saat pasar turun harus berani kas. Filter tren absolut (skor > 0) menentukan eksposur total, ranking cross-sectional menentukan pilihan aset.
4. Memecoin (FARTCOIN/POPCAT/WIF) volatilitasnya jauh di atas SOL/JITOSOL/WETH; ukuran posisi diskalakan terbalik volatilitas terealisasi agar satu aset liar tidak mendominasi drawdown, tetap dalam cap 25%.
5. Minimal 8 trade harus tercapai bahkan di pasar datar: rotasi berkala + entri awal bertahap menjamin itu tanpa churn berlebihan.
6. Parameter dipilih dari backtest jendela dev kit (136 bar) + sub-jendela bergulir 72 jam, dengan penalti kompleksitas — bukan dioptimasi ke satu jendela, karena final adalah data masa depan yang belum ada.
