import { useEffect, useState } from 'react';
import {
  Building2,
  Home,
  Plus,
  Pencil,
  Trash2,
  Search,
  CheckCircle2,
  AlertCircle,
  X,
  Check,
  MapPin,
} from 'lucide-react';
import type { HotelRiadEntry, AccommodationCategory } from '../../data/hotelsAndRiads';
import { apiFetch, ApiError } from '../../lib/api';

export function HotelsRiadsManager() {
  const [items, setItems] = useState<HotelRiadEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Modal / Form state for Add / Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<AccommodationCategory>('Hotels & Resorts');
  const [formArea, setFormArea] = useState('Marrakech');
  const [formAddress, setFormAddress] = useState('');
  const [formLatitude, setFormLatitude] = useState('');
  const [formLongitude, setFormLongitude] = useState('');
  const [saving, setSaving] = useState(false);

  const loadItems = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ hotels_riads: HotelRiadEntry[] }>('/api/admin/hotels-riads');
      setItems(res.hotels_riads || []);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur chargement des hôtels et riads.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
  }, []);

  const openAddModal = () => {
    setEditingId(null);
    setFormName('');
    setFormCategory('Hotels & Resorts');
    setFormArea('Marrakech');
    setFormAddress('');
    setFormLatitude('');
    setFormLongitude('');
    setModalOpen(true);
  };

  const openEditModal = (item: HotelRiadEntry & { address?: string; latitude?: number | null; longitude?: number | null }) => {
    setEditingId(item.id ?? null);
    setFormName(item.name);
    setFormCategory(item.category);
    setFormArea(item.area || 'Marrakech');
    setFormAddress(item.address || '');
    setFormLatitude(item.latitude !== null && item.latitude !== undefined ? String(item.latitude) : '');
    setFormLongitude(item.longitude !== null && item.longitude !== undefined ? String(item.longitude) : '');
    setModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    setSaving(true);
    setFeedback(null);

    const payload = {
      name: formName.trim(),
      category: formCategory,
      area: formArea.trim(),
      address: formAddress.trim(),
      latitude: formLatitude.trim() ? Number(formLatitude) : null,
      longitude: formLongitude.trim() ? Number(formLongitude) : null,
    };

    try {
      if (editingId !== null) {
        const res = await apiFetch<{ hotels_riads: HotelRiadEntry[] }>(
          `/api/admin/hotels-riads/${editingId}`,
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          }
        );
        setItems(res.hotels_riads || []);
        setFeedback({ type: 'ok', text: 'Hôtel / Riad modifié avec succès.' });
      } else {
        const res = await apiFetch<{ hotels_riads: HotelRiadEntry[] }>(
          '/api/admin/hotels-riads',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        );
        setItems(res.hotels_riads || []);
        setFeedback({ type: 'ok', text: 'Hôtel / Riad ajouté avec succès.' });
      }
      setModalOpen(false);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erreur lors de l’enregistrement.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async (id: number, name: string) => {
    if (!window.confirm(`Voulez-vous vraiment supprimer "${name}" ?`)) return;
    setFeedback(null);
    try {
      const res = await apiFetch<{ hotels_riads: HotelRiadEntry[] }>(
        `/api/admin/hotels-riads/${id}`,
        {
          method: 'DELETE',
        }
      );
      setItems(res.hotels_riads || []);
      setFeedback({ type: 'ok', text: `"${name}" a été supprimé.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erreur lors de la suppression.',
      });
    }
  };

  const filteredItems = items.filter((item) => {
    const matchesCat =
      categoryFilter === 'all' || item.category === categoryFilter;
    const matchesSearch =
      !searchQuery.trim() ||
      item.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
      item.area.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
      (item as any).address?.toLowerCase().includes(searchQuery.trim().toLowerCase());
    return matchesCat && matchesSearch;
  });

  const hotelCount = items.filter((i) => i.category === 'Hotels & Resorts').length;
  const riadCount = items.filter((i) => i.category === 'Riads').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
            Gestion des Hôtels &amp; Riads
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Gérez la base de données des hôtels, resorts et riads, leurs adresses et leurs liens de géolocalisation.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer shadow-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Ajouter un Hôtel / Riad</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-[#046C4E]'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Stats Summary Chips */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-500">Total Hôtels &amp; Resorts</div>
            <div className="text-lg font-extrabold text-[#0A0A0A] mt-0.5">{hotelCount}</div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#046C4E] flex items-center justify-center shrink-0">
            <Home className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-500">Total Riads</div>
            <div className="text-lg font-extrabold text-[#0A0A0A] mt-0.5">{riadCount}</div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-500">Total Enregistrements</div>
            <div className="text-lg font-extrabold text-[#0A0A0A] mt-0.5">{items.length}</div>
          </div>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Rechercher par nom ou adresse..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full min-h-[42px] ps-10 pe-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
          />
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[42px] px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white font-medium text-[#0A0A0A] w-full sm:w-auto"
          >
            <option value="all">Toutes les catégories</option>
            <option value="Hotels & Resorts">Hotels &amp; Resorts</option>
            <option value="Riads">Riads</option>
          </select>
        </div>
      </div>

      {/* Table / List */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-slate-500">Chargement des hôtels et riads...</div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">Aucun hôtel ou riad trouvé.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Établissement</th>
                  <th className="py-3.5 px-4">Catégorie</th>
                  <th className="py-3.5 px-4">Adresse</th>
                  <th className="py-3.5 px-4 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredItems.map((item: any) => {
                  const isHotel = item.category === 'Hotels & Resorts';
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-[#0A0A0A]">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              isHotel ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-[#046C4E]'
                            }`}
                          >
                            {isHotel ? <Building2 className="w-3.5 h-3.5" /> : <Home className="w-3.5 h-3.5" />}
                          </div>
                          <div>
                            <div className="truncate max-w-xs sm:max-w-sm">{item.name}</div>
                            <div className="text-[11px] text-slate-400 font-normal">{item.area}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            isHotel ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-[#046C4E]'
                          }`}
                        >
                          {item.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        <div className="truncate max-w-xs sm:max-w-md">{item.address || `${item.name}, Marrakech, Morocco`}</div>
                      </td>
                      <td className="py-3.5 px-4 text-end">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Modifier"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#0A0A0A] hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteItem(item.id!, item.name)}
                            title="Supprimer"
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-5 animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="font-bold text-base text-[#0A0A0A]">
                {editingId !== null ? "Modifier l'établissement" : 'Ajouter un Hôtel ou Riad'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Nom de l&apos;hôtel ou du riad <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Hôtel Royal Mansour"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Catégorie <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as AccommodationCategory)}
                    className="w-full min-h-[40px] px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white font-medium text-[#0A0A0A]"
                  >
                    <option value="Hotels & Resorts">Hotels &amp; Resorts</option>
                    <option value="Riads">Riads</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Zone / Ville</label>
                  <input
                    type="text"
                    placeholder="Ex: Marrakech"
                    value={formArea}
                    onChange={(e) => setFormArea(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Adresse complète (Google Maps)
                </label>
                <input
                  type="text"
                  placeholder="Ex: Avenue Bab Jdid, Marrakech 40040"
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Latitude (optionnel)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex: 31.6295"
                    value={formLatitude}
                    onChange={(e) => setFormLatitude(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-xs border border-slate-200 rounded-xl tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Longitude (optionnel)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex: -8.0031"
                    value={formLongitude}
                    onChange={(e) => setFormLongitude(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-xs border border-slate-200 rounded-xl tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving || !formName.trim()}
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Check className="w-4 h-4" />
                  {saving ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
