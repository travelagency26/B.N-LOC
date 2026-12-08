import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CalendarCheck,
  Check,
  ChevronDown,
  Clock,
  Cog,
  MapPin,
  Plane,
  ShieldCheck,
} from 'lucide-react';
import type {
  Currency,
  Language,
  TransmissionType,
  Vehicle,
  WebsiteSettings,
} from '../../types/rental';
import { formatCurrency, type CurrencyRates } from '../../lib/rentalLogic';
import { buildLocalizedPath, type BreadcrumbItem } from '../../seo/seoConfig';
import { VehicleCard } from './VehicleCard';
import { BreadcrumbNav } from './BreadcrumbNav';

export type SeoLandingKind =
  | 'car-rental-marrakech'
  | 'marrakech-airport-car-rental'
  | 'automatic-car-rental-marrakech';

interface SeoLandingPageProps {
  kind: SeoLandingKind;
  lang: Language;
  currency: Currency;
  rates: CurrencyRates;
  vehicles: Vehicle[];
  settings: WebsiteSettings | null;
  breadcrumbs: BreadcrumbItem[];
  onNavigatePath: (path: string) => void;
  onViewDetails: (vehicle: Vehicle, transmission?: TransmissionType) => void;
  onReserve: (vehicle?: Vehicle, transmission?: TransmissionType) => void;
}

function GoldDivider() {
  return (
    <div className="flex items-center justify-center gap-3 mb-3" aria-hidden="true">
      <span className="h-[1.5px] w-12 bg-gradient-to-r from-transparent to-[#D9B44A]" />
      <span className="w-2 h-2 rotate-45 bg-[#D9B44A]" />
      <span className="h-[1.5px] w-12 bg-gradient-to-l from-transparent to-[#D9B44A]" />
    </div>
  );
}

export function SeoLandingPage({
  kind,
  lang,
  currency,
  rates,
  vehicles,
  settings,
  breadcrumbs,
  onNavigatePath,
  onViewDetails,
  onReserve,
}: SeoLandingPageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const brandName = settings?.agency_name?.trim() || 'BN.LOC';

  const automaticVehicles = useMemo(
    () =>
      vehicles.filter((v) => {
        if (v.transmissions && v.transmissions.length > 0) {
          return v.transmissions.some(
            (t) =>
              t.enabled &&
              t.status !== 'maintenance' &&
              t.is_available_for_dates !== false &&
              t.transmission === 'Automatique'
          );
        }
        return v.transmission === 'Automatique';
      }),
    [vehicles]
  );

  const displayedVehicles =
    kind === 'automatic-car-rental-marrakech' ? automaticVehicles : vehicles;

  const minPriceMad = useMemo(() => {
    const prices = displayedVehicles
      .flatMap((v) => {
        const opts = (v.transmissions || [])
          .filter((t) =>
            kind === 'automatic-car-rental-marrakech'
              ? t.enabled && t.transmission === 'Automatique'
              : t.enabled
          )
          .map((t) => t.daily_price);
        return opts.length > 0 ? opts : [v.daily_price];
      })
      .filter((p) => Number.isFinite(p) && p > 0);
    return prices.length > 0 ? Math.min(...prices) : null;
  }, [displayedVehicles, kind]);

  const airportFeeText = useMemo(() => {
    const fee = settings?.airport_delivery_fee ?? 0;
    if (fee === 0) {
      return lang === 'en' ? 'Free delivery' : lang === 'ar' ? 'توصيل مجاني' : 'Livraison gratuite';
    }
    return formatCurrency(fee, currency, rates, lang);
  }, [settings?.airport_delivery_fee, currency, rates, lang]);

  const hotelFeeText = useMemo(() => {
    const fee = settings?.hotel_delivery_fee ?? 0;
    if (fee === 0) {
      return lang === 'en' ? 'Free delivery' : lang === 'ar' ? 'توصيل مجاني' : 'Livraison gratuite';
    }
    return formatCurrency(fee, currency, rates, lang);
  }, [settings?.hotel_delivery_fee, currency, rates, lang]);

  const content = useMemo(() => {
    const priceLabel = minPriceMad
      ? formatCurrency(minPriceMad, currency, rates, lang)
      : '';

    if (kind === 'marrakech-airport-car-rental') {
      if (lang === 'en') {
        return {
          eyebrow: 'Marrakech Menara Airport (RAK)',
          h1: 'Marrakech Airport Car Rental',
          subtitle: `Fast 24/7 meet & greet at Marrakech Menara Airport terminal with transparent MAD pricing${priceLabel ? ` starting from ${priceLabel}/day` : ''}.`,
          highlights: [
            {
              icon: Plane,
              title: `Airport Handover (${airportFeeText})`,
              desc: 'Our agent greets you directly outside Marrakech Menara Airport arrivals with your prepared contract and vehicle.',
            },
            {
              icon: Clock,
              title: '24/7 Flight Tracking',
              desc: 'Share your flight number when booking so our team adapts to early arrivals or late-night landings at RAK.',
            },
            {
              icon: ShieldCheck,
              title: 'Clear MAD Rates & Insurance',
              desc: 'Book online in Moroccan Dirhams with instant reservation reference and flexible insurance options.',
            },
          ],
          fleetHeading: 'Cars Available at Marrakech Airport',
          fleetSub: 'Pick your compact, economy, SUV, or 7-seater vehicle for immediate Marrakech airport delivery.',
          faqs: [
            {
              q: 'How does Marrakech airport car rental pick-up work?',
              a: `Select "Aéroport de Marrakech" during online booking and include your flight number. A ${brandName} team member meets you on arrival at Marrakech Menara Airport (RAK).`,
            },
            {
              q: 'What is the fee for Marrakech Menara Airport delivery?',
              a: `Airport delivery is currently configured at: ${airportFeeText}.`,
            },
            {
              q: 'Can I return my car at a hotel or riad instead of the airport?',
              a: `Yes, ${brandName} supports separate pickup and return locations across Marrakech Airport, hotels, riads, and the train station.`,
            },
          ],
        };
      }
      if (lang === 'ar') {
        return {
          eyebrow: 'مطار مراكش المنارة (RAK)',
          h1: 'كراء السيارات في مطار مراكش المنارة',
          subtitle: `استقبال سريع 24/7 عند وصولكم إلى مطار مراكش المنارة بأسعار واضحة بالدرهم${priceLabel ? ` ابتداءً من ${priceLabel}/يوم` : ''}.`,
          highlights: [
            {
              icon: Plane,
              title: `التسليم بالمطار (${airportFeeText})`,
              desc: 'يستقبلكم فريقنا مباشرة أمام بوابة الوصول بمطار مراكش المنارة لتسليم السيارة في دقائق.',
            },
            {
              icon: Clock,
              title: 'متابعة الرحلات 24/7',
              desc: 'أدخل رقم رحلتك عند الحجز لتنسيق موعد التسليم بدقة حتى في الرحلات الليلية.',
            },
            {
              icon: ShieldCheck,
              title: 'أسعار شفافة بالدرهم',
              desc: 'احجز عبر الإنترنت مع رقم مرجعي فوري وخيارات تأمين متعددة تناسب رحلتك في المغرب.',
            },
          ],
          fleetHeading: 'السيارات المتوفرة في مطار مراكش',
          fleetSub: 'اختر سيارتك الاقتصادية أو العائلية أو الأوتوماتيك للاستلام مباشرة من المطار.',
          faqs: [
            {
              q: 'كيف يتم استلام السيارة من مطار مراكش المنارة؟',
              a: `اختر مطار مراكش عند الحجز وأضف رقم الرحلة، وسيكون ممثل ${brandName} في انتظارك عند الوصول.`,
            },
            {
              q: 'ما هي تكلفة التوصيل إلى مطار مراكش؟',
              a: `خدمة التوصيل للمطار متوفرة حالياً: ${airportFeeText}.`,
            },
            {
              q: 'هل يمكن تسليم السيارة في الفندق أو الرياض عند المغادرة؟',
              a: `نعم، يمكنك اختيار نقطة استلام مختلفة عن نقطة الإرجاع بين المطار والفنادق ومحطة القطار.`,
            },
          ],
        };
      }
      return {
        eyebrow: 'Aéroport Marrakech Menara (RAK)',
        h1: 'Location de Voiture Aéroport Marrakech Menara',
        subtitle: `Accueil personnalisé 24h/24 à la sortie du terminal de Marrakech Menara et remise rapide des clés${priceLabel ? ` dès ${priceLabel}/jour` : ''}.`,
        highlights: [
          {
            icon: Plane,
            title: `Remise à l'aéroport (${airportFeeText})`,
            desc: 'Notre agent vous accueille dès votre arrivée à Marrakech Menara (RAK) avec votre véhicule prêt à partir.',
          },
          {
            icon: Clock,
            title: 'Suivi de vol 24h/24 et 7j/7',
            desc: 'Indiquez votre numéro de vol lors de la réservation pour garantir une prise en charge même en cas de retard.',
          },
          {
            icon: ShieldCheck,
            title: 'Tarifs clairs en MAD',
            desc: 'Réservez en ligne en dirhams marocains avec référence immédiate et formules d’assurance transparentes.',
          },
        ],
        fleetHeading: 'Véhicules disponibles à l’aéroport de Marrakech',
        fleetSub: 'Choisissez votre citadine, SUV ou familiale pour une livraison directe à Marrakech Menara.',
        faqs: [
          {
            q: 'Comment se déroule la livraison à l’aéroport de Marrakech ?',
            a: `Sélectionnez « Aéroport de Marrakech » dans le formulaire de réservation et renseignez votre numéro de vol. Un agent ${brandName} vous attend à la sortie du terminal.`,
          },
          {
            q: 'Quel est le tarif de livraison à l’aéroport Marrakech Menara ?',
            a: `La livraison à l'aéroport est actuellement proposée à : ${airportFeeText}.`,
          },
          {
            q: 'Puis-je restituer le véhicule à mon hôtel ou riad à Marrakech ?',
            a: `Oui, ${brandName} vous permet de choisir un lieu de retour différent (hôtel, riad, gare ONCF ou agence Mhamid).`,
          },
        ],
      };
    }

    if (kind === 'automatic-car-rental-marrakech') {
      if (lang === 'en') {
        return {
          eyebrow: 'Automatic Gearbox Fleet',
          h1: 'Automatic Car Rental Marrakech',
          subtitle: `Drive effortlessly across Marrakech, Atlas roads, and Morocco in recent automatic SUVs and 7-seater vehicles${priceLabel ? ` from ${priceLabel}/day` : ''}.`,
          highlights: [
            {
              icon: Cog,
              title: 'Genuine Automatic Transmission',
              desc: 'Every model shown below is configured with real-time automatic gearbox availability in our Marrakech fleet.',
            },
            {
              icon: Plane,
              title: 'Airport & Hotel Car Delivery',
              desc: `Pick up your automatic car at Marrakech Menara Airport (${airportFeeText}) or directly at your hotel/riad (${hotelFeeText}).`,
            },
            {
              icon: ShieldCheck,
              title: 'Recent Comfort Models',
              desc: 'Air-conditioned SUVs and family vehicles ideal for city traffic, Agafay, Ourika, and long Moroccan routes.',
            },
          ],
          fleetHeading: 'Our Automatic Vehicles in Marrakech',
          fleetSub: 'Verified automatic transmission vehicles ready for online booking with live availability.',
          faqs: [
            {
              q: 'Which automatic cars can I rent in Marrakech with BN.LOC?',
              a: 'You can browse every currently active automatic model above, including modern SUVs and 7-seat family vehicles with live date checking.',
            },
            {
              q: 'Do automatic rentals include air conditioning and airport delivery?',
              a: `Yes, all our automatic cars include air conditioning and can be delivered to Marrakech Airport (${airportFeeText}) or your hotel/riad.`,
            },
            {
              q: 'How is daily pricing calculated for automatic car rental in Marrakech?',
              a: 'Rates are displayed clearly per day in MAD (with instant EUR, USD, and GBP conversion) based on your selected dates and transmission.',
            },
          ],
        };
      }
      if (lang === 'ar') {
        return {
          eyebrow: 'ناقل حركة أوتوماتيك',
          h1: 'كراء سيارات أوتوماتيك في مراكش',
          subtitle: `قيادة مريحة في مراكش والطرق الجبلية مع سيارات أوتوماتيك حديثة ومكيفة${priceLabel ? ` ابتداءً من ${priceLabel}/يوم` : ''}.`,
          highlights: [
            {
              icon: Cog,
              title: 'ناقل حركة أوتوماتيك مضمون',
              desc: 'جميع السيارات المعروضة أدناه متوفرة بناقل حركة أوتوماتيك مع تحديث فوري للتوفر.',
            },
            {
              icon: Plane,
              title: 'توصيل للمطار والفنادق',
              desc: `استلم سيارتك الأوتوماتيك من مطار مراكش (${airportFeeText}) أو من مقر الفندق والرياض (${hotelFeeText}).`,
            },
            {
              icon: ShieldCheck,
              title: 'راحة وأمان للرحلات العائلية',
              desc: 'سيارات دفع رباعي وعائلية 7 مقاعد مثالية للتنقل داخل مراكش وخارجها.',
            },
          ],
          fleetHeading: 'سياراتنا الأوتوماتيك في مراكش',
          fleetSub: 'اختر سيارتك الأوتوماتيك وتحقق من التوفر حسب تواريخ سفرك.',
          faqs: [
            {
              q: 'ما هي السيارات الأوتوماتيك المتوفرة لدى BN.LOC؟',
              a: 'تظهر جميع الطرازات الأوتوماتيك المفعلة حالياً في القائمة أعلاه مع أسعارها اليومية الحقيقية.',
            },
            {
              q: 'هل تتوفر خدمة توصيل السيارات الأوتوماتيك للمطار؟',
              a: `نعم، خدمة التوصيل لمطار مراكش المنارة متوفرة (${airportFeeText}) وكذلك التوصيل للفنادق والرياض.`,
            },
          ],
        };
      }
      return {
        eyebrow: 'Boîte Automatique',
        h1: 'Location de Voiture Automatique Marrakech',
        subtitle: `Conduisez en toute sérénité à Marrakech et sur les routes du Maroc à bord de nos SUV et familiales automatiques${priceLabel ? ` dès ${priceLabel}/jour` : ''}.`,
        highlights: [
          {
            icon: Cog,
            title: 'Boîte automatique vérifiée',
            desc: 'Tous les modèles affichés ci-dessous disposent d’une transmission automatique avec disponibilité en temps réel.',
          },
          {
            icon: Plane,
            title: 'Livraison aéroport & hôtel',
            desc: `Recevez votre automatique à l’aéroport Marrakech Menara (${airportFeeText}) ou à votre hôtel/riad (${hotelFeeText}).`,
          },
          {
            icon: ShieldCheck,
            title: 'SUV & familiales récentes',
            desc: 'Des véhicules climatisés et confortables adaptés à la ville, à l’Ourika, à Agafay et aux longs trajets.',
          },
        ],
        fleetHeading: 'Nos voitures automatiques à Marrakech',
        fleetSub: 'Consultez les modèles automatiques disponibles et réservez en ligne en quelques clics.',
        faqs: [
          {
            q: 'Quelles voitures automatiques louer à Marrakech chez BN.LOC ?',
            a: 'Retrouvez ci-dessus tous les modèles actuellement disponibles en boîte automatique (SUV et familiales 7 places) avec tarif journalier exact.',
          },
          {
            q: 'La livraison à l’aéroport est-elle possible pour une automatique ?',
            a: `Oui, nous livrons votre voiture automatique directement à l’aéroport de Marrakech (${airportFeeText}) ou à votre hôtel/riad.`,
          },
        ],
      };
    }

    // Default: car-rental-marrakech
    if (lang === 'en') {
      return {
        eyebrow: 'Car Hire Morocco · Marrakech',
        h1: 'Car Rental Marrakech',
        subtitle: `Rent a car in Marrakech with ${brandName}${priceLabel ? ` from ${priceLabel}/day` : ''}: cheap economy cars, SUVs, automatic vehicles, and 24/7 hotel or airport car delivery.`,
        highlights: [
          {
            icon: Building2,
            title: `Hotel Car Delivery Marrakech (${hotelFeeText})`,
            desc: 'Direct delivery to your hotel, riad, Gueliz, Palmeraie, or Marrakesh Railway Station without waiting in line.',
          },
          {
            icon: Plane,
            title: `Marrakech Airport Car Rental (${airportFeeText})`,
            desc: 'Instant handover at Marrakech Menara Airport (RAK) 24 hours a day, 7 days a week.',
          },
          {
            icon: MapPin,
            title: 'Local Marrakech Agency',
            desc: `${settings?.address || 'Gh1 N°20 Imm9, Jardins Abrar, 4eme Etage, Mhamid, Marrakech 40000'} · ${settings?.phone || '+212 777882400'}.`,
          },
        ],
        fleetHeading: 'Cheap & Premium Car Rental Marrakech Fleet',
        fleetSub: 'Compare economy hatchbacks, SUVs, automatic models, and family vans with real MAD daily rates.',
        faqs: [
          {
            q: 'What is the cheapest car rental in Marrakech at BN.LOC?',
            a: priceLabel
              ? `Our Marrakech car hire rates currently start from ${priceLabel} per day with transparent MAD pricing and no hidden agency surprises.`
              : `Check our fleet above for live daily pricing in Moroccan Dirhams (MAD).`,
            },
            {
              q: 'Do you provide hotel car delivery in Marrakech?',
              a: `Yes, ${brandName} delivers directly to hotels and riads across Marrakech (${hotelFeeText}), as well as Marrakech Menara Airport.`,
            },
            {
              q: 'Can I book car hire in Morocco from abroad in EUR, USD, or GBP?',
              a: 'Yes. Switch currency at any time in the top menu while keeping clear official pricing anchored in MAD.',
            },
          ],
      };
    }
    if (lang === 'ar') {
      return {
        eyebrow: 'كراء السيارات في المغرب · مراكش',
        h1: 'كراء السيارات في مراكش',
        subtitle: `احجز سيارة في مراكش مع ${brandName}${priceLabel ? ` ابتداءً من ${priceLabel}/يوم` : ''} مع توصيل للفنادق والرياض ومطار مراكش المنارة 24/7.`,
        highlights: [
          {
            icon: Building2,
            title: `توصيل للفنادق والرياض (${hotelFeeText})`,
            desc: 'نوصل سيارتك إلى الفندق أو الرياض أو محطة القطار في مراكش في الوقت المحدد.',
          },
          {
            icon: Plane,
            title: `مطار مراكش المنارة (${airportFeeText})`,
            desc: 'استلام وتسليم فوري في مطار مراكش المنارة على مدار الساعة طوال أيام الأسبوع.',
          },
          {
            icon: MapPin,
            title: 'وكالة محلية في مراكش',
            desc: `${settings?.address || 'Gh1 N°20 Imm9, Jardins Abrar, 4eme Etage, Mhamid, Marrakech 40000'} · ${settings?.phone || '+212 777882400'}.`,
          },
        ],
        fleetHeading: 'سيارات للكراء في مراكش بأسعار مناسبة',
        fleetSub: 'سيارات اقتصادية وعائلية وأوتوماتيك محدثة بتوفر مباشر.',
        faqs: [
          {
            q: 'كم يبدأ سعر كراء السيارات في مراكش لدى BN.LOC؟',
            a: priceLabel
              ? `تبدأ الأسعار حالياً من ${priceLabel} لليوم الواحد بوضوح تام بالدرهم المغربي.`
              : `يمكنك تصفح الأسعار اليومية المباشرة في الأسطول أعلاه.`,
          },
          {
            q: 'هل تتوفر خدمة توصيل السيارة إلى الفندق أو الرياض في مراكش؟',
            a: `نعم، نوصل السيارة إلى الفنادق والرياض في مراكش (${hotelFeeText}) وكذلك إلى مطار مراكش المنارة.`,
          },
        ],
      };
    }
    return {
      eyebrow: 'Location de Voiture Maroc · Marrakech',
      h1: 'Location de Voiture Marrakech',
      subtitle: `Louez votre voiture à Marrakech avec ${brandName}${priceLabel ? ` dès ${priceLabel}/jour` : ''} : citadines économiques, SUV, automatiques et livraison 24h/24 à votre hôtel, riad ou à l’aéroport.`,
      highlights: [
        {
          icon: Building2,
          title: `Livraison Hôtel & Riad Marrakech (${hotelFeeText})`,
          desc: 'Livraison directe à votre hôtel, riad, Guéliz, Palmeraie ou à la gare ONCF de Marrakech sans file d’attente.',
        },
        {
          icon: Plane,
          title: `Aéroport Marrakech Menara (${airportFeeText})`,
          desc: 'Prise en charge immédiate à la sortie du terminal Marrakech Menara (RAK) 24h/24 et 7j/7.',
        },
        {
          icon: MapPin,
          title: 'Agence locale à Marrakech',
          desc: `${settings?.address || 'Gh1 N°20 Imm9, Jardins Abrar, 4eme Etage, Mhamid, Marrakech 40000'} · ${settings?.phone || '+212 777882400'}.`,
        },
      ],
      fleetHeading: 'Notre flotte pour louer une voiture à Marrakech',
      fleetSub: 'Comparez nos voitures économiques, SUV et automatiques avec tarifs transparents en MAD.',
      faqs: [
        {
          q: 'Quel est le prix minimum pour une location de voiture à Marrakech ?',
          a: priceLabel
            ? `Nos tarifs commencent actuellement à ${priceLabel} par jour en MAD avec des conditions claires et sans surprise.`
            : `Consultez notre flotte ci-dessus pour connaître les tarifs journaliers en direct.`,
        },
        {
          q: 'Livrez-vous les voitures directement aux hôtels et riads de Marrakech ?',
          a: `Oui, ${brandName} assure la livraison devant les hôtels et riads de Marrakech (${hotelFeeText}) ainsi qu’à l’aéroport Menara.`,
        },
        {
          q: 'Puis-je payer ou consulter les prix en EUR, USD ou GBP ?',
          a: 'Oui, vous pouvez afficher les estimations en EUR, USD ou GBP dans le menu supérieur tout en conservant le tarif officiel en MAD.',
        },
      ],
    };
  }, [kind, lang, currency, rates, minPriceMad, airportFeeText, hotelFeeText, brandName, settings]);

  const relatedLinks = [
    {
      label:
        lang === 'en'
          ? 'Car Rental Marrakech'
          : lang === 'ar'
            ? 'كراء السيارات مراكش'
            : 'Location Voiture Marrakech',
      path: buildLocalizedPath('/car-rental-marrakech', lang),
      active: kind === 'car-rental-marrakech',
    },
    {
      label:
        lang === 'en'
          ? 'Marrakech Airport Car Rental'
          : lang === 'ar'
            ? 'مطار مراكش المنارة'
            : 'Aéroport Marrakech (RAK)',
      path: buildLocalizedPath('/marrakech-airport-car-rental', lang),
      active: kind === 'marrakech-airport-car-rental',
    },
    {
      label:
        lang === 'en'
          ? 'Automatic Car Rental'
          : lang === 'ar'
            ? 'سيارات أوتوماتيك'
            : 'Voiture Automatique Marrakech',
      path: buildLocalizedPath('/automatic-car-rental-marrakech', lang),
      active: kind === 'automatic-car-rental-marrakech',
    },
    {
      label:
        lang === 'en' ? 'Full Fleet' : lang === 'ar' ? 'كل السيارات' : 'Toute la Flotte',
      path: buildLocalizedPath('/fleet', lang),
      active: false,
    },
  ];

  return (
    <>
      <section className="bg-[#0A0A0A] text-white py-10 sm:py-14 px-4">
        <div className="max-w-7xl mx-auto">
          <div className="mb-5">
            <BreadcrumbNav
              items={breadcrumbs}
              onNavigatePath={onNavigatePath}
              variant="dark"
            />
          </div>
          <div className="text-center max-w-3xl mx-auto">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/5 border border-[#D9B44A]/40 text-[#D9B44A] text-[11px] font-bold uppercase tracking-wider mb-4">
              <span>{content.eyebrow}</span>
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight">
              {content.h1}
            </h1>
            <p className="text-sm sm:text-base text-slate-300 mt-3 leading-relaxed">
              {content.subtitle}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
              <button
                type="button"
                onClick={() => onReserve()}
                className="min-h-[46px] inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-sm font-bold cursor-pointer transition-colors"
              >
                <CalendarCheck className="w-4 h-4" />
                <span>
                  {lang === 'en'
                    ? 'Book a Car Now'
                    : lang === 'ar'
                      ? 'احجز سيارتك الآن'
                      : 'Réserver maintenant'}
                </span>
              </button>
              <a
                href={buildLocalizedPath('/fleet', lang)}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigatePath(buildLocalizedPath('/fleet', lang));
                }}
                className="min-h-[46px] inline-flex items-center gap-2 px-6 py-2.5 rounded-xl border border-white/25 hover:bg-white/10 text-white text-sm font-semibold transition-colors"
              >
                <span>
                  {lang === 'en'
                    ? 'Browse Full Fleet'
                    : lang === 'ar'
                      ? 'تصفح كل الأسطول'
                      : 'Voir toute la flotte'}
                </span>
                <ArrowRight className="w-4 h-4 rtl:rotate-180" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Highlights */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {content.highlights.map((h) => {
            const Icon = h.icon;
            return (
              <div
                key={h.title}
                className="bg-white rounded-2xl border border-slate-200/80 p-6 space-y-3 shadow-xs"
              >
                <div className="w-11 h-11 rounded-2xl bg-[#0A0A0A] text-[#D9B44A] flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="font-bold text-base text-[#0A0A0A]">{h.title}</h2>
                <p className="text-sm text-slate-600 leading-relaxed">{h.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Vehicles Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-14">
        <div className="text-center max-w-2xl mx-auto mb-8">
          <GoldDivider />
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
            {content.fleetHeading}
          </h2>
          <p className="text-sm text-slate-600 mt-2">{content.fleetSub}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {displayedVehicles.map((v) => (
            <VehicleCard
              key={v.id}
              vehicle={v}
              lang={lang}
              currency={currency}
              rates={rates}
              onViewDetails={(veh, trans) =>
                onViewDetails(
                  veh,
                  kind === 'automatic-car-rental-marrakech' ? 'Automatique' : trans
                )
              }
              onReserve={(veh, trans) =>
                onReserve(
                  veh,
                  kind === 'automatic-car-rental-marrakech' ? 'Automatique' : trans
                )
              }
            />
          ))}
        </div>
      </section>

      {/* Internal SEO Links & Local Marrakech Guarantee */}
      <section className="bg-white border-y border-slate-200/70 py-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-4">
          <h2 className="text-lg font-bold text-[#0A0A0A]">
            {lang === 'en'
              ? 'Marrakech Car Hire Services'
              : lang === 'ar'
                ? 'خدمات كراء السيارات في مراكش'
                : 'Services de location à Marrakech'}
          </h2>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {relatedLinks.map((item) => (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigatePath(item.path);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                  item.active
                    ? 'bg-[#046C4E] text-white border-[#046C4E]'
                    : 'bg-[#FAF6EE] text-[#0A0A0A] border-slate-200 hover:border-[#046C4E] hover:text-[#046C4E]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#D9B44A]" />
                  {item.label}
                </span>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Page-specific FAQ */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="text-center mb-8">
          <GoldDivider />
          <h2 className="text-2xl font-extrabold text-[#0A0A0A]">
            {lang === 'en'
              ? 'Frequently Asked Questions'
              : lang === 'ar'
                ? 'الأسئلة الشائعة'
                : 'Questions fréquentes'}
          </h2>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-xs">
          {content.faqs.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={idx}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full px-5 sm:px-6 py-4 text-start flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <h3 className="font-semibold text-sm sm:text-base text-[#0A0A0A]">
                    {faq.q}
                  </h3>
                  <ChevronDown
                    className={`w-5 h-5 text-slate-400 shrink-0 transition-transform ${
                      isOpen ? 'rotate-180 text-[#046C4E]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 sm:px-6 pb-4 text-sm text-slate-600 leading-relaxed">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
