import { useEffect, useState } from 'react';
import { Clock, Flame } from 'lucide-react';

interface SessionDef {
  id: string;
  name: string;
  startHour: number; // WIB hour (0-23)
  endHour: number; // WIB hour (0-24, wraps midnight if end < start)
  hoursLabel: string;
}

const SESSIONS: SessionDef[] = [
  { id: 'sydney', name: 'Sydney', startHour: 3, endHour: 12, hoursLabel: '03.00–12.00 WIB' },
  { id: 'tokyo', name: 'Tokyo', startHour: 7, endHour: 16, hoursLabel: '07.00–16.00 WIB' },
  { id: 'london', name: 'London', startHour: 15, endHour: 24, hoursLabel: '15.00–00.00 WIB' },
  { id: 'newyork', name: 'New York', startHour: 20, endHour: 5, hoursLabel: '20.00–05.00 WIB' },
];

export interface SessionStatus {
  id: string;
  name: string;
  hoursLabel: string;
  isOpen: boolean;
  countdownLabel: string;
}

export interface MarketClockState {
  timeWib: string;
  dateWib: string;
  isWeekendClosed: boolean;
  isOverlapLondonNY: boolean;
  activeNames: string[];
  sessions: SessionStatus[];
}

function getWibParts(now: Date) {
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
  const wib = new Date(utcMs + 7 * 3600_000);
  return {
    wib,
    day: wib.getDay(), // 0 Sun, 6 Sat
    hour: wib.getHours(),
    minute: wib.getMinutes(),
    second: wib.getSeconds(),
  };
}

function formatDuration(totalMinutes: number): string {
  const safe = Math.max(1, Math.round(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins} m`;
  if (mins === 0) return `${hrs} j`;
  return `${hrs} j ${mins} m`;
}

export function computeMarketClock(now: Date): MarketClockState {
  const { wib, day, hour, minute, second } = getWibParts(now);
  const currentMins = hour * 60 + minute;

  // Forex market is closed from Saturday 05:00 WIB to Monday 03:00 WIB
  const isWeekendClosed =
    (day === 6 && hour >= 5) || day === 0 || (day === 1 && hour < 3);

  const daysId = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const monthsId = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  const pad = (n: number) => String(n).padStart(2, '0');
  const timeWib = `${pad(hour)}.${pad(minute)}.${pad(second)} WIB`;
  const dateWib = `${daysId[day]}, ${wib.getDate()} ${monthsId[wib.getMonth()]} ${wib.getFullYear()}`;

  const sessions: SessionStatus[] = SESSIONS.map((s) => {
    const startMins = s.startHour * 60;
    const endMins = s.endHour * 60;

    let openNow = false;
    if (!isWeekendClosed) {
      if (s.startHour < s.endHour) {
        openNow = currentMins >= startMins && currentMins < endMins;
      } else {
        openNow = currentMins >= startMins || currentMins < endMins;
      }
    }

    let countdownLabel = '';
    if (isWeekendClosed) {
      countdownLabel = 'Pasar libur akhir pekan';
    } else if (openNow) {
      let minsToClose = endMins - currentMins;
      if (minsToClose <= 0) minsToClose += 24 * 60;
      countdownLabel = `Tutup dalam ${formatDuration(minsToClose)}`;
    } else {
      let minsToOpen = startMins - currentMins;
      if (minsToOpen <= 0) minsToOpen += 24 * 60;
      countdownLabel = `Buka dalam ${formatDuration(minsToOpen)}`;
    }

    return {
      id: s.id,
      name: s.name,
      hoursLabel: s.hoursLabel,
      isOpen: openNow,
      countdownLabel,
    };
  });

  const activeNames = sessions.filter((s) => s.isOpen).map((s) => s.name);
  const isOverlapLondonNY =
    !isWeekendClosed && activeNames.includes('London') && activeNames.includes('New York');

  return {
    timeWib,
    dateWib,
    isWeekendClosed,
    isOverlapLondonNY,
    activeNames,
    sessions,
  };
}

export function useMarketClock(): MarketClockState {
  const [state, setState] = useState<MarketClockState>(() => computeMarketClock(new Date()));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setState(computeMarketClock(new Date()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return state;
}

interface SessionClockProps {
  clock: MarketClockState;
}

export function SessionClock({ clock }: SessionClockProps) {
  return (
    <section className="session-bar" aria-label="Jam Sesi Pasar Forex WIB">
      <div className="container">
        <div className="session-bar-head">
          <div className="session-bar-title">
            <Clock size={14} />
            <span>Jam Sesi Pasar Forex (WIB)</span>
          </div>
          <div className="session-meta-right">
            {clock.isOverlapLondonNY && (
              <span className="overlap-tag">
                <Flame size={12} />
                Overlap London–New York · Likuiditas Puncak
              </span>
            )}
            <span>{clock.dateWib}</span>
            <span className="mono" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              {clock.timeWib}
            </span>
          </div>
        </div>

        <div className="session-grid">
          {clock.sessions.map((session) => (
            <div
              key={session.id}
              className={`session-item ${session.isOpen ? 'open' : ''}`}
            >
              <div>
                <div className="session-name">{session.name}</div>
                <div className="session-hours">{session.hoursLabel}</div>
              </div>
              <div className="session-right">
                <span className={`status-chip ${session.isOpen ? 'open' : 'closed'}`}>
                  {session.isOpen ? 'Buka' : 'Tutup'}
                </span>
                <span className="session-countdown">{session.countdownLabel}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
