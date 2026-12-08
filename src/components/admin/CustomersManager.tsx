import { useEffect, useState } from 'react';
import { Search, User, FileText, Save, X, ExternalLink } from 'lucide-react';
import type { Customer, Reservation, ReservationStatus } from '../../types/rental';
import { apiFetch, getAdminAuthToken } from '../../lib/api';
import { formatMAD } from '../../lib/rentalLogic';

interface CustomersManagerProps {
  onOpenReservation: (id: number) => void;
  refreshSignal: number;
}

const STATUS_PILL: Record<
  ReservationStatus,
  { label: string; dot: string; bg: string; text: string }
> = {
  pending: { label: 'En attente', dot: 'bg-amber-500', bg: 'bg-amber-50', text: 'text-amber-700' },
  confirmed: { label: 'Confirmée', dot: 'bg-emerald-500', bg: 'bg-emerald-50', text: 'text-[#046C4E]' },
  ongoing: { label: 'Location en cours', dot: 'bg-teal-500', bg: 'bg-teal-50', text: 'text-teal-700' },
  completed: { label: 'Terminée', dot: 'bg-slate-500', bg: 'bg-slate-100', text: 'text-slate-700' },
  cancelled: { label: 'Annulée', dot: 'bg-rose-500', bg: 'bg-rose-50', text: 'text-rose-700' },
};

export function CustomersManager({
  onOpenReservation,
  refreshSignal,
}: CustomersManagerProps) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState<Customer | null>(null);
  const [history, setHistory] = useState<Reservation[]>([]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCustomers = async (search = query) => {
    setLoading(true);
    setError(null);
    try {
      const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
      const data = await apiFetch<{ customers: Customer[] }>(`/api/admin/customers${qs}`);
      setCustomers(data.customers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement des clients.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
  }, [refreshSignal]);

  const openCustomer = async (id: number) => {
    setFeedback(null);
    setError(null);
    try {
      const data = await apiFetch<{ customer: Customer; reservations: Reservation[] }>(
        `/api/admin/customers/${id}`
      );
      setSelected(data.customer);
      setHistory(data.reservations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement de la fiche client.');
    }
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/customers/${selected.id}`, {
        method: 'PUT',
        body: JSON.stringify(selected),
      });
      setFeedback('Fiche client mise à jour.');
      await loadCustomers();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const cleanEmail = (email: string) =>
    email.endsWith('@bnloc.local') ? '—' : email;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
          Clients
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Historique des réservations, valeur totale et coordonnées clients.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {/* Search card matching screenshot */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadCustomers(query);
        }}
        className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4 flex items-center gap-2.5"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher par nom, e-mail, téléphone ou pays..."
            className="w-full min-h-[42px] pl-10 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
          />
        </div>
        <button
          type="submit"
          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-xs font-bold cursor-pointer shrink-0"
        >
          Rechercher
        </button>
      </form>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
            Chargement des clients...
          </div>
        ) : customers.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            Aucun client trouvé.
          </div>
        ) : (
          customers.map((c) => (
            <div
              key={c.id}
              onClick={() => openCustomer(c.id)}
              className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5 cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-[#0A0A0A] text-sm truncate">{c.full_name}</div>
                  <div className="text-xs text-slate-500 truncate">{cleanEmail(c.email)}</div>
                </div>
                <span className="font-bold text-xs text-[#0A0A0A] whitespace-nowrap tabular-nums">
                  {formatMAD(c.total_spent || 0)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs bg-slate-50 rounded-xl px-3 py-2">
                <span className="font-mono text-[#0A0A0A]">{c.phone}</span>
                <span className="text-slate-600">
                  {c.total_bookings || 0} résa · {c.country}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table matching screenshot */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-semibold text-slate-500">
                <th className="py-3.5 px-5">Nom</th>
                <th className="py-3.5 px-4">Contact</th>
                <th className="py-3.5 px-4">Pays</th>
                <th className="py-3.5 px-4 text-right">Réservations</th>
                <th className="py-3.5 px-4 text-right">Valeur totale</th>
                <th className="py-3.5 px-5">Dernière réservation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Chargement des clients...
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 text-sm">
                    Aucun client trouvé.
                  </td>
                </tr>
              ) : (
                customers.map((c) => {
                  const st = c.last_reservation_status
                    ? STATUS_PILL[c.last_reservation_status]
                    : null;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => openCustomer(c.id)}
                      className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-5 font-bold text-[#0A0A0A] text-sm whitespace-nowrap">
                        {c.full_name}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-slate-700 font-medium">{c.phone}</div>
                        <div className="text-[11px] text-slate-400">{cleanEmail(c.email)}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{c.country}</td>
                      <td className="py-3 px-4 text-right font-bold text-[#0A0A0A] tabular-nums">
                        {c.total_bookings || 0}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-[#0A0A0A] tabular-nums whitespace-nowrap">
                        {formatMAD(c.total_spent || 0)}
                      </td>
                      <td className="py-3 px-5 whitespace-nowrap">
                        {c.last_reservation_date ? (
                          <div className="inline-flex items-center gap-2">
                            <span className="text-slate-600 tabular-nums">
                              {c.last_reservation_date}
                            </span>
                            {st && (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${st.bg} ${st.text}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                                {st.label}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Customer Detail Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-[#0A0A0A]/60 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-[#0A0A0A] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <User className="w-5 h-5 text-[#D9B44A]" />
                <div>
                  <h2 className="font-bold text-base">{selected.full_name}</h2>
                  <p className="text-xs text-slate-300">
                    {selected.total_bookings || 0} réservation(s) ·{' '}
                    {formatMAD(selected.total_spent || 0)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {feedback && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[#046C4E] text-xs font-medium">
                  {feedback}
                </div>
              )}

              <form onSubmit={handleSaveCustomer} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Nom complet</label>
                    <input
                      type="text"
                      required
                      value={selected.full_name}
                      onChange={(e) => setSelected({ ...selected, full_name: e.target.value })}
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Email</label>
                    <input
                      type="email"
                      required
                      value={selected.email}
                      onChange={(e) => setSelected({ ...selected, email: e.target.value })}
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Téléphone</label>
                    <input
                      type="text"
                      required
                      value={selected.phone}
                      onChange={(e) => setSelected({ ...selected, phone: e.target.value })}
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Pays</label>
                    <input
                      type="text"
                      value={selected.country}
                      onChange={(e) => setSelected({ ...selected, country: e.target.value })}
                      className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>
                {selected.document_filename && (
                  <a
                    href={`/api/admin/documents/${encodeURIComponent(selected.document_filename)}${
                      getAdminAuthToken()
                        ? `?token=${encodeURIComponent(getAdminAuthToken()!)}`
                        : ''
                    }`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 text-[#0A0A0A] text-xs font-semibold hover:bg-slate-200"
                  >
                    <FileText className="w-4 h-4 text-[#046C4E]" />
                    Consulter le document client
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Sauvegarde...' : 'Enregistrer'}
                  </button>
                </div>
              </form>

              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <h3 className="text-sm font-bold text-[#0A0A0A]">
                  Historique des réservations ({history.length})
                </h3>
                {history.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSelected(null);
                      onOpenReservation(r.id);
                    }}
                    className="w-full text-left p-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center justify-between gap-3 text-xs cursor-pointer"
                  >
                    <div>
                      <div className="font-mono font-bold text-[#0A0A0A]">
                        {r.reference} · {r.vehicle_name}
                      </div>
                      <div className="text-slate-500">
                        {r.pickup_date} → {r.return_date}
                      </div>
                    </div>
                    <span className="font-bold text-[#0A0A0A]">{formatMAD(r.total_price)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
