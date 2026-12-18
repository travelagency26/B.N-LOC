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
} from 'lucide-react';
import type { HotelRiadEntry, AccommodationCategory } from '../../data/hotelsAndRiads';
import { apiFetch, ApiError } from '../../lib/api';
import {
  ADMIN_LABEL_CLS,
  ADMIN_ERROR_MSG_CLS,
  adminControlCls,
} from './adminFormStyles';

export function HotelsRiadsManager() {
  const [items, setItems] = useState<HotelRiadEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<AccommodationCategory>('Hotels & Resorts');
  const [formArea, setFormArea] = useState('Marrakech');
  const [formAddress, setFormAddress] = useState('');
  const [formLatitude, setFormLatitude] = useState('');
  const [formLongitude, setFormLongitude] = useState('');
  const [formErrors, setFormErrors] = useState<{ name?: string }>({});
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
    setFormErrors({});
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
    setFormErrors({});
    setModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      setFormErrors({ name: "Le nom de l'établissement est requis." });
      return;
    }
    setFormErrors({});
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
          <p className="text-sm text-slate-700 mt-0.5">
            Gérez la base de données des hôtels, resorts et riads, leurs adresses et leurs liens de géolocalisation.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors text-xs font-bold inline-flex items-center gap-2 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Ajouter un Hôtel / Riad</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-rose-50 border-rose-200 text-rose-700'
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

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#B9932C] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-700">Total Hôtels &amp; Resorts</div>
            <div className="text-lg font-extrabold text-[#0A0A0A] mt-0.5 tabular-nums">{hotelCount}</div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#046C4E] flex items-center justify-center shrink-0">
            <Home className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-700">Total Riads</div>
            <div className="text-lg font-extrabold text-[#0A0A0A] mt-0.5 tabular-nums">{riadCount}</div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-700">Total Enregistrements</div>
            <div className="text-lg font-extrabold text-[#0A0A0A] mt-0.5 tabular-nums">{items.length}</div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full min-w-0">
          <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
          <input
            type="text"
            placeholder="Rechercher par nom ou adresse..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={adminControlCls(false, 'ps-10 pe-3')}
          />
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[42px] px-3 py-2 text-sm border border-slate-300 hover:border-slate-400 rounded-xl bg-white font-medium text-[#0A0A0A] w-full sm:w-auto transition-colors focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
          >
            <option value="all">Toutes les catégories</option>
            <option value="Hotels & Resorts">Hotels &amp; Resorts</option>
            <option value="Riads">Riads</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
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
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredItems.map((item: any) => {
                  const isHotel = item.category === 'Hotels & Resorts';
                  return (
                    <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-[#0A0A0A]">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              isHotel ? 'bg-amber-50 text-[#B9932C]' : 'bg-emerald-50 text-[#046C4E]'
                            }`}
                          >
                            {isHotel ? <Building2 className="w-3.5 h-3.5" /> : <Home className="w-3.5 h-3.5" />}
                          </div>
                          <div>
                            <div className="truncate max-w-xs sm:max-w-sm">{item.name}</div>
                            <div className="text-[11px] text-slate-500 font-normal">{item.area}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                            isHotel
                              ? 'bg-amber-50 text-[#B9932C] border-amber-200'
                              : 'bg-emerald-50 text-[#046C4E] border-emerald-200'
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
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#046C4E] hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteItem(item.id!, item.name)}
                            title="Supprimer"
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[12px] p-4">
          <div className="bg-white text-[#0A0A0A] border border-slate-200 shadow-2xl rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-5 max-h-[90vh] overflow-y-auto overflow-x-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="font-bold text-base text-[#0A0A0A]">
                {editingId !== null ? "Modifier l'établissement" : 'Ajouter un Hôtel ou Riad'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fermer"
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#0A0A0A] hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} noValidate className="space-y-4">
              <div className="min-w-0">
                <label className={ADMIN_LABEL_CLS}>
                  Nom de l&apos;hôtel ou du riad <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Hôtel Royal Mansour"
                  value={formName}
                  onChange={(e) => {
                    setFormName(e.target.value);
                    if (formErrors.name) setFormErrors({});
                  }}
                  className={adminControlCls(Boolean(formErrors.name))}
                />
                {formErrors.name && <p className={ADMIN_ERROR_MSG_CLS}>{formErrors.name}</p>}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="min-w-0">
                  <label className={ADMIN_LABEL_CLS}>
                    Catégorie <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as AccommodationCategory)}
                    className={adminControlCls(false)}
                  >
                    <option value="Hotels & Resorts">Hotels &amp; Resorts</option>
                    <option value="Riads">Riads</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label className={ADMIN_LABEL_CLS}>Zone / Ville</label>
                  <input
                    type="text"
                    placeholder="Ex: Marrakech"
                    value={formArea}
                    onChange={(e) => setFormArea(e.target.value)}
                    className={adminControlCls(false)}
                  />
                </div>
              </div>

              <div className="min-w-0">
                <label className={ADMIN_LABEL_CLS}>
                  Adresse complète (Google Maps)
                </label>
                <input
                  type="text"
                  placeholder="Ex: Avenue Bab Jdid, Marrakech 40040"
                  title={formAddress}
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  className={adminControlCls(false)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="min-w-0">
                  <label className={ADMIN_LABEL_CLS}>Latitude (optionnel)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex: 31.6295"
                    value={formLatitude}
                    onChange={(e) => setFormLatitude(e.target.value)}
                    className={adminControlCls(false, 'tabular-nums')}
                  />
                </div>
                <div className="min-w-0">
                  <label className={ADMIN_LABEL_CLS}>Longitude (optionnel)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex: -8.0031"
                    value={formLongitude}
                    onChange={(e) => setFormLongitude(e.target.value)}
                    className={adminControlCls(false, 'tabular-nums')}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0A0A0A] transition-colors text-xs font-bold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors disabled:opacity-60 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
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
