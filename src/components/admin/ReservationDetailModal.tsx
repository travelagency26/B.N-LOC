import { useEffect, useState } from 'react';
import {
  X,
  Download,
  CheckCircle2,
  Play,
  Flag,
  XCircle,
  CreditCard,
  Save,
  AlertCircle,
  MessageCircle,
} from 'lucide-react';
import type {
  Reservation,
  ReservationStatus,
  TransmissionType,
  Vehicle,
} from '../../types/rental';
import { apiFetch, ApiError } from '../../lib/api';
import { calculateRentalDays, formatMAD } from '../../lib/rentalLogic';
import { downloadReservationReceiptPdf } from '../common/ReservationReceipt';
import { renderBrandGold } from '../common/BrandGoldText';
import {
  ADMIN_LABEL_CLS,
  ADMIN_ERROR_MSG_CLS,
  adminControlCls,
  adminTextareaCls,
} from './adminFormStyles';

interface ReservationDetailModalProps {
  reservationId: number;
  onClose: () => void;
  onUpdated: () => void;
}

const STATUS_LABELS: Record<ReservationStatus, string> = {
  pending: 'En attente',
  confirmed: 'Confirmée',
  ongoing: 'Location en cours',
  completed: 'Terminée',
  cancelled: 'Annulée',
};

export function ReservationDetailModal({
  reservationId,
  onClose,
  onUpdated,
}: ReservationDetailModalProps) {
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [editMode, setEditMode] = useState(false);
  const [vehicleId, setVehicleId] = useState(0);
  const [transmission, setTransmission] = useState<TransmissionType>('Manuelle');
  const [pickupDate, setPickupDate] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [pickupTime, setPickupTime] = useState('10:00');
  const [returnTime, setReturnTime] = useState('10:00');
  const [pickupLoc, setPickupLoc] = useState('');
  const [returnLoc, setReturnLoc] = useState('');
  const [notes, setNotes] = useState('');

  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Carte bancaire');
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadDetail = async () => {
    try {
      setError(null);
      const [rRes, vRes] = await Promise.all([
        apiFetch<{ reservation: Reservation }>(`/api/admin/reservations/${reservationId}`),
        apiFetch<{ vehicles: Vehicle[] }>('/api/admin/vehicles'),
      ]);
      setReservation(rRes.reservation);
      setVehicles(vRes.vehicles);
      setVehicleId(rRes.reservation.vehicle_id ?? vRes.vehicles[0]?.id ?? 0);
      setTransmission(
        (rRes.reservation.transmission as TransmissionType) ||
          vRes.vehicles.find((v) => v.id === rRes.reservation.vehicle_id)?.transmission ||
          'Manuelle'
      );
      setPickupDate(rRes.reservation.pickup_date);
      setReturnDate(rRes.reservation.return_date);
      setPickupTime(rRes.reservation.pickup_time || '10:00');
      setReturnTime(rRes.reservation.return_time || '10:00');
      setPickupLoc(rRes.reservation.pickup_location);
      setReturnLoc(rRes.reservation.return_location);
      setNotes(rRes.reservation.notes || '');
      const remaining = Math.max(
        0,
        rRes.reservation.total_price - (rRes.reservation.amount_paid || 0)
      );
      setPayAmount(remaining > 0 ? String(remaining) : '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [reservationId]);

  const handleStatusChange = async (nextStatus: ReservationStatus) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const data = await apiFetch<{ reservation: Reservation }>(
        `/api/admin/reservations/${reservationId}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      setReservation(data.reservation);
      setFeedback(`Statut mis à jour : ${STATUS_LABELS[nextStatus]}.`);
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Échec de mise à jour du statut.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (calculateRentalDays(pickupDate, returnDate, pickupTime, returnTime) === null) {
      setError('La date et l’heure de retour doivent être postérieures au départ.');
      return;
    }
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const data = await apiFetch<{ reservation: Reservation }>(
        `/api/admin/reservations/${reservationId}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            vehicle_id: vehicleId,
            transmission,
            pickup_date: pickupDate,
            return_date: returnDate,
            pickup_time: pickupTime,
            return_time: returnTime,
            pickup_location: pickupLoc,
            return_location: returnLoc,
            notes,
          }),
        }
      );
      setReservation(data.reservation);
      setEditMode(false);
      setFeedback('Réservation modifiée avec succès.');
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible de modifier la réservation.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError('Veuillez saisir un montant positif en MAD.');
      setError('Veuillez saisir un montant positif en MAD.');
      return;
    }
    setPayError(null);
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const data = await apiFetch<{ reservation: Reservation }>(
        `/api/admin/reservations/${reservationId}/payments`,
        {
          method: 'POST',
          body: JSON.stringify({
            amount: amt,
            method: payMethod,
            reference_note: payNote,
          }),
        }
      );
      setReservation(data.reservation);
      const rem = Math.max(0, data.reservation.total_price - (data.reservation.amount_paid || 0));
      setPayAmount(rem > 0 ? String(rem) : '');
      setPayNote('');
      setFeedback(`Paiement de ${formatMAD(amt, 'fr')} enregistré.`);
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur enregistrement paiement.');
    } finally {
      setBusy(false);
    }
  };

  const whatsappUrl = reservation
    ? `https://wa.me/${(reservation.customer_phone || '').replace(/[^\d]/g, '')}?text=${encodeURIComponent(
        `Bonjour ${reservation.customer_name}, votre réservation BN.LOC ${reservation.reference} (${reservation.vehicle_name}, du ${reservation.pickup_date} à ${reservation.pickup_time || '10:00'} au ${reservation.return_date} à ${reservation.return_time || '10:00'}) est actuellement : ${STATUS_LABELS[reservation.status]}. Total: ${formatMAD(reservation.total_price, 'fr')}.`
      )}`
    : '#';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[12px] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="res-detail-title"
    >
      <div className="bg-white text-[#0A0A0A] border border-slate-200 shadow-2xl rounded-t-2xl sm:rounded-2xl w-full max-w-4xl max-h-[94dvh] sm:max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#0A0A0A] text-white flex items-center justify-between gap-2 sm:gap-4 shrink-0">
          <div className="min-w-0">
            <h2 id="res-detail-title" className="text-base sm:text-lg font-bold font-mono text-[#D9B44A] truncate">
              {reservation ? reservation.reference : 'Chargement...'}
            </h2>
            {reservation && (
              <p className="text-xs text-slate-200 mt-0.5 truncate">
                {reservation.customer_name} · {reservation.vehicle_name}
                {reservation.transmission ? ` (${reservation.transmission})` : ''}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {reservation && (
              <>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="WhatsApp"
                  className="min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#25D366] text-white text-xs font-bold hover:bg-[#1EBE5D] inline-flex items-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  <span className="hidden sm:inline">WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => downloadReservationReceiptPdf({ reservation })}
                  aria-label="Télécharger le reçu PDF"
                  className="min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  <span className="hidden sm:inline">Reçu PDF</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer les détails"
              className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5 sm:space-y-6">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Chargement des détails de la réservation...
            </div>
          ) : !reservation ? (
            <div className="text-sm text-rose-700">{error || 'Réservation introuvable.'}</div>
          ) : (
            <>
              {error && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              {feedback && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                  {feedback}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <div className="text-xs text-slate-500">Statut actuel</div>
                  <div className="text-base font-bold text-[#0A0A0A]">
                    {STATUS_LABELS[reservation.status]}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {reservation.status !== 'confirmed' && reservation.status !== 'ongoing' && reservation.status !== 'completed' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleStatusChange('confirmed')}
                      className="min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-lg bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      Confirmer
                    </button>
                  )}
                  {(reservation.status === 'confirmed' || reservation.status === 'pending') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleStatusChange('ongoing')}
                      className="min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      Démarrer la location
                    </button>
                  )}
                  {reservation.status === 'ongoing' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleStatusChange('completed')}
                      className="min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[#046C4E] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Flag className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      Marquer terminée
                    </button>
                  )}
                  {reservation.status !== 'cancelled' && reservation.status !== 'completed' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleStatusChange('cancelled')}
                      className="min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-lg border border-rose-200 text-rose-700 bg-rose-50 text-xs font-semibold hover:bg-rose-100 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      Annuler
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditMode((v) => !v)}
                    className="min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#0A0A0A] transition-colors text-xs font-semibold cursor-pointer"
                  >
                    {editMode ? 'Fermer édition' : 'Modifier'}
                  </button>
                </div>
              </div>

              {editMode && (
                <form
                  onSubmit={handleSaveEdit}
                  noValidate
                  className="p-4 sm:p-5 rounded-xl border border-slate-200 space-y-4 bg-slate-50"
                >
                  <div className="text-sm font-bold text-[#0A0A0A]">
                    Modifier les informations de la réservation
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="min-w-0">
                      <label className={ADMIN_LABEL_CLS}>
                        Véhicule
                      </label>
                      <select
                        value={vehicleId}
                        onChange={(e) => {
                          const nextId = Number(e.target.value);
                          setVehicleId(nextId);
                          const nextVeh = vehicles.find((v) => v.id === nextId);
                          const enabledOpts = (nextVeh?.transmissions || []).filter((t) => t.enabled);
                          if (enabledOpts.length > 0 && !enabledOpts.some((t) => t.transmission === transmission)) {
                            setTransmission(enabledOpts[0].transmission);
                          } else if (nextVeh && enabledOpts.length === 0) {
                            setTransmission(nextVeh.transmission);
                          }
                        }}
                        className={adminControlCls(false)}
                      >
                        {vehicles.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} ({formatMAD(v.daily_price)}/j)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="min-w-0">
                      <label className={ADMIN_LABEL_CLS}>
                        Transmission
                      </label>
                      <select
                        value={transmission}
                        onChange={(e) => setTransmission(e.target.value as TransmissionType)}
                        className={adminControlCls(false)}
                      >
                        {(() => {
                          const selectedVeh = vehicles.find((v) => v.id === vehicleId);
                          const enabledOpts = (selectedVeh?.transmissions || []).filter(
                            (t) => t.enabled
                          );
                          if (enabledOpts.length > 0) {
                            return enabledOpts.map((t) => (
                              <option key={t.transmission} value={t.transmission}>
                                {t.transmission} ({formatMAD(t.daily_price)}/j)
                              </option>
                            ));
                          }
                          return (
                            <>
                              <option value="Manuelle">Manuelle</option>
                              <option value="Automatique">Automatique</option>
                            </>
                          );
                        })()}
                      </select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                      <div className="min-w-0">
                        <label className={ADMIN_LABEL_CLS}>
                          Date départ <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="date"
                          value={pickupDate}
                          onChange={(e) => setPickupDate(e.target.value)}
                          className={adminControlCls(false)}
                        />
                      </div>
                      <div className="min-w-0">
                        <label className={ADMIN_LABEL_CLS}>
                          Date retour <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="date"
                          value={returnDate}
                          onChange={(e) => setReturnDate(e.target.value)}
                          className={adminControlCls(false)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                      <div className="min-w-0">
                        <label className={ADMIN_LABEL_CLS}>
                          Heure départ (24h)
                        </label>
                        <div className="flex items-center gap-1" dir="ltr">
                          <select
                            aria-label="Heure départ"
                            value={pickupTime.split(':')[0] || '10'}
                            onChange={(e) =>
                              setPickupTime(`${e.target.value}:${pickupTime.split(':')[1] || '00'}`)
                            }
                            className={adminControlCls(false, 'px-2 font-mono')}
                          >
                            {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')).map((h) => (
                              <option key={h} value={h}>{h}</option>
                            ))}
                          </select>
                          <span className="font-mono text-slate-600 font-bold">:</span>
                          <select
                            aria-label="Minute départ"
                            value={pickupTime.split(':')[1] || '00'}
                            onChange={(e) =>
                              setPickupTime(`${pickupTime.split(':')[0] || '10'}:${e.target.value}`)
                            }
                            className={adminControlCls(false, 'px-2 font-mono')}
                          >
                            {Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0')).map((m) => (
                              <option key={m} value={m}>{m}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="min-w-0">
                        <label className={ADMIN_LABEL_CLS}>
                          Heure retour (24h)
                        </label>
                        <div className="flex items-center gap-1" dir="ltr">
                          <select
                            aria-label="Heure retour"
                            value={returnTime.split(':')[0] || '10'}
                            onChange={(e) =>
                              setReturnTime(`${e.target.value}:${returnTime.split(':')[1] || '00'}`)
                            }
                            className={adminControlCls(false, 'px-2 font-mono')}
                          >
                            {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')).map((h) => (
                              <option key={h} value={h}>{h}</option>
                            ))}
                          </select>
                          <span className="font-mono text-slate-600 font-bold">:</span>
                          <select
                            aria-label="Minute retour"
                            value={returnTime.split(':')[1] || '00'}
                            onChange={(e) =>
                              setReturnTime(`${returnTime.split(':')[0] || '10'}:${e.target.value}`)
                            }
                            className={adminControlCls(false, 'px-2 font-mono')}
                          >
                            {Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0')).map((m) => (
                              <option key={m} value={m}>{m}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                    <div className="min-w-0">
                      <label className={ADMIN_LABEL_CLS}>
                        Lieu départ
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: Aéroport Marrakech Menara"
                        title={pickupLoc}
                        value={pickupLoc}
                        onChange={(e) => setPickupLoc(e.target.value)}
                        className={adminControlCls(false)}
                      />
                    </div>
                    <div className="min-w-0">
                      <label className={ADMIN_LABEL_CLS}>
                        Lieu retour
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: Agence BN.LOC Marrakech"
                        title={returnLoc}
                        value={returnLoc}
                        onChange={(e) => setReturnLoc(e.target.value)}
                        className={adminControlCls(false)}
                      />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <label className={ADMIN_LABEL_CLS}>Notes</label>
                    <textarea
                      rows={2}
                      placeholder="Remarques sur la réservation..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className={adminTextareaCls()}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Enregistrer les modifications
                  </button>
                </form>
              )}

              <div
                id="printable-voucher"
                className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-white border border-slate-200 rounded-xl p-5"
              >
                <div className="space-y-3 text-sm">
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Client & Trajet
                  </div>
                  <div>
                    <div className="font-semibold text-[#0A0A0A]">{reservation.customer_name}</div>
                    <div className="text-xs text-slate-600">{reservation.customer_email}</div>
                    <div className="font-mono text-xs text-slate-500">
                      {reservation.customer_phone} · {reservation.customer_country}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-200 space-y-1 text-xs">
                    <div>
                      <span className="text-slate-500">Véhicule :</span>{' '}
                      <strong className="text-[#0A0A0A]">
                        {reservation.vehicle_name}{' '}
                        {reservation.transmission ? `· ${reservation.transmission}` : ''}{' '}
                        {reservation.vehicle_plate ? `(${reservation.vehicle_plate})` : ''}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Prise en charge :</span>{' '}
                      <strong className="font-mono text-slate-800 tabular-nums">
                        {reservation.pickup_date} · {reservation.pickup_time || '10:00'}
                      </strong>{' '}
                      · {renderBrandGold(reservation.pickup_location, 'BN.LOC', 'text-[#B9932C] font-bold')}
                    </div>
                    <div>
                      <span className="text-slate-500">Retour :</span>{' '}
                      <strong className="font-mono text-slate-800 tabular-nums">
                        {reservation.return_date} · {reservation.return_time || '10:00'}
                      </strong>{' '}
                      · {renderBrandGold(reservation.return_location, 'BN.LOC', 'text-[#B9932C] font-bold')}
                    </div>
                    {reservation.notes && (
                      <div className="pt-1 text-slate-700">
                        <span className="text-slate-500">Notes :</span> {reservation.notes}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2.5 text-sm md:border-l md:border-slate-200 md:pl-6">
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Décompte financier (MAD)
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-600">
                      Location ({reservation.days_count} j × {formatMAD(reservation.daily_rate)})
                    </span>
                    <span className="font-mono font-medium text-[#0A0A0A] tabular-nums">
                      {formatMAD(reservation.base_price)}
                    </span>
                  </div>
                  {(reservation.discount_amount || 0) > 0 && (
                    <div className="flex justify-between text-xs text-[#046C4E] font-medium">
                      <span>Remise durée (-{reservation.discount_percent || 0}%)</span>
                      <span className="font-mono tabular-nums">
                        -{formatMAD(reservation.discount_amount || 0)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-baseline text-xs">
                    <span className="text-slate-600">
                      {reservation.insurance_name || 'Assurance Basique (Incluse)'}
                      {(reservation.insurance_price || 0) > 0 && (reservation.insurance_discount_percent || 0) > 0 && (
                        <span className="ms-1 text-[#046C4E] font-semibold">
                          (-{reservation.insurance_discount_percent}%)
                        </span>
                      )}
                    </span>
                    <div className="text-end font-mono">
                      {(reservation.insurance_price || 0) > 0 && (reservation.insurance_discount_amount || 0) > 0 ? (
                        <div>
                          <span className="line-through text-slate-400 me-1.5 text-[11px]">
                            {formatMAD(reservation.insurance_original_price || (reservation.insurance_price + (reservation.insurance_discount_amount || 0)))}
                          </span>
                          <span className="font-medium text-[#0A0A0A] tabular-nums">
                            {formatMAD(reservation.insurance_price)}
                          </span>
                        </div>
                      ) : (
                        <span className={`font-medium tabular-nums ${(reservation.insurance_price || 0) === 0 ? 'text-[#046C4E]' : 'text-[#0A0A0A]'}`}>
                          {(reservation.insurance_price || 0) === 0
                            ? 'Gratuit (Inclus)'
                            : formatMAD(reservation.insurance_price)}
                        </span>
                      )}
                    </div>
                  </div>
                  {reservation.extras.map((ex, i) => (
                    <div key={i} className="flex justify-between text-xs">
                      <span className="text-slate-600">{ex.name}</span>
                      <span className="font-mono font-medium text-[#0A0A0A] tabular-nums">
                        {formatMAD(ex.line_total)}
                      </span>
                    </div>
                  ))}
                  <div className="pt-1 border-t border-slate-200 space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600">Frais de prise en charge</span>
                      <span className="font-mono font-medium text-[#0A0A0A] tabular-nums">
                        {(reservation.pickup_fee || 0) === 0
                          ? 'Gratuit (0 MAD)'
                          : formatMAD(reservation.pickup_fee || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600">Frais de retour</span>
                      <span className="font-mono font-medium text-[#0A0A0A] tabular-nums">
                        {(reservation.return_fee || 0) === 0
                          ? 'Gratuit (0 MAD)'
                          : formatMAD(reservation.return_fee || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs font-semibold text-slate-800">
                      <span>Total frais de livraison</span>
                      <span className="font-mono tabular-nums">
                        {(reservation.delivery_fee || 0) === 0
                          ? 'Gratuit (0 MAD)'
                          : formatMAD(reservation.delivery_fee || 0)}
                      </span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-[#046C4E]">
                    <span>Total</span>
                    <span className="font-mono tabular-nums">
                      {formatMAD(reservation.total_price)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-[#046C4E]">
                    <span>Déjà payé</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatMAD(reservation.amount_paid || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-amber-700 font-semibold">
                    <span>Reste à encaisser</span>
                    <span className="font-mono tabular-nums">
                      {formatMAD(
                        Math.max(0, reservation.total_price - (reservation.amount_paid || 0))
                      )}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-[#0A0A0A] flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-[#046C4E]" />
                    Enregistrer un paiement
                  </h3>
                  <form onSubmit={handleRecordPayment} noValidate className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="min-w-0">
                        <label className={ADMIN_LABEL_CLS}>
                          Montant (MAD) <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="number"
                          min={1}
                          required
                          placeholder="Ex: 1000"
                          value={payAmount}
                          onChange={(e) => {
                            setPayAmount(e.target.value);
                            if (payError) setPayError(null);
                          }}
                          className={adminControlCls(Boolean(payError), 'font-mono tabular-nums')}
                        />
                        {payError && <p className={ADMIN_ERROR_MSG_CLS}>{payError}</p>}
                      </div>
                      <div className="min-w-0">
                        <label className={ADMIN_LABEL_CLS}>Mode</label>
                        <select
                          value={payMethod}
                          onChange={(e) => setPayMethod(e.target.value)}
                          className={adminControlCls(false)}
                        >
                          <option value="Carte bancaire">Carte bancaire</option>
                          <option value="Espèces">Espèces</option>
                          <option value="Virement bancaire">Virement bancaire</option>
                          <option value="Chèque">Chèque</option>
                        </select>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                      placeholder="Référence TPE / reçu (optionnel)"
                      className={adminControlCls(false)}
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors text-xs font-bold cursor-pointer"
                    >
                      Valider l’encaissement
                    </button>
                  </form>

                  {reservation.payments && reservation.payments.length > 0 && (
                    <div className="pt-3 border-t border-slate-200 space-y-1.5">
                      <div className="text-xs font-semibold text-slate-500">Historique</div>
                      {reservation.payments.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between text-xs bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded"
                        >
                          <span className="text-slate-600">
                            {p.method} · {p.paid_at.slice(0, 10)}
                          </span>
                          <span className="font-mono font-semibold text-[#046C4E] tabular-nums">
                            {formatMAD(p.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-[#0A0A0A]">
                    Journal des notifications (Brevo & WhatsApp)
                  </h3>
                  {!reservation.notifications || reservation.notifications.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Aucune notification enregistrée pour cette réservation.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-52 overflow-y-auto">
                      {reservation.notifications.map((n) => (
                        <div
                          key={n.id}
                          className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#0A0A0A] uppercase">
                              {n.channel} · {n.event_type}
                            </span>
                            <span
                              className={`font-semibold ${
                                n.status === 'sent'
                                  ? 'text-emerald-700'
                                  : n.status === 'failed'
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {n.status === 'sent'
                                ? 'Envoyé'
                                : n.status === 'failed'
                                ? 'Échec'
                                : 'Non configuré'}
                            </span>
                          </div>
                          <div className="text-slate-700">{n.recipient}</div>
                          <div className="text-slate-500">{n.details}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
