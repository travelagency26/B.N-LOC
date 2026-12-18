import { useEffect, useState } from 'react';
import {
  Car,
  CheckCircle2,
  KeyRound,
  Wrench,
  ClipboardList,
  Clock,
  CalendarCheck,
  Activity,
  Banknote,
  Eye,
  Check,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import type { DashboardData, ReservationStatus } from '../../types/rental';
import { apiFetch } from '../../lib/api';
import { formatMAD } from '../../lib/rentalLogic';
import { SafeImage } from '../common/SafeImage';
import { renderBrandGold } from '../common/BrandGoldText';

interface DashboardOverviewProps {
  onViewAllReservations: () => void;
  onOpenReservation: (reservationId: number) => void;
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

const DONUT_COLORS: Record<ReservationStatus, string> = {
  pending: '#F59E0B',
  confirmed: '#10B981',
  ongoing: '#14B8A6',
  completed: '#94A3B8',
  cancelled: '#F43F5E',
};

export function DashboardOverview({
  onViewAllReservations,
  onOpenReservation,
  refreshSignal,
}: DashboardOverviewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quickBusyId, setQuickBusyId] = useState<number | null>(null);

  const loadDashboard = async () => {
    try {
      setError(null);
      const res = await apiFetch<DashboardData>('/api/admin/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement tableau de bord.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [refreshSignal]);

  const handleQuickConfirm = async (id: number) => {
    setQuickBusyId(id);
    try {
      await apiFetch(`/api/admin/reservations/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'confirmed' }),
      });
      await loadDashboard();
    } finally {
      setQuickBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-28 bg-[#FAFAFA] border border-slate-200 rounded-2xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-80 bg-[#FAFAFA] border border-slate-200 rounded-2xl animate-pulse" />
          <div className="h-80 bg-[#FAFAFA] border border-slate-200 rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-[#FAFAFA] border border-rose-200 rounded-2xl p-6 text-rose-700 text-sm">
        {error || 'Données indisponibles.'}
      </div>
    );
  }

  const { stats, monthly_reservations, status_breakdown, recent_reservations } = data;
  const coloredBreakdown = status_breakdown.map((s) => ({
    ...s,
    color: DONUT_COLORS[s.status] || s.color,
  }));
  const nonZeroStatuses = coloredBreakdown.filter((s) => s.count > 0);

  const kpiCards: Array<{
    label: string;
    value: number;
    sublabel?: string;
    icon: typeof Car;
    iconCls: string;
  }> = [
    {
      label: 'Véhicules au total',
      value: stats.published_vehicles ?? stats.total_models ?? 8,
      icon: Car,
      iconCls: 'bg-slate-200/70 text-[#0A0A0A]',
    },
    {
      label: 'Réservées',
      value: stats.reserved_vehicles ?? 0,
      icon: CalendarCheck,
      iconCls: 'bg-amber-50 text-amber-700',
    },
    {
      label: 'Louées',
      value: stats.rented_vehicles,
      icon: KeyRound,
      iconCls: 'bg-teal-50 text-teal-700',
    },
    {
      label: 'En maintenance',
      value: stats.maintenance_vehicles,
      icon: Wrench,
      iconCls: 'bg-orange-50 text-orange-700',
    },
    {
      label: 'Réservations au total',
      value: stats.total_reservations,
      icon: ClipboardList,
      iconCls: 'bg-slate-200/70 text-slate-700',
    },
    {
      label: 'En attente',
      value: stats.pending_reservations,
      icon: Clock,
      iconCls: 'bg-amber-50 text-amber-700',
    },
    {
      label: 'Confirmées',
      value: stats.confirmed_reservations,
      icon: CalendarCheck,
      iconCls: 'bg-emerald-50 text-[#046C4E]',
    },
    {
      label: 'Locations en cours',
      value: stats.ongoing_reservations,
      icon: Activity,
      iconCls: 'bg-teal-50 text-teal-700',
    },
    {
      label: 'Terminées',
      value: stats.completed_reservations,
      icon: CheckCircle2,
      iconCls: 'bg-slate-200/70 text-slate-600',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
          Vue d&apos;ensemble
        </h1>
        <p className="text-sm text-slate-800 mt-1">
          {renderBrandGold('Bon retour, BN.LOC Admin — Fleet, bookings and revenue at a glance.', 'BN.LOC', 'text-[#6E510D] font-bold')}
        </p>
      </div>

      <div
        data-testid="dashboard-kpis"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 sm:gap-4"
      >
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-[#FAFAFA] rounded-2xl border border-slate-200 shadow-xs hover:border-slate-300 transition-colors p-4 flex flex-col justify-between gap-3.5"
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${card.iconCls}`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-xs font-medium text-slate-500 leading-tight">
                  {card.label}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-2xl font-extrabold text-[#0A0A0A] tabular-nums">
                  {card.value}
                </div>
                {card.sublabel && (
                  <span className="text-[11px] font-medium text-slate-400">{card.sublabel}</span>
                )}
              </div>
            </div>
          );
        })}

        <div className="col-span-2 sm:col-span-3 lg:col-span-3 bg-[#0A0A0A] rounded-2xl border border-[#D9B44A]/45 shadow-xs p-4 flex flex-col justify-between gap-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[#D9B44A]/15 text-[#D9B44A] flex items-center justify-center shrink-0">
              <Banknote className="w-4 h-4" />
            </div>
            <span className="text-xs font-medium text-slate-300 leading-tight">
              Revenu mensuel
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-emerald-400 tabular-nums whitespace-nowrap">
            {formatMAD(stats.monthly_revenue, 'fr')}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#FAFAFA] rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6">
          <h2 className="text-sm font-bold text-[#0A0A0A] mb-5">
            Réservations – 6 derniers mois
          </h2>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthly_reservations}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(4, 108, 78, 0.06)' }}
                  formatter={(value: any, name: any) =>
                    name === 'bookings'
                      ? [`${value} réservation(s)`, 'Réservations']
                      : [formatMAD(Number(value)), 'Revenu']
                  }
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: '12px',
                    border: '1px solid #E2E8F0',
                    color: '#0A0A0A',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: '#0A0A0A' }}
                  labelStyle={{ color: '#046C4E', fontWeight: 700 }}
                />
                <Bar
                  dataKey="bookings"
                  fill="#046C4E"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={38}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#FAFAFA] rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 flex flex-col justify-between">
          <h2 className="text-sm font-bold text-[#0A0A0A] mb-3">
            Statut des réservations
          </h2>

          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={nonZeroStatuses.length > 0 ? nonZeroStatuses : coloredBreakdown}
                  dataKey="count"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={54}
                  outerRadius={82}
                  paddingAngle={2}
                  stroke="#FAFAFA"
                  isAnimationActive={false}
                >
                  {(nonZeroStatuses.length > 0 ? nonZeroStatuses : coloredBreakdown).map(
                    (entry) => (
                      <Cell key={entry.status} fill={entry.color} />
                    )
                  )}
                </Pie>
                <Tooltip
                  formatter={(value: any) => [`${value} réservation(s)`, 'Total']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: '12px',
                    border: '1px solid #E2E8F0',
                    color: '#0A0A0A',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: '#0A0A0A' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-3">
            {coloredBreakdown.map((item) => {
              const pill = STATUS_PILL[item.status] || STATUS_PILL.pending;
              return (
                <div
                  key={item.status}
                  className="inline-flex items-center gap-1.5 text-xs"
                >
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-semibold ${pill.bg} ${pill.text}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${pill.dot}`} />
                    {item.label}
                  </span>
                  <span className="font-bold text-[#0A0A0A] tabular-nums mr-1">
                    {item.count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="bg-[#FAFAFA] rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#0A0A0A]">
            Réservations récentes
          </h2>
          <button
            type="button"
            onClick={onViewAllReservations}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-[#0A0A0A] text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
          >
            Voir toutes les réservations
          </button>
        </div>

        <div className="md:hidden divide-y divide-slate-200/70">
          {recent_reservations.length === 0 ? (
            <div className="py-10 px-4 text-center text-slate-500 text-sm">
              Aucune réservation enregistrée pour le moment.
            </div>
          ) : (
            recent_reservations.map((res) => {
              const st = STATUS_PILL[res.status] || STATUS_PILL.pending;
              return (
                <div key={res.id} className="p-4 space-y-3">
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
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {res.customer_name} · {res.customer_phone}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs bg-white border border-slate-200 rounded-xl px-3 py-2">
                    <span className="font-mono text-slate-600 tabular-nums">
                      {res.pickup_date} ({res.pickup_time || '10:00'}) → {res.return_date} ({res.return_time || '10:00'})
                    </span>
                    <span className="font-bold text-[#046C4E] tabular-nums">
                      {formatMAD(res.total_price, 'fr')}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {res.status === 'pending' && (
                      <button
                        type="button"
                        disabled={quickBusyId === res.id}
                        onClick={() => handleQuickConfirm(res.id)}
                        className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Check className="w-4 h-4" />
                        Confirmer
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenReservation(res.id)}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-[#0A0A0A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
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

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100/80 border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="py-3 px-5">Référence</th>
                <th className="py-3 px-4">Client</th>
                <th className="py-3 px-4">Voiture</th>
                <th className="py-3 px-4">Départ – Retour</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-5">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 text-xs">
              {recent_reservations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 text-sm">
                    Aucune réservation enregistrée pour le moment.
                  </td>
                </tr>
              ) : (
                recent_reservations.map((res) => {
                  const st = STATUS_PILL[res.status] || STATUS_PILL.pending;
                  return (
                    <tr
                      key={res.id}
                      onClick={() => onOpenReservation(res.id)}
                      className="hover:bg-white transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-5 font-mono font-bold text-[#046C4E] whitespace-nowrap">
                        {res.reference}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-[#0A0A0A] text-xs leading-tight">
                          {res.customer_name}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {res.customer_phone}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <SafeImage
                            src={res.vehicle_image}
                            alt={res.vehicle_name || 'Véhicule'}
                            className="w-11 h-7 rounded-md object-cover border border-slate-200 shrink-0"
                          />
                          <span className="font-medium text-slate-700 max-w-[200px] truncate">
                            {res.vehicle_name}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 tabular-nums whitespace-nowrap">
                        <div>{res.pickup_date} – {res.return_date}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {res.pickup_time || '10:00'} → {res.return_time || '10:00'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold text-[#0A0A0A] text-right tabular-nums whitespace-nowrap">
                        {formatMAD(res.total_price, 'fr')}
                      </td>
                      <td className="py-3 px-5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${st.bg} ${st.text}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                          {st.label}
                        </span>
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
