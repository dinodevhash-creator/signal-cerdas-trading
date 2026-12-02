import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Eye,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { api, formatPrice } from '../services/api';
import type {
  HistoryItem,
  InstrumentInfo,
  SignalAnalysis,
  SignalStatusCheck,
} from '../types/trading';

interface SignalHistoryProps {
  instruments: InstrumentInfo[];
  onOpenDetail: (signal: SignalAnalysis) => void;
}

export function SignalHistory({ instruments, onOpenDetail }: SignalHistoryProps) {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [filterInst, setFilterInst] = useState('');
  const [filterDir, setFilterDir] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMap, setStatusMap] = useState<Record<number, SignalStatusCheck>>({});
  const [checkingId, setCheckingId] = useState<number | null>(null);
  const [openingId, setOpeningId] = useState<number | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getHistory(filterInst || undefined, filterDir || undefined);
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat riwayat analisa.');
    } finally {
      setLoading(false);
    }
  }, [filterInst, filterDir]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleCheckStatus = async (id: number) => {
    setCheckingId(id);
    try {
      const res = await api.checkSignalStatus(id);
      setStatusMap((prev) => ({ ...prev, [id]: res }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memeriksa harga live.');
    } finally {
      setCheckingId(null);
    }
  };

  const handleOpenDetail = async (id: number) => {
    setOpeningId(id);
    try {
      const full = await api.getHistoryDetail(id);
      onOpenDetail(full);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuka detail sinyal.');
    } finally {
      setOpeningId(null);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.deleteHistoryItem(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus riwayat.');
    }
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Riwayat Analisa Sinyal (Retensi 30 Hari)</h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            Klik &quot;Cek Live&quot; untuk membandingkan harga pasar saat ini terhadap level Entry, SL, dan TP secara manual.
          </div>
        </div>

        <div className="history-filters">
          <select
            aria-label="Filter instrumen"
            className="select-control"
            style={{ width: 155, height: 36, fontSize: 12.5 }}
            value={filterInst}
            onChange={(e) => setFilterInst(e.target.value)}
          >
            <option value="">Semua Instrumen</option>
            {instruments.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.id}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter arah sinyal"
            className="select-control"
            style={{ width: 130, height: 36, fontSize: 12.5 }}
            value={filterDir}
            onChange={(e) => setFilterDir(e.target.value)}
          >
            <option value="">Semua Arah</option>
            <option value="BUY">BUY</option>
            <option value="SELL">SELL</option>
            <option value="WAIT">WAIT</option>
          </select>

          <button
            type="button"
            className="btn btn-ghost"
            style={{ height: 36 }}
            onClick={() => void loadHistory()}
          >
            <RefreshCw size={14} className={loading ? 'spinner' : ''} />
            <span>Muat Ulang</span>
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '14px 20px 0' }}>
          <div className="alert-error" role="alert" style={{ marginBottom: 0 }}>
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        </div>
      )}

      {loading ? (
        <div className="empty-state">
          <Loader2 size={24} className="spinner" style={{ color: 'var(--gold-primary)' }} />
          <p style={{ marginTop: 10 }}>Memuat riwayat analisa...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <p>Belum ada riwayat analisa yang cocok dengan filter ini.</p>
        </div>
      ) : (
        <div className="history-table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th>Waktu (WIB)</th>
                <th>Instrumen</th>
                <th>Arah</th>
                <th>Entry</th>
                <th>Stop Loss</th>
                <th>TP 2</th>
                <th>Keyakinan</th>
                <th>Evaluasi Live</th>
                <th style={{ textAlign: 'right' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => {
                const liveStatus = statusMap[row.id];
                return (
                  <tr key={row.id}>
                    <td className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {row.fetched_at_wib}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{row.instrument}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {row.timeframe} · {row.is_daily ? 'Harian' : 'On-Demand'}
                      </div>
                    </td>
                    <td>
                      <span className={`dir-badge ${row.direction}`}>{row.direction}</span>
                    </td>
                    <td className="mono">
                      {formatPrice(row.entry ?? row.current_price, row.decimals)}
                    </td>
                    <td className="mono" style={{ color: 'var(--bear-text)' }}>
                      {formatPrice(row.stop_loss, row.decimals)}
                    </td>
                    <td className="mono" style={{ color: 'var(--bull-text)' }}>
                      {formatPrice(row.take_profit_2, row.decimals)}
                    </td>
                    <td className="mono">{row.confidence}%</td>
                    <td>
                      {liveStatus ? (
                        <div>
                          <span className={`status-pill ${liveStatus.status}`}>
                            {liveStatus.status_label}
                          </span>
                          <div
                            className="mono"
                            style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}
                          >
                            Live: {formatPrice(liveStatus.live_price, row.decimals)}
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={checkingId === row.id}
                          onClick={() => void handleCheckStatus(row.id)}
                        >
                          {checkingId === row.id ? (
                            <Loader2 size={13} className="spinner" />
                          ) : (
                            <Activity size={13} />
                          )}
                          <span>Cek Live</span>
                        </button>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ marginRight: 6 }}
                        disabled={openingId === row.id}
                        onClick={() => void handleOpenDetail(row.id)}
                      >
                        {openingId === row.id ? (
                          <Loader2 size={13} className="spinner" />
                        ) : (
                          <Eye size={13} />
                        )}
                        <span>Detail</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost"
                        title="Hapus riwayat"
                        onClick={() => void handleDelete(row.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
