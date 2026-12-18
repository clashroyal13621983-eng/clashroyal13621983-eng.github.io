import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Coffee,
  Cookie,
  CupSoda,
  ExternalLink,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import {
  BUFFET_CATEGORIES,
  type BuffetCategoryId,
  type BuffetMenuItem,
  type ShopSettings,
  type StationState,
} from '../types/gamenet';
import { formatToman } from '../utils/jalali';
import { getContrastTextColor, hexToRgba } from '../utils/theme';

interface StationBuffetModalProps {
  station: StationState | null;
  catalog: (BuffetMenuItem & { price: number })[];
  settings: ShopSettings;
  onClose: () => void;
  onAttachItemsToStation: (
    stationNumber: 1 | 2 | 3 | 4,
    selectedItems: { item: BuffetMenuItem; price: number; quantity: number }[],
    alsoSendCoffeeToQueue: boolean,
  ) => Promise<void>;
  onOpenFullBuffetPage: (stationNumber: 1 | 2 | 3 | 4) => void;
}

export const StationBuffetModal: React.FC<StationBuffetModalProps> = ({
  station,
  catalog,
  settings,
  onClose,
  onAttachItemsToStation,
  onOpenFullBuffetPage,
}) => {
  const [activeCat, setActiveCat] = useState<BuffetCategoryId | 'all'>('all');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [sendCoffeeToQueue, setSendCoffeeToQueue] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setQuantities({});
    setActiveCat('all');
  }, [station?.stationNumber]);

  const selectedEntries = useMemo(() => {
    return catalog
      .map((item) => ({
        item,
        price: item.price,
        quantity: quantities[item.id] || 0,
      }))
      .filter((entry) => entry.quantity > 0);
  }, [catalog, quantities]);

  const totalAmount = useMemo(
    () =>
      selectedEntries.reduce(
        (sum, entry) => sum + entry.price * entry.quantity,
        0,
      ),
    [selectedEntries],
  );

  const coffeeCount = useMemo(
    () =>
      selectedEntries
        .filter((e) => e.item.isCoffee)
        .reduce((sum, e) => sum + e.quantity, 0),
    [selectedEntries],
  );

  if (!station) return null;

  const isDark = settings.colorMode !== 'light';
  const accent = settings.themeColor || '#10b981';
  const accentFg = getContrastTextColor(accent);

  const filteredCatalog =
    activeCat === 'all'
      ? catalog
      : catalog.filter((item) => item.category === activeCat);

  const updateQty = (id: string, delta: number) => {
    setQuantities((prev) => {
      const next = Math.max(0, Math.min(99, (prev[id] || 0) + delta));
      if (next === 0) {
        const clone = { ...prev };
        delete clone[id];
        return clone;
      }
      return { ...prev, [id]: next };
    });
  };

  const handleConfirm = async () => {
    if (saving || selectedEntries.length === 0) return;
    setSaving(true);
    try {
      await onAttachItemsToStation(
        station.stationNumber,
        selectedEntries,
        sendCoffeeToQueue && coffeeCount > 0,
      );
      setQuantities({});
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const getCatIcon = (cat: BuffetCategoryId) => {
    if (cat === 'coffee') return <Coffee className="w-3.5 h-3.5" />;
    if (cat === 'pastry') return <Cookie className="w-3.5 h-3.5" />;
    return <CupSoda className="w-3.5 h-3.5" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`افزودن بوفه به دستگاه ${station.stationNumber}`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: isDark
            ? 'rgba(13, 19, 31, 0.95)'
            : 'rgba(255, 255, 255, 0.96)',
        }}
        className="w-full max-w-lg max-h-[90dvh] flex flex-col border border-white/35 dark:border-white/20 rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200/80 dark:border-white/10">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: hexToRgba(accent, 0.18), color: accent }}
            >
              <Coffee className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                افزودن بوفه و کافه — دستگاه{' '}
                <span className="font-digits">{station.stationNumber}</span>
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                مستقیماً روی فاکتور همین دستگاه ثبت می‌شود
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullBuffetPage(station.stationNumber);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-200/75 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" />
              <span className="hidden sm:inline">بوفه کامل</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="px-4 py-2.5 border-b border-slate-200/70 dark:border-white/10 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveCat('all')}
            style={
              activeCat === 'all'
                ? { backgroundColor: accent, color: accentFg }
                : undefined
            }
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeCat === 'all'
                ? 'shadow-sm'
                : 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
            }`}
          >
            همه
          </button>
          {BUFFET_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCat(cat.id)}
              style={
                activeCat === cat.id
                  ? { backgroundColor: accent, color: accentFg }
                  : undefined
              }
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeCat === cat.id
                  ? 'shadow-sm'
                  : 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
              }`}
            >
              {getCatIcon(cat.id)}
              <span>{cat.label}</span>
            </button>
          ))}
        </div>

        {/* Items List */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {filteredCatalog.map((item) => {
            const qty = quantities[item.id] || 0;
            return (
              <div
                key={item.id}
                style={
                  qty > 0
                    ? {
                        borderColor: hexToRgba(accent, 0.7),
                        backgroundColor: hexToRgba(accent, isDark ? 0.14 : 0.1),
                      }
                    : undefined
                }
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-300/75 dark:border-white/15 bg-slate-100/70 dark:bg-black/35 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate flex items-center gap-1">
                    <span>{item.name}</span>
                    {item.isCoffee ? (
                      <Coffee className="w-3 h-3 text-amber-500 shrink-0" />
                    ) : null}
                  </div>
                  <div className="font-digits text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {formatToman(item.price)} ت
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={qty === 0}
                    onClick={() => updateQty(item.id, -1)}
                    className="w-7 h-7 rounded-lg bg-white/80 dark:bg-white/10 hover:bg-rose-500/20 border border-slate-300/80 dark:border-white/15 flex items-center justify-center text-slate-800 dark:text-white disabled:opacity-35 cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="font-digits font-black text-xs w-6 text-center text-slate-900 dark:text-white">
                    {qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateQty(item.id, 1)}
                    style={
                      qty > 0
                        ? { backgroundColor: accent, color: accentFg }
                        : undefined
                    }
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer ${
                      qty > 0
                        ? 'border-transparent shadow-sm'
                        : 'bg-white/80 dark:bg-white/10 hover:bg-emerald-500/20 border-slate-300/80 dark:border-white/15 text-slate-800 dark:text-white'
                    }`}
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Confirm */}
        <div className="p-3.5 sm:p-4 border-t border-slate-200/80 dark:border-white/10 space-y-2.5 bg-slate-50/80 dark:bg-black/30">
          {coffeeCount > 0 ? (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={sendCoffeeToQueue}
                onChange={(e) => setSendCoffeeToQueue(e.target.checked)}
                className="rounded accent-amber-500"
              />
              <span>
                ارسال همزمان <span className="font-digits font-bold">{coffeeCount}</span> قهوه به صف بار قهوه
              </span>
            </label>
          ) : null}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving || selectedEntries.length === 0}
              onClick={handleConfirm}
              style={
                selectedEntries.length > 0
                  ? { backgroundColor: accent, color: accentFg }
                  : undefined
              }
              className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold shadow-sm transition-all active:scale-95 cursor-pointer ${
                selectedEntries.length > 0
                  ? 'hover:brightness-110'
                  : 'bg-slate-200 dark:bg-white/10 text-slate-400 cursor-not-allowed'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                {selectedEntries.length > 0
                  ? `افزودن به فاکتور دستگاه ${station.stationNumber} (${formatToman(totalAmount)} ت)`
                  : 'آیتم‌های مورد نظر را انتخاب کنید'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              بستن
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
