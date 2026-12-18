import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUBLIC_COPY,
  resolveVehicleFuelType,
  translateFuel,
  translateLocation,
} from './publicCopy';

test('translateLocation keeps (text) inside parentheses verbatim across FR, EN, and AR', () => {
  assert.equal(
    translateLocation('Aéroport Mohammed V (Casablanca)', 'fr'),
    'Aéroport Mohammed V (Casablanca)'
  );
  assert.equal(
    translateLocation('Aéroport Mohammed V (Casablanca)', 'en'),
    'Mohammed V Airport (Casablanca)'
  );
  assert.equal(
    translateLocation('Aéroport Mohammed V (Casablanca)', 'ar'),
    'مطار محمد الخامس (Casablanca)'
  );

  assert.equal(
    translateLocation('Hôtel / Riad (Livraison)', 'en'),
    'Hotel / Riad (Livraison)'
  );
  assert.equal(
    translateLocation('Hôtel / Riad (Livraison)', 'ar'),
    'الفندق / الرياض (Livraison)'
  );
});

test('translateLocation translates known and custom admin locations while preserving parentheses', () => {
  assert.equal(translateLocation('Agence B.N LOC', 'en'), 'BN.LOC Agency');
  assert.equal(translateLocation('Agence B.N LOC', 'ar'), 'وكالة BN.LOC');
  assert.equal(translateLocation('Agence B.N LOC (Gueliz)', 'en'), 'BN.LOC Agency (Gueliz)');
  assert.equal(translateLocation('Agence B.N LOC (Gueliz)', 'ar'), 'وكالة BN.LOC (Gueliz)');

  assert.equal(translateLocation('Agence BN.LOC', 'fr'), 'Agence BN.LOC');
  assert.equal(translateLocation('Agence BN.LOC', 'en'), 'BN.LOC Agency');
  assert.equal(translateLocation('Agence BN.LOC', 'ar'), 'وكالة BN.LOC');
  assert.equal(translateLocation('Agence BN.LOC (Gueliz)', 'en'), 'BN.LOC Agency (Gueliz)');
  assert.equal(translateLocation('Agence BN.LOC (Gueliz)', 'ar'), 'وكالة BN.LOC (Gueliz)');
  assert.equal(PUBLIC_COPY.en.booking.agency, 'BN.LOC Agency');
  assert.equal(PUBLIC_COPY.fr.booking.agency, 'Agence BN.LOC');
  assert.equal(PUBLIC_COPY.ar.booking.agency, 'وكالة BN.LOC');

  assert.equal(translateLocation('Aéroport Marrakech Menara', 'en'), 'Marrakech Menara Airport');
  assert.equal(translateLocation('Aéroport Marrakech Menara', 'ar'), 'مطار مراكش المنارة');
  assert.equal(
    translateLocation('Aéroport Agadir Al Massira', 'en'),
    'Agadir Al Massira Airport'
  );
  assert.equal(translateLocation('Aéroport Agadir Al Massira', 'ar'), 'مطار أكادير المسيرة');

  assert.equal(
    translateLocation('Aéroport Oujda Angads (OUD)', 'en'),
    'Oujda Angads Airport (OUD)'
  );
  assert.equal(
    translateLocation('Aéroport Oujda Angads (OUD)', 'ar'),
    'مطار وجدة أنجاد (OUD)'
  );

  assert.equal(translateLocation('Hôtel / Riad', 'en'), 'Hotel / Riad');
  assert.equal(translateLocation('Hôtel / Riad', 'ar'), 'الفندق / الرياض');

  assert.equal(translateLocation('Gare Marrakech (ONCF)', 'en'), 'Marrakech Train Station (ONCF)');
  assert.equal(translateLocation('Gare Marrakech (ONCF)', 'ar'), 'محطة القطار مراكش (ONCF)');
});

test('translateLocation handles English-entered custom names and pure parenthetical strings', () => {
  assert.equal(translateLocation('Tangier Airport (TNG)', 'fr'), 'Aéroport Tangier (TNG)');
  assert.equal(translateLocation('Tangier Airport (TNG)', 'ar'), 'مطار طنجة (TNG)');
  assert.equal(translateLocation('(VIP Only)', 'en'), '(VIP Only)');
  assert.equal(translateLocation('(VIP Only)', 'ar'), '(VIP Only)');
});

test('resolveVehicleFuelType maps Automatique to Petrol/Essence and Manuelle to Diesel on dual-fuel models without Essence / Diesel', () => {
  const dualFuelModels = [
    { name: 'Renault Clio 5', brand: 'Renault', model: 'Clio 5', fuel_type: 'Diesel' },
    { name: 'Renault Kardian', brand: 'Renault', model: 'Kardian', fuel_type: 'Diesel' },
    { name: 'Dacia Duster', brand: 'Dacia', model: 'Duster', fuel_type: 'Essence / Diesel' },
    { name: 'Dacia Sandero', brand: 'Dacia', model: 'Sandero', fuel_type: 'Essence / Diesel' },
  ];

  for (const car of dualFuelModels) {
    const manualFuel = resolveVehicleFuelType(car, 'Manuelle');
    assert.equal(manualFuel, 'Diesel');
    assert.equal(translateFuel(manualFuel, 'fr'), 'Diesel');
    assert.equal(translateFuel(manualFuel, 'en'), 'Diesel');
    assert.equal(translateFuel(manualFuel, 'ar'), 'ديزل');

    const autoFuel = resolveVehicleFuelType(car, 'Automatique');
    assert.equal(autoFuel, 'Essence');
    assert.equal(translateFuel(autoFuel, 'fr'), 'Essence');
    assert.equal(translateFuel(autoFuel, 'en'), 'Petrol');
    assert.equal(translateFuel(autoFuel, 'ar'), 'بنزين');
  }

  const peugeot208 = { name: 'Peugeot 208', brand: 'Peugeot', model: '208', fuel_type: 'Diesel' };
  assert.equal(resolveVehicleFuelType(peugeot208, 'Manuelle'), 'Diesel');
  assert.equal(translateFuel(resolveVehicleFuelType(peugeot208, 'Manuelle'), 'en'), 'Diesel');
});
