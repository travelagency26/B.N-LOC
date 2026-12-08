import { db, getWebsiteSettings, findHotelRiadByName } from './db';
import { formatMAD } from '../src/lib/rentalLogic';

export type NotificationEventType =
  | 'reservation_created_customer'
  | 'reservation_created_admin'
  | 'reservation_confirmed'
  | 'reservation_cancelled'
  | 'reservation_modified';

export interface NotificationResult {
  channel: 'email' | 'whatsapp';
  recipient: string;
  event_type: NotificationEventType;
  status: 'sent' | 'not_configured' | 'failed';
  details: string;
}

interface ReservationEmailContext {
  reservationId: number;
  reference: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  vehicleName: string;
  transmission?: string;
  pickupDate: string;
  returnDate: string;
  pickupLocation: string;
  returnLocation: string;
  totalPrice: number;
  statusLabel: string;
}

function logNotification(
  reservationId: number,
  result: NotificationResult
): void {
  db.prepare(
    `INSERT INTO notification_logs (reservation_id, channel, recipient, event_type, status, details)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    reservationId,
    result.channel,
    result.recipient,
    result.event_type,
    result.status,
    result.details
  );
}

async function sendBrevoEmail(params: {
  toEmail: string;
  toName: string;
  subject: string;
  htmlContent: string;
  eventType: NotificationEventType;
  reservationId: number;
}): Promise<NotificationResult> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const settings = getWebsiteSettings();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim() || settings.email;
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || settings.agency_name;

  if (!apiKey) {
    const res: NotificationResult = {
      channel: 'email',
      recipient: params.toEmail,
      event_type: params.eventType,
      status: 'not_configured',
      details:
        'BREVO_API_KEY non configurée dans les variables d’environnement. Aucun email envoyé.',
    };
    logNotification(params.reservationId, res);
    return res;
  }

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: params.toEmail, name: params.toName }],
        subject: params.subject,
        htmlContent: params.htmlContent,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      const res: NotificationResult = {
        channel: 'email',
        recipient: params.toEmail,
        event_type: params.eventType,
        status: 'failed',
        details: `Erreur Brevo (${response.status}): ${errText.slice(0, 220)}`,
      };
      logNotification(params.reservationId, res);
      return res;
    }

    const res: NotificationResult = {
      channel: 'email',
      recipient: params.toEmail,
      event_type: params.eventType,
      status: 'sent',
      details: 'Email envoyé via Brevo SMTP API.',
    };
    logNotification(params.reservationId, res);
    return res;
  } catch (err) {
    const res: NotificationResult = {
      channel: 'email',
      recipient: params.toEmail,
      event_type: params.eventType,
      status: 'failed',
      details: `Échec réseau Brevo: ${err instanceof Error ? err.message : 'Erreur inconnue'}`,
    };
    logNotification(params.reservationId, res);
    return res;
  }
}

async function sendWhatsAppMessage(params: {
  phone: string;
  message: string;
  eventType: NotificationEventType;
  reservationId: number;
}): Promise<NotificationResult> {
  const apiUrl = process.env.WHATSAPP_API_URL?.trim();
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();

  if (!apiUrl || !accessToken) {
    const res: NotificationResult = {
      channel: 'whatsapp',
      recipient: params.phone,
      event_type: params.eventType,
      status: 'not_configured',
      details:
        'API WhatsApp Business non configurée. Lien WhatsApp manuel disponible pour le client et l’administrateur.',
    };
    logNotification(params.reservationId, res);
    return res;
  }

  try {
    const cleanPhone = params.phone.replace(/[^\d]/g, '');
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: cleanPhone,
        type: 'text',
        text: { body: params.message },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      const res: NotificationResult = {
        channel: 'whatsapp',
        recipient: params.phone,
        event_type: params.eventType,
        status: 'failed',
        details: `Erreur WhatsApp API (${response.status}): ${errText.slice(0, 200)}`,
      };
      logNotification(params.reservationId, res);
      return res;
    }

    const res: NotificationResult = {
      channel: 'whatsapp',
      recipient: params.phone,
      event_type: params.eventType,
      status: 'sent',
      details: 'Message WhatsApp envoyé via WhatsApp Cloud API.',
    };
    logNotification(params.reservationId, res);
    return res;
  } catch (err) {
    const res: NotificationResult = {
      channel: 'whatsapp',
      recipient: params.phone,
      event_type: params.eventType,
      status: 'failed',
      details: `Échec réseau WhatsApp: ${err instanceof Error ? err.message : 'Erreur inconnue'}`,
    };
    logNotification(params.reservationId, res);
    return res;
  }
}

function buildBookingEmailHtml(ctx: ReservationEmailContext, heading: string): string {
  const settings = getWebsiteSettings();
  const vehicleDisplay = ctx.transmission
    ? `${ctx.vehicleName} (${ctx.transmission})`
    : ctx.vehicleName;
  const matchedHotel = findHotelRiadByName(ctx.pickupLocation) || findHotelRiadByName(ctx.returnLocation);
  const hotelHtml = matchedHotel
    ? `<tr><td style="padding: 8px 0; color: #64748B;">Hôtel / Riad</td><td style="padding: 8px 0;"><strong>${matchedHotel.name}</strong><br/>${matchedHotel.address || `${matchedHotel.name}, Marrakech, Morocco`}<br/><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(matchedHotel.address || matchedHotel.name + ' Marrakech Morocco')}" target="_blank" style="color: #C8A24A; font-weight: bold; text-decoration: underline;">Ouvrir sur Google Maps</a></td></tr>`
    : '';

  return `
    <div style="font-family: Arial, sans-serif; color: #0B192C; max-width: 600px; margin: 0 auto; border: 1px solid #E2E8F0; border-radius: 10px; overflow: hidden;">
      <div style="background: #0B192C; color: #FAFAFA; padding: 24px;">
        <h2 style="margin: 0; color: #C8A24A;">${settings.agency_name}</h2>
        <p style="margin: 6px 0 0; font-size: 14px; color: #CBD5E1;">${heading}</p>
      </div>
      <div style="padding: 24px;">
        <p>Bonjour <strong>${ctx.customerName}</strong>,</p>
        <p>Voici le récapitulatif de votre réservation :</p>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
          <tr><td style="padding: 8px 0; color: #64748B;">Référence</td><td style="padding: 8px 0; font-weight: bold;">${ctx.reference}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B;">Véhicule</td><td style="padding: 8px 0; font-weight: bold;">${vehicleDisplay}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B;">Prise en charge</td><td style="padding: 8px 0;">${ctx.pickupDate} — ${ctx.pickupLocation}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B;">Retour</td><td style="padding: 8px 0;">${ctx.returnDate} — ${ctx.returnLocation}</td></tr>
          ${hotelHtml}
          <tr><td style="padding: 8px 0; color: #64748B;">Statut</td><td style="padding: 8px 0; font-weight: bold;">${ctx.statusLabel}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B;">Prix Total</td><td style="padding: 8px 0; font-weight: bold; color: #0B192C;">${formatMAD(ctx.totalPrice, 'fr')}</td></tr>
        </table>
        <p style="font-size: 13px; color: #475569;">Contact agence : ${settings.phone} | ${settings.email}</p>
      </div>
    </div>
  `;
}

export async function dispatchNewReservationNotifications(
  ctx: ReservationEmailContext
): Promise<NotificationResult[]> {
  const settings = getWebsiteSettings();
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL?.trim() || settings.email;
  const results: NotificationResult[] = [];

  const vehicleDisplay = ctx.transmission
    ? `${ctx.vehicleName} (${ctx.transmission})`
    : ctx.vehicleName;

  const matchedHotel = findHotelRiadByName(ctx.pickupLocation) || findHotelRiadByName(ctx.returnLocation);
  const hotelWa = matchedHotel
    ? ` - Hôtel/Riad: ${matchedHotel.name} (${matchedHotel.address || `${matchedHotel.name}, Marrakech, Morocco`}) - Map: https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(matchedHotel.address || matchedHotel.name + ' Marrakech Morocco')}`
    : '';

  results.push(
    await sendBrevoEmail({
      toEmail: ctx.customerEmail,
      toName: ctx.customerName,
      subject: `Accusé de réservation ${ctx.reference} – ${settings.agency_name}`,
      htmlContent: buildBookingEmailHtml(ctx, 'Accusé de réception de réservation'),
      eventType: 'reservation_created_customer',
      reservationId: ctx.reservationId,
    })
  );

  results.push(
    await sendBrevoEmail({
      toEmail: adminEmail,
      toName: `Admin ${settings.agency_name}`,
      subject: `Nouvelle réservation ${ctx.reference} (${vehicleDisplay})`,
      htmlContent: buildBookingEmailHtml(ctx, 'Nouvelle demande de réservation reçue'),
      eventType: 'reservation_created_admin',
      reservationId: ctx.reservationId,
    })
  );

  results.push(
    await sendWhatsAppMessage({
      phone: ctx.customerPhone,
      message: `${settings.agency_name} - Réservation ${ctx.reference} enregistrée pour ${vehicleDisplay} (${ctx.pickupDate} au ${ctx.returnDate})${hotelWa}. Total: ${formatMAD(ctx.totalPrice, 'fr')}.`,
      eventType: 'reservation_created_customer',
      reservationId: ctx.reservationId,
    })
  );

  return results;
}

export async function dispatchReservationStatusNotification(
  ctx: ReservationEmailContext,
  eventType: 'reservation_confirmed' | 'reservation_cancelled' | 'reservation_modified'
): Promise<NotificationResult[]> {
  const settings = getWebsiteSettings();
  const vehicleDisplay = ctx.transmission
    ? `${ctx.vehicleName} (${ctx.transmission})`
    : ctx.vehicleName;
  const titles: Record<typeof eventType, string> = {
    reservation_confirmed: 'Votre réservation est confirmée',
    reservation_cancelled: 'Annulation de votre réservation',
    reservation_modified: 'Mise à jour de votre réservation',
  };

  const matchedHotel = findHotelRiadByName(ctx.pickupLocation) || findHotelRiadByName(ctx.returnLocation);
  const hotelWa = matchedHotel
    ? ` - Hôtel/Riad: ${matchedHotel.name} (${matchedHotel.address || `${matchedHotel.name}, Marrakech, Morocco`}) - Map: https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(matchedHotel.address || matchedHotel.name + ' Marrakech Morocco')}`
    : '';

  const results: NotificationResult[] = [];
  results.push(
    await sendBrevoEmail({
      toEmail: ctx.customerEmail,
      toName: ctx.customerName,
      subject: `${titles[eventType]} – ${ctx.reference}`,
      htmlContent: buildBookingEmailHtml(ctx, titles[eventType]),
      eventType,
      reservationId: ctx.reservationId,
    })
  );

  results.push(
    await sendWhatsAppMessage({
      phone: ctx.customerPhone,
      message: `${settings.agency_name} (${ctx.reference}) : ${titles[eventType]}. Véhicule: ${vehicleDisplay}, du ${ctx.pickupDate} au ${ctx.returnDate}${hotelWa}. Total: ${formatMAD(ctx.totalPrice, 'fr')}.`,
      eventType,
      reservationId: ctx.reservationId,
    })
  );

  return results;
}

export function getIntegrationHealth() {
  return {
    brevo_configured: Boolean(process.env.BREVO_API_KEY?.trim()),
    whatsapp_api_configured: Boolean(
      process.env.WHATSAPP_API_URL?.trim() && process.env.WHATSAPP_ACCESS_TOKEN?.trim()
    ),
  };
}
