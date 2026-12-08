import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Wrench,
  Plus,
  X,
  LockOpen,
  Lock,
  Filter,
} from 'lucide-react';
import type {
  MaintenanceSchedule,
  Reservation,
  ReservationStatus,
  Vehicle,
} from '../../types/rental';
import { apiFetch, ApiError } from '../../lib/api';
import {
  addDaysISO,
  calculatePeakConcurrentReservations,
  datesOverlap,
  todayISO,
} from '../../lib/rentalLogic';

interface BookingCalendarProps {
  onOpenReservation: (id: number) => void;
  onDataChanged?: () => void;
  refreshSignal: number;
}

type ViewMode = 'month' | 'day';

const STATUS_COLOR: Record<ReservationStatus, string> = {
  pending: 'bg-amber-500 text-white hover:bg-amber-600',
  confirmed: 'bg-[#046C4E] text-white hover:bg-[#03543D]',
  ongoing: 'bg-teal-600 text-white hover:bg-teal-700',
  completed: 'bg-slate-500 text-white hover:bg-slate-600',
  cancelled: 'bg-rose-200 text-rose-900 line-through hover:bg-rose-300',
};

const BLOCK_REASON_PRESETS = [
  'Maintenance / Entretien',
  'Réservation hors ligne',
  'Préparation véhicule',
  'Contrôle technique',
];

function getDaysRange(anchorIso: string, view: ViewMode): string[] {
  const [y, m] = anchorIso.split('-').map(Number);
  if (view === 'day') {
    return [anchorIso];
  }
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: daysInMonth }, (_, i) => {
    return `${y}-${String(m).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
  });
}

export function BookingCalendar({
  onOpenReservation,
  onDataChanged,
  refreshSignal,
}: BookingCalendarProps) {
  const [view, setView] = useState<ViewMode>('month');
  const [anchorDate, setAnchorDate] = useState(todayISO());
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [maintenance, setMaintenance] = useState<MaintenanceSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [vehicleFilter, setVehicleFilter] = useState<number>(0);
  const [showCancelled, setShowCancelled] = useState(false);

  // Block Dates Modal
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockVehicleId, setBlockVehicleId] = useState<number>(0);
  const [blockTitle, setBlockTitle] = useState('Maintenance / Entretien');
  const [blockStart, setBlockStart] = useState(todayISO());
  const [blockEnd, setBlockEnd] = useState(addDaysISO(todayISO(), 2));
  const [blockNotes, setBlockNotes] = useState('');
  const [blockSaving, setBlockSaving] = useState(false);
  const [blockError, setBlockError] = useState<string | null>(null);

  // Selected Maintenance/Block Detail & Unblock Modal
  const [selectedBlock, setSelectedBlock] = useState<MaintenanceSchedule | null>(null);
  const [unblockingId, setUnblockingId] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadCalendar = () => {
    setLoading(true);
    setLoadError(null);
    apiFetch<{
      vehicles: Vehicle[];
      reservations: Reservation[];
      maintenance: MaintenanceSchedule[];
    }>('/api/admin/calendar')
      .then((res) => {
        setVehicles(res.vehicles);
        setReservations(res.reservations);
        setMaintenance(res.maintenance);
        if (res.vehicles.length > 0 && blockVehicleId === 0) {
          setBlockVehicleId(res.vehicles[0].id);
        }
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : 'Erreur chargement du calendrier.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadCalendar();
  }, [refreshSignal]);

  const days = useMemo(() => getDaysRange(anchorDate, view), [anchorDate, view]);

  const visibleVehicles = useMemo(() => {
    if (vehicleFilter > 0) {
      return vehicles.filter((v) => v.id === vehicleFilter);
    }
    return vehicles;
  }, [vehicles, vehicleFilter]);

  const visibleReservations = useMemo(() => {
    let list = reservations;
    if (!showCancelled) {
      list = list.filter((r) => r.status !== 'cancelled');
    }
    if (vehicleFilter > 0) {
      list = list.filter((r) => r.vehicle_id === vehicleFilter);
    }
    return list;
  }, [reservations, showCancelled, vehicleFilter]);

  const activeBlocks = useMemo(() => {
    return maintenance.filter(
      (m) => m.status !== 'completed' && (vehicleFilter === 0 || m.vehicle_id === vehicleFilter)
    );
  }, [maintenance, vehicleFilter]);

  const overlaps = useMemo(() => {
    const found: Array<{ vehicleName: string; peak: number; capacity: number }> = [];
    const active = reservations.filter((r) =>
      ['pending', 'confirmed', 'ongoing'].includes(r.status)
    );
    for (const v of vehicles) {
      const vRes = active.filter((r) => r.vehicle_id === v.id);
      if (vRes.length === 0) continue;
      const cap = v.total_quantity ?? 1;
      const minDate = vRes.reduce(
        (min, r) => (r.pickup_date < min ? r.pickup_date : min),
        vRes[0].pickup_date
      );
      const maxDate = vRes.reduce(
        (max, r) => (r.return_date > max ? r.return_date : max),
        vRes[0].return_date
      );
      const peak = calculatePeakConcurrentReservations(minDate, addDaysISO(maxDate, 1), vRes);
      if (peak > cap) {
        found.push({
          vehicleName: v.name,
          peak,
          capacity: cap,
        });
      }
    }
    return found;
  }, [reservations, vehicles]);

  const shiftPeriod = (dir: -1 | 1) => {
    if (view === 'day') {
      setAnchorDate((d) => addDaysISO(d, dir));
    } else {
      const [y, m] = anchorDate.split('-').map(Number);
      const next = new Date(Date.UTC(y, m - 1 + dir, 1));
      setAnchorDate(next.toISOString().slice(0, 10));
    }
  };

  const periodHeading = useMemo(() => {
    const [y, m, d] = anchorDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (view === 'month') {
      return dt.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    }
    return dt.toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }, [anchorDate, view]);

  const openQuickBlock = (vehicleId?: number, startIso?: string) => {
    const start = startIso || todayISO();
    setBlockVehicleId(vehicleId || vehicles[0]?.id || 0);
    setBlockStart(start);
    setBlockEnd(addDaysISO(start, 2));
    setBlockTitle('Maintenance / Entretien');
    setBlockNotes('');
    setBlockError(null);
    setBlockOpen(true);
  };

  const handleBlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockVehicleId) return;
    setBlockSaving(true);
    setBlockError(null);
    try {
      await apiFetch(`/api/admin/vehicles/${blockVehicleId}/maintenance`, {
        method: 'POST',
        body: JSON.stringify({
          title: blockTitle.trim() || 'Maintenance',
          start_date: blockStart,
          end_date: blockEnd,
          status: 'scheduled',
          cost: 0,
          notes: blockNotes.trim(),
        }),
      });
      setBlockOpen(false);
      loadCalendar();
      onDataChanged?.();
    } catch (err) {
      setBlockError(err instanceof ApiError ? err.message : 'Erreur lors du blocage des dates.');
    } finally {
      setBlockSaving(false);
    }
  };

  const handleUnblock = async (blockId: number) => {
    setUnblockingId(blockId);
    setLoadError(null);
    try {
      await apiFetch(`/api/admin/maintenance/${blockId}`, {
        method: 'DELETE',
      });
      if (selectedBlock?.id === blockId) {
        setSelectedBlock(null);
      }
      loadCalendar();
      onDataChanged?.();
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Impossible de débloquer cette période.');
    } finally {
      setUnblockingId(null);
    }
  };

  const today = todayISO();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
            Calendrier des réservations
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Planning dynamique, gestion des réservations et blocage / déblocage des véhicules.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openQuickBlock()}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0A0A0A] hover:bg-[#1A1A1A] border border-[#D4AF37]/50 text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Bloquer des dates</span>
        </button>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {loadError}
        </div>
      )}

      {/* Controls Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Segmented Vue mois / Vue jour */}
          <div className="flex items-center bg-slate-100 rounded-xl p-1 text-xs font-semibold">
            {(
              [
                { id: 'month', label: 'Vue mois' },
                { id: 'day', label: 'Vue jour' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setView(opt.id)}
                className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                  view === opt.id
                    ? 'bg-[#0A0A0A] text-[#D4AF37] shadow-xs'
                    : 'text-slate-600 hover:text-[#0A0A0A]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              aria-label="Période précédente"
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 text-sm font-bold text-[#0A0A0A] capitalize min-w-[140px] text-center">
              {periodHeading}
            </span>
            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              aria-label="Période suivante"
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(todayISO())}
              className="ml-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Aujourd&apos;hui
            </button>
          </div>

          {/* Vehicle Filter */}
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              aria-label="Filtrer par véhicule"
              value={vehicleFilter}
              onChange={(e) => setVehicleFilter(Number(e.target.value))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0A0A0A]"
            >
              <option value={0}>Tous les véhicules ({vehicles.length})</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={showCancelled}
              onChange={(e) => setShowCancelled(e.target.checked)}
              className="rounded border-slate-300 text-[#0A0A0A]"
            />
            <span>Afficher annulées</span>
          </label>
        </div>

        {/* Horizontal Legend */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> En attente
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#046C4E]" /> Confirmée
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-teal-600" /> Location en cours
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> Bloqué / Maintenance
          </span>
        </div>
      </div>

      {overlaps.length > 0 && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>Dépassement de capacité détecté :</strong>{' '}
            {overlaps.map((o, i) => (
              <span key={i}>
                {o.vehicleName} ({o.peak}/{o.capacity} unités){i < overlaps.length - 1 ? ', ' : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Mobile Agenda View (< md) */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            Chargement du planning...
          </div>
        ) : (
          (() => {
            const periodStart = days[0];
            const periodEnd = days[days.length - 1];
            const activeBookings = visibleReservations.filter((r) =>
              datesOverlap(r.pickup_date, r.return_date, periodStart, periodEnd)
            );
            const activeMaint = activeBlocks.filter((m) =>
              datesOverlap(m.start_date, m.end_date, periodStart, periodEnd)
            );

            if (activeBookings.length === 0 && activeMaint.length === 0) {
              return (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  Aucune réservation ou période bloquée sur cette période.
                </div>
              );
            }

            return (
              <>
                {activeBookings.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onOpenReservation(b.id)}
                    className="w-full text-left bg-white rounded-2xl border border-slate-200 p-4 space-y-2 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-[#0A0A0A] truncate">
                        {b.vehicle_name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                          STATUS_COLOR[b.status]
                        }`}
                      >
                        {b.reference}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600">
                      {b.customer_name}
                      {b.transmission ? ` · ${b.transmission}` : ''}
                    </div>
                    <div className="font-mono text-xs text-slate-500 tabular-nums">
                      {b.pickup_date} ({b.pickup_time || '10:00'}) → {b.return_date} ({b.return_time || '10:00'})
                    </div>
                  </button>
                ))}
                {activeMaint.map((m) => {
                  const veh = vehicles.find((v) => v.id === m.vehicle_id);
                  return (
                    <div
                      key={m.id}
                      className="bg-orange-50 rounded-2xl border border-orange-200 p-4 flex items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs font-bold text-orange-800">
                          <Wrench className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            Bloqué · {veh?.name || `#${m.vehicle_id}`}
                          </span>
                        </div>
                        <div className="text-xs text-orange-900 truncate">{m.title}</div>
                        <div className="font-mono text-xs text-orange-700 tabular-nums">
                          {m.start_date} → {m.end_date}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={unblockingId === m.id}
                        onClick={() => handleUnblock(m.id)}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-orange-300 text-orange-800 text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <LockOpen className="w-3.5 h-3.5" />
                        <span>Débloquer</span>
                      </button>
                    </div>
                  );
                })}
              </>
            );
          })()
        )}
      </div>

      {/* Desktop Fleet Timeline Grid (>= md) */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Chargement du planning...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[#0A0A0A] text-[#FAFAFA] border-b border-slate-800">
                  <th className="sticky left-0 z-10 bg-[#0A0A0A] py-3 px-4 text-left font-bold text-[#D4AF37] w-44 min-w-[172px] border-r border-slate-800">
                    Voiture
                  </th>
                  {days.map((iso) => {
                    const dayNum = iso.slice(8, 10);
                    const isToday = iso === today;
                    return (
                      <th
                        key={iso}
                        className={`py-2.5 px-0.5 text-center font-mono text-[11px] font-semibold border-r border-slate-800/70 ${
                          view === 'month' ? 'min-w-[30px]' : 'min-w-[140px]'
                        } ${isToday ? 'bg-[#D4AF37] text-[#0A0A0A] font-extrabold' : 'text-neutral-300'}`}
                      >
                        {view === 'month' ? dayNum : iso}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleVehicles.map((v) => {
                  const vRes = visibleReservations.filter((r) => r.vehicle_id === v.id);
                  const vMaint = activeBlocks.filter((m) => m.vehicle_id === v.id);

                  return (
                    <tr key={v.id} className="hover:bg-slate-50/50">
                      <td className="sticky left-0 z-10 bg-white py-2.5 px-4 border-r border-slate-200">
                        <div className="font-bold text-[#0A0A0A] truncate max-w-[156px]">
                          {v.name}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {v.category} · {v.total_quantity ?? 1} u.
                        </div>
                      </td>

                      {days.map((iso) => {
                        const dayBookings = vRes.filter(
                          (r) => r.pickup_date <= iso && r.return_date >= iso
                        );
                        const dayMaint = vMaint.filter(
                          (m) => m.start_date <= iso && m.end_date >= iso
                        );
                        const isEmptyDay = dayBookings.length === 0 && dayMaint.length === 0;

                        return (
                          <td
                            key={iso}
                            className={`p-1 align-top border-r border-slate-100 ${
                              iso === today ? 'bg-emerald-50/40' : ''
                            }`}
                          >
                            <div className="space-y-1 min-h-[24px]">
                              {dayBookings.map((b) => (
                                <button
                                  key={b.id}
                                  type="button"
                                  onClick={() => onOpenReservation(b.id)}
                                  title={`${b.reference} · ${b.customer_name}${b.transmission ? ` · ${b.transmission}` : ''} (${b.pickup_date} ${b.pickup_time || '10:00'} → ${b.return_date} ${b.return_time || '10:00'})`}
                                  className={`w-full text-left px-1.5 py-1 rounded text-[10px] font-semibold truncate cursor-pointer transition-colors ${
                                    STATUS_COLOR[b.status]
                                  }`}
                                >
                                  {view === 'month'
                                    ? b.pickup_date === iso
                                      ? b.reference.slice(-6)
                                      : '•'
                                    : `${b.reference} · ${b.customer_name}${b.transmission ? ` (${b.transmission})` : ''} (${b.pickup_time || '10:00'}–${b.return_time || '10:00'})`}
                                </button>
                              ))}

                              {dayMaint.map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => setSelectedBlock(m)}
                                  title={`Bloqué : ${m.title} (${m.start_date} → ${m.end_date}) — Cliquer pour débloquer`}
                                  className="w-full px-1.5 py-1 rounded bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-semibold flex items-center gap-1 truncate cursor-pointer transition-colors"
                                >
                                  <Wrench className="w-2.5 h-2.5 shrink-0" />
                                  {view !== 'month' && <span className="truncate">{m.title}</span>}
                                </button>
                              ))}

                              {isEmptyDay && iso >= today && (
                                <button
                                  type="button"
                                  aria-label={`Bloquer ${v.name} le ${iso}`}
                                  title={`Cliquer pour bloquer ${v.name} à partir du ${iso}`}
                                  onClick={() => openQuickBlock(v.id, iso)}
                                  className="w-full h-5 rounded opacity-0 hover:opacity-100 hover:bg-slate-200/70 text-slate-500 text-[10px] flex items-center justify-center transition-opacity cursor-pointer"
                                >
                                  +
                                </button>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Active Blocked / Maintenance Periods Panel for Quick Unblocking */}
      {activeBlocks.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-orange-600" />
              <h2 className="text-sm font-extrabold text-[#0A0A0A]">
                Dates bloquées / Maintenance ({activeBlocks.length})
              </h2>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeBlocks.map((m) => {
              const veh = vehicles.find((v) => v.id === m.vehicle_id);
              return (
                <div
                  key={m.id}
                  className="p-3.5 rounded-xl border border-orange-200 bg-orange-50/70 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#0A0A0A] truncate">
                      {m.vehicle_name || veh?.name || `Véhicule #${m.vehicle_id}`}
                    </div>
                    <div className="text-xs text-orange-900 truncate mt-0.5">{m.title}</div>
                    <div className="text-[11px] font-mono text-orange-700 tabular-nums mt-1">
                      {m.start_date} → {m.end_date}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid={`unblock-maintenance-${m.id}`}
                    disabled={unblockingId === m.id}
                    onClick={() => handleUnblock(m.id)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-50 border border-orange-300 hover:border-[#046C4E] text-[#0A0A0A] hover:text-[#046C4E] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                  >
                    <LockOpen className="w-3.5 h-3.5" />
                    <span>{unblockingId === m.id ? '...' : 'Débloquer'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Inspect / Unblock Modal when clicking a block bar */}
      {selectedBlock && (
        <div
          className="fixed inset-0 z-50 bg-[#0A0A0A]/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-sm overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0A0A0A] text-white flex items-center justify-between">
              <div className="font-bold text-sm text-[#D4AF37] flex items-center gap-2">
                <Wrench className="w-4 h-4" />
                <span>Période bloquée</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBlock(null)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm">
              <div>
                <div className="text-xs text-slate-500">Véhicule</div>
                <div className="font-bold text-[#0A0A0A]">
                  {selectedBlock.vehicle_name ||
                    vehicles.find((v) => v.id === selectedBlock.vehicle_id)?.name}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Motif</div>
                <div className="font-semibold text-[#0A0A0A]">{selectedBlock.title}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Dates bloquées</div>
                <div className="font-mono text-xs font-bold text-orange-700 tabular-nums">
                  {selectedBlock.start_date} → {selectedBlock.end_date}
                </div>
              </div>
              {selectedBlock.notes && (
                <div className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  {selectedBlock.notes}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedBlock(null)}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Fermer
                </button>
                <button
                  type="button"
                  disabled={unblockingId === selectedBlock.id}
                  onClick={() => handleUnblock(selectedBlock.id)}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LockOpen className="w-3.5 h-3.5" />
                  <span>{unblockingId === selectedBlock.id ? 'Déblocage...' : 'Débloquer ces dates'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Block Dates Modal */}
      {blockOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0A0A0A]/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0A0A0A] text-white flex items-center justify-between">
              <div className="font-extrabold text-[#D4AF37] text-base">
                Bloquer des dates
              </div>
              <button
                type="button"
                onClick={() => setBlockOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleBlockSubmit} className="p-5 space-y-4">
              {blockError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  {blockError}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Voiture</label>
                <select
                  value={blockVehicleId}
                  onChange={(e) => setBlockVehicleId(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Motif</label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {BLOCK_REASON_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBlockTitle(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                        blockTitle === preset
                          ? 'bg-[#0A0A0A] text-[#D4AF37] border-[#0A0A0A]'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  required
                  value={blockTitle}
                  onChange={(e) => setBlockTitle(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Du</label>
                  <input
                    type="date"
                    required
                    value={blockStart}
                    onChange={(e) => setBlockStart(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Au</label>
                  <input
                    type="date"
                    required
                    min={blockStart}
                    value={blockEnd}
                    onChange={(e) => setBlockEnd(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0A0A0A] mb-1">
                  Notes (optionnel)
                </label>
                <input
                  type="text"
                  value={blockNotes}
                  onChange={(e) => setBlockNotes(e.target.value)}
                  placeholder="Détails maintenance ou blocage..."
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBlockOpen(false)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={blockSaving}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold cursor-pointer"
                >
                  {blockSaving ? 'Blocage...' : 'Bloquer les dates'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
