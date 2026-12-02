# SignalCerdas — Analisa Trading Signal & Kalkulator Risiko (Tanpa Bot Otomatis)

Aplikasi web analisa sinyal trading teknikal deterministik untuk **Emas (`XAU/USD`)**, **Perak (`XAG/USD`)**, **Forex Major**, dan **Crypto (`BTC/USD`, `ETH/USD`)** — dilengkapi **Konfirmasi Intermarket** (`DXY`, `US10Y`, `Silver`, `ETH`), **Uji Coba Walk-Forward Backtest**, **Kalkulator Lot & Risiko**, serta **Jam Sesi Pasar Forex (WIB)**.

> **Khusus Analisa Manual (Tanpa Bot / EA Otomatis):** Aplikasi ini murni alat bantu analisa teknikal dan manajemen risiko. Tidak ada fitur autotrade atau eksekusi order otomatis ke broker.

## Akses Langsung (GitHub Pages)

- **Aplikasi Web Live**: `https://dinodevhash-creator.github.io/signal-cerdas-trading/`
- Data sinyal dan grafik candlestick pada GitHub Pages diperbarui otomatis setiap **30 menit (Senin–Jumat)** oleh **GitHub Actions** (dan bisa diperbarui kapan saja via menu **Actions → Deploy SignalCerdas to GitHub Pages → Run workflow**).
- **Kalkulator Lot** dan **Jam Sesi Pasar WIB** berjalan 100% real-time langsung di browser.

## Fitur Utama

1. **Signal AI (Analisa Deterministik + Konfirmasi Intermarket)**
   - **Analisa Sendiri (8 Timeframe Lengkap: `M1`, `M5`, `M15`, `M30`, `H1`, `H4`, `D1`, `W1`)** dengan grafik candlestick interaktif (*TradingView Lightweight Charts*) menampilkan overlay `Entry`, `Stop Loss`, `TP 1`, `TP 2`, `EMA 20/50`, dan `Support/Resistance`.
   - **Konfirmasi Intermarket Otomatis**: `DXY`, `US10Y`, dan `XAG/USD` untuk `XAU/USD`; `DXY` untuk Forex Major; `ETH/USD` & `DXY` untuk `BTC/USD`.
   - **Guard Kualitas Empiris**: Filter konflik makro kuat, guard anti-counter-trend HTF, guard anti-overextension `EMA 20`, dan peringatan sesi tipis (`01.00–06.59 WIB`).
   - **Signal Harian** untuk 5 instrumen utama + **Riwayat Analisa**.
2. **Uji Coba (Walk-Forward Backtest)**
   - Simulasi *zero look-ahead bias*, aturan konservatif *worst-case intrabar SL*, spread realistis, 3 mode exit (`PARTIAL_BE`, `TP1_CONSERVATIVE`, `TP2_FULL`), Kurva Ekuitas, breakdown Sesi WIB, `BUY vs SELL`, dan panel **Audit Mendalam Gold (`XAU/USD`)**.
3. **Kalkulator Trading Terintegrasi (`USD Standar` & `USD Cent / USC`)**
   - Mendukung akun **USD Standar** maupun **USD Cent (`USC` · `$1 = 100 USC`, `1 lot cent = 1 oz emas / 1.000 unit forex`)**.
   - Hitung ukuran lot / lot cent (dibulatkan ke bawah per `0,01`), risiko aktual (`USC`, `$` & `Rp`), nilai per pip, estimasi margin berdasarkan leverage (`1:30`–`1:2000`), dan rasio `R:R`.
4. **Jam Sesi Pasar Forex Real-Time (WIB)**
   - Status buka/tutup & hitung mundur sesi **Sydney**, **Tokyo**, **London**, **New York**, plus indikator **Overlap London–New York**.

## Menjalankan Mode Full-Stack (On-Demand Real-Time)

### Via Docker (1 Perintah)
```bash
docker build -t signal-cerdas .
docker run -p 8000:8000 signal-cerdas
```
Lalu buka `http://localhost:8000`.

### Via Python + Node.js Lokal
```bash
# 1. Backend
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pytest -v tests

# 2. Build Frontend
cd ../frontend
npm ci
npm run build

# 3. Jalankan Server
cd ../backend
PYTHONPATH=. .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## Peringatan Risiko

Trading forex, komoditas emas/perak, dan aset kripto berleverage berisiko tinggi dan dapat menyebabkan kerugian melebihi modal. Seluruh sinyal, hasil backtest historis, dan perhitungan kalkulator bersifat edukasi dan alat bantu analisa, bukan nasihat keuangan dan bukan jaminan profit.
