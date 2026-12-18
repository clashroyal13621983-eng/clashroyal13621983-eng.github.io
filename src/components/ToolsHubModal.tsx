import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Clock,
  Copy,
  Gift,
  Pencil,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  SCHEMA_LIMITS,
  type ControllerCount,
  type CustomerRecord,
  type ShopSettings,
  type StationState,
  type TournamentMatch,
  type TournamentRecord,
  type TournamentStatus,
  type WaitlistEntry,
} from '../types/gamenet';
import { formatDurationHMS, formatToman, toEnglishDigits } from '../utils/jalali';
import { copyTextSafely } from '../utils/messaging';
import { getContrastTextColor } from '../utils/theme';

export type ToolsHubTabId = 'waitlist' | 'customers' | 'tournament';

interface ToolsHubModalProps {
  open: boolean;
  onClose: () => void;
  settings: ShopSettings;
  stations: StationState[];
  nowMs: number;
  waitlist: WaitlistEntry[];
  customers: CustomerRecord[];
  tournaments: TournamentRecord[];
  onAddWaitlist: (params: {
    customerName: string;
    phone: string;
    controllers: ControllerCount;
    preferredMinutes: number;
    note: string;
  }) => Promise<void>;
  onDeleteWaitlist: (entryId: string) => Promise<void>;
  onSeatWaitlist: (entry: WaitlistEntry, stationNumber: 1 | 2 | 3 | 4) => Promise<void>;
  onSaveCustomer: (params: {
    name: string;
    phone: string;
    defaultDiscountPercent: number;
    note: string;
  }) => Promise<void>;
  onUpdateCustomer: (
    customerId: string,
    params: {
      name: string;
      phone: string;
      defaultDiscountPercent: number;
      note: string;
    },
  ) => Promise<void>;
  onDeleteCustomer: (customerId: string) => Promise<void>;
  onUpdateLoyaltyTarget: (hours: number) => Promise<void>;
  onCreateTournament: (params: {
    title: string;
    size: 4 | 8;
    entryFee: number;
    prizeNote: string;
    players: string[];
  }) => Promise<string | void>;
  onUpdateTournament: (
    tournamentId: string,
    patch: {
      matches: TournamentMatch[];
      status: TournamentStatus;
      champion: string;
      prizeNote: string;
    },
  ) => Promise<void>;
  onDeleteTournament: (tournamentId: string) => Promise<void>;
}

const DURATION_PRESETS = [
  { minutes: 0, label: 'باز' },
  { minutes: 30, label: '۳۰ د' },
  { minutes: 60, label: '۱ ساعت' },
  { minutes: 90, label: '۱.۵ س' },
  { minutes: 120, label: '۲ ساعت' },
] as const;

function applyTournamentMatchResult(
  matches: TournamentMatch[],
  size: 4 | 8,
  matchId: string,
  nextScoreA: number,
  nextScoreB: number,
  explicitWinner?: string,
): { matches: TournamentMatch[]; status: TournamentStatus; champion: string } {
  const cloned = matches.map((m) => ({ ...m }));
  const target = cloned.find((m) => m.id === matchId);
  if (!target) {
    const finalM = cloned.find((m) => m.id === (size === 4 ? 'r2_m0' : 'r3_m0'));
    const champ = finalM?.winner || '';
    return { matches: cloned, status: champ ? 'finished' : 'active', champion: champ };
  }

  const prevWinner = target.winner;
  target.scoreA = nextScoreA;
  target.scoreB = nextScoreB;

  let winner = '';
  if (explicitWinner !== undefined) {
    if (
      explicitWinner === '' ||
      explicitWinner === target.playerA ||
      explicitWinner === target.playerB
    ) {
      winner = explicitWinner;
    }
  } else if (nextScoreA >= 0 && nextScoreB >= 0 && target.playerA && target.playerB) {
    if (nextScoreA > nextScoreB) winner = target.playerA;
    else if (nextScoreB > nextScoreA) winner = target.playerB;
    else winner = '';
  }

  target.winner = winner;

  const propagate = (round: number, slot: number, advancingPlayer: string) => {
    const nextRound = round + 1;
    const nextSlot = Math.floor(slot / 2);
    const nextMatch = cloned.find((m) => m.id === `r${nextRound}_m${nextSlot}`);
    if (!nextMatch) return;
    const isSlotA = slot % 2 === 0;
    const currentSlotPlayer = isSlotA ? nextMatch.playerA : nextMatch.playerB;
    if (currentSlotPlayer === advancingPlayer) return;
    if (isSlotA) nextMatch.playerA = advancingPlayer;
    else nextMatch.playerB = advancingPlayer;
    nextMatch.scoreA = -1;
    nextMatch.scoreB = -1;
    const hadWinner = Boolean(nextMatch.winner);
    nextMatch.winner = '';
    if (hadWinner) {
      propagate(nextRound, nextSlot, '');
    }
  };

  if (winner !== prevWinner) {
    propagate(target.round, target.slot, winner);
  }

  const finalId = size === 4 ? 'r2_m0' : 'r3_m0';
  const finalMatch = cloned.find((m) => m.id === finalId);
  const champion = finalMatch?.winner || '';
  return {
    matches: cloned,
    status: champion ? 'finished' : 'active',
    champion,
  };
}

export const ToolsHubModal: React.FC<ToolsHubModalProps> = ({
  open,
  onClose,
  settings,
  stations,
  nowMs,
  waitlist,
  customers,
  tournaments,
  onAddWaitlist,
  onDeleteWaitlist,
  onSeatWaitlist,
  onSaveCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
  onUpdateLoyaltyTarget,
  onCreateTournament,
  onUpdateTournament,
  onDeleteTournament,
}) => {
  const [activeTab, setActiveTab] = useState<ToolsHubTabId>('waitlist');

  // Waitlist form
  const [wlName, setWlName] = useState('');
  const [wlPhone, setWlPhone] = useState('');
  const [wlControllers, setWlControllers] = useState<ControllerCount>(2);
  const [wlMinutes, setWlMinutes] = useState<number>(60);
  const [wlNote, setWlNote] = useState('');
  const [wlError, setWlError] = useState('');

  // Customers state
  const [custSearch, setCustSearch] = useState('');
  const [loyaltyDraft, setLoyaltyDraft] = useState(
    String(settings.loyaltyHoursTarget ?? 10),
  );
  const [loyaltySaved, setLoyaltySaved] = useState(false);
  const [showCustForm, setShowCustForm] = useState(false);
  const [editingCustId, setEditingCustId] = useState<string | null>(null);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custVip, setCustVip] = useState('0');
  const [custNote, setCustNote] = useState('');
  const [custError, setCustError] = useState('');

  // Tournament state
  const [selectedTournamentId, setSelectedTournamentId] = useState<string>('');
  const [creatingTournament, setCreatingTournament] = useState<boolean>(false);
  const [tTitle, setTTitle] = useState('جام FIFA');
  const [tSize, setTSize] = useState<4 | 8>(4);
  const [tEntryFee, setTEntryFee] = useState('0');
  const [tPrizeNote, setTPrizeNote] = useState('');
  const [tPlayers, setTPlayers] = useState<string[]>(Array.from({ length: 8 }, () => ''));
  const [tError, setTError] = useState('');
  const [copiedTournament, setCopiedTournament] = useState(false);

  useEffect(() => {
    setLoyaltyDraft(String(settings.loyaltyHoursTarget ?? 10));
  }, [settings.loyaltyHoursTarget]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const sortedTournaments = useMemo(
    () => [...tournaments].sort((a, b) => b.createdAtMs - a.createdAtMs),
    [tournaments],
  );

  useEffect(() => {
    if (sortedTournaments.length === 0) {
      setSelectedTournamentId('');
      return;
    }
    if (!sortedTournaments.some((t) => t.id === selectedTournamentId)) {
      setSelectedTournamentId(sortedTournaments[0].id);
    }
  }, [sortedTournaments, selectedTournamentId]);

  const idleStations = useMemo(
    () => stations.filter((s) => s.status === 'idle'),
    [stations],
  );

  const soonestFinishing = useMemo(() => {
    let best: { stationNumber: number; remainingSec: number } | null = null;
    for (const s of stations) {
      if (s.status !== 'running' || s.mode !== 'timed' || s.targetEndTimeMs <= 0) continue;
      const refNow = s.isPaused && s.pausedAtMs > 0 ? s.pausedAtMs : nowMs;
      const remainingSec = Math.max(0, Math.ceil((s.targetEndTimeMs - refNow) / 1000));
      if (!best || remainingSec < best.remainingSec) {
        best = { stationNumber: s.stationNumber, remainingSec };
      }
    }
    return best;
  }, [stations, nowMs]);

  const sortedWaitlist = useMemo(
    () => [...waitlist].sort((a, b) => a.createdAtMs - b.createdAtMs),
    [waitlist],
  );

  const loyaltyTargetHours = Math.max(
    SCHEMA_LIMITS.LOYALTY_HOURS_MIN,
    Math.min(
      SCHEMA_LIMITS.LOYALTY_HOURS_MAX,
      Math.round(Number(settings.loyaltyHoursTarget) || 10),
    ),
  );
  const loyaltyTargetMinutes = loyaltyTargetHours * 60;

  const filteredCustomers = useMemo(() => {
    const q = toEnglishDigits(custSearch.trim().toLowerCase());
    return [...customers]
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          toEnglishDigits(c.phone).includes(q)
        );
      })
      .sort(
        (a, b) =>
          b.visitsCount - a.visitsCount ||
          b.totalPlayedMinutes - a.totalPlayedMinutes ||
          b.createdAtMs - a.createdAtMs,
      );
  }, [customers, custSearch]);

  if (!open) return null;

  const accent = settings.themeColor || '#10b981';
  const accentFg = getContrastTextColor(accent);
  const activeTournament =
    !creatingTournament && selectedTournamentId
      ? sortedTournaments.find((t) => t.id === selectedTournamentId) || null
      : null;

  const handleWlNameChange = (val: string) => {
    setWlName(val);
    if (!wlPhone.trim() && val.trim()) {
      const match = customers.find(
        (c) => c.name.trim().toLowerCase() === val.trim().toLowerCase(),
      );
      if (match?.phone) setWlPhone(match.phone);
    }
  };

  const handleAddWaitlistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWlError('');
    const cleanName = wlName.trim().slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX);
    if (!cleanName) {
      setWlError('نام مشتری را وارد کنید.');
      return;
    }
    await onAddWaitlist({
      customerName: cleanName,
      phone: toEnglishDigits(wlPhone).trim().slice(0, SCHEMA_LIMITS.PHONE_MAX),
      controllers: wlControllers,
      preferredMinutes: wlMinutes,
      note: wlNote.trim().slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
    });
    setWlName('');
    setWlPhone('');
    setWlControllers(2);
    setWlMinutes(60);
    setWlNote('');
  };

  const openNewCustomerForm = () => {
    setEditingCustId(null);
    setCustName('');
    setCustPhone('');
    setCustVip('0');
    setCustNote('');
    setCustError('');
    setShowCustForm(true);
  };

  const openEditCustomerForm = (c: CustomerRecord) => {
    setEditingCustId(c.id);
    setCustName(c.name);
    setCustPhone(c.phone);
    setCustVip(String(c.defaultDiscountPercent || 0));
    setCustNote(c.note || '');
    setCustError('');
    setShowCustForm(true);
  };

  const handleSaveCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustError('');
    const cleanName = custName.trim().slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX);
    if (!cleanName) {
      setCustError('نام مشتری را وارد کنید.');
      return;
    }
    const duplicate = customers.find(
      (c) =>
        c.id !== editingCustId &&
        c.name.trim().toLowerCase() === cleanName.toLowerCase(),
    );
    if (duplicate) {
      setCustError('مشتری با این نام قبلاً ثبت شده است.');
      return;
    }
    const payload = {
      name: cleanName,
      phone: toEnglishDigits(custPhone).trim().slice(0, SCHEMA_LIMITS.PHONE_MAX),
      defaultDiscountPercent: Math.max(
        0,
        Math.min(100, Number(toEnglishDigits(custVip).replace(/[^\d]/g, '')) || 0),
      ),
      note: custNote.trim().slice(0, SCHEMA_LIMITS.DEBTOR_NOTE_MAX),
    };
    if (editingCustId) {
      await onUpdateCustomer(editingCustId, payload);
    } else {
      await onSaveCustomer(payload);
    }
    setShowCustForm(false);
    setEditingCustId(null);
  };

  const handleSaveLoyaltyRule = async () => {
    const parsed = Math.max(
      SCHEMA_LIMITS.LOYALTY_HOURS_MIN,
      Math.min(
        SCHEMA_LIMITS.LOYALTY_HOURS_MAX,
        Number(toEnglishDigits(loyaltyDraft).replace(/[^\d]/g, '')) || 10,
      ),
    );
    setLoyaltyDraft(String(parsed));
    await onUpdateLoyaltyTarget(parsed);
    setLoyaltySaved(true);
    window.setTimeout(() => setLoyaltySaved(false), 1800);
  };

  const handleShufflePlayers = () => {
    setTPlayers((prev) => {
      const slice = prev.slice(0, tSize);
      for (let i = slice.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = slice[i];
        slice[i] = slice[j];
        slice[j] = tmp;
      }
      return [...slice, ...prev.slice(tSize)];
    });
  };

  const handleCreateTournamentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTError('');
    const title = tTitle.trim().slice(0, SCHEMA_LIMITS.TOURNAMENT_TITLE_MAX);
    if (!title) {
      setTError('عنوان تورنمنت را وارد کنید.');
      return;
    }
    const players = Array.from({ length: tSize }, (_, i) => {
      const raw = (tPlayers[i] || '').trim().slice(0, SCHEMA_LIMITS.CUSTOMER_NAME_MAX);
      return raw || `بازیکن ${i + 1}`;
    });
    const entryFee = Math.max(
      0,
      Math.min(
        SCHEMA_LIMITS.MAX_AMOUNT,
        Number(toEnglishDigits(tEntryFee).replace(/[^\d]/g, '')) || 0,
      ),
    );
    const createdId = await onCreateTournament({
      title,
      size: tSize,
      entryFee,
      prizeNote: tPrizeNote.trim().slice(0, SCHEMA_LIMITS.TOURNAMENT_PRIZE_MAX),
      players,
    });
    setCreatingTournament(false);
    if (typeof createdId === 'string' && createdId) {
      setSelectedTournamentId(createdId);
    }
    setTTitle('جام FIFA');
    setTEntryFee('0');
    setTPrizeNote('');
    setTPlayers(Array.from({ length: 8 }, () => ''));
  };

  const handleCopyTournament = async (t: TournamentRecord) => {
    const pool = t.entryFee * t.size;
    const lines = [
      `تورنمنت ${t.title} — MRFIFA GAME (${t.size} نفره)`,
      `تاریخ: ${t.jalaliDate}`,
      pool > 0 ? `جمع ورودی: ${formatToman(pool)} تومان` : '',
      t.prizeNote ? `جایزه: ${t.prizeNote}` : '',
      t.champion ? `قهرمان: ${t.champion}` : 'وضعیت: در حال برگزاری',
      `--- نتایج ---`,
      ...t.matches.map((m) => {
        const roundName =
          t.size === 4
            ? m.round === 1
              ? 'نیمه‌نهایی'
              : 'فینال'
            : m.round === 1
              ? 'یک‌چهارم'
              : m.round === 2
                ? 'نیمه‌نهایی'
                : 'فینال';
        const score = m.scoreA >= 0 && m.scoreB >= 0 ? ` (${m.scoreA} - ${m.scoreB})` : '';
        const win = m.winner ? ` → برنده: ${m.winner}` : '';
        return `[${roundName}] ${m.playerA || '؟'} مقابل ${m.playerB || '؟'}${score}${win}`;
      }),
    ].filter(Boolean);
    const ok = await copyTextSafely(lines.join('\n'));
    if (ok) {
      setCopiedTournament(true);
      window.setTimeout(() => setCopiedTournament(false), 1800);
    }
  };

  const inputCls =
    'bg-white dark:bg-black/45 border border-slate-300 dark:border-white/15 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 transition-colors';

  const renderMatchCard = (t: TournamentRecord, m: TournamentMatch) => {
    const ready = Boolean(m.playerA && m.playerB);
    const isTie = ready && m.scoreA >= 0 && m.scoreB >= 0 && m.scoreA === m.scoreB;

    const updateScore = (side: 'A' | 'B', raw: string) => {
      const cleaned = toEnglishDigits(raw).replace(/[^\d]/g, '');
      const val = cleaned === '' ? -1 : Math.min(99, Number(cleaned));
      const nextA = side === 'A' ? val : m.scoreA;
      const nextB = side === 'B' ? val : m.scoreB;
      const res = applyTournamentMatchResult(t.matches, t.size, m.id, nextA, nextB);
      void onUpdateTournament(t.id, {
        matches: res.matches,
        status: res.status,
        champion: res.champion,
        prizeNote: t.prizeNote,
      });
    };

    const pickWinner = (playerName: string) => {
      if (!ready || !playerName) return;
      const nextWinner = m.winner === playerName ? '' : playerName;
      const res = applyTournamentMatchResult(
        t.matches,
        t.size,
        m.id,
        m.scoreA,
        m.scoreB,
        nextWinner,
      );
      void onUpdateTournament(t.id, {
        matches: res.matches,
        status: res.status,
        champion: res.champion,
        prizeNote: t.prizeNote,
      });
    };

    return (
      <div
        key={m.id}
        className="rounded-xl border border-slate-300/80 dark:border-white/15 bg-slate-100/80 dark:bg-black/40 p-2 space-y-1.5"
      >
        {(
          [
            { side: 'A' as const, name: m.playerA, score: m.scoreA },
            { side: 'B' as const, name: m.playerB, score: m.scoreB },
          ]
        ).map((row) => {
          const isWinner = Boolean(row.name && m.winner === row.name);
          return (
            <div key={row.side} className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!ready}
                onClick={() => pickWinner(row.name)}
                title={ready ? 'کلیک برای انتخاب برنده' : 'منتظر مشخص شدن حریف'}
                className={`flex-1 min-w-0 text-right px-2 py-1.5 rounded-lg text-xs font-bold truncate border transition-colors ${
                  isWinner
                    ? 'bg-emerald-600/25 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                    : row.name
                      ? 'bg-white/80 dark:bg-white/5 border-transparent hover:border-slate-300 dark:hover:border-white/20 text-slate-800 dark:text-slate-100 cursor-pointer'
                      : 'bg-slate-200/50 dark:bg-white/[0.02] border-transparent text-slate-400 dark:text-slate-500 cursor-default'
                }`}
              >
                {row.name || 'منتظر برنده...'}
              </button>
              <input
                type="text"
                inputMode="numeric"
                disabled={!ready}
                maxLength={2}
                value={row.score >= 0 ? String(row.score) : ''}
                onChange={(e) => updateScore(row.side, e.target.value)}
                placeholder="-"
                className="w-9 text-center py-1 rounded-lg bg-white dark:bg-black/60 border border-slate-300 dark:border-white/15 text-xs font-digits font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 disabled:opacity-40"
              />
            </div>
          );
        })}
        {isTie && !m.winner ? (
          <div className="text-[10px] text-amber-700 dark:text-amber-300 text-center font-semibold">
            مساوی شد — روی نام برنده پنالتی کلیک کنید
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="صف انتظار و ابزارهای باشگاه"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden bg-white/92 dark:bg-[#101826]/94 backdrop-blur-xl border border-slate-200 dark:border-white/15 rounded-2xl shadow-2xl">
        {/* Header + 3 Tabs */}
        <div className="px-4 sm:px-5 pt-3.5 pb-3 border-b border-slate-200/80 dark:border-white/10 space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              صف انتظار و ابزارهای باشگاه
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-200/75 dark:bg-black/40 border border-slate-300/70 dark:border-white/10 rounded-xl">
            {(
              [
                {
                  id: 'waitlist' as const,
                  label: 'صف انتظار',
                  icon: Clock,
                  count: waitlist.length,
                },
                {
                  id: 'customers' as const,
                  label: 'باشگاه مشتریان',
                  icon: Award,
                  count: customers.length,
                },
                {
                  id: 'tournament' as const,
                  label: 'تورنمنت',
                  icon: Trophy,
                  count: tournaments.filter((t) => t.status === 'active').length,
                },
              ]
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  style={isActive ? { backgroundColor: accent, color: accentFg } : undefined}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                  {tab.count > 0 ? (
                    <span
                      className={`font-digits text-[10px] px-1.5 py-0.5 rounded ${
                        isActive
                          ? 'bg-black/20'
                          : 'bg-slate-300/75 dark:bg-white/10 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {tab.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* TAB 1: WAITLIST */}
          {activeTab === 'waitlist' ? (
            <>
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                  idleStations.length > 0
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                    : 'bg-amber-500/15 border-amber-500/35 text-amber-800 dark:text-amber-200'
                }`}
              >
                {idleStations.length > 0 ? (
                  <>
                    <span className="font-bold">
                      دستگاه‌های آزاد فعلی:{' '}
                      <span className="font-digits">
                        {idleStations.map((s) => s.stationNumber).join('، ')}
                      </span>
                    </span>
                    <span className="text-[11px]">می‌توانید مستقیم از صف شروع کنید</span>
                  </>
                ) : (
                  <>
                    <span className="font-bold">همه ۴ دستگاه در حال استفاده هستند</span>
                    {soonestFinishing ? (
                      <span className="font-digits text-[11px] font-semibold">
                        نزدیک‌ترین پایان: دستگاه {soonestFinishing.stationNumber} (
                        {formatDurationHMS(soonestFinishing.remainingSec)})
                      </span>
                    ) : (
                      <span className="text-[11px]">زمان‌های باز یا در انتظار تسویه</span>
                    )}
                  </>
                )}
              </div>

              <form
                onSubmit={handleAddWaitlistSubmit}
                className="rounded-xl border border-slate-300/75 dark:border-white/10 bg-slate-100/70 dark:bg-white/[0.03] p-3.5 space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    list="mrfifa-customers-list"
                    maxLength={SCHEMA_LIMITS.CUSTOMER_NAME_MAX}
                    value={wlName}
                    onChange={(e) => handleWlNameChange(e.target.value)}
                    placeholder="نام مشتری (الزامی)"
                    className={`w-full ${inputCls} px-3 py-2 text-xs`}
                  />
                  <input
                    type="tel"
                    maxLength={SCHEMA_LIMITS.PHONE_MAX}
                    value={wlPhone}
                    onChange={(e) => setWlPhone(toEnglishDigits(e.target.value))}
                    placeholder="شماره تماس (اختیاری)"
                    className={`w-full ${inputCls} px-3 py-2 text-xs font-digits`}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/75 dark:bg-black/40 border border-slate-300/70 dark:border-white/10">
                    {([1, 2, 3, 4] as ControllerCount[]).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setWlControllers(c)}
                        className={`px-2 py-1 rounded-md text-[11px] font-bold font-digits cursor-pointer ${
                          wlControllers === c
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {c} دسته
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {DURATION_PRESETS.map((p) => (
                      <button
                        key={p.minutes}
                        type="button"
                        onClick={() => setWlMinutes(p.minutes)}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          wlMinutes === p.minutes
                            ? 'bg-emerald-600/20 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                            : 'bg-white/70 dark:bg-white/5 border-slate-300/70 dark:border-white/10 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={SCHEMA_LIMITS.DEBTOR_NOTE_MAX}
                    value={wlNote}
                    onChange={(e) => setWlNote(e.target.value)}
                    placeholder="توضیح کوتاه (اختیاری)"
                    className={`flex-1 min-w-0 ${inputCls} px-3 py-2 text-xs`}
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>افزودن به صف</span>
                  </button>
                </div>

                {wlError ? (
                  <div className="text-xs text-rose-600 dark:text-rose-400">{wlError}</div>
                ) : null}
              </form>

              {sortedWaitlist.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  در حال حاضر کسی در صف انتظار نیست.
                </div>
              ) : (
                <div className="space-y-2">
                  {sortedWaitlist.map((entry, idx) => {
                    const waitedMin = Math.max(
                      0,
                      Math.floor((nowMs - entry.createdAtMs) / 60000),
                    );
                    return (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-slate-300/75 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-3 flex flex-wrap items-center justify-between gap-2.5"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 font-digits text-xs font-black flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 text-xs font-bold text-slate-900 dark:text-white">
                              <span>{entry.customerName}</span>
                              {entry.phone ? (
                                <span className="font-digits font-normal text-slate-500 dark:text-slate-400">
                                  {entry.phone}
                                </span>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 font-digits">
                              <span>{entry.controllers} دسته</span>
                              <span>·</span>
                              <span>
                                {entry.preferredMinutes > 0
                                  ? `${entry.preferredMinutes} دقیقه`
                                  : 'زمان باز'}
                              </span>
                              <span>·</span>
                              <span>{waitedMin} دقیقه در صف</span>
                              {entry.note ? <span>· {entry.note}</span> : null}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {idleStations.map((st) => (
                            <button
                              key={st.stationNumber}
                              type="button"
                              onClick={() => void onSeatWaitlist(entry, st.stationNumber)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span className="font-digits">دستگاه {st.stationNumber}</span>
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => void onDeleteWaitlist(entry.id)}
                            title="حذف از صف"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : null}

          {/* TAB 2: CUSTOMERS & LOYALTY */}
          {activeTab === 'customers' ? (
            <>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 dark:bg-emerald-950/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5 text-emerald-900 dark:text-emerald-200 font-semibold">
                  <Gift className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>قانون باشگاه: هر</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={loyaltyDraft}
                    onChange={(e) =>
                      setLoyaltyDraft(toEnglishDigits(e.target.value).replace(/[^\d]/g, ''))
                    }
                    className="w-12 text-center py-0.5 rounded-lg bg-white dark:bg-black/50 border border-emerald-500/40 font-digits font-bold text-slate-900 dark:text-white"
                  />
                  <span>ساعت بازی = ۱ ساعت رایگان</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveLoyaltyRule()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                >
                  {loyaltySaved ? <Check className="w-3 h-3" /> : null}
                  <span>{loyaltySaved ? 'ذخیره شد' : 'ذخیره قانون'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={custSearch}
                    onChange={(e) => setCustSearch(e.target.value)}
                    placeholder="جستجو نام یا شماره مشتری..."
                    className={`w-full ${inputCls} pr-8 pl-3 py-2 text-xs`}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => (showCustForm ? setShowCustForm(false) : openNewCustomerForm())}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{showCustForm ? 'بستن فرم' : 'مشتری جدید'}</span>
                </button>
              </div>

              {showCustForm ? (
                <form
                  onSubmit={handleSaveCustomerSubmit}
                  className="rounded-xl border border-slate-300/75 dark:border-white/15 bg-slate-100/75 dark:bg-white/[0.03] p-3.5 space-y-2.5"
                >
                  <div className="text-xs font-bold text-slate-800 dark:text-white">
                    {editingCustId ? 'ویرایش مشخصات مشتری' : 'افزودن مشتری ثابت جدید'}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      required
                      maxLength={SCHEMA_LIMITS.CUSTOMER_NAME_MAX}
                      value={custName}
                      onChange={(e) => setCustName(e.target.value)}
                      placeholder="نام کامل"
                      className={`w-full ${inputCls} px-3 py-2 text-xs`}
                    />
                    <input
                      type="tel"
                      maxLength={SCHEMA_LIMITS.PHONE_MAX}
                      value={custPhone}
                      onChange={(e) => setCustPhone(toEnglishDigits(e.target.value))}
                      placeholder="شماره تماس"
                      className={`w-full ${inputCls} px-3 py-2 text-xs font-digits`}
                    />
                    <label className="relative flex items-center">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={custVip}
                        onChange={(e) => {
                          const raw = toEnglishDigits(e.target.value).replace(/[^\d]/g, '');
                          setCustVip(raw ? String(Math.min(100, Number(raw))) : '');
                        }}
                        placeholder="تخفیف VIP"
                        className={`w-full ${inputCls} pl-16 pr-3 py-2 text-xs font-digits`}
                      />
                      <span className="absolute left-2.5 text-[10px] text-slate-500">
                        % تخفیف VIP
                      </span>
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={SCHEMA_LIMITS.DEBTOR_NOTE_MAX}
                      value={custNote}
                      onChange={(e) => setCustNote(e.target.value)}
                      placeholder="یادداشت (اختیاری)"
                      className={`flex-1 min-w-0 ${inputCls} px-3 py-2 text-xs`}
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 cursor-pointer"
                    >
                      {editingCustId ? 'ذخیره تغییرات' : 'ثبت مشتری'}
                    </button>
                  </div>
                  {custError ? (
                    <div className="text-xs text-rose-600 dark:text-rose-400">{custError}</div>
                  ) : null}
                </form>
              ) : null}

              {filteredCustomers.length === 0 ? (
                <div className="py-10 text-center space-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <Users className="w-7 h-7 mx-auto opacity-60" />
                  <p>مشتری ثابتی یافت نشد.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredCustomers.map((c) => {
                    const freeReady = Math.floor(c.loyaltyMinutes / loyaltyTargetMinutes);
                    const remMin = c.loyaltyMinutes % loyaltyTargetMinutes;
                    const pct = Math.min(100, Math.round((remMin / loyaltyTargetMinutes) * 100));
                    return (
                      <div
                        key={c.id}
                        className="rounded-xl border border-slate-300/75 dark:border-white/10 bg-white/80 dark:bg-white/[0.03] p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                              {c.name}
                            </span>
                            {c.defaultDiscountPercent > 0 ? (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-bold font-digits">
                                VIP {c.defaultDiscountPercent}%
                              </span>
                            ) : null}
                            {freeReady > 0 ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10px] font-bold font-digits">
                                <Gift className="w-3 h-3" />
                                {freeReady} ساعت رایگان آماده
                              </span>
                            ) : null}
                            {c.phone ? (
                              <span className="font-digits text-[11px] text-slate-500 dark:text-slate-400">
                                · {c.phone}
                              </span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditCustomerForm(c)}
                              title="ویرایش"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-sky-500 hover:bg-sky-500/10 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteCustomer(c.id)}
                              title="حذف"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-digits text-slate-600 dark:text-slate-400">
                          <span>مراجعه: {c.visitsCount}</span>
                          <span>بازی کل: {(c.totalPlayedMinutes / 60).toFixed(1)} ساعت</span>
                          <span>خرید کل: {formatToman(c.totalSpent)} ت</span>
                          {c.freeHoursRedeemed > 0 ? (
                            <span>رایگان مصرف‌شده: {c.freeHoursRedeemed}</span>
                          ) : null}
                          {c.lastVisitJalali ? <span>آخرین حضور: {c.lastVisitJalali}</span> : null}
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-digits text-slate-500 dark:text-slate-400">
                            <span>پیشرفت تا ۱ ساعت رایگان بعدی</span>
                            <span>
                              {(remMin / 60).toFixed(1)} / {loyaltyTargetHours} ساعت
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : null}

          {/* TAB 3: FIFA TOURNAMENT */}
          {activeTab === 'tournament' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {sortedTournaments.length > 0 ? (
                  <select
                    value={creatingTournament ? '__new__' : selectedTournamentId}
                    onChange={(e) => {
                      if (e.target.value === '__new__') {
                        setCreatingTournament(true);
                      } else {
                        setCreatingTournament(false);
                        setSelectedTournamentId(e.target.value);
                      }
                    }}
                    className={`flex-1 min-w-[180px] ${inputCls} px-3 py-2 text-xs font-bold`}
                  >
                    {sortedTournaments.map((t) => (
                      <option
                        key={t.id}
                        value={t.id}
                        className="bg-white dark:bg-[#0f1724] text-slate-900 dark:text-white"
                      >
                        {t.title} ({t.size} نفره — {t.jalaliDate})
                        {t.champion ? ` ★ ${t.champion}` : ''}
                      </option>
                    ))}
                    {creatingTournament ? (
                      <option value="__new__">+ ساخت تورنمنت جدید</option>
                    ) : null}
                  </select>
                ) : (
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    یک جدول حذفی ۴ یا ۸ نفره بسازید.
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setCreatingTournament((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {creatingTournament && sortedTournaments.length > 0
                      ? 'مشاهده جدول'
                      : 'تورنمنت جدید'}
                  </span>
                </button>
              </div>

              {creatingTournament || !activeTournament ? (
                <form
                  onSubmit={handleCreateTournamentSubmit}
                  className="rounded-xl border border-slate-300/75 dark:border-white/15 bg-slate-100/75 dark:bg-white/[0.03] p-3.5 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      required
                      maxLength={SCHEMA_LIMITS.TOURNAMENT_TITLE_MAX}
                      value={tTitle}
                      onChange={(e) => setTTitle(e.target.value)}
                      placeholder="عنوان تورنمنت"
                      className={`w-full ${inputCls} px-3 py-2 text-xs font-bold`}
                    />
                    <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-slate-200/75 dark:bg-black/40 border border-slate-300/70 dark:border-white/10">
                      {([4, 8] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setTSize(sz)}
                          className={`py-1.5 rounded-lg text-xs font-bold font-digits cursor-pointer ${
                            tSize === sz
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {sz} نفره
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={tEntryFee}
                      onChange={(e) =>
                        setTEntryFee(toEnglishDigits(e.target.value).replace(/[^\d]/g, ''))
                      }
                      placeholder="ورودی هر نفر (تومان)"
                      className={`w-full ${inputCls} px-3 py-2 text-xs font-digits`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      maxLength={SCHEMA_LIMITS.TOURNAMENT_PRIZE_MAX}
                      value={tPrizeNote}
                      onChange={(e) => setTPrizeNote(e.target.value)}
                      placeholder="توضیح جایزه (مثلاً ۷۰٪ نفر اول، ۳۰٪ نفر دوم)"
                      className={`flex-1 min-w-0 ${inputCls} px-3 py-2 text-xs`}
                    />
                    {(Number(tEntryFee) || 0) > 0 ? (
                      <span className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-800 dark:text-amber-300 text-xs font-digits font-bold shrink-0">
                        جمع جوایز: {formatToman((Number(tEntryFee) || 0) * tSize)} ت
                      </span>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        نام شرکت‌کنندگان (<span className="font-digits">{tSize}</span> نفر)
                      </span>
                      <button
                        type="button"
                        onClick={handleShufflePlayers}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/15 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <Shuffle className="w-3 h-3" />
                        <span>قرعه‌کشی تصادفی</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {Array.from({ length: tSize }, (_, i) => (
                        <input
                          key={i}
                          type="text"
                          list="mrfifa-customers-list"
                          maxLength={SCHEMA_LIMITS.CUSTOMER_NAME_MAX}
                          value={tPlayers[i] || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTPlayers((prev) => {
                              const next = [...prev];
                              next[i] = val;
                              return next;
                            });
                          }}
                          placeholder={`بازیکن ${i + 1}`}
                          className={`w-full ${inputCls} px-2.5 py-1.5 text-xs`}
                        />
                      ))}
                    </div>
                  </div>

                  {tError ? (
                    <div className="text-xs text-rose-600 dark:text-rose-400">{tError}</div>
                  ) : null}

                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    <Trophy className="w-4 h-4" />
                    <span>ساخت جدول تورنمنت</span>
                  </button>
                </form>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl border border-slate-300/75 dark:border-white/15 bg-slate-100/75 dark:bg-white/[0.03] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                        <span>{activeTournament.title}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            activeTournament.status === 'finished'
                              ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                              : 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                          }`}
                        >
                          {activeTournament.status === 'finished'
                            ? 'پایان‌یافته'
                            : 'در حال برگزاری'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-2 text-[11px] font-digits text-slate-600 dark:text-slate-400">
                        <span>{activeTournament.size} نفره</span>
                        <span>· {activeTournament.jalaliDate}</span>
                        {activeTournament.entryFee > 0 ? (
                          <span>
                            · ورودی {formatToman(activeTournament.entryFee)} ت (جمع:{' '}
                            {formatToman(activeTournament.entryFee * activeTournament.size)} ت)
                          </span>
                        ) : null}
                        {activeTournament.prizeNote ? (
                          <span>· {activeTournament.prizeNote}</span>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyTournament(activeTournament)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/15 text-[11px] font-bold text-slate-800 dark:text-white cursor-pointer"
                      >
                        {copiedTournament ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedTournament ? 'کپی شد' : 'کپی نتایج'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteTournament(activeTournament.id)}
                        title="حذف تورنمنت"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {activeTournament.champion ? (
                    <div className="rounded-xl bg-amber-500/20 border border-amber-500/45 px-4 py-2.5 flex items-center justify-center gap-2 text-sm font-black text-amber-900 dark:text-amber-200">
                      <Trophy className="w-5 h-5 text-amber-500" />
                      <span>قهرمان تورنمنت: {activeTournament.champion}</span>
                    </div>
                  ) : null}

                  <div
                    className={`grid gap-3 overflow-x-auto pb-1 ${
                      activeTournament.size === 4
                        ? 'grid-cols-1 sm:grid-cols-2'
                        : 'grid-cols-1 sm:grid-cols-3'
                    }`}
                  >
                    {(activeTournament.size === 4 ? [1, 2] : [1, 2, 3]).map((roundNum) => {
                      const roundMatches = activeTournament.matches.filter(
                        (m) => m.round === roundNum,
                      );
                      const label =
                        activeTournament.size === 4
                          ? roundNum === 1
                            ? 'نیمه‌نهایی'
                            : 'فینال'
                          : roundNum === 1
                            ? 'یک‌چهارم نهایی'
                            : roundNum === 2
                              ? 'نیمه‌نهایی'
                              : 'فینال';
                      return (
                        <div key={roundNum} className="space-y-2 flex flex-col justify-around">
                          <div className="text-[11px] font-bold text-center text-slate-600 dark:text-slate-400">
                            {label}
                          </div>
                          <div className="space-y-2.5 flex-1 flex flex-col justify-around">
                            {roundMatches.map((m) => renderMatchCard(activeTournament, m))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
