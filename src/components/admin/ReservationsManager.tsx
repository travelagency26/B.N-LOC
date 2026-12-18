import { useEffect, useState } from 'react';
import { Search, Eye, Check, Play, Flag, SlidersHorizontal } from 'lucide-react';
import type { Reservation, ReservationStatus, Vehicle } from '../../types/rental';
import { apiFetch } from '../../lib/api';
import { formatMAD } from '../../lib/rentalLogic';
import { SafeImage } from '../common/SafeImage';
import { adminControlCls } from './adminFormStyles';

interface ReservationsManagerProps {
  onOpenReservation: (id: number) => void;
  onDataChanged: () => void;
  refreshSignal: number;
}

const STATUS_PILL: Record<
  ReservationStatus,
  { label: string; dot: string; bg: string; text: string }
> = {
  pending: {
    label: 'En attente',
    dot: 'bg-amber-500',
    bg: 'bg-amber-50 border border-amber-200',
    text: 'text-amber-700',
  },
  confirmed: {
    label: 'Confirmée',
    dot: 'bg-emerald-500',
    bg: 'bg-emerald-50 border border-emerald-200',
    text: 'text-emerald-700',
  },
  ongoing: {
    label: 'Location en cours',
    dot: 'bg-teal-500',
    bg: 'bg-teal-50 border border-teal-200',
    text: 'text-teal-700',
  },
  completed: {
    label: 'Terminée',
    dot: 'bg-slate-400',
    bg: 'bg-slate-100 border border-slate-200',
    text: 'text-slate-600',
  },
  cancelled: {
    label: 'Annulée',
    dot: 'bg-rose-500',
    bg: 'bg-rose-50 border border-rose-200',
    text: 'text-rose-700',
  },
};

const PAY_PILL: Record<string, { label: string; cls: string }> = {
  paid: { label: 'Payé', cls: 'bg-emerald-50 border border-emerald-200 text-emerald-700' },
  partial: { label: 'Acompte versé', cls: 'bg-amber-50 border border-amber-200 text-amber-700' },
  unpaid: { label: 'Non payé', cls: 'bg-slate-100 border border-slate-200 text-slate-600' },
  refunded: { label: 'Remboursé', cls: 'bg-rose-50 border border-rose-200 text-rose-700' },
};

export function ReservationsManager({
  onOpenReservation,
  onDataChanged,
  refreshSignal,
}: ReservationsManagerProps) {
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [vehicleFilter, setVehicleFilter] = useState('0');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (vehicleFilter !== '0') qs.set('vehicle_id', vehicleFilter);
      if (dateFrom) qs.set('date_from', dateFrom);
      if (dateTo) qs.set('date_to', dateTo);

      const [rData, vData] = await Promise.all([
        apiFetch<{ reservations: Reservation[] }>(`/api/admin/reservations?${qs.toString()}`),
        apiFetch<{ vehicles: Vehicle[] }>('/api/admin/vehicles'),
      ]);
      setReservations(rData.reservations);
      setVehicles(vData.vehicles);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement des réservations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter, vehicleFilter, dateFrom, dateTo, refreshSignal]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadData();
  };

  const quickStatus = async (id: number, status: ReservationStatus) => {
    setBusyId(id);
    setError(null);
    try {
      await apiFetch(`/api/admin/reservations/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur mise à jour du statut.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
          Gestion des réservations
        </h1>
        <p className="text-sm text-slate-700 mt-0.5">
          Recherchez, confirmez, démarrez ou terminez vos locations en temps réel.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSearchSubmit}
        className="bg-white rounded-2xl border border-slate-200 shadow-xs p-3.5 sm:p-4 space-y-3 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-3 lg:items-center"
      >
        <div className="lg:col-span-4 flex gap-2 lg:block min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher référence, nom, e-mail..."
              className={adminControlCls(false, 'pl-10')}
            />
          </div>
          <button
            type="button"
            onClick={() => setShowMoreFilters((v) => !v)}
            className="lg:hidden min-h-[42px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0A0A0A] transition-colors text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filtres</span>
          </button>
        </div>

        <div className="lg:col-span-2 min-w-0">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={adminControlCls(false)}
          >
            <option value="all">Tous les statuts</option>
            <option value="pending">En attente</option>
            <option value="confirmed">Confirmée</option>
            <option value="ongoing">Location en cours</option>
            <option value="completed">Terminée</option>
            <option value="cancelled">Annulée</option>
          </select>
        </div>

        <div className={`${showMoreFilters ? 'block' : 'hidden'} lg:block lg:col-span-2 min-w-0`}>
          <select
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value)}
            className={adminControlCls(false)}
          >
            <option value="0">Toutes les voitures</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>

        <div
          className={`${showMoreFilters ? 'grid grid-cols-2 gap-2.5' : 'hidden'} lg:contents`}
        >
          <div className="lg:col-span-2 min-w-0">
            <input
              type="date"
              aria-label="Du"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className={adminControlCls(false)}
            />
          </div>
          <div className="lg:col-span-2 min-w-0">
            <input
              type="date"
              aria-label="Au"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className={adminControlCls(false)}
            />
          </div>
        </div>
      </form>

      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
            Chargement des réservations...
          </div>
        ) : reservations.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            Aucune réservation trouvée.
          </div>
        ) : (
          reservations.map((res) => {
            const st = STATUS_PILL[res.status] || STATUS_PILL.pending;
            const pay = PAY_PILL[res.payment_status] || PAY_PILL.unpaid;
            return (
              <div
                key={res.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#046C4E]">
                    {res.reference}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${st.bg} ${st.text}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                    {st.label}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <SafeImage
                    src={res.vehicle_image}
                    alt={res.vehicle_name || 'Véhicule'}
                    className="w-14 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-[#0A0A0A] truncate">
                      {res.vehicle_name}
                      {res.transmission && (
                        <span className="ms-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                          {res.transmission}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {res.customer_name} · {res.customer_phone}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                  <div className="font-mono text-slate-600 tabular-nums">
                    <div>
                      {res.pickup_date} ({res.pickup_time || '10:00'}) → {res.return_date} ({res.return_time || '10:00'})
                    </div>
                    <div className="text-[11px] text-slate-400">{res.days_count} jour(s)</div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <div className="font-bold text-[#046C4E] tabular-nums">
                      {formatMAD(res.total_price)}
                    </div>
                    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${pay.cls}`}>
                      {pay.label}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {res.status === 'pending' && (
                    <button
                      type="button"
                      disabled={busyId === res.id}
                      onClick={() => quickStatus(res.id, 'confirmed')}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      Confirmer
                    </button>
                  )}
                  {res.status === 'confirmed' && (
                    <button
                      type="button"
                      disabled={busyId === res.id}
                      onClick={() => quickStatus(res.id, 'ongoing')}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-4 h-4" />
                      Démarrer
                    </button>
                  )}
                  {res.status === 'ongoing' && (
                    <button
                      type="button"
                      disabled={busyId === res.id}
                      onClick={() => quickStatus(res.id, 'completed')}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#0A0A0A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Flag className="w-4 h-4" />
                      Terminer
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenReservation(res.id)}
                    className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0A0A0A] transition-colors text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    Détails
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="py-3.5 px-5">Référence</th>
                <th className="py-3.5 px-4">Client</th>
                <th className="py-3.5 px-4">Voiture</th>
                <th className="py-3.5 px-4">Départ</th>
                <th className="py-3.5 px-4">Retour</th>
                <th className="py-3.5 px-4 text-right">Total</th>
                <th className="py-3.5 px-4">Statut de réservation</th>
                <th className="py-3.5 px-4">Statut de paiement</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    Chargement des réservations...
                  </td>
                </tr>
              ) : reservations.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500 text-sm">
                    Aucune réservation trouvée.
                  </td>
                </tr>
              ) : (
                reservations.map((res) => {
                  const st = STATUS_PILL[res.status] || STATUS_PILL.pending;
                  const pay = PAY_PILL[res.payment_status] || PAY_PILL.unpaid;
                  return (
                    <tr key={res.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-5 font-mono font-bold text-[#046C4E] whitespace-nowrap">
                        {res.reference}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-[#0A0A0A]">{res.customer_name}</div>
                        <div className="text-[11px] text-slate-500">{res.customer_phone}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <SafeImage
                            src={res.vehicle_image}
                            alt={res.vehicle_name || 'Véhicule'}
                            className="w-11 h-7 rounded-md object-cover border border-slate-200 shrink-0"
                          />
                          <div>
                            <div className="font-medium text-slate-700">{res.vehicle_name}</div>
                            {res.transmission && (
                              <div className="text-[10px] font-semibold text-slate-400">
                                {res.transmission}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 tabular-nums whitespace-nowrap">
                        <div>{res.pickup_date}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {res.pickup_time || '10:00'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 tabular-nums whitespace-nowrap">
                        <div>{res.return_date}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {res.return_time || '10:00'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold text-[#0A0A0A] text-right tabular-nums whitespace-nowrap">
                        {formatMAD(res.total_price)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${st.bg} ${st.text}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                          {st.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${pay.cls}`}
                        >
                          {pay.label}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {res.status === 'pending' && (
                            <button
                              type="button"
                              disabled={busyId === res.id}
                              onClick={() => quickStatus(res.id, 'confirmed')}
                              aria-label={`Confirmer ${res.reference}`}
                              title="Confirmer"
                              className="p-1.5 rounded-lg bg-[#046C4E] text-white hover:bg-[#03543D] cursor-pointer transition-colors"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenReservation(res.id)}
                            aria-label={`Ouvrir ${res.reference}`}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-[#046C4E] hover:text-[#046C4E] cursor-pointer transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
