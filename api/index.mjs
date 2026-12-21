// server.ts
import "dotenv/config";
import express from "express";
import compression from "compression";
import cookieParser from "cookie-parser";
import multer from "multer";
import crypto2 from "node:crypto";
import fs2 from "node:fs";
import os2 from "node:os";
import path2 from "node:path";
import { pathToFileURL } from "node:url";

// server/db.ts
import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// server/auth.ts
import crypto from "node:crypto";
var SESSION_COOKIE_NAME = "bnloc_admin_session";
var SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
function getSessionSecret() {
  return process.env.SESSION_SECRET || "bnloc-morocco-default-dev-secret-change-in-prod-2026";
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}
function verifyPassword(password, storedHash) {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, originalHex] = parts;
  const derivedHex = crypto.scryptSync(password, salt, 64).toString("hex");
  const a = Buffer.from(originalHex, "hex");
  const b = Buffer.from(derivedHex, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
function signSessionToken(payload) {
  const fullPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1e3) + SESSION_TTL_SECONDS
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifySessionToken(token) {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    );
    if (!parsed.uid || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1e3)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function isSecureRequest(req) {
  if (process.env.NODE_ENV === "production") return true;
  if (!req) return false;
  if (req.secure) return true;
  const forwarded = req.headers["x-forwarded-proto"];
  if (typeof forwarded === "string" && forwarded.split(",")[0].trim() === "https") {
    return true;
  }
  const origin = req.headers.origin || req.headers.referer || "";
  return origin.startsWith("https://");
}
function setAdminSessionCookie(res, token, req) {
  const secure = isSecureRequest(req);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: secure ? "none" : "lax",
    secure,
    maxAge: SESSION_TTL_SECONDS * 1e3,
    path: "/"
  });
}
function clearAdminSessionCookie(res, req) {
  const secure = isSecureRequest(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: secure ? "none" : "lax",
    secure,
    path: "/"
  });
}
function extractAdminFromRequest(req) {
  const candidates = [];
  const customHeader = req.headers["x-admin-token"];
  if (typeof customHeader === "string" && customHeader.trim()) {
    candidates.push(customHeader.trim());
  }
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken.trim()) {
    candidates.push(cookieToken.trim());
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) candidates.push(bearer);
  }
  if (req.method === "GET" && req.path.startsWith("/api/admin/documents/")) {
    const queryToken = req.query?.token;
    if (typeof queryToken === "string" && queryToken.trim()) {
      candidates.push(queryToken.trim());
    }
  }
  let payload = null;
  for (const candidate of candidates) {
    const verified = verifySessionToken(candidate);
    if (verified) {
      payload = verified;
      break;
    }
  }
  if (!payload) return null;
  const row = db.prepare("SELECT id, name, email, role FROM admin_users WHERE id = ?").get(payload.uid);
  return row || null;
}
function requireAdmin(req, res, next) {
  const user = extractAdminFromRequest(req);
  if (!user) {
    res.status(401).json({ error: "Authentification administrateur requise." });
    return;
  }
  req.adminUser = user;
  next();
}

// src/lib/rentalLogic.ts
function parseIsoDateUTC(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return null;
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}
function parseTime24(timeStr) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((timeStr || "").trim());
  if (!match) return null;
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}
function isValidTime24(timeStr) {
  return parseTime24(timeStr) !== null;
}
function calculateRentalDays(pickupDate, returnDate, pickupTime, returnTime) {
  const start = parseIsoDateUTC(pickupDate);
  const end = parseIsoDateUTC(returnDate);
  if (!start || !end) return null;
  if (pickupTime !== void 0 || returnTime !== void 0) {
    const pTime = parseTime24(pickupTime ?? "10:00");
    const rTime = parseTime24(returnTime ?? "10:00");
    if (!pTime || !rTime) return null;
    const pickupMs = start.getTime() + (pTime.hours * 60 + pTime.minutes) * 6e4;
    const returnMs = end.getTime() + (rTime.hours * 60 + rTime.minutes) * 6e4;
    const diffMinutes = Math.round((returnMs - pickupMs) / 6e4);
    if (diffMinutes <= 0) return null;
    return Math.max(1, Math.ceil(diffMinutes / 1440));
  }
  const diffMs = end.getTime() - start.getTime();
  if (diffMs < 0) return null;
  const diffDays = Math.round(diffMs / (1e3 * 60 * 60 * 24));
  return Math.max(1, diffDays);
}
function getDurationDiscountPercent(days) {
  const safeDays = Math.max(0, Math.floor(Number(days) || 0));
  if (safeDays >= 30) return 20;
  if (safeDays >= 14) return 15;
  if (safeDays >= 11) return 10;
  return 0;
}
function getInsuranceDurationDiscountPercent(days, insuranceCode, insuranceName, insuranceDailyPrice) {
  const safeDays = Math.max(0, Math.floor(Number(days) || 0));
  const code = (insuranceCode || "").toLowerCase();
  const name = (insuranceName || "").toLowerCase();
  if (insuranceDailyPrice === 0 || code.includes("basic") || name.includes("basique") || name.includes("normale")) {
    return 0;
  }
  if (safeDays >= 30) return 25;
  if (safeDays >= 21) return 20;
  if (safeDays >= 15) return 15;
  if (safeDays >= 11) return 10;
  return 0;
}
function calculatePriceBreakdown(params) {
  const safeDays = Math.max(1, Math.floor(params.days));
  const dailyRate = Math.max(0, Number(params.dailyPrice) || 0);
  const basePrice = Math.round(dailyRate * safeDays);
  const rawInsDaily = Math.max(0, Number(params.insuranceDailyPrice) || 0);
  const insCode = (params.insuranceCode || "").toLowerCase();
  const insName = (params.insuranceName || "").toLowerCase();
  const isBasicInsurance = rawInsDaily === 0 || insCode.includes("basic") || insName.includes("basique") || insName.includes("normale") || insName.includes("incluse");
  let discountPercent = 0;
  let discountAmount = 0;
  let discountedBasePrice = basePrice;
  let insuranceDailyPrice = 0;
  let insuranceOriginalPrice = 0;
  let insuranceDiscountPercent = 0;
  let insuranceDiscountAmount = 0;
  let insurancePrice = 0;
  if (isBasicInsurance) {
    discountPercent = 0;
    discountAmount = 0;
    discountedBasePrice = basePrice;
    insuranceDailyPrice = 0;
    insuranceOriginalPrice = 0;
    insuranceDiscountPercent = 0;
    insuranceDiscountAmount = 0;
    insurancePrice = 0;
  } else {
    const rawDiscount = params.discountPercent !== void 0 ? Number(params.discountPercent) : getDurationDiscountPercent(safeDays);
    discountPercent = Math.min(100, Math.max(0, Number.isFinite(rawDiscount) ? rawDiscount : 0));
    discountAmount = Math.round(basePrice * discountPercent / 100);
    discountedBasePrice = Math.max(0, basePrice - discountAmount);
    insuranceDailyPrice = rawInsDaily;
    insuranceOriginalPrice = Math.round(insuranceDailyPrice * safeDays);
    const insDiscountPct = params.insuranceDiscountPercent !== void 0 ? Number(params.insuranceDiscountPercent) : getInsuranceDurationDiscountPercent(
      safeDays,
      params.insuranceCode,
      params.insuranceName,
      insuranceDailyPrice
    );
    insuranceDiscountPercent = Math.min(100, Math.max(0, Number.isFinite(insDiscountPct) ? insDiscountPct : 0));
    insuranceDiscountAmount = Math.round(insuranceOriginalPrice * insuranceDiscountPercent / 100);
    insurancePrice = Math.max(0, insuranceOriginalPrice - insuranceDiscountAmount);
  }
  const extrasItems = (params.extras || []).map((item) => {
    const unit = Math.max(0, Number(item.price) || 0);
    const line_total = item.pricing_type === "per_day" ? Math.round(unit * safeDays) : Math.round(unit);
    return {
      ...item,
      price: unit,
      line_total
    };
  });
  const extrasPrice = extrasItems.reduce((sum, item) => sum + item.line_total, 0);
  const deliveryFee = Math.max(0, Math.round(Number(params.deliveryFee) || 0));
  const totalPrice = discountedBasePrice + insurancePrice + extrasPrice + deliveryFee;
  return {
    days: safeDays,
    dailyRate,
    basePrice,
    discountPercent,
    discountAmount,
    discountedBasePrice,
    insuranceDailyPrice,
    insuranceOriginalPrice,
    insuranceDiscountPercent,
    insuranceDiscountAmount,
    insurancePrice,
    extrasItems,
    extrasPrice,
    deliveryFee,
    totalPrice
  };
}
function normalizeLocationKey(raw) {
  return raw.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
}
function isHotelLocationName(location, item) {
  if (item?.type === "H\xF4tel") return true;
  return /h[oô]tel|riad/i.test(location);
}
function extractHotelSubName(location) {
  const match = /^(?:h[oô]tel\s*\/\s*riad(?:\s*\([^)]*\))?)\s*:\s*(.+)$/i.exec(location.trim());
  if (!match) return "";
  const detail = match[1].trim();
  if (/^\(?\s*(?:livraison|delivery)\s*\)?$/i.test(detail)) return "";
  return normalizeLocationKey(detail);
}
function findDeliveryLocation(location, deliveryLocations = []) {
  const trimmed = (location || "").trim();
  if (!trimmed) return null;
  const norm = normalizeLocationKey(trimmed);
  for (const item of deliveryLocations) {
    if (item.id === trimmed || normalizeLocationKey(item.name) === norm) {
      return item;
    }
  }
  if (/hotel|riad/.test(norm)) {
    const hotelItem = deliveryLocations.find(
      (item) => item.type === "H\xF4tel" || /hotel|riad/.test(normalizeLocationKey(item.name))
    );
    if (hotelItem) return hotelItem;
  }
  const aliases = [
    {
      test: /\b(?:b\.?n\.?\s*loc|agence|agency)\b/,
      matchItem: (n, item) => item.type === "Agence" || /\b(?:b\.?n\.?\s*loc|agence|agency)\b/.test(n)
    },
    {
      test: /\b(?:gare|train\s*station)\b/,
      matchItem: (n, item) => item.type === "Gare" || /\b(?:gare|train\s*station)\b/.test(n)
    },
    {
      test: /\b(?:casablanca|mohammed\s*v)\b/,
      matchItem: (n) => /\b(?:casablanca|mohammed\s*v)\b/.test(n)
    },
    {
      test: /\b(?:agadir|al\s*massira)\b/,
      matchItem: (n) => /\b(?:agadir|al\s*massira)\b/.test(n)
    },
    {
      test: /\b(?:marrakech|menara)\b.*(?:aeroport|airport)|(?:aeroport|airport).*\b(?:marrakech|menara)\b/,
      matchItem: (n, item) => (item.type === "A\xE9roport" || /aeroport|airport/.test(n)) && /\b(?:marrakech|menara)\b/.test(n)
    }
  ];
  for (const alias of aliases) {
    if (alias.test.test(norm)) {
      const found = deliveryLocations.find(
        (item) => alias.matchItem(normalizeLocationKey(item.name), item)
      );
      if (found) return found;
    }
  }
  const sorted = [...deliveryLocations].sort((a, b) => b.name.length - a.name.length);
  for (const item of sorted) {
    const itemNorm = normalizeLocationKey(item.name);
    if (itemNorm && (norm.includes(itemNorm) || itemNorm.includes(norm))) {
      return item;
    }
  }
  return null;
}
function getLocationFeeValue(location, matched, options) {
  if (matched) {
    if (matched.type === "A\xE9roport" && options?.airportEnabled === false) return 0;
    if (matched.type === "H\xF4tel" && options?.hotelEnabled === false) return 0;
    const raw = Number(matched.fee);
    if (Number.isFinite(raw) && raw >= 0) {
      return Math.round(raw);
    }
  }
  const norm = normalizeLocationKey(location || "");
  if (!norm || /\b(?:b\.?n\.?\s*loc|agence|agency)\b/.test(norm)) return 0;
  if (/hotel|riad/.test(norm)) {
    if (options?.hotelEnabled === false) return 0;
    return Math.max(0, Math.round(Number(options?.hotelFallbackFee ?? 0) || 0));
  }
  if (/\b(?:gare|train\s*station)\b/.test(norm)) return 0;
  if (/\b(?:casablanca|mohammed\s*v)\b/.test(norm)) return 700;
  if (/\b(?:agadir|al\s*massira)\b/.test(norm)) return 600;
  if (/\b(?:marrakech|menara)\b/.test(norm) && /aeroport|airport/.test(norm)) return 0;
  if (/aeroport|airport/.test(norm)) {
    if (options?.airportEnabled === false) return 0;
    return Math.max(0, Math.round(Number(options?.airportFallbackFee ?? 0) || 0));
  }
  return 0;
}
function calculateLocationFees(pickupLocation, returnLocation, deliveryLocations = [], options) {
  const safePickup = (pickupLocation || "").trim();
  const safeReturn = (returnLocation || "").trim();
  const pickupMatch = findDeliveryLocation(safePickup, deliveryLocations);
  const returnMatch = findDeliveryLocation(safeReturn, deliveryLocations);
  const pickupFee = getLocationFeeValue(safePickup, pickupMatch, options);
  const returnFee = getLocationFeeValue(safeReturn, returnMatch, options);
  let isSameLocation = false;
  if (pickupMatch && returnMatch && pickupMatch.id === returnMatch.id) {
    if (isHotelLocationName(safePickup, pickupMatch)) {
      const pHotel = extractHotelSubName(safePickup);
      const rHotel = extractHotelSubName(safeReturn);
      isSameLocation = !pHotel || !rHotel || pHotel === rHotel;
    } else {
      isSameLocation = true;
    }
  } else if (!pickupMatch && !returnMatch) {
    const pNorm = normalizeLocationKey(safePickup);
    const rNorm = normalizeLocationKey(safeReturn);
    isSameLocation = Boolean(pNorm) && pNorm === rNorm;
  }
  const effectiveReturnFee = returnFee;
  const totalLocationFee = pickupFee + returnFee;
  return {
    pickupLocation: safePickup,
    returnLocation: safeReturn,
    pickupLocationId: pickupMatch?.id ?? null,
    returnLocationId: returnMatch?.id ?? null,
    pickupFee,
    returnFee,
    isSameLocation,
    effectiveReturnFee,
    totalLocationFee
  };
}
function datesOverlap(startA, endA, startB, endB) {
  const sA = parseIsoDateUTC(startA);
  const eA = parseIsoDateUTC(endA);
  const sB = parseIsoDateUTC(startB);
  const eB = parseIsoDateUTC(endB);
  if (!sA || !eA || !sB || !eB) return false;
  const normEndA = eA.getTime() <= sA.getTime() ? sA.getTime() + 864e5 : eA.getTime();
  const normEndB = eB.getTime() <= sB.getTime() ? sB.getTime() + 864e5 : eB.getTime();
  return sA.getTime() < normEndB && normEndA > sB.getTime();
}
var BLOCKING_RESERVATION_STATUSES = /* @__PURE__ */ new Set([
  "pending",
  "confirmed",
  "ongoing"
]);
function normalizeHalfOpenRangeMs(startIso, endIso) {
  const s = parseIsoDateUTC(startIso);
  const e = parseIsoDateUTC(endIso);
  if (!s || !e) return null;
  const startMs = s.getTime();
  const endMs = e.getTime() <= startMs ? startMs + 864e5 : e.getTime();
  return { startMs, endMs };
}
function msToIsoDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}
function calculatePeakConcurrentReservations(pickupDate, returnDate, reservations, excludeReservationId) {
  const target = normalizeHalfOpenRangeMs(pickupDate, returnDate);
  if (!target) return 0;
  const events = [];
  for (const res of reservations) {
    if (excludeReservationId && res.id === excludeReservationId) continue;
    if (!BLOCKING_RESERVATION_STATUSES.has(res.status)) continue;
    const r = normalizeHalfOpenRangeMs(res.pickup_date, res.return_date);
    if (!r) continue;
    if (r.startMs < target.endMs && r.endMs > target.startMs) {
      const clippedStart = Math.max(r.startMs, target.startMs);
      const clippedEnd = Math.min(r.endMs, target.endMs);
      if (clippedStart < clippedEnd) {
        events.push({ time: clippedStart, delta: 1 });
        events.push({ time: clippedEnd, delta: -1 });
      }
    }
  }
  if (events.length === 0) return 0;
  events.sort((a, b) => a.time !== b.time ? a.time - b.time : a.delta - b.delta);
  let active = 0;
  let peak = 0;
  for (const ev of events) {
    active += ev.delta;
    if (active > peak) peak = active;
  }
  return peak;
}
function getFullyBookedRanges(params) {
  const ranges = [];
  const qty = Math.max(0, Math.floor(Number(params.totalQuantity) || 0));
  for (const m of params.maintenanceSchedules) {
    if (m.status === "completed") continue;
    ranges.push({
      start_date: m.start_date,
      end_date: m.end_date,
      type: "maintenance"
    });
  }
  if (qty >= 1) {
    const events = [];
    for (const res of params.reservations) {
      if (!BLOCKING_RESERVATION_STATUSES.has(res.status)) continue;
      const r = normalizeHalfOpenRangeMs(res.pickup_date, res.return_date);
      if (!r) continue;
      events.push({ time: r.startMs, delta: 1 });
      events.push({ time: r.endMs, delta: -1 });
    }
    events.sort((a, b) => a.time !== b.time ? a.time - b.time : a.delta - b.delta);
    let active = 0;
    let fullStartMs = null;
    for (let i = 0; i < events.length; ) {
      const currentTime = events[i].time;
      while (i < events.length && events[i].time === currentTime) {
        active += events[i].delta;
        i++;
      }
      if (active >= qty && fullStartMs === null) {
        fullStartMs = currentTime;
      } else if (active < qty && fullStartMs !== null) {
        if (currentTime > fullStartMs) {
          ranges.push({
            start_date: msToIsoDate(fullStartMs),
            end_date: msToIsoDate(currentTime),
            type: "reservation"
          });
        }
        fullStartMs = null;
      }
    }
  }
  ranges.sort((a, b) => a.start_date.localeCompare(b.start_date));
  return ranges;
}
function checkVehiclePeriodConflicts(input) {
  const days = calculateRentalDays(input.pickupDate, input.returnDate);
  if (days === null) {
    return { available: false, reason: "invalid_dates" };
  }
  for (const m of input.maintenanceSchedules) {
    if (m.status === "completed") continue;
    if (datesOverlap(input.pickupDate, input.returnDate, m.start_date, m.end_date)) {
      return {
        available: false,
        reason: "maintenance_overlap",
        conflictingReference: m.title
      };
    }
  }
  const totalQty = Math.max(0, Math.floor(Number(input.totalQuantity ?? 1)));
  if (totalQty <= 0) {
    return { available: false, reason: "reservation_overlap" };
  }
  const allowOverlaps = input.allowOverlappingReservations === true;
  if (!allowOverlaps) {
    const peakConcurrent = calculatePeakConcurrentReservations(
      input.pickupDate,
      input.returnDate,
      input.reservations,
      input.excludeReservationId
    );
    if (peakConcurrent >= totalQty) {
      const overlappingRes = input.reservations.find(
        (res) => (!input.excludeReservationId || res.id !== input.excludeReservationId) && BLOCKING_RESERVATION_STATUSES.has(res.status) && datesOverlap(input.pickupDate, input.returnDate, res.pickup_date, res.return_date)
      );
      return {
        available: false,
        reason: "reservation_overlap",
        conflictingReference: overlappingRes?.reference
      };
    }
  }
  return { available: true, reason: null };
}
function generateReservationReference(date = /* @__PURE__ */ new Date(), randomHex) {
  const year = date.getUTCFullYear();
  const suffix = randomHex || Math.floor(1e5 + Math.random() * 9e5).toString().slice(0, 6);
  return `BNL-${year}-${suffix.toUpperCase()}`;
}
function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}
function isValidPhone(phone) {
  const cleaned = phone.replace(/[\s\-().]/g, "");
  return /^\+?\d{8,15}$/.test(cleaned);
}
function formatMAD(amount, lang = "fr") {
  const rounded = Math.round(Number(amount) || 0);
  const formatted = new Intl.NumberFormat(lang === "en" ? "en-US" : "fr-FR").format(
    rounded
  );
  if (lang === "ar") {
    return `${formatted} \u062F\u0631\u0647\u0645`;
  }
  return `${formatted} MAD`;
}
function addDaysISO(baseDateStr, daysToAdd) {
  const dt = parseIsoDateUTC(baseDateStr) || /* @__PURE__ */ new Date();
  const copy = new Date(dt.getTime() + daysToAdd * 864e5);
  return copy.toISOString().slice(0, 10);
}
function todayISO() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
}

// server/db.ts
var isVercelRuntime = Boolean(process.env.VERCEL);
function findBundledDataDir() {
  const candidates = [
    path.resolve(process.cwd(), "data"),
    path.resolve(process.cwd(), "..", "data")
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "bnloc.db"))) {
      return dir;
    }
  }
  return candidates[0];
}
function resolveDatabasePath() {
  const explicitDbPath = process.env.DATABASE_PATH?.trim();
  if (explicitDbPath) {
    const resolved = path.resolve(explicitDbPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    return resolved;
  }
  const explicitDataDir = process.env.DATA_DIR?.trim();
  if (explicitDataDir) {
    const resolvedDir = path.resolve(explicitDataDir);
    fs.mkdirSync(resolvedDir, { recursive: true });
    return path.join(resolvedDir, "bnloc.db");
  }
  if (isVercelRuntime) {
    const tmpDir = path.join(os.tmpdir(), "bnloc-data");
    const tmpDbPath = path.join(tmpDir, "bnloc.db");
    if (!fs.existsSync(tmpDbPath)) {
      fs.mkdirSync(tmpDir, { recursive: true });
      const bundledDir = findBundledDataDir();
      const bundledDb = path.join(bundledDir, "bnloc.db");
      if (fs.existsSync(bundledDb)) {
        fs.copyFileSync(bundledDb, tmpDbPath);
        for (const suffix of ["-wal", "-shm"]) {
          const srcSidecar = `${bundledDb}${suffix}`;
          if (fs.existsSync(srcSidecar) && fs.statSync(srcSidecar).size > 0) {
            fs.copyFileSync(srcSidecar, `${tmpDbPath}${suffix}`);
          }
        }
      }
    }
    return tmpDbPath;
  }
  const dataDir = path.resolve(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, "bnloc.db");
}
var DB_PATH = resolveDatabasePath();
var db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("synchronous = FULL");
db.pragma("foreign_keys = ON");
var DEFAULT_SETTINGS = {
  agency_name: "BN.LOC",
  slogan: "Location de Voiture",
  logo_url: "/assets/bnloc-logo-wide-2x.png",
  phone: "+212 777882400",
  whatsapp: "+212 777882400",
  email: "contact@bnloc.com",
  address: "Gh1 N\xB020 Imm9, Jardins Abrar, 4eme Etage, Mhamid, Marrakech 40000",
  city: "",
  google_maps_url: "https://maps.app.goo.gl/j8e2zXNxcrYMU4MJ9",
  opening_hours: "24h/24 et 7j/7",
  facebook_url: "https://www.facebook.com/bnloc.voitures",
  instagram_url: "https://www.instagram.com/bnlocation/",
  currency: "MAD",
  rate_eur: 0.09,
  rate_usd: 0.095,
  rate_gbp: 0.085,
  supported_languages: ["fr", "en", "ar"],
  min_rental_days: 1,
  deposit_amount_mad: 5e3,
  cancellation_policy_fr: "Annulation gratuite jusqu\u2019\xE0 48 heures avant la prise en charge. Au-del\xE0, des frais \xE9quivalents \xE0 une journ\xE9e de location peuvent s\u2019appliquer.",
  cancellation_policy_en: "Free cancellation up to 48 hours prior to pickup. Within 48 hours, a fee equivalent to one rental day may apply.",
  cancellation_policy_ar: "\u0625\u0644\u063A\u0627\u0621 \u0645\u062C\u0627\u0646\u064A \u062D\u062A\u0649 48 \u0633\u0627\u0639\u0629 \u0642\u0628\u0644 \u0645\u0648\u0639\u062F \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645. \u0628\u0639\u062F \u0630\u0644\u0643 \u0642\u062F \u062A\u064F\u0637\u0628\u0642 \u0631\u0633\u0648\u0645 \u062A\u0639\u0627\u062F\u0644 \u064A\u0648\u0645 \u0625\u064A\u062C\u0627\u0631 \u0648\u0627\u062D\u062F.",
  rental_conditions_fr: "Conducteur \xE2g\xE9 de 21 ans minimum, titulaire d\u2019un permis de conduire valide depuis au moins 1 an. Passeport ou CIN requis \xE0 la remise des cl\xE9s. Kilom\xE9trage illimit\xE9 d\xE8s 3 jours de location.",
  rental_conditions_en: "Minimum driver age 21 with a valid driving license held for at least 1 year. Passport or national ID required at handover. Unlimited mileage on rentals of 3+ days.",
  rental_conditions_ar: "\u0627\u0644\u0639\u0645\u0631 \u0627\u0644\u0623\u062F\u0646\u0649 \u0644\u0644\u0633\u0627\u0626\u0642 21 \u0633\u0646\u0629 \u0645\u0639 \u0631\u062E\u0635\u0629 \u0642\u064A\u0627\u062F\u0629 \u0633\u0627\u0631\u064A\u0629 \u0627\u0644\u0645\u0641\u0639\u0648\u0644 \u0644\u0645\u062F\u0629 \u0633\u0646\u0629 \u0648\u0627\u062D\u062F\u0629 \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644. \u062C\u0648\u0627\u0632 \u0627\u0644\u0633\u0641\u0631 \u0623\u0648 \u0627\u0644\u0628\u0637\u0627\u0642\u0629 \u0627\u0644\u0648\u0637\u0646\u064A\u0629 \u0645\u0637\u0644\u0648\u0628\u0629 \u0639\u0646\u062F \u0627\u0644\u062A\u0633\u0644\u064A\u0645. \u0643\u064A\u0644\u0648\u0645\u062A\u0631\u0627\u062A \u063A\u064A\u0631 \u0645\u062D\u062F\u0648\u062F\u0629 \u0627\u0628\u062A\u062F\u0627\u0621\u064B \u0645\u0646 3 \u0623\u064A\u0627\u0645.",
  airport_delivery_enabled: true,
  airport_delivery_fee: 0,
  hotel_delivery_enabled: true,
  hotel_delivery_fee: 0,
  locations: [
    "A\xE9roport Marrakech Menara",
    "H\xF4tel / Riad (Marrakech)",
    "Gare de Marrakech",
    "Agence BN.LOC",
    "A\xE9roport Mohammed V (Casablanca)",
    "A\xE9roport Agadir Al Massira"
  ],
  delivery_locations: [
    { id: "loc-rak", name: "A\xE9roport Marrakech Menara", type: "A\xE9roport", fee: 0, active: true },
    { id: "loc-hotel", name: "H\xF4tel / Riad (Marrakech)", type: "H\xF4tel", fee: 0, active: true },
    { id: "loc-train", name: "Gare de Marrakech", type: "Gare", fee: 0, active: true },
    { id: "loc-agency", name: "Agence BN.LOC", type: "Agence", fee: 0, active: true },
    { id: "loc-cmn", name: "A\xE9roport Mohammed V (Casablanca)", type: "A\xE9roport", fee: 700, active: true },
    { id: "loc-aga", name: "A\xE9roport Agadir Al Massira", type: "A\xE9roport", fee: 600, active: true }
  ]
};
function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'super_admin',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      year INTEGER NOT NULL DEFAULT 2025,
      category TEXT NOT NULL,
      daily_price REAL NOT NULL,
      transmission TEXT NOT NULL,
      fuel_type TEXT NOT NULL,
      seats INTEGER NOT NULL DEFAULT 5,
      air_conditioning INTEGER NOT NULL DEFAULT 1,
      luggage_capacity INTEGER NOT NULL DEFAULT 3,
      insurance_info TEXT NOT NULL DEFAULT 'Assurance responsabilit\xE9 civile incluse',
      description_fr TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      description_ar TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'available',
      license_plate TEXT NOT NULL DEFAULT '',
      featured INTEGER NOT NULL DEFAULT 0,
      total_quantity INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 0,
      images_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'Maroc',
      driver_license_number TEXT NOT NULL DEFAULT '',
      document_filename TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS insurance_options (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_fr TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      description_fr TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      description_ar TEXT NOT NULL DEFAULT '',
      daily_price REAL NOT NULL DEFAULT 0,
      coverage_details TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS additional_services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_fr TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      description_fr TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      description_ar TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL DEFAULT 0,
      pricing_type TEXT NOT NULL DEFAULT 'per_day',
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT NOT NULL UNIQUE,
      vehicle_id INTEGER,
      customer_id INTEGER NOT NULL,
      pickup_date TEXT NOT NULL,
      return_date TEXT NOT NULL,
      pickup_location TEXT NOT NULL,
      return_location TEXT NOT NULL,
      days_count INTEGER NOT NULL,
      daily_rate REAL NOT NULL,
      base_price REAL NOT NULL,
      insurance_option_id INTEGER,
      insurance_name TEXT NOT NULL DEFAULT '',
      insurance_price REAL NOT NULL DEFAULT 0,
      extras_json TEXT NOT NULL DEFAULT '[]',
      extras_price REAL NOT NULL DEFAULT 0,
      total_price REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      payment_status TEXT NOT NULL DEFAULT 'unpaid',
      notes TEXT NOT NULL DEFAULT '',
      archived_vehicle_name TEXT NOT NULL DEFAULT '',
      archived_vehicle_brand TEXT NOT NULL DEFAULT '',
      archived_vehicle_image TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
      FOREIGN KEY (insurance_option_id) REFERENCES insurance_options(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reservation_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'MAD',
      method TEXT NOT NULL DEFAULT 'Esp\xE8ces',
      status TEXT NOT NULL DEFAULT 'completed',
      reference_note TEXT NOT NULL DEFAULT '',
      paid_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS maintenance_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled',
      cost REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS vehicle_availability (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      type TEXT NOT NULL,
      reference_id INTEGER,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS website_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reservation_id INTEGER,
      channel TEXT NOT NULL,
      recipient TEXT NOT NULL,
      event_type TEXT NOT NULL,
      status TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      whatsapp TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicle_transmissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL,
      transmission TEXT NOT NULL CHECK (transmission IN ('Manuelle', 'Automatique')),
      enabled INTEGER NOT NULL DEFAULT 1,
      daily_price REAL NOT NULL DEFAULT 0,
      total_quantity INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'available',
      images_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(vehicle_id, transmission),
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS hotels_riads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL CHECK (category IN ('Hotels & Resorts', 'Riads')),
      area TEXT NOT NULL DEFAULT 'Marrakech',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_reservations_vehicle_dates ON reservations(vehicle_id, pickup_date, return_date);
    CREATE INDEX IF NOT EXISTS idx_reservations_status ON reservations(status);
    CREATE INDEX IF NOT EXISTS idx_maintenance_vehicle_dates ON maintenance_schedules(vehicle_id, start_date, end_date);
    CREATE INDEX IF NOT EXISTS idx_availability_vehicle ON vehicle_availability(vehicle_id, start_date, end_date);
    CREATE INDEX IF NOT EXISTS idx_vehicle_transmissions_veh ON vehicle_transmissions(vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_hotels_riads_cat ON hotels_riads(category);
  `);
  runSafeMigrations();
  ensureReservationsNullableVehicleV1();
  seedInitialData();
  seedHotelsRiadsDb();
  ensureCatalogV2Sync();
  ensureAllVehiclesAvailableSync();
  ensureLocationsCleanedV1();
  ensureInsuranceTextV2();
  ensureInsuranceTextV3();
  ensureInsuranceTextV4();
  ensureHotelRiadLocationV1();
  ensureBrandNameBnLocV1();
  ensureLocationPricingV1();
  ensureLocationPricingV2();
  ensureFleet13AndTransmissionsV1();
  ensureFleet13OnlyReplaceV2();
  ensureVehicleDisplayOrderV1();
  ensureFleet8OnlyReplaceV1();
  ensureFleet8PricingV3();
  ensureDaciaDuster6PhotosV1();
  ensureDaciaSandero6PhotosV1();
  ensureHyundaiTucson6PhotosV1();
  ensureKiaCarnival6PhotosV1();
  ensureKiaSportage6PhotosV1();
  ensurePeugeot208PhotosV1();
  ensureRenaultClio56PhotosV1();
  ensureRenaultKardian6PhotosV1();
  ensurePestanaCr7V1();
  ensureContactAndRatesV1();
  ensureRatesV2();
  ensureFleetQuantity500V1();
  ensureWhatsappNumberV1();
  ensurePhoneNumberV1();
  ensureHyundaiTucsonSlugV1();
  ensureValidAssetPathsV1();
  ensureHyundaiTucson2026UpdateV2();
  ensurePeugeot2082026UpdateV2();
  ensureKiaSportage2026UpdateV2();
  ensureKiaCarnival2026UpdateV2();
  ensureDaciaLoganRemovedV1();
  ensureDaciaSandero2024UpdateV2();
  ensureDaciaDuster2024UpdateV2();
  ensureRenaultClio52025UpdateV2();
  ensureRenaultKardian2025UpdateV2();
  ensureDaciaDusterInteriorPhotoUpdateV3();
  ensureDualFuelCleanBaseFuelV1();
  ensureVehiclePhotosRestoredWebpV1();
}
var HYUNDAI_TUCSON_2026_PHOTOS = [
  "/assets/aistudio/1_6943f9d7.webp",
  "/assets/aistudio/2_d92ca47f.webp",
  "/assets/aistudio/3_42306dae.webp",
  "/assets/aistudio/4_dfcd3378.webp",
  "/assets/aistudio/5_c3ce838c.webp",
  "/assets/aistudio/6_a06f1dcc.webp"
];
function ensureHyundaiTucson2026UpdateV2() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'hyundai_tucson_2026_update_v2'").get();
  if (already?.value === "1") return;
  const descriptionFr = "Un SUV moderne et spacieux alliant design \xE9l\xE9gant, excellent confort et technologie avanc\xE9e. Sa bo\xEEte automatique fluide rend chaque trajet agr\xE9able, aussi bien en ville que pour explorer le Maroc. Id\xE9al pour les familles et les longs voyages.";
  const descriptionEn = "A modern and spacious SUV combining elegant design, excellent comfort and advanced technology. Its smooth automatic transmission makes every journey enjoyable, whether driving around the city or exploring Morocco. Ideal for families and long-distance travel.";
  const descriptionAr = "\u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0639\u0635\u0631\u064A\u0629 \u0648\u0648\u0627\u0633\u0639\u0629 \u062A\u062C\u0645\u0639 \u0628\u064A\u0646 \u0627\u0644\u062A\u0635\u0645\u064A\u0645 \u0627\u0644\u0623\u0646\u064A\u0642 \u0648\u0627\u0644\u0631\u0627\u062D\u0629 \u0627\u0644\u0641\u0627\u0626\u0642\u0629 \u0648\u0627\u0644\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u0645\u062A\u0637\u0648\u0631\u0629. \u0646\u0627\u0642\u0644 \u062D\u0631\u0643\u062A\u0647\u0627 \u0627\u0644\u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643\u064A \u0627\u0644\u0633\u0644\u0633 \u064A\u062C\u0639\u0644 \u0643\u0644 \u0631\u062D\u0644\u0629 \u0645\u0645\u062A\u0639\u0629\u060C \u0633\u0648\u0627\u0621 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u062F\u064A\u0646\u0629 \u0623\u0648 \u0644\u0627\u0633\u062A\u0643\u0634\u0627\u0641 \u0627\u0644\u0645\u063A\u0631\u0628. \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u0639\u0627\u0626\u0644\u0627\u062A \u0648\u0627\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0637\u0648\u064A\u0644\u0629.";
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("hyundai tucson") || bmNorm.includes("hyundai tucson")) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2026,
               transmission = 'Automatique',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(HYUNDAI_TUCSON_2026_PHOTOS),
          row.id
        );
        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = CASE WHEN transmission = 'Automatique' THEN 1 ELSE 0 END,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);
        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('hyundai_tucson_2026_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
var PEUGEOT_208_2026_PHOTOS = [
  "/assets/aistudio/1_66d7ee6d.webp",
  "/assets/aistudio/2_cd516270.webp",
  "/assets/aistudio/3_3374e20d.webp",
  "/assets/aistudio/4_6170db84.webp",
  "/assets/aistudio/5_f5b9681e.webp",
  "/assets/aistudio/6_07facab4.webp"
];
function ensurePeugeot2082026UpdateV2() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'peugeot_208_2026_update_v2'").get();
  if (already?.value === "1") return;
  const descriptionFr = "Une citadine \xE9l\xE9gante et compacte offrant une excellente maniabilit\xE9, un design moderne et une conduite confortable. Facile \xE0 garer et pratique pour les trajets quotidiens, c'est un excellent choix pour d\xE9couvrir Marrakech et ses environs.";
  const descriptionEn = "A stylish and compact city car offering excellent manoeuvrability, modern design and comfortable driving. Easy to park and practical for everyday journeys, making it a great choice for discovering Marrakech and its surroundings.";
  const descriptionAr = "\u0633\u064A\u0627\u0631\u0629 \u0645\u062F\u064A\u0646\u0629 \u0623\u0646\u064A\u0642\u0629 \u0648\u0645\u062F\u0645\u062C\u0629 \u062A\u0648\u0641\u0631 \u0633\u0647\u0648\u0644\u0629 \u0645\u0645\u062A\u0627\u0632\u0629 \u0641\u064A \u0627\u0644\u0645\u0646\u0627\u0648\u0631\u0629\u060C \u0648\u062A\u0635\u0645\u064A\u0645\u0627\u064B \u0639\u0635\u0631\u064A\u0627\u064B \u0648\u0642\u064A\u0627\u062F\u0629 \u0645\u0631\u064A\u062D\u0629. \u0633\u0647\u0644\u0629 \u0627\u0644\u0631\u0643\u0646 \u0648\u0639\u0645\u0644\u064A\u0629 \u0644\u0644\u062A\u0646\u0642\u0644\u0627\u062A \u0627\u0644\u064A\u0648\u0645\u064A\u0629\u060C \u0645\u0645\u0627 \u064A\u062C\u0639\u0644\u0647\u0627 \u062E\u064A\u0627\u0631\u0627\u064B \u0631\u0627\u0626\u0639\u0627\u064B \u0644\u0627\u0643\u062A\u0634\u0627\u0641 \u0645\u0631\u0627\u0643\u0634 \u0648\u0646\u0648\u0627\u062D\u064A\u0647\u0627.";
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("peugeot 208") || bmNorm.includes("peugeot 208")) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2026,
               transmission = 'Manuelle',
               fuel_type = 'Diesel',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(PEUGEOT_208_2026_PHOTOS),
          row.id
        );
        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = CASE WHEN transmission = 'Manuelle' THEN 1 ELSE 0 END,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);
        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('peugeot_208_2026_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
var KIA_SPORTAGE_2026_PHOTOS = [
  "/assets/aistudio/1_1da87557.webp",
  "/assets/aistudio/2_a9924350.webp",
  "/assets/aistudio/3_aa57d55d.webp",
  "/assets/aistudio/4_dcd4ea56.webp",
  "/assets/aistudio/5_a3077234.webp",
  "/assets/aistudio/6_196bf6e2.jpeg"
];
function ensureKiaSportage2026UpdateV2() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'kia_sportage_2026_update_v2'").get();
  if (already?.value === "1") return;
  const descriptionFr = "D\xE9couvrez le confort et la polyvalence avec le Kia Sportage. Ce SUV raffin\xE9 offre un int\xE9rieur spacieux, un style \xE9l\xE9gant et une exp\xE9rience de conduite agr\xE9able. Id\xE9al pour les vacances en famille, la conduite en ville et les longs trajets \xE0 travers le Maroc.";
  const descriptionEn = "Discover comfort and versatility with the Kia Sportage. This sophisticated SUV offers a spacious interior, attractive styling and a comfortable driving experience. Perfect for family holidays, city driving and road trips across Morocco.";
  const descriptionAr = "\u0627\u0643\u062A\u0634\u0641 \u0627\u0644\u0631\u0627\u062D\u0629 \u0648\u062A\u0639\u062F\u062F \u0627\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645\u0627\u062A \u0645\u0639 \u0643\u064A\u0627 \u0633\u0628\u0648\u0631\u062A\u0627\u062C. \u062A\u0648\u0641\u0631 \u0647\u0630\u0647 \u0627\u0644\u0633\u064A\u0627\u0631\u0629 \u0627\u0644\u0631\u064A\u0627\u0636\u064A\u0629 \u0645\u062A\u0639\u062F\u062F\u0629 \u0627\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645\u0627\u062A \u062A\u0635\u0645\u064A\u0645\u0627\u064B \u062C\u0630\u0627\u0628\u0627\u064B \u0648\u0645\u0642\u0635\u0648\u0631\u0629 \u0631\u062D\u0628\u0629 \u0648\u062A\u062C\u0631\u0628\u0629 \u0642\u064A\u0627\u062F\u0629 \u0645\u0631\u064A\u062D\u0629. \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0639\u0637\u0644\u0627\u062A \u0627\u0644\u0639\u0627\u0626\u0644\u0629 \u0648\u0627\u0644\u0642\u064A\u0627\u062F\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u062F\u064A\u0646\u0629 \u0648\u0627\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0628\u0631\u064A\u0629 \u0639\u0628\u0631 \u0627\u0644\u0645\u063A\u0631\u0628.";
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("kia sportage") || bmNorm.includes("kia sportage")) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2026,
               transmission = 'Automatique',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(KIA_SPORTAGE_2026_PHOTOS),
          row.id
        );
        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = CASE WHEN transmission = 'Automatique' THEN 1 ELSE 0 END,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);
        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('kia_sportage_2026_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
var KIA_CARNIVAL_2026_PHOTOS = [
  "/assets/aistudio/1_8b2a79ed.webp",
  "/assets/aistudio/2_dff3b6cb.webp",
  "/assets/aistudio/3_95ae9ae3.webp",
  "/assets/aistudio/4_147ed5a5.webp",
  "/assets/aistudio/5_20da1c49.webp",
  "/assets/aistudio/6_a61ff43d.webp"
];
function ensureKiaCarnival2026UpdateV2() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'kia_carnival_2026_update_v2'").get();
  if (already?.value === "1") return;
  const descriptionFr = "Profitez d'un espace g\xE9n\xE9reux et d'un grand confort avec le Kia Carnival, con\xE7u pour les familles et les voyages en groupe. Son habitacle spacieux, son agencement de si\xE8ges pratique et sa bo\xEEte automatique fluide en font un excellent choix pour les transferts a\xE9roport, les vacances et les longs trajets.";
  const descriptionEn = "Enjoy spaciousness and comfort with the Kia Carnival, designed for families and group travel. Its generous cabin, practical seating arrangement and smooth automatic transmission make it an excellent choice for airport transfers, holidays and long journeys.";
  const descriptionAr = "\u0627\u0633\u062A\u0645\u062A\u0639 \u0628\u0627\u0644\u0645\u0633\u0627\u062D\u0629 \u0627\u0644\u0648\u0627\u0633\u0639\u0629 \u0648\u0627\u0644\u0631\u0627\u062D\u0629 \u0627\u0644\u0641\u0627\u0626\u0642\u0629 \u0645\u0639 \u0643\u064A\u0627 \u0643\u0627\u0631\u0646\u064A\u0641\u0627\u0644 \u0627\u0644\u0645\u0635\u0645\u0645\u0629 \u0644\u0644\u0639\u0627\u0626\u0644\u0627\u062A \u0648\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A. \u0645\u0642\u0635\u0648\u0631\u062A\u0647\u0627 \u0627\u0644\u0631\u062D\u0628\u0629\u060C \u0648\u062A\u0631\u062A\u064A\u0628 \u0645\u0642\u0627\u0639\u062F\u0647\u0627 \u0627\u0644\u0639\u0645\u0644\u064A\u060C \u0648\u0646\u0627\u0642\u0644 \u062D\u0631\u0643\u062A\u0647\u0627 \u0627\u0644\u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643\u064A \u0627\u0644\u0633\u0644\u0633 \u062A\u062C\u0639\u0644\u0647\u0627 \u062E\u064A\u0627\u0631\u0627\u064B \u0645\u0645\u062A\u0627\u0632\u0627\u064B \u0644\u062A\u0646\u0642\u0644\u0627\u062A \u0627\u0644\u0645\u0637\u0627\u0631 \u0648\u0627\u0644\u0639\u0637\u0644\u0627\u062A \u0648\u0627\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0637\u0648\u064A\u0644\u0629.";
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("kia carnival") || bmNorm.includes("kia carnival")) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2026,
               transmission = 'Automatique',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(KIA_CARNIVAL_2026_PHOTOS),
          row.id
        );
        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = CASE WHEN transmission = 'Automatique' THEN 1 ELSE 0 END,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);
        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('kia_carnival_2026_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureDaciaLoganRemovedV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'dacia_logan_removed_v1'").get();
  if (already?.value === "1") return;
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("dacia logan") || bmNorm.includes("dacia logan")) {
        db.prepare(
          `UPDATE reservations
           SET archived_vehicle_name = CASE WHEN archived_vehicle_name = '' THEN ? ELSE archived_vehicle_name END,
               archived_vehicle_brand = CASE WHEN archived_vehicle_brand = '' THEN ? ELSE archived_vehicle_brand END,
               vehicle_id = NULL
           WHERE vehicle_id = ?`
        ).run(String(row.name || ""), String(row.brand || ""), row.id);
        db.prepare("DELETE FROM maintenance_schedules WHERE vehicle_id = ?").run(row.id);
        db.prepare("DELETE FROM vehicle_availability WHERE vehicle_id = ?").run(row.id);
        db.prepare("DELETE FROM vehicle_transmissions WHERE vehicle_id = ?").run(row.id);
        db.prepare("DELETE FROM vehicles WHERE id = ?").run(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dacia_logan_removed_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
var DACIA_SANDERO_2024_PHOTOS = [
  "/assets/aistudio/1_a859ca39.webp",
  "/assets/aistudio/2_21ca4c5a.webp",
  "/assets/aistudio/3_753690eb.webp",
  "/assets/aistudio/4_f22c00a4.webp",
  "/assets/aistudio/5_f4563623.webp",
  "/assets/aistudio/6_62f06801.webp"
];
function ensureDaciaSandero2024UpdateV2() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'dacia_sandero_2024_update_v2'").get();
  if (already?.value === "1") return;
  const descriptionFr = "Une voiture pratique et \xE9conomique offrant des si\xE8ges confortables, un coffre g\xE9n\xE9reux et une prise en main facile. Un choix fiable pour les trajets quotidiens, les visites en ville et les longs voyages \xE0 travers le Maroc.";
  const descriptionEn = "A practical and economical sedan offering comfortable seating, generous luggage space and easy handling. A reliable choice for everyday transportation, city visits and longer journeys throughout Morocco.";
  const descriptionAr = "\u0633\u064A\u0627\u0631\u0629 \u0639\u0645\u0644\u064A\u0629 \u0648\u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629 \u062A\u0648\u0641\u0631 \u0645\u0642\u0627\u0639\u062F \u0645\u0631\u064A\u062D\u0629 \u0648\u0645\u0633\u0627\u062D\u0629 \u0623\u0645\u062A\u0639\u0629 \u0631\u062D\u0628\u0629 \u0648\u0633\u0647\u0648\u0644\u0629 \u0641\u064A \u0627\u0644\u0642\u064A\u0627\u062F\u0629. \u062E\u064A\u0627\u0631 \u0645\u0648\u062B\u0648\u0642 \u0644\u0644\u062A\u0646\u0642\u0644\u0627\u062A \u0627\u0644\u064A\u0648\u0645\u064A\u0629 \u0648\u0632\u064A\u0627\u0631\u0629 \u0627\u0644\u0645\u062F\u0646 \u0648\u0627\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0637\u0648\u064A\u0644\u0629 \u0639\u0628\u0631 \u0627\u0644\u0645\u063A\u0631\u0628.";
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("dacia sandero") || bmNorm.includes("dacia sandero")) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2024,
               transmission = 'Manuelle',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(DACIA_SANDERO_2024_PHOTOS),
          row.id
        );
        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = CASE WHEN transmission = 'Manuelle' THEN 1 ELSE enabled END,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);
        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dacia_sandero_2024_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
var DACIA_DUSTER_2024_PHOTOS = [
  "/assets/aistudio/1_d00a6d72.webp",
  "/assets/aistudio/2_0e077adb.webp",
  "/assets/aistudio/3_e79767d2.webp",
  "/assets/aistudio/4_7375ec17.webp",
  "/assets/aistudio/5555_a6a93f7d.webp",
  "/assets/aistudio/6_e2b91d9a.webp"
];
function ensureDaciaDuster2024UpdateV2() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'dacia_duster_2024_update_v2'").get();
  if (already?.value === "1") return;
  const descriptionFr = "Le Dacia Duster est un SUV polyvalent con\xE7u pour le confort et l'aventure. Avec sa position de conduite sur\xE9lev\xE9e, son habitacle spacieux et son design pratique, il est id\xE9al pour explorer les villes marocaines, les routes de campagne et les destinations de montagne.";
  const descriptionEn = "The Dacia Duster is a versatile SUV built for comfort and adventure. With its elevated driving position, spacious cabin and practical design, it is perfect for exploring Moroccan cities, countryside roads and mountain destinations.";
  const descriptionAr = "\u062F\u0627\u0633\u064A\u0627 \u062F\u0627\u0633\u062A\u0631 \u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0645\u062A\u0639\u062F\u062F\u0629 \u0627\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645\u0627\u062A \u0635\u064F\u0645\u0645\u062A \u0644\u0644\u0631\u0627\u062D\u0629 \u0648\u0627\u0644\u0645\u063A\u0627\u0645\u0631\u0629. \u0628\u0641\u0636\u0644 \u0648\u0636\u0639\u064A\u0629 \u0627\u0644\u0642\u064A\u0627\u062F\u0629 \u0627\u0644\u0645\u0631\u062A\u0641\u0639\u0629 \u0648\u0645\u0642\u0635\u0648\u0631\u062A\u0647\u0627 \u0627\u0644\u0631\u062D\u0628\u0629 \u0648\u062A\u0635\u0645\u064A\u0645\u0647\u0627 \u0627\u0644\u0639\u0645\u0644\u064A\u060C \u0641\u0647\u064A \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0627\u0633\u062A\u0643\u0634\u0627\u0641 \u0627\u0644\u0645\u062F\u0646 \u0627\u0644\u0645\u063A\u0631\u0628\u064A\u0629 \u0648\u0627\u0644\u0637\u0631\u0642 \u0627\u0644\u0631\u064A\u0641\u064A\u0629 \u0648\u0627\u0644\u0648\u062C\u0647\u0627\u062A \u0627\u0644\u062C\u0628\u0644\u064A\u0629.";
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("dacia duster") || bmNorm.includes("dacia duster")) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2024,
               transmission = 'Manuelle',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(DACIA_DUSTER_2024_PHOTOS),
          row.id
        );
        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = 1,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);
        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dacia_duster_2024_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureDaciaDusterInteriorPhotoUpdateV3() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'dacia_duster_interior_photo_v3'").get();
  if (already?.value === "1") return;
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("dacia duster") || bmNorm.includes("dacia duster")) {
        db.prepare(
          `UPDATE vehicles
           SET images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(JSON.stringify(DACIA_DUSTER_2024_PHOTOS), row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dacia_duster_interior_photo_v3', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureDualFuelCleanBaseFuelV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'dual_fuel_clean_base_fuel_v1'").get();
  if (already?.value === "1") return;
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model, transmission, fuel_type FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      const isDualFuel = nameNorm.includes("clio 5") || bmNorm.includes("clio 5") || nameNorm.includes("kardian") || bmNorm.includes("kardian") || nameNorm.includes("duster") || bmNorm.includes("duster") || nameNorm.includes("sandero") || bmNorm.includes("sandero");
      if (isDualFuel || String(row.fuel_type || "").includes("/")) {
        const cleanFuel = row.transmission === "Automatique" ? "Essence" : "Diesel";
        db.prepare(
          `UPDATE vehicles SET fuel_type = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(cleanFuel, row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dual_fuel_clean_base_fuel_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureVehiclePhotosRestoredWebpV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'vehicle_photos_restored_webp_v1'").get();
  if (already?.value === "1") return;
  const photoMap = [
    { tokens: ["hyundai tucson"], photos: HYUNDAI_TUCSON_2026_PHOTOS },
    { tokens: ["peugeot 208"], photos: PEUGEOT_208_2026_PHOTOS },
    { tokens: ["kia sportage"], photos: KIA_SPORTAGE_2026_PHOTOS },
    { tokens: ["kia carnival"], photos: KIA_CARNIVAL_2026_PHOTOS },
    { tokens: ["dacia sandero"], photos: DACIA_SANDERO_2024_PHOTOS },
    { tokens: ["dacia duster"], photos: DACIA_DUSTER_2024_PHOTOS },
    { tokens: ["renault clio 5", "clio 5"], photos: RENAULT_CLIO_5_2025_PHOTOS },
    { tokens: ["renault kardian"], photos: RENAULT_KARDIAN_2025_PHOTOS }
  ];
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      const match = photoMap.find(
        (m) => m.tokens.some((tok) => nameNorm.includes(tok) || bmNorm.includes(tok))
      );
      if (match) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(match.photos), row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('vehicle_photos_restored_webp_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
var RENAULT_CLIO_5_2025_PHOTOS = [
  "/assets/aistudio/1_e6b65669.webp",
  "/assets/aistudio/2_b65b144e.webp",
  "/assets/aistudio/3_8caa62fc.webp",
  "/assets/aistudio/4_3d36c0d8.webp",
  "/assets/aistudio/5_d8185810.webp",
  "/assets/aistudio/6_1b485343.webp"
];
function ensureRenaultClio52025UpdateV2() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'renault_clio5_2025_update_v2'").get();
  if (already?.value === "1") return;
  const descriptionFr = "Une citadine compacte moderne et confortable alliant style \xE9l\xE9gant, faible consommation et prise en main facile. La Renault Clio 5 est id\xE9ale pour les couples, les petites familles et les voyageurs recherchant une voiture pratique pour la ville et les longs trajets.";
  const descriptionEn = "A modern and comfortable compact car combining elegant styling, fuel efficiency and easy handling. The Renault Clio 5 is ideal for couples, small families and travellers looking for a practical car for city driving and road trips.";
  const descriptionAr = "\u0633\u064A\u0627\u0631\u0629 \u0645\u062F\u0645\u062C\u0629 \u0639\u0635\u0631\u064A\u0629 \u0648\u0645\u0631\u064A\u062D\u0629 \u062A\u062C\u0645\u0639 \u0628\u064A\u0646 \u0627\u0644\u062A\u0635\u0645\u064A\u0645 \u0627\u0644\u0623\u0646\u064A\u0642 \u0648\u0643\u0641\u0627\u0621\u0629 \u0627\u0633\u062A\u0647\u0644\u0627\u0643 \u0627\u0644\u0648\u0642\u0648\u062F \u0648\u0633\u0647\u0648\u0644\u0629 \u0627\u0644\u0642\u064A\u0627\u062F\u0629. \u062A\u064F\u0639\u062F \u0631\u064A\u0646\u0648 \u0643\u0644\u064A\u0648 5 \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u0623\u0632\u0648\u0627\u062C \u0648\u0627\u0644\u0639\u0627\u0626\u0644\u0627\u062A \u0627\u0644\u0635\u063A\u064A\u0631\u0629 \u0648\u0627\u0644\u0645\u0633\u0627\u0641\u0631\u064A\u0646 \u0627\u0644\u0628\u0627\u062D\u062B\u064A\u0646 \u0639\u0646 \u0633\u064A\u0627\u0631\u0629 \u0639\u0645\u0644\u064A\u0629 \u0644\u0644\u0642\u064A\u0627\u062F\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u062F\u064A\u0646\u0629 \u0648\u0627\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0628\u0631\u064A\u0629.";
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("renault clio 5") || nameNorm.includes("clio 5") || bmNorm.includes("renault clio 5")) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2025,
               transmission = 'Manuelle',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(RENAULT_CLIO_5_2025_PHOTOS),
          row.id
        );
        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = 1,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);
        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('renault_clio5_2025_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
var RENAULT_KARDIAN_2025_PHOTOS = [
  "/assets/aistudio/1_78130ea5.webp",
  "/assets/aistudio/2_4c285981.webp",
  "/assets/aistudio/3_521fadd5.webp",
  "/assets/aistudio/4_e4e5ddb8.webp",
  "/assets/aistudio/5_f649a6e4.webp",
  "/assets/aistudio/6_fbe57f98.webp"
];
function ensureRenaultKardian2025UpdateV2() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'renault_kardian_2025_update_v2'").get();
  if (already?.value === "1") return;
  const descriptionFr = "D\xE9couvrez le moderne Renault Kardian, un SUV compact \xE9l\xE9gant offrant un habitacle confortable, un design contemporain et une polyvalence pratique. Sa position de conduite sur\xE9lev\xE9e et ses dimensions compactes le rendent id\xE9al aussi bien pour la conduite urbaine que pour d\xE9couvrir le Maroc.";
  const descriptionEn = "Experience the modern Renault Kardian, a stylish compact SUV offering a comfortable cabin, contemporary design and practical versatility. Its elevated driving position and compact dimensions make it suitable for both urban driving and discovering Morocco.";
  const descriptionAr = "\u0627\u0643\u062A\u0634\u0641 \u0631\u064A\u0646\u0648 \u0643\u0627\u0631\u062F\u064A\u0627\u0646 \u0627\u0644\u0639\u0635\u0631\u064A\u0629\u060C \u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0645\u062F\u0645\u062C\u0629 \u0648\u0623\u0646\u064A\u0642\u0629 \u062A\u0648\u0641\u0631 \u0645\u0642\u0635\u0648\u0631\u0629 \u0645\u0631\u064A\u062D\u0629 \u0648\u062A\u0635\u0645\u064A\u0645\u0627\u064B \u0639\u0635\u0631\u064A\u0627\u064B \u0648\u0645\u0631\u0648\u0646\u0629 \u0639\u0645\u0644\u064A\u0629. \u0648\u0628\u0641\u0636\u0644 \u0648\u0636\u0639\u064A\u0629 \u0627\u0644\u0642\u064A\u0627\u062F\u0629 \u0627\u0644\u0645\u0631\u062A\u0641\u0639\u0629 \u0648\u0623\u0628\u0639\u0627\u062F\u0647\u0627 \u0627\u0644\u0645\u062F\u0645\u062C\u0629\u060C \u0641\u0647\u064A \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u0642\u064A\u0627\u062F\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u062F\u064A\u0646\u0629 \u0648\u0644\u0627\u0643\u062A\u0634\u0627\u0641 \u0627\u0644\u0645\u063A\u0631\u0628.";
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("renault kardian") || bmNorm.includes("renault kardian")) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2025,
               transmission = 'Manuelle',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(RENAULT_KARDIAN_2025_PHOTOS),
          row.id
        );
        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = 1,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);
        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('renault_kardian_2025_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureHyundaiTucsonSlugV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'hyundai_tucson_slug_v1'").get();
  if (already?.value === "1") return;
  db.transaction(() => {
    const existingClean = db.prepare("SELECT id FROM vehicles WHERE slug = 'hyundai-tucson'").get();
    if (!existingClean) {
      db.prepare(
        `UPDATE vehicles
         SET slug = 'hyundai-tucson', updated_at = datetime('now')
         WHERE slug = 'hyundai-tucson-2023'`
      ).run();
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('hyundai_tucson_slug_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensurePhoneNumberV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'phone_777882400_v1'").get();
  if (already?.value === "1") return;
  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  db.transaction(() => {
    upsert.run("phone", "+212 777882400");
    upsert.run("phone_777882400_v1", "1");
  })();
}
function ensureWhatsappNumberV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'whatsapp_777882400_v1'").get();
  if (already?.value === "1") return;
  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  db.transaction(() => {
    upsert.run("whatsapp", "+212 777882400");
    upsert.run("whatsapp_777882400_v1", "1");
  })();
}
function addColumnIfMissing(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
function runSafeMigrations() {
  addColumnIfMissing("vehicles", "doors", "INTEGER NOT NULL DEFAULT 4");
  addColumnIfMissing("vehicles", "active", "INTEGER NOT NULL DEFAULT 1");
  addColumnIfMissing("vehicles", "total_quantity", "INTEGER NOT NULL DEFAULT 1");
  addColumnIfMissing("vehicles", "display_order", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing("vehicle_transmissions", "manual_status", "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing("reservations", "pickup_time", "TEXT NOT NULL DEFAULT '10:00'");
  addColumnIfMissing("reservations", "return_time", "TEXT NOT NULL DEFAULT '10:00'");
  addColumnIfMissing("reservations", "flight_number", "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing("reservations", "pickup_fee", "REAL NOT NULL DEFAULT 0");
  addColumnIfMissing("reservations", "return_fee", "REAL NOT NULL DEFAULT 0");
  addColumnIfMissing("reservations", "delivery_fee", "REAL NOT NULL DEFAULT 0");
  addColumnIfMissing("reservations", "discount_percent", "REAL NOT NULL DEFAULT 0");
  addColumnIfMissing("reservations", "discount_amount", "REAL NOT NULL DEFAULT 0");
  addColumnIfMissing("reservations", "insurance_original_price", "REAL NOT NULL DEFAULT 0");
  addColumnIfMissing("reservations", "insurance_discount_percent", "REAL NOT NULL DEFAULT 0");
  addColumnIfMissing("reservations", "insurance_discount_amount", "REAL NOT NULL DEFAULT 0");
  addColumnIfMissing("reservations", "transmission", "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing("reservations", "archived_vehicle_name", "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing("reservations", "archived_vehicle_brand", "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing("reservations", "archived_vehicle_image", "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing("maintenance_schedules", "transmission", "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing("vehicle_availability", "transmission", "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing("hotels_riads", "address", "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing("hotels_riads", "latitude", "REAL");
  addColumnIfMissing("hotels_riads", "longitude", "REAL");
}
function ensureReservationsNullableVehicleV1() {
  const cols = db.prepare("PRAGMA table_info(reservations)").all();
  const vehCol = cols.find((c) => c.name === "vehicle_id");
  if (!vehCol || vehCol.notnull === 0) return;
  const colNames = cols.map((c) => c.name).join(", ");
  db.pragma("foreign_keys = OFF");
  try {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE reservations_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          reference TEXT NOT NULL UNIQUE,
          vehicle_id INTEGER,
          customer_id INTEGER NOT NULL,
          pickup_date TEXT NOT NULL,
          return_date TEXT NOT NULL,
          pickup_location TEXT NOT NULL,
          return_location TEXT NOT NULL,
          days_count INTEGER NOT NULL,
          daily_rate REAL NOT NULL,
          base_price REAL NOT NULL,
          insurance_option_id INTEGER,
          insurance_name TEXT NOT NULL DEFAULT '',
          insurance_price REAL NOT NULL DEFAULT 0,
          extras_json TEXT NOT NULL DEFAULT '[]',
          extras_price REAL NOT NULL DEFAULT 0,
          total_price REAL NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending',
          payment_status TEXT NOT NULL DEFAULT 'unpaid',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          pickup_time TEXT NOT NULL DEFAULT '10:00',
          return_time TEXT NOT NULL DEFAULT '10:00',
          flight_number TEXT NOT NULL DEFAULT '',
          pickup_fee REAL NOT NULL DEFAULT 0,
          return_fee REAL NOT NULL DEFAULT 0,
          delivery_fee REAL NOT NULL DEFAULT 0,
          discount_percent REAL NOT NULL DEFAULT 0,
          discount_amount REAL NOT NULL DEFAULT 0,
          insurance_original_price REAL NOT NULL DEFAULT 0,
          insurance_discount_percent REAL NOT NULL DEFAULT 0,
          insurance_discount_amount REAL NOT NULL DEFAULT 0,
          transmission TEXT NOT NULL DEFAULT '',
          archived_vehicle_name TEXT NOT NULL DEFAULT '',
          archived_vehicle_brand TEXT NOT NULL DEFAULT '',
          archived_vehicle_image TEXT NOT NULL DEFAULT '',
          FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL,
          FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
          FOREIGN KEY (insurance_option_id) REFERENCES insurance_options(id) ON DELETE SET NULL
        );
        INSERT INTO reservations_migrated (${colNames}) SELECT ${colNames} FROM reservations;
        DROP TABLE reservations;
        ALTER TABLE reservations_migrated RENAME TO reservations;
        CREATE INDEX IF NOT EXISTS idx_reservations_vehicle_dates ON reservations(vehicle_id, pickup_date, return_date);
        CREATE INDEX IF NOT EXISTS idx_reservations_status ON reservations(status);
      `);
    })();
  } finally {
    db.pragma("foreign_keys = ON");
  }
}
function ensureCatalogV2Sync() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'catalog_v2_synced'").get();
  if (already?.value === "1") return;
  const upsertSetting = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  const v2Settings = {
    slogan: DEFAULT_SETTINGS.slogan,
    phone: DEFAULT_SETTINGS.phone,
    whatsapp: DEFAULT_SETTINGS.whatsapp,
    address: DEFAULT_SETTINGS.address,
    city: DEFAULT_SETTINGS.city,
    google_maps_url: DEFAULT_SETTINGS.google_maps_url,
    opening_hours: DEFAULT_SETTINGS.opening_hours,
    facebook_url: DEFAULT_SETTINGS.facebook_url,
    instagram_url: DEFAULT_SETTINGS.instagram_url,
    rate_eur: DEFAULT_SETTINGS.rate_eur,
    rate_usd: DEFAULT_SETTINGS.rate_usd,
    rate_gbp: DEFAULT_SETTINGS.rate_gbp,
    airport_delivery_enabled: DEFAULT_SETTINGS.airport_delivery_enabled,
    airport_delivery_fee: DEFAULT_SETTINGS.airport_delivery_fee,
    hotel_delivery_enabled: DEFAULT_SETTINGS.hotel_delivery_enabled,
    hotel_delivery_fee: DEFAULT_SETTINGS.hotel_delivery_fee,
    locations: DEFAULT_SETTINGS.locations,
    delivery_locations: DEFAULT_SETTINGS.delivery_locations
  };
  for (const [k, v] of Object.entries(v2Settings)) {
    upsertSetting.run(k, typeof v === "string" ? v : JSON.stringify(v));
  }
  const insRows = db.prepare("SELECT id, code FROM insurance_options ORDER BY sort_order ASC, id ASC").all();
  const updateIns = db.prepare(`
    UPDATE insurance_options
    SET name_fr = ?, name_en = ?, name_ar = ?, description_fr = ?, description_en = ?, description_ar = ?, daily_price = ?, coverage_details = ?, active = 1, sort_order = ?
    WHERE id = ?
  `);
  if (insRows[0]) {
    updateIns.run(
      "Assurance Normale",
      "Standard Insurance",
      "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0639\u0627\u062F\u064A",
      "Incluse dans le prix de la location \xB7 Franchise standard en cas de dommage",
      "Included in rental price \xB7 Standard deductible in case of damage",
      "\u0645\u0634\u0645\u0648\u0644 \u0641\u064A \u0633\u0639\u0631 \u0627\u0644\u0625\u064A\u062C\u0627\u0631 \xB7 \u062A\u062D\u0645\u0644 \u0642\u064A\u0627\u0633\u064A \u0641\u064A \u062D\u0627\u0644\u0629 \u0627\u0644\u0636\u0631\u0631",
      0,
      "Incluse dans le prix de la location|Franchise standard en cas de dommage",
      1,
      insRows[0].id
    );
  }
  if (insRows[1]) {
    updateIns.run(
      "Assurance Pro",
      "Pro Insurance",
      "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0627\u062D\u062A\u0631\u0627\u0641\u064A",
      "Franchise r\xE9duite \xB7 Couverture verre bris\xE9 et vol",
      "Reduced deductible \xB7 Glass breakage and theft coverage",
      "\u0645\u0628\u0644\u063A \u062A\u062D\u0645\u0644 \u0645\u062E\u0641\u0636 \xB7 \u062A\u063A\u0637\u064A\u0629 \u0643\u0633\u0631 \u0627\u0644\u0632\u062C\u0627\u062C \u0648\u0627\u0644\u0633\u0631\u0642\u0629",
      150,
      "Franchise r\xE9duite|Couverture verre bris\xE9 et vol",
      2,
      insRows[1].id
    );
  }
  if (insRows[2]) {
    updateIns.run(
      "Assurance Full",
      "Full Insurance",
      "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0634\u0627\u0645\u0644",
      "Couverture compl\xE8te \xB7 Franchise z\xE9ro \xB7 Assistance prioritaire 24h/7j",
      "Full coverage \xB7 Zero deductible \xB7 Priority 24/7 roadside assistance",
      "\u062A\u063A\u0637\u064A\u0629 \u0643\u0627\u0645\u0644\u0629 \xB7 \u0628\u062F\u0648\u0646 \u0645\u0628\u0644\u063A \u062A\u062D\u0645\u0644 \xB7 \u0645\u0633\u0627\u0639\u062F\u0629 \u0641\u0648\u0631\u064A\u0629 24/7",
      300,
      "Couverture compl\xE8te|Franchise z\xE9ro|Assistance prioritaire 24h/7j",
      3,
      insRows[2].id
    );
  }
  const alignExisting = [
    { slug: "range-rover-evoque-dynamic", name: "Range Rover Evoque", brand: "Land Rover", model: "Range Rover Evoque", year: 2022, category: "Luxe", daily_price: 1400, doors: 5, featured: 1 },
    { slug: "mercedes-classe-c-amg", name: "Mercedes C-Class 220d", brand: "Mercedes-Benz", model: "Classe C 220d", year: 2023, category: "Premium", daily_price: 900, doors: 4, featured: 1 },
    { slug: "volkswagen-t-roc-r-line", name: "Volkswagen T-Roc", brand: "Volkswagen", model: "T-Roc", year: 2022, category: "SUV", daily_price: 550, doors: 5, featured: 0 },
    { slug: "dacia-duster-prestige", name: "Dacia Duster 4x2", brand: "Dacia", model: "Duster", year: 2023, category: "SUV", daily_price: 450, doors: 5, featured: 1 },
    { slug: "renault-clio-5-techno", name: "Renault Clio 5", brand: "Renault", model: "Clio 5", year: 2023, category: "Compacte", daily_price: 300, doors: 5, featured: 1 },
    { slug: "peugeot-208-gt", name: "Kia Picanto", brand: "Kia", model: "Picanto", year: 2022, category: "\xC9conomique", daily_price: 250, doors: 5, featured: 0 }
  ];
  const updateVeh = db.prepare(`
    UPDATE vehicles
    SET name = ?, brand = ?, model = ?, year = ?, category = ?, daily_price = ?, doors = ?, featured = ?, active = 1
    WHERE slug = ?
  `);
  for (const v of alignExisting) {
    updateVeh.run(v.name, v.brand, v.model, v.year, v.category, v.daily_price, v.doors, v.featured, v.slug);
  }
  const extraVehicles = [
    {
      slug: "dacia-logan-essence",
      name: "Dacia Logan Essence",
      brand: "Dacia",
      model: "Logan",
      year: 2023,
      category: "\xC9conomique",
      daily_price: 250,
      transmission: "Manuelle",
      fuel_type: "Essence",
      seats: 5,
      doors: 4,
      luggage_capacity: 3,
      insurance_info: "Assurance responsabilit\xE9 civile incluse. Options Pro et Full disponibles.",
      description_fr: "Berline \xE9conomique fiable et spacieuse, id\xE9ale pour les trajets urbains et inter-villes au Maroc avec un grand coffre.",
      description_en: "Reliable and spacious economy sedan, ideal for city driving and intercity travel across Morocco with a large boot.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0633\u064A\u062F\u0627\u0646 \u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629 \u0645\u0648\u062B\u0648\u0642\u0629 \u0648\u0648\u0627\u0633\u0639\u0629\u060C \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u062A\u0646\u0642\u0644 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u062F\u064A\u0646\u0629 \u0648\u0628\u064A\u0646 \u0627\u0644\u0645\u062F\u0646 \u0627\u0644\u0645\u063A\u0631\u0628\u064A\u0629.",
      status: "available",
      license_plate: "18422-A-26",
      featured: 1,
      images: ["/src/assets/images/car_renault_clio_1795171194664.jpg"]
    },
    {
      slug: "hyundai-tucson",
      name: "Hyundai Tucson 2023",
      brand: "Hyundai",
      model: "Tucson",
      year: 2023,
      category: "SUV",
      daily_price: 600,
      transmission: "Automatique",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      insurance_info: "Assurance incluse, kilom\xE9trage illimit\xE9 d\xE8s 3 jours de location.",
      description_fr: "SUV familial moderne offrant un confort autoroutier sup\xE9rieur, aides \xE0 la conduite avanc\xE9es et grand espace passagers.",
      description_en: "Modern family SUV offering superior highway comfort, advanced driver assistance, and generous passenger space.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0639\u0627\u0626\u0644\u064A\u0629 \u062D\u062F\u064A\u062B\u0629 \u062A\u0648\u0641\u0631 \u0631\u0627\u062D\u0629 \u0641\u0627\u0626\u0642\u0629 \u0639\u0644\u0649 \u0627\u0644\u0637\u0631\u064A\u0642 \u0627\u0644\u0633\u0631\u064A\u0639 \u0648\u0645\u0633\u0627\u062D\u0629 \u0631\u062D\u0628\u0629 \u0644\u0644\u0631\u0643\u0627\u0628.",
      status: "available",
      license_plate: "62910-B-26",
      featured: 1,
      images: ["/src/assets/images/car_hyundai_tucson_1797072283902.jpg"]
    },
    {
      slug: "mercedes-e-class-200",
      name: "Mercedes E-Class 200",
      brand: "Mercedes-Benz",
      model: "Classe E 200",
      year: 2022,
      category: "Luxe",
      daily_price: 1200,
      transmission: "Automatique",
      fuel_type: "Diesel",
      seats: 5,
      doors: 4,
      luggage_capacity: 4,
      insurance_info: "Assurance incluse, couverture compl\xE8te Z\xE9ro Franchise disponible.",
      description_fr: "Grande routi\xE8re ex\xE9cutive Mercedes-Benz Classe E au raffinement absolu pour d\xE9placements d\u2019affaires et \xE9v\xE9nements VIP.",
      description_en: "Executive Mercedes-Benz E-Class luxury saloon crafted for business travel and VIP events across Morocco.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0645\u0631\u0633\u064A\u062F\u0633 \u0641\u0627\u062E\u0631\u0629 \u0645\u0646 \u0627\u0644\u0641\u0626\u0629 E \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0623\u0639\u0645\u0627\u0644 \u0648\u0627\u0644\u0645\u0646\u0627\u0633\u0628\u0627\u062A \u0627\u0644\u0631\u0627\u0642\u064A\u0629.",
      status: "available",
      license_plate: "90415-A-26",
      featured: 0,
      images: ["/src/assets/images/car_mercedes_c_class_1795171194376.jpg"]
    },
    {
      slug: "mercedes-vito-tourer-9",
      name: "Mercedes Vito Tourer 9 seats",
      brand: "Mercedes-Benz",
      model: "Vito Tourer",
      year: 2022,
      category: "Familiale",
      daily_price: 1e3,
      transmission: "Automatique",
      fuel_type: "Diesel",
      seats: 9,
      doors: 5,
      luggage_capacity: 6,
      insurance_info: "Assurance passagers incluse, id\xE9al transferts groupes et familles.",
      description_fr: "Minivan 9 places haut de gamme parfait pour les familles nombreuses, excursions priv\xE9es et transferts a\xE9roport.",
      description_en: "Premium 9-seater minivan perfect for large families, private excursions, and airport group transfers.",
      description_ar: "\u062D\u0627\u0641\u0644\u0629 \u0635\u063A\u064A\u0631\u0629 \u0641\u0627\u062E\u0631\u0629 \u0628\u0640 9 \u0645\u0642\u0627\u0639\u062F \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u0639\u0627\u0626\u0644\u0627\u062A \u0627\u0644\u0643\u0628\u064A\u0631\u0629 \u0648\u0627\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u062C\u0645\u0627\u0639\u064A\u0629 \u0648\u0627\u0644\u062A\u0648\u0635\u064A\u0644 \u0645\u0646 \u0627\u0644\u0645\u0637\u0627\u0631.",
      status: "available",
      license_plate: "77501-D-26",
      featured: 0,
      images: ["/src/assets/images/car_kia_carnival_1797072286298.jpg"]
    }
  ];
  const insertVeh = db.prepare(`
    INSERT OR IGNORE INTO vehicles
      (slug, name, brand, model, year, category, daily_price, transmission, fuel_type, seats, doors, air_conditioning, luggage_capacity, insurance_info, description_fr, description_en, description_ar, status, license_plate, featured, active, images_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const v of extraVehicles) {
    insertVeh.run(
      v.slug,
      v.name,
      v.brand,
      v.model,
      v.year,
      v.category,
      v.daily_price,
      v.transmission,
      v.fuel_type,
      v.seats,
      v.doors,
      v.luggage_capacity,
      v.insurance_info,
      v.description_fr,
      v.description_en,
      v.description_ar,
      v.status,
      v.license_plate,
      v.featured,
      JSON.stringify(v.images)
    );
  }
  upsertSetting.run("catalog_v2_synced", "1");
}
function ensureAllVehiclesAvailableSync() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'all_vehicles_available_v1'").get();
  if (already?.value === "1") return;
  db.prepare(
    `UPDATE maintenance_schedules
     SET status = 'completed'
     WHERE status IN ('scheduled', 'in_progress')`
  ).run();
  db.prepare(
    `UPDATE reservations
     SET status = 'completed', updated_at = datetime('now')
     WHERE status IN ('ongoing', 'confirmed', 'pending')`
  ).run();
  db.prepare(`DELETE FROM vehicle_availability`).run();
  db.prepare(
    `UPDATE vehicles
     SET status = 'available', active = 1, updated_at = datetime('now')`
  ).run();
  db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES ('all_vehicles_available_v1', '1', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
  ).run();
}
function ensureLocationsCleanedV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'locations_cleaned_v1'").get();
  if (already?.value === "1") return;
  const isRemovedAirport = (name) => /rabat-sal[eé]|tanger\s+ibn\s+batt?outa|f[eè]s-sa[iï]ss/i.test(name);
  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  const locRow = db.prepare("SELECT value FROM website_settings WHERE key = 'locations'").get();
  if (locRow) {
    try {
      const parsed = JSON.parse(locRow.value);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter((item) => typeof item === "string" && !isRemovedAirport(item));
        upsert.run("locations", JSON.stringify(filtered));
      }
    } catch {
      upsert.run("locations", JSON.stringify(DEFAULT_SETTINGS.locations));
    }
  }
  const delivRow = db.prepare("SELECT value FROM website_settings WHERE key = 'delivery_locations'").get();
  if (delivRow) {
    try {
      const parsed = JSON.parse(delivRow.value);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter(
          (item) => !item?.name || !isRemovedAirport(item.name)
        );
        upsert.run("delivery_locations", JSON.stringify(filtered));
      }
    } catch {
      upsert.run("delivery_locations", JSON.stringify(DEFAULT_SETTINGS.delivery_locations));
    }
  }
  upsert.run("locations_cleaned_v1", "1");
}
function ensureInsuranceTextV2() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'insurance_text_v2_synced'").get();
  if (already?.value === "1") return;
  const insRows = db.prepare("SELECT id, daily_price FROM insurance_options ORDER BY sort_order ASC, id ASC").all();
  const updateIns = db.prepare(`
    UPDATE insurance_options
    SET name_fr = ?, name_en = ?, name_ar = ?, description_fr = ?, description_en = ?, description_ar = ?, coverage_details = ?, active = 1, sort_order = ?
    WHERE id = ?
  `);
  if (insRows[0]) {
    updateIns.run(
      "Assurance Basique (Incluse)",
      "Basic Insurance (Included)",
      "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0623\u0633\u0627\u0633\u064A (\u0645\u0634\u0645\u0648\u0644)",
      "Incluse dans le prix de la location.",
      "Included in rental price.",
      "\u0645\u0634\u0645\u0648\u0644 \u0641\u064A \u0633\u0639\u0631 \u0627\u0644\u0643\u0631\u0627\u0621.",
      "Responsabilit\xE9 civile au tiers (TPL).|Couvre les dommages ou blessures caus\xE9s \xE0 autrui.|Le client paie une franchise en cas de dommages au v\xE9hicule lou\xE9.",
      1,
      insRows[0].id
    );
  }
  if (insRows[1]) {
    updateIns.run(
      "Assurance Standard (CDW)",
      "Standard Insurance (CDW)",
      "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0642\u064A\u0627\u0633\u064A (CDW)",
      "Option facultative.",
      "Optional upgrade.",
      "\u062A\u0631\u0642\u064A\u0629 \u0627\u062E\u062A\u064A\u0627\u0631\u064A\u0629.",
      "Exon\xE9ration en cas de dommages par collision (CDW).|R\xE9duit la responsabilit\xE9 financi\xE8re du client en cas de dommages au v\xE9hicule lou\xE9.|Une franchise peut s\u2019appliquer.|Certaines exclusions et conditions s\u2019appliquent.",
      2,
      insRows[1].id
    );
  }
  if (insRows[2]) {
    updateIns.run(
      "Assurance Premium (Protection Compl\xE8te)",
      "Premium Insurance (Full Protection)",
      "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0645\u0645\u064A\u0632 (\u062D\u0645\u0627\u064A\u0629 \u0634\u0627\u0645\u0644\u0629)",
      "Protection maximale.",
      "Maximum protection.",
      "\u0623\u0642\u0635\u0649 \u062F\u0631\u062C\u0627\u062A \u0627\u0644\u062D\u0645\u0627\u064A\u0629.",
      "Franchise r\xE9duite ou nulle, selon les conditions du contrat.|Peut couvrir le vol (TP).|Peut inclure le bris de glace, les pneus et l\u2019assistance routi\xE8re.|Soumis aux exclusions et conditions du contrat.",
      3,
      insRows[2].id
    );
  }
  db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES ('insurance_text_v2_synced', '1', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
  ).run();
}
function ensureInsuranceTextV3() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'insurance_text_v3_synced'").get();
  if (already?.value === "1") return;
  const insRows = db.prepare("SELECT id, daily_price FROM insurance_options ORDER BY sort_order ASC, id ASC").all();
  const updateIns = db.prepare(`
    UPDATE insurance_options
    SET name_fr = ?, name_en = ?, name_ar = ?, description_fr = ?, description_en = ?, description_ar = ?, coverage_details = ?, active = 1, sort_order = ?
    WHERE id = ?
  `);
  if (insRows[0]) {
    updateIns.run(
      "Assurance Basique (Incluse)",
      "Basic Insurance (Included)",
      "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0623\u0633\u0627\u0633\u064A (\u0645\u0634\u0645\u0648\u0644)",
      "Couverture essentielle incluse avec chaque location.",
      "Essential coverage included with every rental.",
      "\u062A\u063A\u0637\u064A\u0629 \u0623\u0633\u0627\u0633\u064A\u0629 \u0645\u0634\u0645\u0648\u0644\u0629 \u0645\u0639 \u0643\u0644 \u062D\u062C\u0632.",
      "Incluse dans le tarif de la location.|Protection responsabilit\xE9 civile aux tiers.|Couverture essentielle selon les termes du contrat d\u2019assurance.",
      1,
      insRows[0].id
    );
  }
  if (insRows[1]) {
    updateIns.run(
      "Assurance Standard (CDW)",
      "Standard Insurance (CDW)",
      "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0642\u064A\u0627\u0633\u064A (CDW)",
      "Protection renforc\xE9e pour conduire en toute confiance.",
      "Enhanced Protection for confident driving.",
      "\u062D\u0645\u0627\u064A\u0629 \u0645\u0639\u0632\u0632\u0629 \u0644\u0642\u064A\u0627\u062F\u0629 \u0628\u0643\u0644 \u062B\u0642\u0629.",
      "Protection compl\xE9mentaire contre les dommages au v\xE9hicule.|R\xE9duit la responsabilit\xE9 financi\xE8re du client de 50 %.|Protection renforc\xE9e.",
      2,
      insRows[1].id
    );
  }
  if (insRows[2]) {
    updateIns.run(
      "Assurance Premium (Protection Compl\xE8te)",
      "Premium Insurance (Full Protection)",
      "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0645\u0645\u064A\u0632 (\u062D\u0645\u0627\u064A\u0629 \u0634\u0627\u0645\u0644\u0629)",
      "Protection maximale pour voyager en toute confiance.",
      "Maximum Protection to travel with confidence.",
      "\u0623\u0642\u0635\u0649 \u062F\u0631\u062C\u0627\u062A \u0627\u0644\u062D\u0645\u0627\u064A\u0629 \u0644\u062A\u0633\u0627\u0641\u0631 \u0628\u0643\u0644 \u062B\u0642\u0629.",
      "Niveau de protection le plus \xE9lev\xE9 disponible.|Franchise nulle pour les dommages \xE9ligibles couverts.|Protection compl\xE9mentaire contre le vol, le bris de glace et les pneus, selon couverture.|Protection maximale.",
      3,
      insRows[2].id
    );
  }
  db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES ('insurance_text_v3_synced', '1', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
  ).run();
}
function ensureInsuranceTextV4() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'insurance_text_v4_synced'").get();
  if (already?.value === "1") return;
  const insRows = db.prepare("SELECT id FROM insurance_options ORDER BY sort_order ASC, id ASC").all();
  if (insRows[0]) {
    db.prepare("UPDATE insurance_options SET coverage_details = ? WHERE id = ?").run(
      "Couverture basique offerte.|Protection responsabilit\xE9 civile aux tiers.|Couverture essentielle selon les termes du contrat d\u2019assurance.",
      insRows[0].id
    );
  }
  db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES ('insurance_text_v4_synced', '1', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
  ).run();
}
function ensureHotelRiadLocationV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'hotel_riad_location_v1'").get();
  if (already?.value === "1") return;
  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  const isHotelEntry = (name) => /h[oô]tel|riad/i.test(name);
  const locRow = db.prepare("SELECT value FROM website_settings WHERE key = 'locations'").get();
  if (locRow) {
    try {
      const parsed = JSON.parse(locRow.value);
      if (Array.isArray(parsed)) {
        const hasHotel = parsed.some((item) => typeof item === "string" && isHotelEntry(item));
        if (!hasHotel) {
          upsert.run("locations", JSON.stringify([...parsed, "H\xF4tel / Riad"]));
        }
      }
    } catch {
      upsert.run("locations", JSON.stringify(DEFAULT_SETTINGS.locations));
    }
  }
  const delivRow = db.prepare("SELECT value FROM website_settings WHERE key = 'delivery_locations'").get();
  if (delivRow) {
    try {
      const parsed = JSON.parse(delivRow.value);
      if (Array.isArray(parsed)) {
        const hasHotel = parsed.some(
          (item) => item?.type === "H\xF4tel" || typeof item?.name === "string" && isHotelEntry(item.name)
        );
        if (!hasHotel) {
          upsert.run(
            "delivery_locations",
            JSON.stringify([
              ...parsed,
              { id: "loc-hotel", name: "H\xF4tel / Riad", type: "H\xF4tel", active: true }
            ])
          );
        }
      }
    } catch {
      upsert.run("delivery_locations", JSON.stringify(DEFAULT_SETTINGS.delivery_locations));
    }
  }
  upsert.run("hotel_riad_location_v1", "1");
}
function ensureBrandNameBnLocV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'brand_name_bnloc_v1'").get();
  if (already?.value === "1") return;
  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  );
  const agencyRow = db.prepare("SELECT value FROM website_settings WHERE key = 'agency_name'").get();
  if (!agencyRow || agencyRow.value === "B.N LOC") {
    upsert.run("agency_name", "BN.LOC");
  }
  const locRow = db.prepare("SELECT value FROM website_settings WHERE key = 'locations'").get();
  if (locRow) {
    try {
      const parsed = JSON.parse(locRow.value);
      if (Array.isArray(parsed)) {
        const updated = parsed.map(
          (item) => typeof item === "string" ? item.replace(/B\.N LOC/g, "BN.LOC") : item
        );
        upsert.run("locations", JSON.stringify(updated));
      }
    } catch {
    }
  }
  const delivRow = db.prepare("SELECT value FROM website_settings WHERE key = 'delivery_locations'").get();
  if (delivRow) {
    try {
      const parsed = JSON.parse(delivRow.value);
      if (Array.isArray(parsed)) {
        const updated = parsed.map(
          (item) => item && typeof item.name === "string" ? { ...item, name: item.name.replace(/B\.N LOC/g, "BN.LOC") } : item
        );
        upsert.run("delivery_locations", JSON.stringify(updated));
      }
    } catch {
    }
  }
  db.prepare("UPDATE admin_users SET name = 'Direction BN.LOC' WHERE name = 'Direction B.N LOC'").run();
  upsert.run("brand_name_bnloc_v1", "1");
}
function inferDefaultLocationFee(name, type) {
  const n = name.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (type === "Agence" || /\b(?:b\.?n\.?\s*loc|agence|agency)\b/.test(n)) return 0;
  if (type === "H\xF4tel" || /hotel|riad/.test(n)) return 0;
  if (type === "Gare" || /\b(?:gare|train\s*station)\b/.test(n)) return 0;
  if (/\b(?:casablanca|mohammed\s*v)\b/.test(n)) return 700;
  if (/\b(?:agadir|al\s*massira)\b/.test(n)) return 600;
  if (/\b(?:marrakech|menara)\b/.test(n) && /aeroport|airport/.test(n)) return 0;
  return 0;
}
function ensureLocationPricingV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'location_pricing_v1'").get();
  if (already?.value === "1") return;
  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  const delivRow = db.prepare("SELECT value FROM website_settings WHERE key = 'delivery_locations'").get();
  let items = [];
  if (delivRow) {
    try {
      const parsed = JSON.parse(delivRow.value);
      if (Array.isArray(parsed)) {
        items = parsed.filter((item) => item && typeof item.name === "string" && item.name.trim()).map((item, idx) => {
          const rawName = item.name.trim();
          const isHotel = item.type === "H\xF4tel" || /h[oô]tel|riad/i.test(rawName);
          const normalizedName = isHotel && /^h[oô]tel\s*\/\s*riad$/i.test(rawName) ? "H\xF4tel / Riad (Marrakech)" : rawName;
          const validType = item.type === "Agence" || item.type === "A\xE9roport" || item.type === "H\xF4tel" || item.type === "Gare" || item.type === "Ville" ? item.type : isHotel ? "H\xF4tel" : "A\xE9roport";
          return {
            id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `loc-${idx}`,
            name: normalizedName,
            type: validType,
            fee: inferDefaultLocationFee(normalizedName, validType),
            active: item.active !== false
          };
        });
      }
    } catch {
      items = [];
    }
  }
  if (items.length === 0) {
    items = [...DEFAULT_SETTINGS.delivery_locations];
  } else {
    const hasLocation = (matcher) => items.some((item) => matcher.test(item.name.toLowerCase()));
    if (!hasLocation(/\b(?:gare|train\s*station)\b/)) {
      items.push({
        id: "loc-train",
        name: "Gare de Marrakech",
        type: "Gare",
        fee: 100,
        active: true
      });
    }
    if (!hasLocation(/marrakech.*m[eé]nara|m[eé]nara/)) {
      items.push({
        id: "loc-rak",
        name: "A\xE9roport Marrakech Menara",
        type: "A\xE9roport",
        fee: 0,
        active: true
      });
    }
    if (!hasLocation(/casablanca|mohammed\s*v/)) {
      items.push({
        id: "loc-cmn",
        name: "A\xE9roport Mohammed V (Casablanca)",
        type: "A\xE9roport",
        fee: 800,
        active: true
      });
    }
    if (!hasLocation(/agadir|massira/)) {
      items.push({
        id: "loc-aga",
        name: "A\xE9roport Agadir Al Massira",
        type: "A\xE9roport",
        fee: 600,
        active: true
      });
    }
    if (!hasLocation(/h[oô]tel|riad/)) {
      items.push({
        id: "loc-hotel",
        name: "H\xF4tel / Riad (Marrakech)",
        type: "H\xF4tel",
        fee: 100,
        active: true
      });
    }
  }
  upsert.run("delivery_locations", JSON.stringify(items));
  upsert.run("locations", JSON.stringify(items.filter((l) => l.active).map((l) => l.name)));
  upsert.run("airport_delivery_fee", "0");
  upsert.run("hotel_delivery_fee", "0");
  upsert.run("location_pricing_v1", "1");
}
function ensureLocationPricingV2() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'location_pricing_v2'").get();
  if (already?.value === "1") return;
  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  const delivRow = db.prepare("SELECT value FROM website_settings WHERE key = 'delivery_locations'").get();
  let existing = [];
  if (delivRow) {
    try {
      const parsed = JSON.parse(delivRow.value);
      if (Array.isArray(parsed)) {
        existing = parsed.filter((item) => item && typeof item.name === "string" && item.name.trim());
      }
    } catch {
      existing = [];
    }
  }
  const standardOrder = ["loc-rak", "loc-hotel", "loc-train", "loc-agency", "loc-cmn", "loc-aga"];
  const standardIds = new Set(standardOrder);
  const updatedStandard = DEFAULT_SETTINGS.delivery_locations.map((defItem) => {
    const match = existing.find((item) => item.id === defItem.id);
    return {
      ...defItem,
      active: match ? match.active !== false : true
    };
  });
  const customLocations = existing.filter((item) => !standardIds.has(item.id)).map((item, idx) => ({
    id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `loc-custom-${idx}`,
    name: item.name.trim(),
    type: item.type || "A\xE9roport",
    fee: Number.isFinite(Number(item.fee)) && Number(item.fee) >= 0 ? Math.round(Number(item.fee)) : inferDefaultLocationFee(item.name, item.type),
    active: item.active !== false
  }));
  const merged = [...updatedStandard, ...customLocations];
  upsert.run("delivery_locations", JSON.stringify(merged));
  upsert.run("locations", JSON.stringify(merged.filter((l) => l.active).map((l) => l.name)));
  upsert.run("airport_delivery_fee", "0");
  upsert.run("hotel_delivery_fee", "0");
  upsert.run("location_pricing_v2", "1");
}
function normalizeModelToken(input) {
  return input.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}
function ensureFleet13AndTransmissionsV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'fleet_13_transmissions_v1'").get();
  if (already?.value === "1") return;
  const existingVehicles = db.prepare("SELECT id, name, brand, model, daily_price, transmission, total_quantity, status FROM vehicles").all();
  const insertTrans = db.prepare(`
    INSERT OR IGNORE INTO vehicle_transmissions
      (vehicle_id, transmission, enabled, daily_price, total_quantity, status, images_json)
    VALUES (?, ?, ?, ?, ?, ?, '[]')
  `);
  for (const v of existingVehicles) {
    const primary = v.transmission === "Manuelle" ? "Manuelle" : "Automatique";
    const secondary = primary === "Manuelle" ? "Automatique" : "Manuelle";
    const qty = Math.max(0, Math.floor(Number(v.total_quantity ?? 1)));
    insertTrans.run(v.id, primary, 1, Number(v.daily_price), qty, v.status || "available");
    insertTrans.run(v.id, secondary, 0, Number(v.daily_price), 0, "available");
  }
  db.prepare(`
    UPDATE reservations
    SET transmission = COALESCE(
      (SELECT v.transmission FROM vehicles v WHERE v.id = reservations.vehicle_id),
      'Automatique'
    )
    WHERE transmission = '' OR transmission IS NULL
  `).run();
  const fleet13Addons = [
    {
      matchTokens: ["renault kardian"],
      slug: "renault-kardian",
      name: "Renault Kardian",
      brand: "Renault",
      model: "Kardian",
      year: 2025,
      category: "SUV",
      fuel_type: "Essence",
      seats: 5,
      doors: 5,
      luggage_capacity: 3,
      license_plate: "31408-E-26",
      featured: 1,
      images: ["/src/assets/images/car_renault_clio_1795171194664.jpg"],
      insurance_info: "Assurance responsabilit\xE9 civile incluse. Options Standard et Premium disponibles.",
      description_fr: "Crossover urbain moderne offrant confort de conduite, \xE9cran tactile multim\xE9dia et agilit\xE9 sur toutes les routes du Maroc.",
      description_en: "Modern urban crossover offering driving comfort, multimedia touchscreen, and agility across Moroccan roads.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0643\u0631\u0648\u0633 \u0623\u0648\u0641\u0631 \u0639\u0635\u0631\u064A\u0629 \u0645\u0631\u064A\u062D\u0629 \u0648\u0645\u062C\u0647\u0632\u0629 \u0628\u0634\u0627\u0634\u0629 \u0648\u0633\u0627\u0626\u0637 \u0645\u062A\u0639\u062F\u062F\u0629 \u0648\u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u062A\u0646\u0642\u0644 \u0641\u064A \u0627\u0644\u0645\u063A\u0631\u0628.",
      transmissions: {
        Manuelle: { enabled: true, daily_price: 350, total_quantity: 1 },
        Automatique: { enabled: true, daily_price: 420, total_quantity: 1 }
      }
    },
    {
      matchTokens: ["dacia sandero"],
      slug: "dacia-sandero",
      name: "Dacia Sandero",
      brand: "Dacia",
      model: "Sandero",
      year: 2024,
      category: "\xC9conomique",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 3,
      license_plate: "42519-E-26",
      featured: 1,
      images: ["/src/assets/images/car_peugeot_208_1795171195386.jpg"],
      insurance_info: "Assurance incluse, consommation \xE9conomique pour ville et longs trajets.",
      description_fr: "Citadine polyvalente et \xE9conomique, appr\xE9ci\xE9e pour sa fiabilit\xE9, son confort et son excellent rapport qualit\xE9-prix.",
      description_en: "Versatile and economical hatchback praised for reliability, comfort, and exceptional value.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629 \u0648\u0639\u0645\u0644\u064A\u0629 \u062A\u062C\u0645\u0639 \u0628\u064A\u0646 \u0627\u0644\u0631\u0627\u062D\u0629 \u0648\u0627\u0644\u0645\u0648\u062B\u0648\u0642\u064A\u0629 \u0648\u0623\u0641\u0636\u0644 \u0642\u064A\u0645\u0629 \u0645\u0642\u0627\u0628\u0644 \u0627\u0644\u0633\u0639\u0631.",
      transmissions: {
        Manuelle: { enabled: true, daily_price: 260, total_quantity: 1 },
        Automatique: { enabled: true, daily_price: 320, total_quantity: 1 }
      }
    },
    {
      matchTokens: ["dacia jogger"],
      slug: "dacia-jogger",
      name: "Dacia Jogger",
      brand: "Dacia",
      model: "Jogger",
      year: 2024,
      category: "Familiale",
      fuel_type: "Diesel",
      seats: 7,
      doors: 5,
      luggage_capacity: 5,
      license_plate: "53620-E-26",
      featured: 1,
      images: ["/src/assets/images/car_dacia_duster_1795171236433.jpg"],
      insurance_info: "Assurance incluse, id\xE9ale familles et bagages volumineux.",
      description_fr: "Break familial spacieux 7 places avec grand volume de chargement pour vos voyages en famille ou entre amis.",
      description_en: "Spacious 7-seater family wagon with generous luggage room for group road trips across Morocco.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0639\u0627\u0626\u0644\u064A\u0629 \u0648\u0627\u0633\u0639\u0629 \u0628\u0640 7 \u0645\u0642\u0627\u0639\u062F \u0648\u0635\u0646\u062F\u0648\u0642 \u0623\u0645\u062A\u0639\u0629 \u0643\u0628\u064A\u0631 \u0644\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0639\u0627\u0626\u0644\u064A\u0629.",
      transmissions: {
        Manuelle: { enabled: true, daily_price: 450, total_quantity: 1 },
        Automatique: { enabled: false, daily_price: 520, total_quantity: 0 }
      }
    },
    {
      matchTokens: ["hyundai accent"],
      slug: "hyundai-accent",
      name: "Hyundai Accent",
      brand: "Hyundai",
      model: "Accent",
      year: 2024,
      category: "Berline",
      fuel_type: "Essence",
      seats: 5,
      doors: 4,
      luggage_capacity: 3,
      license_plate: "64731-E-26",
      featured: 0,
      images: ["/src/assets/images/car_mercedes_c_class_1795171194376.jpg"],
      insurance_info: "Assurance incluse, berline fluide pour d\xE9placements pro et tourisme.",
      description_fr: "Berline \xE9l\xE9gante et silencieuse dot\xE9e d\u2019un habitacle confortable et d\u2019un grand coffre.",
      description_en: "Sleek and quiet sedan featuring a comfortable cabin and generous boot space.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0633\u064A\u062F\u0627\u0646 \u0623\u0646\u064A\u0642\u0629 \u0648\u0647\u0627\u062F\u0626\u0629 \u0628\u0645\u0642\u0635\u0648\u0631\u0629 \u0645\u0631\u064A\u062D\u0629 \u0648\u0635\u0646\u062F\u0648\u0642 \u0623\u0645\u062A\u0639\u0629 \u0648\u0627\u0633\u0639.",
      transmissions: {
        Manuelle: { enabled: true, daily_price: 320, total_quantity: 1 },
        Automatique: { enabled: true, daily_price: 370, total_quantity: 1 }
      }
    },
    {
      matchTokens: ["hyundai creta"],
      slug: "hyundai-creta",
      name: "Hyundai Creta",
      brand: "Hyundai",
      model: "Creta",
      year: 2024,
      category: "SUV",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: "75842-E-26",
      featured: 1,
      images: ["/src/assets/images/car_vw_troc_1795171201192.jpg"],
      insurance_info: "Assurance incluse, confort SUV urbain et autoroute.",
      description_fr: "SUV compact raffin\xE9 combinant position de conduite haute, technologies embarqu\xE9es et sobri\xE9t\xE9.",
      description_en: "Refined compact SUV combining elevated driving position, modern tech, and efficiency.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0645\u062F\u0645\u062C\u0629 \u062A\u062C\u0645\u0639 \u0628\u064A\u0646 \u0648\u0636\u0639\u064A\u0629 \u0627\u0644\u0642\u064A\u0627\u062F\u0629 \u0627\u0644\u0645\u0631\u062A\u0641\u0639\u0629 \u0648\u0627\u0644\u062A\u062C\u0647\u064A\u0632\u0627\u062A \u0627\u0644\u062D\u062F\u064A\u062B\u0629.",
      transmissions: {
        Manuelle: { enabled: true, daily_price: 480, total_quantity: 1 },
        Automatique: { enabled: true, daily_price: 550, total_quantity: 1 }
      }
    },
    {
      matchTokens: ["hyundai grand i10", "grand i10"],
      slug: "hyundai-grand-i10",
      name: "Hyundai Grand i10",
      brand: "Hyundai",
      model: "Grand i10",
      year: 2024,
      category: "\xC9conomique",
      fuel_type: "Essence",
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: "86953-E-26",
      featured: 0,
      images: ["/src/assets/images/car_renault_clio_1795171194664.jpg"],
      insurance_info: "Assurance incluse, id\xE9ale d\xE9placements urbains.",
      description_fr: "Citadine agile et tr\xE8s facile \xE0 stationner en ville avec climatisation performante et faible consommation.",
      description_en: "Agile city hatchback, effortless to park with strong air conditioning and low fuel consumption.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0645\u062F\u064A\u0646\u0629 \u0645\u0631\u0646\u0629 \u0648\u0633\u0647\u0644\u0629 \u0627\u0644\u0631\u0643\u0646 \u0645\u0639 \u062A\u0643\u064A\u064A\u0641 \u0645\u0645\u062A\u0627\u0632 \u0648\u0627\u0633\u062A\u0647\u0644\u0627\u0643 \u0645\u0646\u062E\u0641\u0636 \u0644\u0644\u0648\u0642\u0648\u062F.",
      transmissions: {
        Manuelle: { enabled: true, daily_price: 240, total_quantity: 1 },
        Automatique: { enabled: true, daily_price: 290, total_quantity: 1 }
      }
    },
    {
      matchTokens: ["kia sportage"],
      slug: "kia-sportage",
      name: "Kia Sportage",
      brand: "Kia",
      model: "Sportage",
      year: 2024,
      category: "SUV",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: "97064-E-26",
      featured: 1,
      images: ["/src/assets/images/car_vw_troc_1795171201192.jpg"],
      insurance_info: "Assurance incluse, kilom\xE9trage illimit\xE9 d\xE8s 3 jours.",
      description_fr: "SUV familial premium au style affirm\xE9, id\xE9al pour les longs trajets \xE0 travers le Maroc dans un confort optimal.",
      description_en: "Bold premium family SUV tailored for comfortable long-distance journeys across Morocco.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0639\u0627\u0626\u0644\u064A\u0629 \u0641\u0627\u062E\u0631\u0629 \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0637\u0648\u064A\u0644\u0629 \u0639\u0628\u0631 \u0627\u0644\u0645\u063A\u0631\u0628 \u0628\u0623\u0639\u0644\u0649 \u062F\u0631\u062C\u0627\u062A \u0627\u0644\u0631\u0627\u062D\u0629.",
      transmissions: {
        Manuelle: { enabled: false, daily_price: 580, total_quantity: 0 },
        Automatique: { enabled: true, daily_price: 650, total_quantity: 1 }
      }
    },
    {
      matchTokens: ["kia carnival"],
      slug: "kia-carnival",
      name: "Kia Carnival",
      brand: "Kia",
      model: "Carnival",
      year: 2024,
      category: "Familiale",
      fuel_type: "Diesel",
      seats: 7,
      doors: 5,
      luggage_capacity: 6,
      license_plate: "18175-E-26",
      featured: 1,
      images: ["/src/assets/images/hero_morocco_luxury_car_1795171193880.jpg"],
      insurance_info: "Assurance passagers incluse, grand monospace VIP.",
      description_fr: "Grand monospace haut de gamme \xE0 7 places offrant espace salon, confort grand tourisme et grand coffre.",
      description_en: "Executive 7-seater MPV offering lounge-like space, grand-touring comfort, and large luggage capacity.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0639\u0627\u0626\u0644\u064A\u0629 \u0641\u0627\u062E\u0631\u0629 \u0628\u0640 7 \u0645\u0642\u0627\u0639\u062F \u062A\u0648\u0641\u0631 \u0645\u0633\u0627\u062D\u0629 \u0631\u062D\u0628\u0629 \u0648\u0631\u0627\u062D\u0629 \u0641\u0627\u0626\u0642\u0629 \u0644\u0644\u0631\u062D\u0644\u0627\u062A \u0648\u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A.",
      transmissions: {
        Manuelle: { enabled: false, daily_price: 850, total_quantity: 0 },
        Automatique: { enabled: true, daily_price: 950, total_quantity: 1 }
      }
    },
    {
      matchTokens: ["peugeot 208"],
      slug: "peugeot-208-allure",
      name: "Peugeot 208",
      brand: "Peugeot",
      model: "208",
      year: 2024,
      category: "Compacte",
      fuel_type: "Essence",
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: "29286-E-26",
      featured: 1,
      images: ["/src/assets/images/car_peugeot_208_1795171195386.jpg"],
      insurance_info: "Assurance incluse, assistance 24h/24.",
      description_fr: "Citadine moderne au design dynamique avec poste de conduite i-Cockpit, disponible en bo\xEEte manuelle ou automatique.",
      description_en: "Modern dynamic hatchback with Peugeot i-Cockpit, available in both manual and automatic transmissions.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0645\u062F\u064A\u0646\u0629 \u0639\u0635\u0631\u064A\u0629 \u0628\u062A\u0635\u0645\u064A\u0645 \u062C\u0630\u0627\u0628 \u0645\u062A\u0648\u0641\u0631\u0629 \u0628\u0646\u0627\u0642\u0644 \u062D\u0631\u0643\u0629 \u064A\u062F\u0648\u064A \u0623\u0648 \u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643\u064A.",
      transmissions: {
        Manuelle: { enabled: true, daily_price: 300, total_quantity: 1 },
        Automatique: { enabled: true, daily_price: 360, total_quantity: 1 }
      }
    }
  ];
  const insertVeh = db.prepare(`
    INSERT INTO vehicles
      (slug, name, brand, model, year, category, daily_price, transmission, fuel_type, seats, doors, air_conditioning, luggage_capacity, insurance_info, description_fr, description_en, description_ar, status, license_plate, featured, active, total_quantity, images_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 'available', ?, ?, 1, ?, ?)
  `);
  const existingTokens = existingVehicles.map((v) => ({
    id: v.id,
    nameNorm: normalizeModelToken(v.name),
    brandModelNorm: normalizeModelToken(`${v.brand} ${v.model}`)
  }));
  for (const item of fleet13Addons) {
    const alreadyExists = existingTokens.some(
      (ev) => item.matchTokens.some(
        (tok) => ev.nameNorm.includes(tok) || ev.brandModelNorm.includes(tok)
      )
    );
    if (alreadyExists) continue;
    const man = item.transmissions.Manuelle;
    const auto = item.transmissions.Automatique;
    const defaultTrans = man.enabled ? "Manuelle" : "Automatique";
    const enabledPrices = [man, auto].filter((t) => t.enabled).map((t) => t.daily_price);
    const minPrice = enabledPrices.length > 0 ? Math.min(...enabledPrices) : man.daily_price;
    const totalQty = (man.enabled ? man.total_quantity : 0) + (auto.enabled ? auto.total_quantity : 0);
    const info = insertVeh.run(
      item.slug,
      item.name,
      item.brand,
      item.model,
      item.year,
      item.category,
      minPrice,
      defaultTrans,
      item.fuel_type,
      item.seats,
      item.doors,
      item.luggage_capacity,
      item.insurance_info,
      item.description_fr,
      item.description_en,
      item.description_ar,
      item.license_plate,
      item.featured,
      totalQty,
      JSON.stringify(item.images)
    );
    const newId = Number(info.lastInsertRowid);
    insertTrans.run(
      newId,
      "Manuelle",
      man.enabled ? 1 : 0,
      man.daily_price,
      man.total_quantity,
      "available"
    );
    insertTrans.run(
      newId,
      "Automatique",
      auto.enabled ? 1 : 0,
      auto.daily_price,
      auto.total_quantity,
      "available"
    );
    recomputeVehicleSummaryFromTransmissions(newId);
    syncVehicleAvailabilityAndStatus(newId);
  }
  db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES ('fleet_13_transmissions_v1', '1', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
  ).run();
}
function ensureFleet13OnlyReplaceV2() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'fleet_13_only_v2'").get();
  if (already?.value === "1") return;
  const TARGET_FLEET_13 = [
    {
      matchTokens: ["renault clio 5", "clio 5"],
      slug: "renault-clio-5-techno",
      name: "Renault Clio 5",
      brand: "Renault",
      model: "Clio 5",
      year: 2024,
      category: "Compacte",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: "21873-B-26",
      featured: 1,
      images: ["/src/assets/images/car_renault_clio_1795171194664.jpg"],
      insurance_info: "Assurance incluse, consommation ultra-\xE9conomique",
      description_fr: "Compacte polyvalente, \xE9conomique et confortable. Parfaite pour les d\xE9placements urbains et inter-villes au Maroc.",
      description_en: "Economical and comfortable compact hatchback\u2014ideal for city and intercity trips across Morocco.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0645\u062F\u0645\u062C\u0629 \u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629 \u0648\u0645\u0631\u064A\u062D\u0629\u060C \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u062A\u0646\u0642\u0644 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u062F\u064A\u0646\u0629 \u0648\u0628\u064A\u0646 \u0627\u0644\u0645\u062F\u0646 \u0627\u0644\u0645\u063A\u0631\u0628\u064A\u0629.",
      manual_price: 300,
      auto_price: 350
    },
    {
      matchTokens: ["renault kardian"],
      slug: "renault-kardian",
      name: "Renault Kardian",
      brand: "Renault",
      model: "Kardian",
      year: 2025,
      category: "SUV",
      fuel_type: "Essence",
      seats: 5,
      doors: 5,
      luggage_capacity: 3,
      license_plate: "31408-E-26",
      featured: 1,
      images: ["/src/assets/images/car_renault_clio_1795171194664.jpg"],
      insurance_info: "Assurance responsabilit\xE9 civile incluse. Options Standard et Premium disponibles.",
      description_fr: "Crossover urbain moderne offrant confort de conduite, \xE9cran tactile multim\xE9dia et agilit\xE9 sur toutes les routes du Maroc.",
      description_en: "Modern urban crossover offering driving comfort, multimedia touchscreen, and agility across Moroccan roads.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0643\u0631\u0648\u0633 \u0623\u0648\u0641\u0631 \u0639\u0635\u0631\u064A\u0629 \u0645\u0631\u064A\u062D\u0629 \u0648\u0645\u062C\u0647\u0632\u0629 \u0628\u0634\u0627\u0634\u0629 \u0648\u0633\u0627\u0626\u0637 \u0645\u062A\u0639\u062F\u062F\u0629 \u0648\u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u062A\u0646\u0642\u0644 \u0641\u064A \u0627\u0644\u0645\u063A\u0631\u0628.",
      manual_price: 350,
      auto_price: 420
    },
    {
      matchTokens: ["dacia duster"],
      slug: "dacia-duster-prestige",
      name: "Dacia Duster",
      brand: "Dacia",
      model: "Duster",
      year: 2024,
      category: "SUV",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: "30945-D-26",
      featured: 1,
      images: ["/src/assets/images/car_dacia_duster_1795171236433.jpg"],
      insurance_info: "Assurance incluse, id\xE9al routes de l\u2019Atlas et longs trajets",
      description_fr: "SUV robuste et polyvalent avec garde au sol g\xE9n\xE9reuse, grand coffre et faible consommation diesel.",
      description_en: "Robust and versatile SUV with generous ground clearance, spacious trunk, and efficient diesel economy.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0642\u0648\u064A\u0629 \u0648\u0645\u062A\u0639\u062F\u062F\u0629 \u0627\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645\u0627\u062A \u0628\u0645\u0633\u0627\u062D\u0629 \u0648\u0627\u0633\u0639\u0629 \u0648\u0627\u0642\u062A\u0635\u0627\u062F \u0641\u064A \u0627\u0633\u062A\u0647\u0644\u0627\u0643 \u0627\u0644\u0648\u0642\u0648\u062F.",
      manual_price: 450,
      auto_price: 520
    },
    {
      matchTokens: ["dacia sandero"],
      slug: "dacia-sandero",
      name: "Dacia Sandero",
      brand: "Dacia",
      model: "Sandero",
      year: 2024,
      category: "\xC9conomique",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 3,
      license_plate: "42519-E-26",
      featured: 1,
      images: ["/src/assets/images/car_peugeot_208_1795171195386.jpg"],
      insurance_info: "Assurance incluse, consommation \xE9conomique pour ville et longs trajets.",
      description_fr: "Citadine polyvalente et \xE9conomique, appr\xE9ci\xE9e pour sa fiabilit\xE9, son confort et son excellent rapport qualit\xE9-prix.",
      description_en: "Versatile and economical hatchback praised for reliability, comfort, and exceptional value.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629 \u0648\u0639\u0645\u0644\u064A\u0629 \u062A\u062C\u0645\u0639 \u0628\u064A\u0646 \u0627\u0644\u0631\u0627\u062D\u0629 \u0648\u0627\u0644\u0645\u0648\u062B\u0648\u0642\u064A\u0629 \u0648\u0623\u0641\u0636\u0644 \u0642\u064A\u0645\u0629 \u0645\u0642\u0627\u0628\u0644 \u0627\u0644\u0633\u0639\u0631.",
      manual_price: 260,
      auto_price: 320
    },
    {
      matchTokens: ["dacia jogger"],
      slug: "dacia-jogger",
      name: "Dacia Jogger",
      brand: "Dacia",
      model: "Jogger",
      year: 2024,
      category: "Familiale",
      fuel_type: "Diesel",
      seats: 7,
      doors: 5,
      luggage_capacity: 5,
      license_plate: "53620-E-26",
      featured: 1,
      images: ["/src/assets/images/car_dacia_duster_1795171236433.jpg"],
      insurance_info: "Assurance incluse, id\xE9ale familles et bagages volumineux.",
      description_fr: "Break familial spacieux 7 places avec grand volume de chargement pour vos voyages en famille ou entre amis.",
      description_en: "Spacious 7-seater family wagon with generous luggage room for group road trips across Morocco.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0639\u0627\u0626\u0644\u064A\u0629 \u0648\u0627\u0633\u0639\u0629 \u0628\u0640 7 \u0645\u0642\u0627\u0639\u062F \u0648\u0635\u0646\u062F\u0648\u0642 \u0623\u0645\u062A\u0639\u0629 \u0643\u0628\u064A\u0631 \u0644\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0639\u0627\u0626\u0644\u064A\u0629.",
      manual_price: 450,
      auto_price: 520
    },
    {
      matchTokens: ["hyundai accent"],
      slug: "hyundai-accent",
      name: "Hyundai Accent",
      brand: "Hyundai",
      model: "Accent",
      year: 2024,
      category: "Berline",
      fuel_type: "Essence",
      seats: 5,
      doors: 4,
      luggage_capacity: 3,
      license_plate: "64731-E-26",
      featured: 0,
      images: ["/src/assets/images/car_mercedes_c_class_1795171194376.jpg"],
      insurance_info: "Assurance incluse, berline fluide pour d\xE9placements pro et tourisme.",
      description_fr: "Berline \xE9l\xE9gante et silencieuse dot\xE9e d\u2019un habitacle confortable et d\u2019un grand coffre.",
      description_en: "Sleek and quiet sedan featuring a comfortable cabin and generous boot space.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0633\u064A\u062F\u0627\u0646 \u0623\u0646\u064A\u0642\u0629 \u0648\u0647\u0627\u062F\u0626\u0629 \u0628\u0645\u0642\u0635\u0648\u0631\u0629 \u0645\u0631\u064A\u062D\u0629 \u0648\u0635\u0646\u062F\u0648\u0642 \u0623\u0645\u062A\u0639\u0629 \u0648\u0627\u0633\u0639.",
      manual_price: 320,
      auto_price: 370
    },
    {
      matchTokens: ["hyundai creta"],
      slug: "hyundai-creta",
      name: "Hyundai Creta",
      brand: "Hyundai",
      model: "Creta",
      year: 2024,
      category: "SUV",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: "75842-E-26",
      featured: 1,
      images: ["/src/assets/images/car_vw_troc_1795171201192.jpg"],
      insurance_info: "Assurance incluse, confort SUV urbain et autoroute.",
      description_fr: "SUV compact raffin\xE9 combinant position de conduite haute, technologies embarqu\xE9es et sobri\xE9t\xE9.",
      description_en: "Refined compact SUV combining elevated driving position, modern tech, and efficiency.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0645\u062F\u0645\u062C\u0629 \u062A\u062C\u0645\u0639 \u0628\u064A\u0646 \u0648\u0636\u0639\u064A\u0629 \u0627\u0644\u0642\u064A\u0627\u062F\u0629 \u0627\u0644\u0645\u0631\u062A\u0641\u0639\u0629 \u0648\u0627\u0644\u062A\u062C\u0647\u064A\u0632\u0627\u062A \u0627\u0644\u062D\u062F\u064A\u062B\u0629.",
      manual_price: 480,
      auto_price: 550
    },
    {
      matchTokens: ["hyundai tucson"],
      slug: "hyundai-tucson",
      name: "Hyundai Tucson",
      brand: "Hyundai",
      model: "Tucson",
      year: 2024,
      category: "SUV",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: "62910-B-26",
      featured: 1,
      images: ["/src/assets/images/car_vw_troc_1795171201192.jpg"],
      insurance_info: "Assurance incluse, kilom\xE9trage illimit\xE9 d\xE8s 3 jours de location.",
      description_fr: "SUV familial moderne offrant un confort autoroutier sup\xE9rieur, aides \xE0 la conduite avanc\xE9es et grand espace passagers.",
      description_en: "Modern family SUV offering superior highway comfort, advanced driver assistance, and generous passenger space.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0639\u0627\u0626\u0644\u064A\u0629 \u062D\u062F\u064A\u062B\u0629 \u062A\u0648\u0641\u0631 \u0631\u0627\u062D\u0629 \u0641\u0627\u0626\u0642\u0629 \u0639\u0644\u0649 \u0627\u0644\u0637\u0631\u064A\u0642 \u0627\u0644\u0633\u0631\u064A\u0639 \u0648\u0645\u0633\u0627\u062D\u0629 \u0631\u062D\u0628\u0629 \u0644\u0644\u0631\u0643\u0627\u0628.",
      manual_price: 540,
      auto_price: 600
    },
    {
      matchTokens: ["hyundai grand i10", "grand i10"],
      slug: "hyundai-grand-i10",
      name: "Hyundai Grand i10",
      brand: "Hyundai",
      model: "Grand i10",
      year: 2024,
      category: "\xC9conomique",
      fuel_type: "Essence",
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: "86953-E-26",
      featured: 0,
      images: ["/src/assets/images/car_renault_clio_1795171194664.jpg"],
      insurance_info: "Assurance incluse, id\xE9ale d\xE9placements urbains.",
      description_fr: "Citadine agile et tr\xE8s facile \xE0 stationner en ville avec climatisation performante et faible consommation.",
      description_en: "Agile city hatchback, effortless to park with strong air conditioning and low fuel consumption.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0645\u062F\u064A\u0646\u0629 \u0645\u0631\u0646\u0629 \u0648\u0633\u0647\u0644\u0629 \u0627\u0644\u0631\u0643\u0646 \u0645\u0639 \u062A\u0643\u064A\u064A\u0641 \u0645\u0645\u062A\u0627\u0632 \u0648\u0627\u0633\u062A\u0647\u0644\u0627\u0643 \u0645\u0646\u062E\u0641\u0636 \u0644\u0644\u0648\u0642\u0648\u062F.",
      manual_price: 240,
      auto_price: 290
    },
    {
      matchTokens: ["kia picanto"],
      slug: "kia-picanto",
      name: "Kia Picanto",
      brand: "Kia",
      model: "Picanto",
      year: 2024,
      category: "\xC9conomique",
      fuel_type: "Essence",
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: "84210-A-26",
      featured: 0,
      images: ["/src/assets/images/car_peugeot_208_1795171195386.jpg"],
      insurance_info: "Assurance incluse, assistance 24h/24",
      description_fr: "Citadine compacte, \xE9conomique et maniable pour vos d\xE9placements quotidiens en ville.",
      description_en: "Compact, economical and nimble hatchback ideal for city driving.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0645\u062F\u064A\u0646\u0629 \u0645\u062F\u0645\u062C\u0629 \u0648\u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629 \u0648\u0633\u0647\u0644\u0629 \u0627\u0644\u0642\u064A\u0627\u062F\u0629 \u0644\u0644\u062A\u0646\u0642\u0644 \u0627\u0644\u064A\u0648\u0645\u064A.",
      manual_price: 220,
      auto_price: 250
    },
    {
      matchTokens: ["kia sportage"],
      slug: "kia-sportage",
      name: "Kia Sportage",
      brand: "Kia",
      model: "Sportage",
      year: 2024,
      category: "SUV",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: "97064-E-26",
      featured: 1,
      images: ["/src/assets/images/car_vw_troc_1795171201192.jpg"],
      insurance_info: "Assurance incluse, kilom\xE9trage illimit\xE9 d\xE8s 3 jours.",
      description_fr: "SUV familial premium au style affirm\xE9, id\xE9al pour les longs trajets \xE0 travers le Maroc dans un confort optimal.",
      description_en: "Bold premium family SUV tailored for comfortable long-distance journeys across Morocco.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0639\u0627\u0626\u0644\u064A\u0629 \u0641\u0627\u062E\u0631\u0629 \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0637\u0648\u064A\u0644\u0629 \u0639\u0628\u0631 \u0627\u0644\u0645\u063A\u0631\u0628 \u0628\u0623\u0639\u0644\u0649 \u062F\u0631\u062C\u0627\u062A \u0627\u0644\u0631\u0627\u062D\u0629.",
      manual_price: 580,
      auto_price: 650
    },
    {
      matchTokens: ["kia carnival"],
      slug: "kia-carnival",
      name: "Kia Carnival",
      brand: "Kia",
      model: "Carnival",
      year: 2024,
      category: "Familiale",
      fuel_type: "Diesel",
      seats: 7,
      doors: 5,
      luggage_capacity: 6,
      license_plate: "18175-E-26",
      featured: 1,
      images: ["/src/assets/images/hero_morocco_luxury_car_1795171193880.jpg"],
      insurance_info: "Assurance passagers incluse, grand monospace VIP.",
      description_fr: "Grand monospace haut de gamme \xE0 7 places offrant espace salon, confort grand tourisme et grand coffre.",
      description_en: "Executive 7-seater MPV offering lounge-like space, grand-touring comfort, and large luggage capacity.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0639\u0627\u0626\u0644\u064A\u0629 \u0641\u0627\u062E\u0631\u0629 \u0628\u0640 7 \u0645\u0642\u0627\u0639\u062F \u062A\u0648\u0641\u0631 \u0645\u0633\u0627\u062D\u0629 \u0631\u062D\u0628\u0629 \u0648\u0631\u0627\u062D\u0629 \u0641\u0627\u0626\u0642\u0629 \u0644\u0644\u0631\u062D\u0644\u0627\u062A \u0648\u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A.",
      manual_price: 850,
      auto_price: 950
    },
    {
      matchTokens: ["peugeot 208"],
      slug: "peugeot-208-allure",
      name: "Peugeot 208",
      brand: "Peugeot",
      model: "208",
      year: 2024,
      category: "Compacte",
      fuel_type: "Essence",
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: "29286-E-26",
      featured: 1,
      images: ["/src/assets/images/car_peugeot_208_1795171195386.jpg"],
      insurance_info: "Assurance incluse, assistance 24h/24.",
      description_fr: "Citadine moderne au design dynamique avec poste de conduite i-Cockpit, disponible en bo\xEEte manuelle ou automatique.",
      description_en: "Modern dynamic hatchback with Peugeot i-Cockpit, available in both manual and automatic transmissions.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0645\u062F\u064A\u0646\u0629 \u0639\u0635\u0631\u064A\u0629 \u0628\u062A\u0635\u0645\u064A\u0645 \u062C\u0630\u0627\u0628 \u0645\u062A\u0648\u0641\u0631\u0629 \u0628\u0646\u0627\u0642\u0644 \u062D\u0631\u0643\u0629 \u064A\u062F\u0648\u064A \u0623\u0648 \u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643\u064A.",
      manual_price: 300,
      auto_price: 360
    }
  ];
  db.transaction(() => {
    const existingRows = db.prepare("SELECT * FROM vehicles ORDER BY id ASC").all();
    const keepIds = /* @__PURE__ */ new Set();
    const insertVeh = db.prepare(`
      INSERT INTO vehicles
        (slug, name, brand, model, year, category, daily_price, transmission, fuel_type, seats, doors, air_conditioning, luggage_capacity, insurance_info, description_fr, description_en, description_ar, status, license_plate, featured, active, total_quantity, images_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Manuelle', ?, ?, ?, 1, ?, ?, ?, ?, ?, 'available', ?, ?, 1, 2, ?)
    `);
    const upsertTrans = db.prepare(`
      INSERT INTO vehicle_transmissions
        (vehicle_id, transmission, enabled, daily_price, total_quantity, status, images_json, updated_at)
      VALUES (?, ?, 1, ?, ?, 'available', '[]', datetime('now'))
      ON CONFLICT(vehicle_id, transmission) DO UPDATE SET
        enabled = 1,
        daily_price = excluded.daily_price,
        total_quantity = excluded.total_quantity,
        updated_at = datetime('now')
    `);
    for (const spec of TARGET_FLEET_13) {
      const matches = existingRows.filter((row) => {
        const nameNorm = normalizeModelToken(String(row.name || ""));
        const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
        return spec.matchTokens.some((tok) => nameNorm.includes(tok) || bmNorm.includes(tok));
      });
      let targetId;
      if (matches.length > 0) {
        const primary = matches[0];
        targetId = Number(primary.id);
        keepIds.add(targetId);
        db.prepare(
          `UPDATE vehicles SET name = ?, brand = ?, model = ?, active = 1, updated_at = datetime('now') WHERE id = ?`
        ).run(spec.name, spec.brand, spec.model, targetId);
        for (let i = 1; i < matches.length; i++) {
          const dupId = Number(matches[i].id);
          db.prepare("UPDATE reservations SET vehicle_id = ? WHERE vehicle_id = ?").run(targetId, dupId);
          db.prepare("UPDATE maintenance_schedules SET vehicle_id = ? WHERE vehicle_id = ?").run(targetId, dupId);
          db.prepare("DELETE FROM vehicle_availability WHERE vehicle_id = ?").run(dupId);
          db.prepare("DELETE FROM vehicle_transmissions WHERE vehicle_id = ?").run(dupId);
          db.prepare("DELETE FROM vehicles WHERE id = ?").run(dupId);
        }
      } else {
        const info = insertVeh.run(
          spec.slug,
          spec.name,
          spec.brand,
          spec.model,
          spec.year,
          spec.category,
          spec.manual_price,
          spec.fuel_type,
          spec.seats,
          spec.doors,
          spec.luggage_capacity,
          spec.insurance_info,
          spec.description_fr,
          spec.description_en,
          spec.description_ar,
          spec.license_plate,
          spec.featured,
          JSON.stringify(spec.images)
        );
        targetId = Number(info.lastInsertRowid);
        keepIds.add(targetId);
      }
      const curOpts = getVehicleTransmissionsMap([targetId]).get(targetId) || [];
      const curMan = curOpts.find((o) => o.transmission === "Manuelle");
      const curAuto = curOpts.find((o) => o.transmission === "Automatique");
      const hasValidDistinctPrices = curMan?.enabled && curAuto?.enabled && curMan.daily_price > 0 && curAuto.daily_price > 0 && curMan.daily_price !== curAuto.daily_price;
      const finalManPrice = hasValidDistinctPrices ? curMan.daily_price : curMan?.enabled && curMan.daily_price > 0 && curMan.daily_price !== spec.auto_price ? curMan.daily_price : spec.manual_price;
      const finalAutoPrice = hasValidDistinctPrices ? curAuto.daily_price : curAuto?.enabled && curAuto.daily_price > 0 && curAuto.daily_price !== finalManPrice ? curAuto.daily_price : spec.auto_price;
      const manQty = curMan && curMan.enabled && Number(curMan.total_quantity ?? 0) > 0 ? Number(curMan.total_quantity) : 1;
      const autoQty = curAuto && curAuto.enabled && Number(curAuto.total_quantity ?? 0) > 0 ? Number(curAuto.total_quantity) : 1;
      upsertTrans.run(targetId, "Manuelle", finalManPrice, manQty);
      upsertTrans.run(targetId, "Automatique", finalAutoPrice, autoQty);
      recomputeVehicleSummaryFromTransmissions(targetId);
      syncVehicleAvailabilityAndStatus(targetId);
    }
    for (const row of existingRows) {
      const vid = Number(row.id);
      if (keepIds.has(vid)) continue;
      let firstImage = "";
      try {
        const parsed = JSON.parse(String(row.images_json || "[]"));
        if (Array.isArray(parsed) && parsed.length > 0) firstImage = String(parsed[0]);
      } catch {
        firstImage = "";
      }
      db.prepare(
        `UPDATE reservations
         SET archived_vehicle_name = CASE WHEN archived_vehicle_name = '' THEN ? ELSE archived_vehicle_name END,
             archived_vehicle_brand = CASE WHEN archived_vehicle_brand = '' THEN ? ELSE archived_vehicle_brand END,
             archived_vehicle_image = CASE WHEN archived_vehicle_image = '' THEN ? ELSE archived_vehicle_image END,
             vehicle_id = NULL
         WHERE vehicle_id = ?`
      ).run(String(row.name || ""), String(row.brand || ""), firstImage, vid);
      db.prepare("DELETE FROM maintenance_schedules WHERE vehicle_id = ?").run(vid);
      db.prepare("DELETE FROM vehicle_availability WHERE vehicle_id = ?").run(vid);
      db.prepare("DELETE FROM vehicle_transmissions WHERE vehicle_id = ?").run(vid);
      db.prepare("DELETE FROM vehicles WHERE id = ?").run(vid);
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('fleet_13_only_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureVehicleDisplayOrderV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'vehicle_display_order_v1'").get();
  if (already?.value === "1") return;
  db.transaction(() => {
    const rows = db.prepare("SELECT id FROM vehicles ORDER BY featured DESC, daily_price ASC, id ASC").all();
    const upd = db.prepare("UPDATE vehicles SET display_order = ? WHERE id = ?");
    rows.forEach((row, index) => {
      upd.run(index + 1, row.id);
    });
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('vehicle_display_order_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureFleet8OnlyReplaceV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'fleet_8_only_v2'").get();
  if (already?.value === "1") return;
  const TARGET_FLEET_8 = [
    {
      matchTokens: ["renault clio 5", "clio 5"],
      slug: "renault-clio-5-techno",
      name: "Renault Clio 5",
      brand: "Renault",
      model: "Clio 5",
      year: 2025,
      category: "Compacte",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: "21873-B-26",
      featured: 1,
      images: RENAULT_CLIO_5_2025_PHOTOS,
      insurance_info: "Assurance incluse, consommation ultra-\xE9conomique",
      description_fr: "Une citadine compacte moderne et confortable alliant style \xE9l\xE9gant, faible consommation et prise en main facile. La Renault Clio 5 est id\xE9ale pour les couples, les petites familles et les voyageurs recherchant une voiture pratique pour la ville et les longs trajets.",
      description_en: "A modern and comfortable compact car combining elegant styling, fuel efficiency and easy handling. The Renault Clio 5 is ideal for couples, small families and travellers looking for a practical car for city driving and road trips.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0645\u062F\u0645\u062C\u0629 \u0639\u0635\u0631\u064A\u0629 \u0648\u0645\u0631\u064A\u062D\u0629 \u062A\u062C\u0645\u0639 \u0628\u064A\u0646 \u0627\u0644\u062A\u0635\u0645\u064A\u0645 \u0627\u0644\u0623\u0646\u064A\u0642 \u0648\u0643\u0641\u0627\u0621\u0629 \u0627\u0633\u062A\u0647\u0644\u0627\u0643 \u0627\u0644\u0648\u0642\u0648\u062F \u0648\u0633\u0647\u0648\u0644\u0629 \u0627\u0644\u0642\u064A\u0627\u062F\u0629. \u062A\u064F\u0639\u062F \u0631\u064A\u0646\u0648 \u0643\u0644\u064A\u0648 5 \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u0623\u0632\u0648\u0627\u062C \u0648\u0627\u0644\u0639\u0627\u0626\u0644\u0627\u062A \u0627\u0644\u0635\u063A\u064A\u0631\u0629 \u0648\u0627\u0644\u0645\u0633\u0627\u0641\u0631\u064A\u0646 \u0627\u0644\u0628\u0627\u062D\u062B\u064A\u0646 \u0639\u0646 \u0633\u064A\u0627\u0631\u0629 \u0639\u0645\u0644\u064A\u0629 \u0644\u0644\u0642\u064A\u0627\u062F\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u062F\u064A\u0646\u0629 \u0648\u0627\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0628\u0631\u064A\u0629.",
      manual_price: 300,
      auto_price: 350,
      manual_enabled: true,
      auto_enabled: true
    },
    {
      matchTokens: ["peugeot 208"],
      slug: "peugeot-208-allure",
      name: "Peugeot 208",
      brand: "Peugeot",
      model: "208",
      year: 2026,
      category: "Compacte",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: "29286-E-26",
      featured: 1,
      images: PEUGEOT_208_2026_PHOTOS,
      insurance_info: "Assurance incluse, assistance 24h/24.",
      description_fr: "Une citadine \xE9l\xE9gante et compacte offrant une excellente maniabilit\xE9, un design moderne et une conduite confortable. Facile \xE0 garer et pratique pour les trajets quotidiens, c'est un excellent choix pour d\xE9couvrir Marrakech et ses environs.",
      description_en: "A stylish and compact city car offering excellent manoeuvrability, modern design and comfortable driving. Easy to park and practical for everyday journeys, making it a great choice for discovering Marrakech and its surroundings.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0645\u062F\u064A\u0646\u0629 \u0623\u0646\u064A\u0642\u0629 \u0648\u0645\u062F\u0645\u062C\u0629 \u062A\u0648\u0641\u0631 \u0633\u0647\u0648\u0644\u0629 \u0645\u0645\u062A\u0627\u0632\u0629 \u0641\u064A \u0627\u0644\u0645\u0646\u0627\u0648\u0631\u0629\u060C \u0648\u062A\u0635\u0645\u064A\u0645\u0627\u064B \u0639\u0635\u0631\u064A\u0627\u064B \u0648\u0642\u064A\u0627\u062F\u0629 \u0645\u0631\u064A\u062D\u0629. \u0633\u0647\u0644\u0629 \u0627\u0644\u0631\u0643\u0646 \u0648\u0639\u0645\u0644\u064A\u0629 \u0644\u0644\u062A\u0646\u0642\u0644\u0627\u062A \u0627\u0644\u064A\u0648\u0645\u064A\u0629\u060C \u0645\u0645\u0627 \u064A\u062C\u0639\u0644\u0647\u0627 \u062E\u064A\u0627\u0631\u0627\u064B \u0631\u0627\u0626\u0639\u0627\u064B \u0644\u0627\u0643\u062A\u0634\u0627\u0641 \u0645\u0631\u0627\u0643\u0634 \u0648\u0646\u0648\u0627\u062D\u064A\u0647\u0627.",
      manual_price: 320,
      auto_price: 350,
      manual_enabled: true,
      auto_enabled: true
    },
    {
      matchTokens: ["renault kardian"],
      slug: "renault-kardian",
      name: "Renault Kardian",
      brand: "Renault",
      model: "Kardian",
      year: 2025,
      category: "SUV",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 3,
      license_plate: "31408-E-26",
      featured: 1,
      images: RENAULT_KARDIAN_2025_PHOTOS,
      insurance_info: "Assurance responsabilit\xE9 civile incluse. Options Standard et Premium disponibles.",
      description_fr: "D\xE9couvrez le moderne Renault Kardian, un SUV compact \xE9l\xE9gant offrant un habitacle confortable, un design contemporain et une polyvalence pratique. Sa position de conduite sur\xE9lev\xE9e et ses dimensions compactes le rendent id\xE9al aussi bien pour la conduite urbaine que pour d\xE9couvrir le Maroc.",
      description_en: "Experience the modern Renault Kardian, a stylish compact SUV offering a comfortable cabin, contemporary design and practical versatility. Its elevated driving position and compact dimensions make it suitable for both urban driving and discovering Morocco.",
      description_ar: "\u0627\u0643\u062A\u0634\u0641 \u0631\u064A\u0646\u0648 \u0643\u0627\u0631\u062F\u064A\u0627\u0646 \u0627\u0644\u0639\u0635\u0631\u064A\u0629\u060C \u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0645\u062F\u0645\u062C\u0629 \u0648\u0623\u0646\u064A\u0642\u0629 \u062A\u0648\u0641\u0631 \u0645\u0642\u0635\u0648\u0631\u0629 \u0645\u0631\u064A\u062D\u0629 \u0648\u062A\u0635\u0645\u064A\u0645\u0627\u064B \u0639\u0635\u0631\u064A\u0627\u064B \u0648\u0645\u0631\u0648\u0646\u0629 \u0639\u0645\u0644\u064A\u0629. \u0648\u0628\u0641\u0636\u0644 \u0648\u0636\u0639\u064A\u0629 \u0627\u0644\u0642\u064A\u0627\u062F\u0629 \u0627\u0644\u0645\u0631\u062A\u0641\u0639\u0629 \u0648\u0623\u0628\u0639\u0627\u062F\u0647\u0627 \u0627\u0644\u0645\u062F\u0645\u062C\u0629\u060C \u0641\u0647\u064A \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u0642\u064A\u0627\u062F\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u062F\u064A\u0646\u0629 \u0648\u0644\u0627\u0643\u062A\u0634\u0627\u0641 \u0627\u0644\u0645\u063A\u0631\u0628.",
      manual_price: 380,
      auto_price: 430,
      manual_enabled: true,
      auto_enabled: true
    },
    {
      matchTokens: ["dacia duster"],
      slug: "dacia-duster-prestige",
      name: "Dacia Duster",
      brand: "Dacia",
      model: "Duster",
      year: 2024,
      category: "SUV",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: "30945-D-26",
      featured: 1,
      images: DACIA_DUSTER_2024_PHOTOS,
      insurance_info: "Assurance incluse, id\xE9al routes de l\u2019Atlas et longs trajets",
      description_fr: "Le Dacia Duster est un SUV polyvalent con\xE7u pour le confort et l'aventure. Avec sa position de conduite sur\xE9lev\xE9e, son habitacle spacieux et son design pratique, il est id\xE9al pour explorer les villes marocaines, les routes de campagne et les destinations de montagne.",
      description_en: "The Dacia Duster is a versatile SUV built for comfort and adventure. With its elevated driving position, spacious cabin and practical design, it is perfect for exploring Moroccan cities, countryside roads and mountain destinations.",
      description_ar: "\u062F\u0627\u0633\u064A\u0627 \u062F\u0627\u0633\u062A\u0631 \u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0645\u062A\u0639\u062F\u062F\u0629 \u0627\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645\u0627\u062A \u0635\u064F\u0645\u0645\u062A \u0644\u0644\u0631\u0627\u062D\u0629 \u0648\u0627\u0644\u0645\u063A\u0627\u0645\u0631\u0629. \u0628\u0641\u0636\u0644 \u0648\u0636\u0639\u064A\u0629 \u0627\u0644\u0642\u064A\u0627\u062F\u0629 \u0627\u0644\u0645\u0631\u062A\u0641\u0639\u0629 \u0648\u0645\u0642\u0635\u0648\u0631\u062A\u0647\u0627 \u0627\u0644\u0631\u062D\u0628\u0629 \u0648\u062A\u0635\u0645\u064A\u0645\u0647\u0627 \u0627\u0644\u0639\u0645\u0644\u064A\u060C \u0641\u0647\u064A \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0627\u0633\u062A\u0643\u0634\u0627\u0641 \u0627\u0644\u0645\u062F\u0646 \u0627\u0644\u0645\u063A\u0631\u0628\u064A\u0629 \u0648\u0627\u0644\u0637\u0631\u0642 \u0627\u0644\u0631\u064A\u0641\u064A\u0629 \u0648\u0627\u0644\u0648\u062C\u0647\u0627\u062A \u0627\u0644\u062C\u0628\u0644\u064A\u0629.",
      manual_price: 400,
      auto_price: 480,
      manual_enabled: true,
      auto_enabled: true
    },
    {
      matchTokens: ["dacia sandero"],
      slug: "dacia-sandero",
      name: "Dacia Sandero",
      brand: "Dacia",
      model: "Sandero",
      year: 2024,
      category: "\xC9conomique",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 3,
      license_plate: "42519-E-26",
      featured: 1,
      images: DACIA_SANDERO_2024_PHOTOS,
      insurance_info: "Assurance incluse, consommation \xE9conomique pour ville et longs trajets.",
      description_fr: "Une voiture pratique et \xE9conomique offrant des si\xE8ges confortables, un coffre g\xE9n\xE9reux et une prise en main facile. Un choix fiable pour les trajets quotidiens, les visites en ville et les longs voyages \xE0 travers le Maroc.",
      description_en: "A practical and economical sedan offering comfortable seating, generous luggage space and easy handling. A reliable choice for everyday transportation, city visits and longer journeys throughout Morocco.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0639\u0645\u0644\u064A\u0629 \u0648\u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629 \u062A\u0648\u0641\u0631 \u0645\u0642\u0627\u0639\u062F \u0645\u0631\u064A\u062D\u0629 \u0648\u0645\u0633\u0627\u062D\u0629 \u0623\u0645\u062A\u0639\u0629 \u0631\u062D\u0628\u0629 \u0648\u0633\u0647\u0648\u0644\u0629 \u0641\u064A \u0627\u0644\u0642\u064A\u0627\u062F\u0629. \u062E\u064A\u0627\u0631 \u0645\u0648\u062B\u0648\u0642 \u0644\u0644\u062A\u0646\u0642\u0644\u0627\u062A \u0627\u0644\u064A\u0648\u0645\u064A\u0629 \u0648\u0632\u064A\u0627\u0631\u0629 \u0627\u0644\u0645\u062F\u0646 \u0648\u0627\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0637\u0648\u064A\u0644\u0629 \u0639\u0628\u0631 \u0627\u0644\u0645\u063A\u0631\u0628.",
      manual_price: 270,
      auto_price: 310,
      manual_enabled: true,
      auto_enabled: true
    },
    {
      matchTokens: ["hyundai tucson"],
      slug: "hyundai-tucson",
      name: "Hyundai Tucson",
      brand: "Hyundai",
      model: "Tucson",
      year: 2026,
      category: "SUV",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: "62910-B-26",
      featured: 1,
      images: HYUNDAI_TUCSON_2026_PHOTOS,
      insurance_info: "Assurance incluse, kilom\xE9trage illimit\xE9 d\xE8s 3 jours de location.",
      description_fr: "Un SUV moderne et spacieux alliant design \xE9l\xE9gant, excellent confort et technologie avanc\xE9e. Sa bo\xEEte automatique fluide rend chaque trajet agr\xE9able, aussi bien en ville que pour explorer le Maroc. Id\xE9al pour les familles et les longs voyages.",
      description_en: "A modern and spacious SUV combining elegant design, excellent comfort and advanced technology. Its smooth automatic transmission makes every journey enjoyable, whether driving around the city or exploring Morocco. Ideal for families and long-distance travel.",
      description_ar: "\u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0639\u0635\u0631\u064A\u0629 \u0648\u0648\u0627\u0633\u0639\u0629 \u062A\u062C\u0645\u0639 \u0628\u064A\u0646 \u0627\u0644\u062A\u0635\u0645\u064A\u0645 \u0627\u0644\u0623\u0646\u064A\u0642 \u0648\u0627\u0644\u0631\u0627\u062D\u0629 \u0627\u0644\u0641\u0627\u0626\u0642\u0629 \u0648\u0627\u0644\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u0645\u062A\u0637\u0648\u0631\u0629. \u0646\u0627\u0642\u0644 \u062D\u0631\u0643\u062A\u0647\u0627 \u0627\u0644\u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643\u064A \u0627\u0644\u0633\u0644\u0633 \u064A\u062C\u0639\u0644 \u0643\u0644 \u0631\u062D\u0644\u0629 \u0645\u0645\u062A\u0639\u0629\u060C \u0633\u0648\u0627\u0621 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u062F\u064A\u0646\u0629 \u0623\u0648 \u0644\u0627\u0633\u062A\u0643\u0634\u0627\u0641 \u0627\u0644\u0645\u063A\u0631\u0628. \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u0639\u0627\u0626\u0644\u0627\u062A \u0648\u0627\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0637\u0648\u064A\u0644\u0629.",
      manual_price: 650,
      auto_price: 650,
      manual_enabled: false,
      auto_enabled: true
    },
    {
      matchTokens: ["kia carnival"],
      slug: "kia-carnival",
      name: "Kia Carnival",
      brand: "Kia",
      model: "Carnival",
      year: 2026,
      category: "Familiale",
      fuel_type: "Diesel",
      seats: 7,
      doors: 5,
      luggage_capacity: 6,
      license_plate: "18175-E-26",
      featured: 1,
      images: KIA_CARNIVAL_2026_PHOTOS,
      insurance_info: "Assurance passagers incluse, grand monospace VIP.",
      description_fr: "Profitez d'un espace g\xE9n\xE9reux et d'un grand confort avec le Kia Carnival, con\xE7u pour les familles et les voyages en groupe. Son habitacle spacieux, son agencement de si\xE8ges pratique et sa bo\xEEte automatique fluide en font un excellent choix pour les transferts a\xE9roport, les vacances et les longs trajets.",
      description_en: "Enjoy spaciousness and comfort with the Kia Carnival, designed for families and group travel. Its generous cabin, practical seating arrangement and smooth automatic transmission make it an excellent choice for airport transfers, holidays and long journeys.",
      description_ar: "\u0627\u0633\u062A\u0645\u062A\u0639 \u0628\u0627\u0644\u0645\u0633\u0627\u062D\u0629 \u0627\u0644\u0648\u0627\u0633\u0639\u0629 \u0648\u0627\u0644\u0631\u0627\u062D\u0629 \u0627\u0644\u0641\u0627\u0626\u0642\u0629 \u0645\u0639 \u0643\u064A\u0627 \u0643\u0627\u0631\u0646\u064A\u0641\u0627\u0644 \u0627\u0644\u0645\u0635\u0645\u0645\u0629 \u0644\u0644\u0639\u0627\u0626\u0644\u0627\u062A \u0648\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A. \u0645\u0642\u0635\u0648\u0631\u062A\u0647\u0627 \u0627\u0644\u0631\u062D\u0628\u0629\u060C \u0648\u062A\u0631\u062A\u064A\u0628 \u0645\u0642\u0627\u0639\u062F\u0647\u0627 \u0627\u0644\u0639\u0645\u0644\u064A\u060C \u0648\u0646\u0627\u0642\u0644 \u062D\u0631\u0643\u062A\u0647\u0627 \u0627\u0644\u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643\u064A \u0627\u0644\u0633\u0644\u0633 \u062A\u062C\u0639\u0644\u0647\u0627 \u062E\u064A\u0627\u0631\u0627\u064B \u0645\u0645\u062A\u0627\u0632\u0627\u064B \u0644\u062A\u0646\u0642\u0644\u0627\u062A \u0627\u0644\u0645\u0637\u0627\u0631 \u0648\u0627\u0644\u0639\u0637\u0644\u0627\u062A \u0648\u0627\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0637\u0648\u064A\u0644\u0629.",
      manual_price: 900,
      auto_price: 900,
      manual_enabled: false,
      auto_enabled: true
    },
    {
      matchTokens: ["kia sportage"],
      slug: "kia-sportage",
      name: "Kia Sportage",
      brand: "Kia",
      model: "Sportage",
      year: 2026,
      category: "SUV",
      fuel_type: "Diesel",
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: "97064-E-26",
      featured: 1,
      images: KIA_SPORTAGE_2026_PHOTOS,
      insurance_info: "Assurance incluse, kilom\xE9trage illimit\xE9 d\xE8s 3 jours.",
      description_fr: "D\xE9couvrez le confort et la polyvalence avec le Kia Sportage. Ce SUV raffin\xE9 offre un int\xE9rieur spacieux, un style \xE9l\xE9gant et une exp\xE9rience de conduite agr\xE9able. Id\xE9al pour les vacances en famille, la conduite en ville et les longs trajets \xE0 travers le Maroc.",
      description_en: "Discover comfort and versatility with the Kia Sportage. This sophisticated SUV offers a spacious interior, attractive styling and a comfortable driving experience. Perfect for family holidays, city driving and road trips across Morocco.",
      description_ar: "\u0627\u0643\u062A\u0634\u0641 \u0627\u0644\u0631\u0627\u062D\u0629 \u0648\u062A\u0639\u062F\u062F \u0627\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645\u0627\u062A \u0645\u0639 \u0643\u064A\u0627 \u0633\u0628\u0648\u0631\u062A\u0627\u062C. \u062A\u0648\u0641\u0631 \u0647\u0630\u0647 \u0627\u0644\u0633\u064A\u0627\u0631\u0629 \u0627\u0644\u0631\u064A\u0627\u0636\u064A\u0629 \u0645\u062A\u0639\u062F\u062F\u0629 \u0627\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645\u0627\u062A \u062A\u0635\u0645\u064A\u0645\u0627\u064B \u062C\u0630\u0627\u0628\u0627\u064B \u0648\u0645\u0642\u0635\u0648\u0631\u0629 \u0631\u062D\u0628\u0629 \u0648\u062A\u062C\u0631\u0628\u0629 \u0642\u064A\u0627\u062F\u0629 \u0645\u0631\u064A\u062D\u0629. \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0639\u0637\u0644\u0627\u062A \u0627\u0644\u0639\u0627\u0626\u0644\u0629 \u0648\u0627\u0644\u0642\u064A\u0627\u062F\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u062F\u064A\u0646\u0629 \u0648\u0627\u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0628\u0631\u064A\u0629 \u0639\u0628\u0631 \u0627\u0644\u0645\u063A\u0631\u0628.",
      manual_price: 650,
      auto_price: 650,
      manual_enabled: false,
      auto_enabled: true
    }
  ];
  db.transaction(() => {
    const existingRows = db.prepare("SELECT * FROM vehicles ORDER BY id ASC").all();
    const keepIds = /* @__PURE__ */ new Set();
    const insertVeh = db.prepare(`
      INSERT INTO vehicles
        (slug, name, brand, model, year, category, daily_price, transmission, fuel_type, seats, doors, air_conditioning, luggage_capacity, insurance_info, description_fr, description_en, description_ar, status, license_plate, featured, active, total_quantity, display_order, images_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Manuelle', ?, ?, ?, 1, ?, ?, ?, ?, ?, 'available', ?, ?, 1, 2, ?, ?)
    `);
    const insertTransIfMissing = db.prepare(`
      INSERT OR IGNORE INTO vehicle_transmissions
        (vehicle_id, transmission, enabled, daily_price, total_quantity, status, images_json, updated_at)
      VALUES (?, ?, ?, ?, ?, 'available', '[]', datetime('now'))
    `);
    TARGET_FLEET_8.forEach((spec, idx) => {
      const displayOrder = idx + 1;
      const matches = existingRows.filter((row) => {
        const nameNorm = normalizeModelToken(String(row.name || ""));
        const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
        return spec.matchTokens.some((tok) => nameNorm.includes(tok) || bmNorm.includes(tok));
      });
      let targetId;
      if (matches.length > 0) {
        const primary = matches[0];
        targetId = Number(primary.id);
        keepIds.add(targetId);
        const legacySlug = String(primary.slug || "");
        const shouldNormalizeSlug = legacySlug === "hyundai-tucson-2023" && !existingRows.some((r) => Number(r.id) !== targetId && r.slug === spec.slug);
        db.prepare(
          `UPDATE vehicles
           SET slug = ?, name = ?, brand = ?, model = ?, year = ?, display_order = ?, active = 1, updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          shouldNormalizeSlug ? spec.slug : legacySlug || spec.slug,
          spec.name,
          spec.brand,
          spec.model,
          spec.year,
          displayOrder,
          targetId
        );
        for (let i = 1; i < matches.length; i++) {
          const dupId = Number(matches[i].id);
          db.prepare("UPDATE reservations SET vehicle_id = ? WHERE vehicle_id = ?").run(targetId, dupId);
          db.prepare("UPDATE maintenance_schedules SET vehicle_id = ? WHERE vehicle_id = ?").run(targetId, dupId);
          db.prepare("DELETE FROM vehicle_availability WHERE vehicle_id = ?").run(dupId);
          db.prepare("DELETE FROM vehicle_transmissions WHERE vehicle_id = ?").run(dupId);
          db.prepare("DELETE FROM vehicles WHERE id = ?").run(dupId);
        }
      } else {
        const info = insertVeh.run(
          spec.slug,
          spec.name,
          spec.brand,
          spec.model,
          spec.year,
          spec.category,
          spec.manual_enabled ? spec.manual_price : spec.auto_price,
          spec.fuel_type,
          spec.seats,
          spec.doors,
          spec.luggage_capacity,
          spec.insurance_info,
          spec.description_fr,
          spec.description_en,
          spec.description_ar,
          spec.license_plate,
          spec.featured,
          displayOrder,
          JSON.stringify(spec.images)
        );
        targetId = Number(info.lastInsertRowid);
        keepIds.add(targetId);
      }
      insertTransIfMissing.run(targetId, "Manuelle", spec.manual_enabled ? 1 : 0, spec.manual_price, spec.manual_enabled ? 1 : 0);
      insertTransIfMissing.run(targetId, "Automatique", spec.auto_enabled ? 1 : 0, spec.auto_price, spec.auto_enabled ? 1 : 0);
      recomputeVehicleSummaryFromTransmissions(targetId);
      syncVehicleAvailabilityAndStatus(targetId);
    });
    for (const row of existingRows) {
      const vid = Number(row.id);
      if (keepIds.has(vid)) continue;
      let firstImage = "";
      try {
        const parsed = JSON.parse(String(row.images_json || "[]"));
        if (Array.isArray(parsed) && parsed.length > 0) firstImage = String(parsed[0]);
      } catch {
        firstImage = "";
      }
      db.prepare(
        `UPDATE reservations
         SET archived_vehicle_name = CASE WHEN archived_vehicle_name = '' THEN ? ELSE archived_vehicle_name END,
             archived_vehicle_brand = CASE WHEN archived_vehicle_brand = '' THEN ? ELSE archived_vehicle_brand END,
             archived_vehicle_image = CASE WHEN archived_vehicle_image = '' THEN ? ELSE archived_vehicle_image END,
             vehicle_id = NULL
         WHERE vehicle_id = ?`
      ).run(String(row.name || ""), String(row.brand || ""), firstImage, vid);
      db.prepare("DELETE FROM maintenance_schedules WHERE vehicle_id = ?").run(vid);
      db.prepare("DELETE FROM vehicle_availability WHERE vehicle_id = ?").run(vid);
      db.prepare("DELETE FROM vehicle_transmissions WHERE vehicle_id = ?").run(vid);
      db.prepare("DELETE FROM vehicles WHERE id = ?").run(vid);
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('fleet_8_only_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureFleet8PricingV3() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'fleet_8_pricing_v3'").get();
  if (already?.value === "1") return;
  const PRICING_SPECS = [
    { matchTokens: ["renault clio 5", "clio 5"], manualEnabled: true, manualPrice: 300, autoEnabled: true, autoPrice: 350 },
    { matchTokens: ["peugeot 208"], manualEnabled: true, manualPrice: 320, autoEnabled: true, autoPrice: 350 },
    { matchTokens: ["renault kardian"], manualEnabled: true, manualPrice: 380, autoEnabled: true, autoPrice: 430 },
    { matchTokens: ["dacia duster"], manualEnabled: true, manualPrice: 400, autoEnabled: true, autoPrice: 480 },
    { matchTokens: ["dacia sandero"], manualEnabled: true, manualPrice: 270, autoEnabled: true, autoPrice: 310 },
    { matchTokens: ["hyundai tucson"], manualEnabled: false, manualPrice: 650, autoEnabled: true, autoPrice: 650 },
    { matchTokens: ["kia carnival"], manualEnabled: false, manualPrice: 900, autoEnabled: true, autoPrice: 900 },
    { matchTokens: ["kia sportage"], manualEnabled: false, manualPrice: 650, autoEnabled: true, autoPrice: 650 }
  ];
  db.transaction(() => {
    const existingRows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY display_order ASC, id ASC").all();
    const upsertTrans = db.prepare(`
      INSERT INTO vehicle_transmissions
        (vehicle_id, transmission, enabled, daily_price, total_quantity, status, images_json, updated_at)
      VALUES (?, ?, ?, ?, ?, 'available', '[]', datetime('now'))
      ON CONFLICT(vehicle_id, transmission) DO UPDATE SET
        enabled = excluded.enabled,
        daily_price = excluded.daily_price,
        total_quantity = CASE
          WHEN excluded.enabled = 1 THEN MAX(1, vehicle_transmissions.total_quantity)
          ELSE 0
        END,
        updated_at = datetime('now')
    `);
    for (const row of existingRows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      const spec = PRICING_SPECS.find(
        (s) => s.matchTokens.some((tok) => nameNorm.includes(tok) || bmNorm.includes(tok))
      );
      if (!spec) continue;
      upsertTrans.run(
        row.id,
        "Manuelle",
        spec.manualEnabled ? 1 : 0,
        spec.manualPrice,
        spec.manualEnabled ? 1 : 0
      );
      upsertTrans.run(
        row.id,
        "Automatique",
        spec.autoEnabled ? 1 : 0,
        spec.autoPrice,
        spec.autoEnabled ? 1 : 0
      );
      recomputeVehicleSummaryFromTransmissions(row.id);
      syncVehicleAvailabilityAndStatus(row.id);
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('fleet_8_pricing_v3', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureDaciaDuster6PhotosV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'dacia_duster_6_photos_v1'").get();
  if (already?.value === "1") return;
  const DUSTER_PHOTOS = [
    "/assets/aistudio/1_a4a4e41a.webp",
    "/assets/aistudio/2_eec4e510.webp",
    "/assets/aistudio/3_f27b5640.webp",
    "/assets/aistudio/4_b353894b.webp",
    "/assets/aistudio/5_c54d3741.webp",
    "/assets/aistudio/6_dcaaed9a.webp"
  ];
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("dacia duster") || bmNorm.includes("dacia duster")) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(DUSTER_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dacia_duster_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureDaciaSandero6PhotosV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'dacia_sandero_6_photos_v1'").get();
  if (already?.value === "1") return;
  const SANDERO_PHOTOS = [
    "/assets/aistudio/1_52f0d41f.webp",
    "/assets/aistudio/2_0844cb0a.webp",
    "/assets/aistudio/3_35bd4677.webp",
    "/assets/aistudio/4_3edad9fd.webp",
    "/assets/aistudio/5_4598e4be.webp",
    "/assets/aistudio/6_041230d2.webp"
  ];
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("dacia sandero") || bmNorm.includes("dacia sandero")) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(SANDERO_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dacia_sandero_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureHyundaiTucson6PhotosV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'hyundai_tucson_6_photos_v1'").get();
  if (already?.value === "1") return;
  const TUCSON_PHOTOS = [
    "/assets/aistudio/1_1d70bf6e.webp",
    "/assets/aistudio/2_fc527d57.webp",
    "/assets/aistudio/3_474e2144.webp",
    "/assets/aistudio/4_71fe48c4.webp",
    "/assets/aistudio/5_287ea05e.webp",
    "/assets/aistudio/6_35178d69.webp"
  ];
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("hyundai tucson") || bmNorm.includes("hyundai tucson")) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(TUCSON_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('hyundai_tucson_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureKiaCarnival6PhotosV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'kia_carnival_6_photos_v1'").get();
  if (already?.value === "1") return;
  const CARNIVAL_PHOTOS = [
    "/assets/aistudio/1_c0a40aec.webp",
    "/assets/aistudio/2_3bc89eed.webp",
    "/assets/aistudio/3_2774a88c.webp",
    "/assets/aistudio/4_33e212cc.webp",
    "/assets/aistudio/5_6fd86554.webp",
    "/assets/aistudio/6_f4b9e7a7.webp"
  ];
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("kia carnival") || bmNorm.includes("kia carnival")) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(CARNIVAL_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('kia_carnival_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureKiaSportage6PhotosV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'kia_sportage_6_photos_v1'").get();
  if (already?.value === "1") return;
  const SPORTAGE_PHOTOS = [
    "/assets/aistudio/1_a7e23ada.webp",
    "/assets/aistudio/2_5bb8df75.webp",
    "/assets/aistudio/3_20305582.webp",
    "/assets/aistudio/4_dc190698.webp",
    "/assets/aistudio/5_6b3c40f9.webp",
    "/assets/aistudio/6_1e08fcb4.webp"
  ];
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("kia sportage") || bmNorm.includes("kia sportage")) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(SPORTAGE_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('kia_sportage_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensurePeugeot208PhotosV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'peugeot_208_photos_v1'").get();
  if (already?.value === "1") return;
  const PEUGEOT_208_PHOTOS = [
    "/assets/aistudio/1_f639f801.webp",
    "/assets/aistudio/2_70bd1715.webp",
    "/assets/aistudio/3_3f1adc6b.webp",
    "/assets/aistudio/4_cb629db6.webp",
    "/assets/aistudio/5_507b4137.webp"
  ];
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("peugeot 208") || bmNorm.includes("peugeot 208")) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(PEUGEOT_208_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('peugeot_208_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureRenaultClio56PhotosV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'renault_clio5_6_photos_v1'").get();
  if (already?.value === "1") return;
  const CLIO5_PHOTOS = [
    "/assets/aistudio/1_4e239c7b.webp",
    "/assets/aistudio/2_30ac6625.webp",
    "/assets/aistudio/3_e4b7049e.webp",
    "/assets/aistudio/4_6a9f5a97.webp",
    "/assets/aistudio/5_4863a3b1.webp",
    "/assets/aistudio/6_c3313143.webp"
  ];
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("renault clio 5") || bmNorm.includes("renault clio 5")) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(CLIO5_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('renault_clio5_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureRenaultKardian6PhotosV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'renault_kardian_6_photos_v1'").get();
  if (already?.value === "1") return;
  const KARDIAN_PHOTOS = [
    "/assets/aistudio/1_d07138eb.webp",
    "/assets/aistudio/2_26254d9b.webp",
    "/assets/aistudio/3_7c9a5935.webp",
    "/assets/aistudio/4_d647c1a8.webp",
    "/assets/aistudio/5_d1e4902a.webp",
    "/assets/aistudio/6_8bbc900c.webp"
  ];
  db.transaction(() => {
    const rows = db.prepare("SELECT id, name, brand, model FROM vehicles ORDER BY id ASC").all();
    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || "");
      const bmNorm = normalizeModelToken(`${row.brand || ""} ${row.model || ""}`);
      if (nameNorm.includes("renault kardian") || bmNorm.includes("renault kardian")) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(KARDIAN_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('renault_kardian_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureValidAssetPathsV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'valid_asset_paths_v1'").get();
  if (already?.value === "1") return;
  const MODEL_FALLBACK_IMAGES = [
    {
      tokens: ["renault clio", "clio 5"],
      images: RENAULT_CLIO_5_2025_PHOTOS
    },
    {
      tokens: ["peugeot 208"],
      images: PEUGEOT_208_2026_PHOTOS
    },
    {
      tokens: ["renault kardian"],
      images: RENAULT_KARDIAN_2025_PHOTOS
    },
    {
      tokens: ["dacia duster"],
      images: DACIA_DUSTER_2024_PHOTOS
    },
    {
      tokens: ["dacia sandero"],
      images: DACIA_SANDERO_2024_PHOTOS
    },
    {
      tokens: ["hyundai tucson"],
      images: HYUNDAI_TUCSON_2026_PHOTOS
    },
    {
      tokens: ["kia carnival"],
      images: KIA_CARNIVAL_2026_PHOTOS
    },
    {
      tokens: ["kia sportage"],
      images: KIA_SPORTAGE_2026_PHOTOS
    }
  ];
  const resolveLocalAssetDiskPaths = (urlPath) => {
    if (!urlPath.startsWith("/")) return null;
    if (urlPath.startsWith("/assets/")) {
      return [
        path.resolve(process.cwd(), "public", urlPath.slice(1)),
        path.resolve(process.cwd(), "dist", urlPath.slice(1))
      ];
    }
    if (urlPath.startsWith("/src/assets/")) {
      return [
        path.resolve(process.cwd(), urlPath.slice(1)),
        path.resolve(process.cwd(), "dist", urlPath.slice(1))
      ];
    }
    if (urlPath.startsWith("/uploads/vehicles/")) {
      return [path.resolve(process.cwd(), urlPath.slice(1))];
    }
    return null;
  };
  const assetExists = (urlPath) => {
    if (isVercelRuntime) return true;
    const diskPaths = resolveLocalAssetDiskPaths(urlPath);
    if (!diskPaths) return true;
    return diskPaths.some((p) => fs.existsSync(p));
  };
  const findModelImages = (name, brand, model) => {
    const hay = normalizeModelToken(`${name} ${brand} ${model}`);
    for (const entry of MODEL_FALLBACK_IMAGES) {
      if (entry.tokens.some((t) => hay.includes(t))) {
        return entry.images;
      }
    }
    return ["/src/assets/images/car_dacia_duster_1795171236433.jpg"];
  };
  db.transaction(() => {
    const logoRow = db.prepare("SELECT value FROM website_settings WHERE key = 'logo_url'").get();
    if (!logoRow?.value || logoRow.value === "/assets/aistudio/image_a286fff9.png" || !assetExists(logoRow.value)) {
      db.prepare(
        `INSERT INTO website_settings (key, value, updated_at) VALUES ('logo_url', '/assets/bnloc-logo-wide-2x.png', datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      ).run();
    }
    const vehicleRows = db.prepare("SELECT id, name, brand, model, images_json FROM vehicles").all();
    const updateVeh = db.prepare(
      `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
    );
    const updateTrans = db.prepare(
      `UPDATE vehicle_transmissions SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
    );
    for (const v of vehicleRows) {
      let currentImgs = [];
      try {
        const parsed = JSON.parse(v.images_json || "[]");
        if (Array.isArray(parsed)) {
          currentImgs = parsed.filter((item) => typeof item === "string" && item.trim() !== "");
        }
      } catch {
        currentImgs = [];
      }
      const validImgs = currentImgs.filter(assetExists);
      const nextImgs = validImgs.length > 0 ? validImgs : findModelImages(v.name, v.brand, v.model);
      if (JSON.stringify(nextImgs) !== v.images_json) {
        updateVeh.run(JSON.stringify(nextImgs), v.id);
      }
      const transRows = db.prepare("SELECT id, images_json FROM vehicle_transmissions WHERE vehicle_id = ?").all(v.id);
      for (const tr of transRows) {
        let tImgs = [];
        try {
          const parsed = JSON.parse(tr.images_json || "[]");
          if (Array.isArray(parsed)) {
            tImgs = parsed.filter((item) => typeof item === "string" && item.trim() !== "");
          }
        } catch {
          tImgs = [];
        }
        const validTImgs = tImgs.filter(assetExists);
        if (JSON.stringify(validTImgs) !== tr.images_json) {
          updateTrans.run(JSON.stringify(validTImgs), tr.id);
        }
      }
    }
    const resRows = db.prepare("SELECT id, vehicle_id, archived_vehicle_image FROM reservations WHERE archived_vehicle_image != ''").all();
    const updateResImg = db.prepare(
      `UPDATE reservations SET archived_vehicle_image = ?, updated_at = datetime('now') WHERE id = ?`
    );
    for (const r of resRows) {
      if (!assetExists(r.archived_vehicle_image)) {
        let fallback = "";
        if (r.vehicle_id) {
          const veh = db.prepare("SELECT images_json FROM vehicles WHERE id = ?").get(r.vehicle_id);
          if (veh) {
            try {
              const arr = JSON.parse(veh.images_json || "[]");
              if (Array.isArray(arr) && typeof arr[0] === "string") fallback = arr[0];
            } catch {
            }
          }
        }
        updateResImg.run(fallback, r.id);
      }
    }
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('valid_asset_paths_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function ensureContactAndRatesV1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'contact_and_rates_v1'").get();
  if (already?.value === "1") return;
  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  db.transaction(() => {
    upsert.run("email", "contact@bnloc.com");
    upsert.run("address", "Gh1 N\xB020 Imm9, Jardins Abrar, 4eme Etage, Mhamid, Marrakech 40000");
    upsert.run("city", "");
    upsert.run("rate_eur", "0.09");
    upsert.run("rate_usd", "0.095");
    upsert.run("rate_gbp", "0.085");
    upsert.run("contact_and_rates_v1", "1");
  })();
}
function ensureRatesV2() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'currency_rates_v2'").get();
  if (already?.value === "1") return;
  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  db.transaction(() => {
    upsert.run("rate_eur", "0.09");
    upsert.run("rate_usd", "0.095");
    upsert.run("rate_gbp", "0.085");
    upsert.run("currency_rates_v2", "1");
  })();
}
function ensureFleetQuantity500V1() {
  const already = db.prepare("SELECT value FROM website_settings WHERE key = 'fleet_quantity_500_v1'").get();
  if (already?.value === "1") return;
  db.transaction(() => {
    db.prepare(
      `UPDATE vehicle_transmissions
       SET total_quantity = 500,
           updated_at = datetime('now')`
    ).run();
    db.prepare(
      `UPDATE vehicles
       SET total_quantity = COALESCE(
         (SELECT SUM(total_quantity)
          FROM vehicle_transmissions
          WHERE vehicle_transmissions.vehicle_id = vehicles.id
            AND vehicle_transmissions.enabled = 1),
         500
       ),
       updated_at = datetime('now')`
    ).run();
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('fleet_quantity_500_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}
function seedInitialData() {
  const adminCount = db.prepare("SELECT COUNT(*) as c FROM admin_users").get().c;
  if (adminCount === 0) {
    db.prepare(
      "INSERT INTO admin_users (name, email, password_hash, role) VALUES (?, ?, ?, ?)"
    ).run("Direction BN.LOC", "admin@bnloc.ma", hashPassword("BnLocAdmin2026!"), "super_admin");
  }
  const upsertSetting = db.prepare(
    `INSERT OR IGNORE INTO website_settings (key, value) VALUES (?, ?)`
  );
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    upsertSetting.run(k, typeof v === "string" ? v : JSON.stringify(v));
  }
  const insCount = db.prepare("SELECT COUNT(*) as c FROM insurance_options").get().c;
  if (insCount === 0) {
    const insertIns = db.prepare(`
      INSERT INTO insurance_options
        (code, name_fr, name_en, name_ar, description_fr, description_en, description_ar, daily_price, coverage_details, active, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertIns.run(
      "basic",
      "Assurance Basique (Incluse)",
      "Basic Insurance (Included)",
      "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0623\u0633\u0627\u0633\u064A (\u0645\u0634\u0645\u0648\u0644)",
      "Couverture essentielle incluse avec chaque location.",
      "Essential coverage included with every rental.",
      "\u062A\u063A\u0637\u064A\u0629 \u0623\u0633\u0627\u0633\u064A\u0629 \u0645\u0634\u0645\u0648\u0644\u0629 \u0645\u0639 \u0643\u0644 \u062D\u062C\u0632.",
      0,
      "Couverture basique offerte.|Protection responsabilit\xE9 civile aux tiers.|Couverture essentielle selon les termes du contrat d\u2019assurance.",
      1
    );
    insertIns.run(
      "standard",
      "Assurance Standard (CDW)",
      "Standard Insurance (CDW)",
      "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0642\u064A\u0627\u0633\u064A (CDW)",
      "Protection renforc\xE9e pour conduire en toute confiance.",
      "Enhanced Protection for confident driving.",
      "\u062D\u0645\u0627\u064A\u0629 \u0645\u0639\u0632\u0632\u0629 \u0644\u0642\u064A\u0627\u062F\u0629 \u0628\u0643\u0644 \u062B\u0642\u0629.",
      150,
      "Protection compl\xE9mentaire contre les dommages au v\xE9hicule.|R\xE9duit la responsabilit\xE9 financi\xE8re du client de 50 %.|Protection renforc\xE9e.",
      2
    );
    insertIns.run(
      "premium",
      "Assurance Premium (Protection Compl\xE8te)",
      "Premium Insurance (Full Protection)",
      "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0645\u0645\u064A\u0632 (\u062D\u0645\u0627\u064A\u0629 \u0634\u0627\u0645\u0644\u0629)",
      "Protection maximale pour voyager en toute confiance.",
      "Maximum Protection to travel with confidence.",
      "\u0623\u0642\u0635\u0649 \u062F\u0631\u062C\u0627\u062A \u0627\u0644\u062D\u0645\u0627\u064A\u0629 \u0644\u062A\u0633\u0627\u0641\u0631 \u0628\u0643\u0644 \u062B\u0642\u0629.",
      300,
      "Niveau de protection le plus \xE9lev\xE9 disponible.|Franchise nulle pour les dommages \xE9ligibles couverts.|Protection compl\xE9mentaire contre le vol, le bris de glace et les pneus, selon couverture.|Protection maximale.",
      3
    );
  }
  const svcCount = db.prepare("SELECT COUNT(*) as c FROM additional_services").get().c;
  if (svcCount === 0) {
    const insertSvc = db.prepare(`
      INSERT INTO additional_services
        (code, name_fr, name_en, name_ar, description_fr, description_en, description_ar, price, pricing_type, active, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertSvc.run(
      "airport_delivery",
      "Livraison & Reprise A\xE9roport",
      "Airport Delivery & Pickup",
      "\u0627\u0644\u062A\u0633\u0644\u064A\u0645 \u0648\u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645 \u0641\u064A \u0627\u0644\u0645\u0637\u0627\u0631",
      "Accueil personnalis\xE9 avec panneau nominatif directement \xE0 la sortie du terminal.",
      "Personal meet-and-greet right outside the arrivals terminal.",
      "\u0627\u0633\u062A\u0642\u0628\u0627\u0644 \u0634\u062E\u0635\u064A \u0639\u0646\u062F \u0645\u062E\u0631\u062C \u0627\u0644\u0645\u0637\u0627\u0631 \u0645\u0639 \u062A\u0633\u0644\u064A\u0645 \u0641\u0648\u0631\u064A \u0644\u0644\u0633\u064A\u0627\u0631\u0629.",
      0,
      "flat",
      1
    );
    insertSvc.run(
      "hotel_delivery",
      "Livraison H\xF4tel ou Riad",
      "Hotel or Riad Delivery",
      "\u0627\u0644\u062A\u0648\u0635\u064A\u0644 \u0625\u0644\u0649 \u0627\u0644\u0641\u0646\u062F\u0642 \u0623\u0648 \u0627\u0644\u0631\u064A\u0627\u0636",
      "Remise des cl\xE9s directement \xE0 votre h\xF4tel ou riad \xE0 Marrakech ou Casablanca.",
      "Doorstep handover directly at your hotel or riad in Marrakech or Casablanca.",
      "\u062A\u0633\u0644\u064A\u0645 \u0627\u0644\u0633\u064A\u0627\u0631\u0629 \u0645\u0628\u0627\u0634\u0631\u0629 \u0623\u0645\u0627\u0645 \u0627\u0644\u0641\u0646\u062F\u0642 \u0623\u0648 \u0627\u0644\u0631\u064A\u0627\u0636.",
      0,
      "flat",
      2
    );
    insertSvc.run(
      "baby_seat",
      "Si\xE8ge B\xE9b\xE9 / Enfant Isofix",
      "Isofix Baby / Child Seat",
      "\u0645\u0642\u0639\u062F \u0623\u0637\u0641\u0627\u0644 Isofix",
      "Si\xE8ge homologu\xE9 norme europ\xE9enne install\xE9 avant votre arriv\xE9e.",
      "European-certified child seat installed prior to arrival.",
      "\u0645\u0642\u0639\u062F \u0623\u0637\u0641\u0627\u0644 \u0645\u0639\u062A\u0645\u062F \u0648\u0645\u062B\u0628\u062A \u0645\u0633\u0628\u0642\u0627\u064B \u0642\u0628\u0644 \u0648\u0635\u0648\u0644\u0643\u0645.",
      50,
      "per_day",
      3
    );
    insertSvc.run(
      "extra_driver",
      "Conducteur Additionnel",
      "Additional Driver",
      "\u0633\u0627\u0626\u0642 \u0625\u0636\u0627\u0641\u064A",
      "Ajoutez un deuxi\xE8me conducteur assur\xE9 sur le contrat de location.",
      "Add a second fully insured driver to the rental agreement.",
      "\u0625\u0636\u0627\u0641\u0629 \u0633\u0627\u0626\u0642 \u062B\u0627\u0646\u064D \u0645\u0624\u0645\u0646 \u0628\u0627\u0644\u0643\u0627\u0645\u0644 \u0641\u064A \u0639\u0642\u062F \u0627\u0644\u0625\u064A\u062C\u0627\u0631.",
      60,
      "per_day",
      4
    );
    insertSvc.run(
      "wifi_4g",
      "Bo\xEEtier Wi-Fi 4G Illimit\xE9",
      "Unlimited 4G Pocket Wi-Fi",
      "\u062C\u0647\u0627\u0632 \u0648\u0627\u064A \u0641\u0627\u064A 4G \u063A\u064A\u0631 \u0645\u062D\u062F\u0648\u062F",
      "Connexion haut d\xE9bit dans tout le Maroc jusqu\u2019\xE0 5 appareils simultan\xE9s.",
      "High-speed mobile internet across Morocco for up to 5 devices.",
      "\u0625\u0646\u062A\u0631\u0646\u062A \u0639\u0627\u0644\u064A \u0627\u0644\u0633\u0631\u0639\u0629 \u0641\u064A \u062C\u0645\u064A\u0639 \u0623\u0646\u062D\u0627\u0621 \u0627\u0644\u0645\u063A\u0631\u0628 \u0644\u0640 5 \u0623\u062C\u0647\u0632\u0629.",
      70,
      "per_day",
      5
    );
  }
  const vehicleCount = db.prepare("SELECT COUNT(*) as c FROM vehicles").get().c;
  if (vehicleCount === 0) {
    const insertVehicle = db.prepare(`
      INSERT INTO vehicles
        (slug, name, brand, model, year, category, daily_price, transmission, fuel_type, seats, air_conditioning, luggage_capacity, insurance_info, description_fr, description_en, description_ar, status, license_plate, featured, images_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const seedVehicles = [
      {
        slug: "range-rover-evoque-dynamic",
        name: "Range Rover Evoque R-Dynamic",
        brand: "Land Rover",
        model: "Evoque R-Dynamic SE",
        year: 2025,
        category: "Luxe",
        daily_price: 1650,
        transmission: "Automatique",
        fuel_type: "Diesel",
        seats: 5,
        air_conditioning: 1,
        luggage_capacity: 4,
        insurance_info: "Assurance tous risques disponible, assistance VIP 24/7",
        description_fr: "SUV de prestige alliant \xE9l\xE9gance britannique, sellerie cuir Windsor, toit panoramique et cam\xE9ra 360\xB0. Id\xE9al pour vos d\xE9placements VIP \xE0 Marrakech, Casablanca ou vers les stations baln\xE9aires.",
        description_en: "Prestigious luxury SUV combining British refinement, Windsor leather interior, panoramic roof, and 360\xB0 camera. Perfect for VIP transfers in Marrakech, Casablanca, and coastal retreats.",
        description_ar: "\u0633\u064A\u0627\u0631\u0629 \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0641\u0627\u062E\u0631\u0629 \u062A\u062C\u0645\u0639 \u0628\u064A\u0646 \u0627\u0644\u0623\u0646\u0627\u0642\u0629 \u0627\u0644\u0628\u0631\u064A\u0637\u0627\u0646\u064A\u0629 \u0648\u0645\u0642\u0627\u0639\u062F \u0627\u0644\u062C\u0644\u062F \u0627\u0644\u0641\u0627\u062E\u0631 \u0648\u0627\u0644\u0633\u0642\u0641 \u0627\u0644\u0628\u0627\u0646\u0648\u0631\u0627\u0645\u064A \u0648\u0643\u0627\u0645\u064A\u0631\u0627 360 \u062F\u0631\u062C\u0629. \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0631\u062D\u0644\u0627\u062A\u0643\u0645 \u0627\u0644\u0645\u0645\u064A\u0632\u0629 \u0641\u064A \u0645\u0631\u0627\u0643\u0634 \u0648\u0627\u0644\u062F\u0627\u0631 \u0627\u0644\u0628\u064A\u0636\u0627\u0621.",
        status: "available",
        license_plate: "48219-A-26",
        featured: 1,
        images: [
          "/src/assets/images/car_range_rover_evoque_1795171197741.jpg",
          "/src/assets/images/hero_morocco_luxury_car_1795171193880.jpg"
        ]
      },
      {
        slug: "mercedes-classe-c-amg",
        name: "Mercedes-Benz Classe C AMG Line",
        brand: "Mercedes-Benz",
        model: "C 220d AMG Line",
        year: 2025,
        category: "Luxe",
        daily_price: 1350,
        transmission: "Automatique",
        fuel_type: "Diesel",
        seats: 5,
        air_conditioning: 1,
        luggage_capacity: 3,
        insurance_info: "Assurance responsabilit\xE9 civile incluse, option Z\xE9ro Franchise",
        description_fr: "Berline statutaire finition AMG Line avec bo\xEEte 9G-TRONIC, syst\xE8me MBUX derni\xE8re g\xE9n\xE9ration et confort acoustique remarquable pour vos s\xE9jours d\u2019affaires ou mariages.",
        description_en: "Executive AMG Line sedan equipped with 9G-TRONIC automatic transmission, next-gen MBUX cockpit, and whisper-quiet comfort for business travel or special occasions.",
        description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0633\u064A\u062F\u0627\u0646 \u0641\u0627\u062E\u0631\u0629 \u0628\u0641\u0626\u0629 AMG Line \u0645\u0639 \u0646\u0627\u0642\u0644 \u062D\u0631\u0643\u0629 \u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643\u064A \u0648\u0646\u0638\u0627\u0645 MBUX \u0627\u0644\u062D\u062F\u064A\u062B \u0644\u0631\u0627\u062D\u0629 \u0627\u0633\u062A\u062B\u0646\u0627\u0626\u064A\u0629 \u0641\u064A \u0631\u062D\u0644\u0627\u062A \u0627\u0644\u0623\u0639\u0645\u0627\u0644 \u0648\u0627\u0644\u0645\u0646\u0627\u0633\u0628\u0627\u062A.",
        status: "available",
        license_plate: "71904-B-26",
        featured: 1,
        images: ["/src/assets/images/car_mercedes_c_class_1795171194376.jpg"]
      },
      {
        slug: "volkswagen-t-roc-r-line",
        name: "Volkswagen T-Roc R-Line",
        brand: "Volkswagen",
        model: "T-Roc 2.0 TDI DSG",
        year: 2025,
        category: "SUV",
        daily_price: 650,
        transmission: "Automatique",
        fuel_type: "Diesel",
        seats: 5,
        air_conditioning: 1,
        luggage_capacity: 4,
        insurance_info: "Assurance incluse, kilom\xE9trage illimit\xE9 d\xE8s 3 jours",
        description_fr: "Crossover moderne agile en ville comme sur autoroute, \xE9quip\xE9 d\u2019un cockpit digital, r\xE9gulateur adaptatif et Apple CarPlay / Android Auto sans fil.",
        description_en: "Modern versatile crossover equally refined in city traffic and on Moroccan highways, featuring digital cockpit, adaptive cruise control, and wireless CarPlay.",
        description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0643\u0631\u0648\u0633 \u0623\u0648\u0641\u0631 \u0639\u0635\u0631\u064A\u0629 \u0645\u0631\u0646\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u062F\u064A\u0646\u0629 \u0648\u0639\u0644\u0649 \u0627\u0644\u0637\u0631\u0642 \u0627\u0644\u0633\u0631\u064A\u0639\u0629\u060C \u0645\u062C\u0647\u0632\u0629 \u0628\u0634\u0627\u0634\u0629 \u0631\u0642\u0645\u064A\u0629 \u0648\u0645\u062B\u0628\u062A \u0633\u0631\u0639\u0629 \u0630\u0643\u064A.",
        status: "available",
        license_plate: "55102-A-26",
        featured: 1,
        images: ["/src/assets/images/car_vw_troc_1795171201192.jpg"]
      },
      {
        slug: "dacia-duster-prestige",
        name: "Dacia Duster Prestige 4x4",
        brand: "Dacia",
        model: "Duster 1.5 dCi Prestige",
        year: 2024,
        category: "SUV",
        daily_price: 420,
        transmission: "Manuelle",
        fuel_type: "Diesel",
        seats: 5,
        air_conditioning: 1,
        luggage_capacity: 4,
        insurance_info: "Assurance incluse, id\xE9al routes de l\u2019Atlas et d\xE9sert",
        description_fr: "Le compagnon incontournable des circuits au Maroc : garde au sol g\xE9n\xE9reuse, faible consommation diesel, grand coffre familial et climatisation automatique.",
        description_en: "Morocco\u2019s favorite road-trip SUV with generous ground clearance, thrifty diesel economy, spacious family trunk, and automatic climate control.",
        description_ar: "\u0627\u0644\u0631\u0641\u064A\u0642 \u0627\u0644\u0645\u062B\u0627\u0644\u064A \u0644\u0631\u062D\u0644\u0627\u062A \u0627\u0633\u062A\u0643\u0634\u0627\u0641 \u0627\u0644\u0645\u063A\u0631\u0628 \u0628\u0641\u0636\u0644 \u0627\u0631\u062A\u0641\u0627\u0639\u0647\u0627 \u0627\u0644\u0645\u0631\u064A\u062D \u0648\u0627\u0642\u062A\u0635\u0627\u062F\u0647\u0627 \u0641\u064A \u0627\u0633\u062A\u0647\u0644\u0627\u0643 \u0627\u0644\u062F\u064A\u0632\u0644 \u0648\u0635\u0646\u062F\u0648\u0642\u0647\u0627 \u0627\u0644\u0648\u0627\u0633\u0639.",
        status: "available",
        license_plate: "30945-D-26",
        featured: 1,
        images: ["/src/assets/images/car_dacia_duster_1795171236433.jpg"]
      },
      {
        slug: "peugeot-208-gt",
        name: "Peugeot 208 GT Line",
        brand: "Peugeot",
        model: "208 1.2 PureTech EAT8",
        year: 2025,
        category: "Compacte",
        daily_price: 360,
        transmission: "Automatique",
        fuel_type: "Essence",
        seats: 5,
        air_conditioning: 1,
        luggage_capacity: 2,
        insurance_info: "Assurance incluse, assistance 24h/24",
        description_fr: "Citadine dynamique au design affirm\xE9 avec i-Cockpit 3D, bo\xEEte automatique fluide et cam\xE9ra de recul pour stationner sans effort en centre-ville.",
        description_en: "Sharp urban hatchback featuring Peugeot 3D i-Cockpit, smooth automatic gearbox, and rearview camera for effortless city parking.",
        description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0645\u062F\u064A\u0646\u0629 \u0623\u0646\u064A\u0642\u0629 \u0648\u062F\u064A\u0646\u0627\u0645\u064A\u0643\u064A\u0629 \u0645\u0639 \u0644\u0648\u062D\u0629 \u0642\u064A\u0627\u062F\u0629 \u062B\u0644\u0627\u062B\u064A\u0629 \u0627\u0644\u0623\u0628\u0639\u0627\u062F \u0648\u0646\u0627\u0642\u0644 \u062D\u0631\u0643\u0629 \u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643\u064A \u0648\u0643\u0627\u0645\u064A\u0631\u0627 \u062E\u0644\u0641\u064A\u0629.",
        status: "available",
        license_plate: "84210-A-26",
        featured: 1,
        images: ["/src/assets/images/car_peugeot_208_1795171195386.jpg"]
      },
      {
        slug: "renault-clio-5-techno",
        name: "Renault Clio 5 Techno",
        brand: "Renault",
        model: "Clio V 1.5 Blue dCi",
        year: 2024,
        category: "Compacte",
        daily_price: 310,
        transmission: "Manuelle",
        fuel_type: "Diesel",
        seats: 5,
        air_conditioning: 1,
        luggage_capacity: 2,
        insurance_info: "Assurance incluse, consommation ultra-\xE9conomique",
        description_fr: "Compacte polyvalente, \xE9conomique et confortable. Parfaite pour les couples et voyageurs recherchant fiabilit\xE9 et tarif ma\xEEtris\xE9 en MAD.",
        description_en: "Economical and comfortable compact hatchback\u2014ideal for couples and solo travelers seeking reliability and transparent MAD pricing.",
        description_ar: "\u0633\u064A\u0627\u0631\u0629 \u0645\u062F\u0645\u062C\u0629 \u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629 \u0648\u0645\u0631\u064A\u062D\u0629\u060C \u0645\u062B\u0627\u0644\u064A\u0629 \u0644\u0644\u0623\u0632\u0648\u0627\u062C \u0648\u0627\u0644\u0645\u0633\u0627\u0641\u0631\u064A\u0646 \u0627\u0644\u0628\u0627\u062D\u062B\u064A\u0646 \u0639\u0646 \u0627\u0644\u0645\u0648\u062B\u0648\u0642\u064A\u0629 \u0648\u0627\u0644\u0633\u0639\u0631 \u0627\u0644\u0645\u0646\u0627\u0633\u0628 \u0628\u0627\u0644\u062F\u0631\u0647\u0645 \u0627\u0644\u0645\u063A\u0631\u0628\u064A.",
        status: "available",
        license_plate: "21873-B-26",
        featured: 1,
        images: ["/src/assets/images/car_renault_clio_1795171194664.jpg"]
      }
    ];
    for (const v of seedVehicles) {
      insertVehicle.run(
        v.slug,
        v.name,
        v.brand,
        v.model,
        v.year,
        v.category,
        v.daily_price,
        v.transmission,
        v.fuel_type,
        v.seats,
        v.air_conditioning,
        v.luggage_capacity,
        v.insurance_info,
        v.description_fr,
        v.description_en,
        v.description_ar,
        v.status,
        v.license_plate,
        v.featured,
        JSON.stringify(v.images)
      );
    }
  }
  const resCount = db.prepare("SELECT COUNT(*) as c FROM reservations").get().c;
  if (resCount === 0) {
    const vehicles = db.prepare("SELECT id, slug, daily_price FROM vehicles ORDER BY id ASC").all();
    const vBySlug = Object.fromEntries(vehicles.map((v) => [v.slug, v]));
    const insRows = db.prepare("SELECT id, code, name_fr, daily_price FROM insurance_options").all();
    const insByCode = Object.fromEntries(insRows.map((i) => [i.code, i]));
    const insertCustomer = db.prepare(`
      INSERT INTO customers (full_name, email, phone, country, driver_license_number, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const clio = vBySlug["renault-clio-5-techno"];
    if (clio) {
      db.prepare(
        `INSERT INTO maintenance_schedules (vehicle_id, title, start_date, end_date, status, cost, notes)
         VALUES (?, ?, ?, ?, 'completed', ?, ?)`
      ).run(
        clio.id,
        "R\xE9vision compl\xE8te 40 000 km & freins",
        "2026-11-01",
        "2026-11-03",
        1450,
        "Vidange synth\xE9tique, filtres, plaquettes avant et contr\xF4le climatisation."
      );
    }
  }
}
function getWebsiteSettings() {
  const rows = db.prepare("SELECT key, value FROM website_settings").all();
  const map = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  const parseJson = (key, fallback) => {
    if (!(key in map)) return fallback;
    try {
      return JSON.parse(map[key]);
    } catch {
      return fallback;
    }
  };
  return {
    agency_name: map.agency_name ?? DEFAULT_SETTINGS.agency_name,
    slogan: map.slogan ?? DEFAULT_SETTINGS.slogan,
    logo_url: map.logo_url ?? DEFAULT_SETTINGS.logo_url,
    phone: map.phone ?? DEFAULT_SETTINGS.phone,
    whatsapp: map.whatsapp ?? DEFAULT_SETTINGS.whatsapp,
    email: map.email ?? DEFAULT_SETTINGS.email,
    address: map.address ?? DEFAULT_SETTINGS.address,
    city: map.city ?? DEFAULT_SETTINGS.city,
    google_maps_url: map.google_maps_url ?? DEFAULT_SETTINGS.google_maps_url,
    opening_hours: map.opening_hours ?? DEFAULT_SETTINGS.opening_hours,
    facebook_url: map.facebook_url ?? DEFAULT_SETTINGS.facebook_url,
    instagram_url: map.instagram_url ?? DEFAULT_SETTINGS.instagram_url,
    currency: map.currency ?? DEFAULT_SETTINGS.currency,
    rate_eur: Number(map.rate_eur ?? DEFAULT_SETTINGS.rate_eur),
    rate_usd: Number(map.rate_usd ?? DEFAULT_SETTINGS.rate_usd),
    rate_gbp: Number(map.rate_gbp ?? DEFAULT_SETTINGS.rate_gbp),
    supported_languages: parseJson("supported_languages", DEFAULT_SETTINGS.supported_languages),
    min_rental_days: Number(map.min_rental_days ?? DEFAULT_SETTINGS.min_rental_days),
    deposit_amount_mad: Number(map.deposit_amount_mad ?? DEFAULT_SETTINGS.deposit_amount_mad),
    cancellation_policy_fr: map.cancellation_policy_fr ?? DEFAULT_SETTINGS.cancellation_policy_fr,
    cancellation_policy_en: map.cancellation_policy_en ?? DEFAULT_SETTINGS.cancellation_policy_en,
    cancellation_policy_ar: map.cancellation_policy_ar ?? DEFAULT_SETTINGS.cancellation_policy_ar,
    rental_conditions_fr: map.rental_conditions_fr ?? DEFAULT_SETTINGS.rental_conditions_fr,
    rental_conditions_en: map.rental_conditions_en ?? DEFAULT_SETTINGS.rental_conditions_en,
    rental_conditions_ar: map.rental_conditions_ar ?? DEFAULT_SETTINGS.rental_conditions_ar,
    airport_delivery_enabled: map.airport_delivery_enabled !== void 0 ? map.airport_delivery_enabled === "true" || map.airport_delivery_enabled === "1" : DEFAULT_SETTINGS.airport_delivery_enabled,
    airport_delivery_fee: Number(
      map.airport_delivery_fee ?? DEFAULT_SETTINGS.airport_delivery_fee
    ),
    hotel_delivery_enabled: map.hotel_delivery_enabled !== void 0 ? map.hotel_delivery_enabled === "true" || map.hotel_delivery_enabled === "1" : DEFAULT_SETTINGS.hotel_delivery_enabled,
    hotel_delivery_fee: Number(map.hotel_delivery_fee ?? DEFAULT_SETTINGS.hotel_delivery_fee),
    locations: parseJson("locations", DEFAULT_SETTINGS.locations),
    delivery_locations: parseJson("delivery_locations", DEFAULT_SETTINGS.delivery_locations).map(
      (item, idx) => {
        const name = typeof item?.name === "string" ? item.name.trim() : "";
        const type = item?.type === "Agence" || item?.type === "A\xE9roport" || item?.type === "H\xF4tel" || item?.type === "Gare" || item?.type === "Ville" ? item.type : "A\xE9roport";
        const parsedFee = Number(item?.fee);
        const fee = Number.isFinite(parsedFee) && parsedFee >= 0 ? Math.round(parsedFee) : inferDefaultLocationFee(name, type);
        return {
          id: typeof item?.id === "string" && item.id.trim() ? item.id.trim() : `loc-${idx}`,
          name,
          type,
          fee,
          active: item?.active !== false
        };
      }
    )
  };
}
var VALID_TRANSMISSIONS = ["Manuelle", "Automatique"];
function getVehicleTransmissionsMap(vehicleIds) {
  let rows = [];
  if (vehicleIds && vehicleIds.length > 0) {
    const placeholders = vehicleIds.map(() => "?").join(", ");
    rows = db.prepare(
      `SELECT * FROM vehicle_transmissions
         WHERE vehicle_id IN (${placeholders})
         ORDER BY CASE transmission WHEN 'Manuelle' THEN 0 ELSE 1 END, id ASC`
    ).all(...vehicleIds);
  } else {
    rows = db.prepare(
      `SELECT * FROM vehicle_transmissions
         ORDER BY vehicle_id ASC, CASE transmission WHEN 'Manuelle' THEN 0 ELSE 1 END, id ASC`
    ).all();
  }
  const map = /* @__PURE__ */ new Map();
  for (const r of rows) {
    const vid = Number(r.vehicle_id);
    let images = [];
    try {
      const parsed = JSON.parse(String(r.images_json || "[]"));
      if (Array.isArray(parsed)) images = parsed.map(String);
    } catch {
      images = [];
    }
    const opt = {
      id: Number(r.id),
      vehicle_id: vid,
      transmission: String(r.transmission) === "Manuelle" ? "Manuelle" : "Automatique",
      enabled: Boolean(r.enabled),
      daily_price: Number(r.daily_price ?? 0),
      total_quantity: Math.max(0, Math.floor(Number(r.total_quantity ?? 0))),
      status: String(r.status || "available"),
      manual_status: String(r.manual_status || ""),
      images
    };
    const list = map.get(vid) || [];
    list.push(opt);
    map.set(vid, list);
  }
  return map;
}
function recomputeVehicleSummaryFromTransmissions(vehicleId) {
  const vehRow = db.prepare("SELECT id, transmission, daily_price, status, total_quantity FROM vehicles WHERE id = ?").get(vehicleId);
  if (!vehRow) return;
  const opts = getVehicleTransmissionsMap([vehicleId]).get(vehicleId) || [];
  if (opts.length === 0) return;
  const enabledOpts = opts.filter((o) => o.enabled);
  const activePool = enabledOpts.length > 0 ? enabledOpts : opts;
  const minPrice = Math.min(...activePool.map((o) => Number(o.daily_price || 0)));
  const totalQty = enabledOpts.reduce(
    (sum, o) => sum + Math.max(0, Math.floor(Number(o.total_quantity ?? 0))),
    0
  );
  const preferred = enabledOpts.find((o) => o.transmission === vehRow.transmission) || enabledOpts[0] || opts[0];
  let nextStatus = "available";
  if (enabledOpts.length === 0) {
    nextStatus = vehRow.status || "available";
  } else if (enabledOpts.every((o) => o.status === "maintenance")) {
    nextStatus = "maintenance";
  } else if (enabledOpts.some((o) => o.status === "available")) {
    nextStatus = "available";
  } else if (enabledOpts.some((o) => o.status === "rented")) {
    nextStatus = "rented";
  } else {
    nextStatus = enabledOpts[0].status || "available";
  }
  db.prepare(
    `UPDATE vehicles
     SET daily_price = ?, transmission = ?, total_quantity = ?, status = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(minPrice, preferred.transmission, totalQty, nextStatus, vehicleId);
}
function upsertVehicleTransmissions(vehicleId, options) {
  const existing = getVehicleTransmissionsMap([vehicleId]).get(vehicleId) || [];
  const existingByTrans = new Map(existing.map((e) => [e.transmission, e]));
  const stmt = db.prepare(`
    INSERT INTO vehicle_transmissions
      (vehicle_id, transmission, enabled, daily_price, total_quantity, status, manual_status, images_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(vehicle_id, transmission) DO UPDATE SET
      enabled = excluded.enabled,
      daily_price = excluded.daily_price,
      total_quantity = excluded.total_quantity,
      status = excluded.status,
      manual_status = excluded.manual_status,
      images_json = excluded.images_json,
      updated_at = datetime('now')
  `);
  for (const tName of VALID_TRANSMISSIONS) {
    const incoming = options.find((o) => o.transmission === tName);
    const prev = existingByTrans.get(tName);
    if (!incoming && prev) continue;
    const enabled = incoming ? Boolean(incoming.enabled) : Boolean(prev?.enabled);
    const dailyPrice = Math.max(
      0,
      Number(incoming?.daily_price ?? prev?.daily_price ?? 0)
    );
    const totalQty = Math.max(
      0,
      Math.floor(Number(incoming?.total_quantity ?? prev?.total_quantity ?? (enabled ? 1 : 0)))
    );
    const status = incoming?.status ?? prev?.status ?? "available";
    let manualStatus = prev?.manual_status ?? "";
    if (incoming?.manual_status !== void 0) {
      manualStatus = incoming.manual_status;
    } else if (incoming?.status !== void 0) {
      if (incoming.status === "available") {
        manualStatus = "";
      } else if (!prev) {
        manualStatus = incoming.status;
      } else if (incoming.status !== prev.status) {
        manualStatus = incoming.status;
      } else {
        manualStatus = prev.manual_status === incoming.status ? incoming.status : "";
      }
    }
    const images = Array.isArray(incoming?.images) ? incoming.images : prev?.images ?? [];
    stmt.run(
      vehicleId,
      tName,
      enabled ? 1 : 0,
      dailyPrice,
      totalQty,
      status,
      manualStatus,
      JSON.stringify(images)
    );
  }
  recomputeVehicleSummaryFromTransmissions(vehicleId);
}
function normalizeVehicleDisplayOrders() {
  db.transaction(() => {
    const rows = db.prepare("SELECT id FROM vehicles ORDER BY display_order ASC, id ASC").all();
    const upd = db.prepare("UPDATE vehicles SET display_order = ? WHERE id = ?");
    rows.forEach((r, idx) => upd.run(idx + 1, r.id));
  })();
}
function reorderVehiclesByIds(orderedIds) {
  const cleanIds = [];
  const seen = /* @__PURE__ */ new Set();
  for (const raw of orderedIds) {
    const num = Number(raw);
    if (Number.isInteger(num) && num > 0 && !seen.has(num)) {
      seen.add(num);
      cleanIds.push(num);
    }
  }
  db.transaction(() => {
    const allRows = db.prepare("SELECT id FROM vehicles ORDER BY display_order ASC, id ASC").all();
    const existingSet = new Set(allRows.map((r) => r.id));
    const finalOrder = [];
    for (const id of cleanIds) {
      if (existingSet.has(id)) {
        finalOrder.push(id);
      }
    }
    for (const r of allRows) {
      if (!finalOrder.includes(r.id)) {
        finalOrder.push(r.id);
      }
    }
    const upd = db.prepare(
      `UPDATE vehicles SET display_order = ?, updated_at = datetime('now') WHERE id = ?`
    );
    finalOrder.forEach((id, idx) => {
      upd.run(idx + 1, id);
    });
  })();
}
function resolveTargetPositionIndex(position, totalCount) {
  if (totalCount <= 0) return null;
  if (typeof position === "number" && Number.isFinite(position)) {
    const p = Math.round(position);
    return Math.max(0, Math.min(totalCount - 1, p - 1));
  }
  const token = String(position).trim().toLowerCase();
  if (token === "first" || token === "top" || token === "premier") return 0;
  if (token === "second" || token === "deuxieme" || token === "deuxi\xE8me") {
    return Math.min(totalCount - 1, 1);
  }
  if (token === "third" || token === "troisieme" || token === "troisi\xE8me") {
    return Math.min(totalCount - 1, 2);
  }
  if (token === "fourth" || token === "quatrieme" || token === "quatri\xE8me") {
    return Math.min(totalCount - 1, 3);
  }
  if (token === "middle" || token === "milieu") {
    return Math.floor((totalCount - 1) / 2);
  }
  if (token === "last" || token === "bottom" || token === "dernier" || token === "bas") {
    return totalCount - 1;
  }
  const parsed = Number(token);
  if (Number.isFinite(parsed) && parsed >= 1) {
    return Math.max(0, Math.min(totalCount - 1, Math.round(parsed) - 1));
  }
  return null;
}
function moveVehicleToPosition(vehicleId, position) {
  let moved = false;
  db.transaction(() => {
    const rows = db.prepare("SELECT id FROM vehicles ORDER BY display_order ASC, id ASC").all();
    const currentIdx = rows.findIndex((r) => r.id === vehicleId);
    if (currentIdx === -1) return;
    const targetIdx = resolveTargetPositionIndex(position, rows.length);
    if (targetIdx === null) return;
    const ids = rows.map((r) => r.id);
    const [item] = ids.splice(currentIdx, 1);
    ids.splice(targetIdx, 0, item);
    const upd = db.prepare(
      `UPDATE vehicles SET display_order = ?, updated_at = datetime('now') WHERE id = ?`
    );
    ids.forEach((id, idx) => {
      upd.run(idx + 1, id);
    });
    moved = true;
  })();
  return moved;
}
function hydrateVehicle(row, transOptions) {
  let images = [];
  try {
    const parsed = JSON.parse(String(row.images_json || "[]"));
    if (Array.isArray(parsed)) images = parsed.map(String);
  } catch {
    images = [];
  }
  const id = Number(row.id);
  const primaryTrans = String(row.transmission);
  const rawPrice = Number(row.daily_price);
  const rawQty = Math.max(0, Math.floor(Number(row.total_quantity ?? 1)));
  const rawStatus = String(row.status);
  const transmissions = transOptions && transOptions.length > 0 ? transOptions : [
    {
      vehicle_id: id,
      transmission: primaryTrans,
      enabled: true,
      daily_price: rawPrice,
      total_quantity: rawQty,
      status: rawStatus,
      images: []
    }
  ];
  return {
    id,
    slug: String(row.slug),
    name: String(row.name),
    brand: String(row.brand),
    model: String(row.model),
    year: Number(row.year),
    category: String(row.category),
    daily_price: rawPrice,
    transmission: primaryTrans,
    transmissions,
    fuel_type: String(row.fuel_type),
    seats: Number(row.seats),
    doors: Number(row.doors ?? 4),
    air_conditioning: Boolean(row.air_conditioning),
    luggage_capacity: Number(row.luggage_capacity),
    insurance_info: String(row.insurance_info || ""),
    description_fr: String(row.description_fr || ""),
    description_en: String(row.description_en || ""),
    description_ar: String(row.description_ar || ""),
    status: rawStatus,
    license_plate: String(row.license_plate || ""),
    featured: Boolean(row.featured),
    active: row.active === void 0 ? true : Boolean(row.active),
    display_order: Number(row.display_order ?? 0),
    total_quantity: rawQty,
    images,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at)
  };
}
function toPublicVehicle(vehicle) {
  const {
    total_quantity: _tq,
    reserved_quantity: _rq,
    available_quantity: _aq,
    transmissions,
    ...publicFields
  } = vehicle;
  const publicTransmissions = Array.isArray(transmissions) ? transmissions.filter((t) => t.enabled).map((t) => {
    const {
      total_quantity: _ttq,
      reserved_quantity: _trq,
      available_quantity: _taq,
      manual_status: _tms,
      ...publicTrans
    } = t;
    return publicTrans;
  }) : void 0;
  return {
    ...publicFields,
    ...publicTransmissions ? { transmissions: publicTransmissions } : {}
  };
}
function intersectTwoRangeLists(aList, bList) {
  const out = [];
  for (const a of aList) {
    for (const b of bList) {
      const start = a.start_date > b.start_date ? a.start_date : b.start_date;
      const end = a.end_date < b.end_date ? a.end_date : b.end_date;
      if (start <= end) {
        out.push({
          start_date: start,
          end_date: end,
          type: a.type === "maintenance" && b.type === "maintenance" ? "maintenance" : "reservation",
          reason: a.reason || b.reason
        });
      }
    }
  }
  out.sort((x, y) => x.start_date.localeCompare(y.start_date));
  return out;
}
function intersectBookedRanges(lists) {
  if (lists.length === 0) return [];
  let acc = lists[0];
  for (let i = 1; i < lists.length; i++) {
    acc = intersectTwoRangeLists(acc, lists[i]);
  }
  return acc;
}
function getDbVehicleInventory(vehicleId, pickupDate, returnDate, excludeReservationId, transmission) {
  const vehicleRow = db.prepare("SELECT id, total_quantity, status, active, transmission, daily_price FROM vehicles WHERE id = ?").get(vehicleId);
  const transRows = getVehicleTransmissionsMap([vehicleId]).get(vehicleId) || [];
  const primaryTrans = vehicleRow?.transmission === "Manuelle" ? "Manuelle" : "Automatique";
  const effectiveTransRows = transRows.length > 0 ? transRows : vehicleRow ? [
    {
      vehicle_id: vehicleId,
      transmission: primaryTrans,
      enabled: true,
      daily_price: Number(vehicleRow.daily_price ?? 0),
      total_quantity: Math.max(0, Math.floor(Number(vehicleRow.total_quantity ?? 1))),
      status: vehicleRow.status || "available",
      images: []
    }
  ] : [];
  const reservations = db.prepare(
    `SELECT id, pickup_date, return_date, status, reference, transmission
       FROM reservations
       WHERE vehicle_id = ? AND status IN ('pending', 'confirmed', 'ongoing')`
  ).all(vehicleId);
  const maintenanceSchedules = db.prepare(
    `SELECT id, start_date, end_date, status, title, transmission
       FROM maintenance_schedules
       WHERE vehicle_id = ? AND status IN ('scheduled', 'in_progress')`
  ).all(vehicleId);
  const today = todayISO();
  const computeForOption = (opt) => {
    const qty = Math.max(0, Math.floor(Number(opt.total_quantity ?? 0)));
    const matchingRes = reservations.filter(
      (r) => r.transmission === opt.transmission || (!r.transmission || r.transmission === "") && opt.transmission === primaryTrans
    );
    const matchingMaint = maintenanceSchedules.filter(
      (m) => !m.transmission || m.transmission === "" || m.transmission === opt.transmission
    );
    const booked_ranges2 = getFullyBookedRanges({
      totalQuantity: qty,
      reservations: matchingRes,
      maintenanceSchedules: matchingMaint
    });
    if (!vehicleRow || vehicleRow.active === 0 || !opt.enabled) {
      return {
        option: opt,
        total_quantity: qty,
        reserved_quantity: qty,
        available_quantity: 0,
        available: false,
        reason: "reservation_overlap",
        booked_ranges: booked_ranges2
      };
    }
    if (opt.status === "maintenance") {
      return {
        option: opt,
        total_quantity: qty,
        reserved_quantity: 0,
        available_quantity: 0,
        available: false,
        reason: "maintenance_overlap",
        booked_ranges: booked_ranges2
      };
    }
    if (pickupDate && returnDate) {
      const conflict = checkVehiclePeriodConflicts({
        pickupDate,
        returnDate,
        totalQuantity: qty,
        reservations: matchingRes,
        maintenanceSchedules: matchingMaint,
        excludeReservationId,
        allowOverlappingReservations: false
      });
      const peakReserved = calculatePeakConcurrentReservations(
        pickupDate,
        returnDate,
        matchingRes,
        excludeReservationId
      );
      const reserved_quantity3 = Math.min(qty, peakReserved);
      const available_quantity3 = conflict.reason === "maintenance_overlap" || conflict.reason === "invalid_dates" ? 0 : Math.max(0, qty - peakReserved);
      return {
        option: opt,
        total_quantity: qty,
        reserved_quantity: reserved_quantity3,
        available_quantity: available_quantity3,
        available: conflict.available,
        reason: conflict.reason,
        booked_ranges: booked_ranges2
      };
    }
    const upcomingRes = matchingRes.filter((r) => r.return_date >= today);
    let reserved_quantity2 = 0;
    if (upcomingRes.length > 0) {
      const maxReturn = upcomingRes.reduce(
        (max, r) => r.return_date > max ? r.return_date : max,
        today
      );
      const windowEnd = addDaysISO(maxReturn, 1);
      reserved_quantity2 = Math.min(
        qty,
        calculatePeakConcurrentReservations(today, windowEnd, upcomingRes, excludeReservationId)
      );
    }
    const inMaintToday = matchingMaint.some(
      (m) => m.status === "in_progress" || m.start_date <= today && m.end_date >= today
    );
    const available_quantity2 = inMaintToday ? 0 : Math.max(0, qty - reserved_quantity2);
    return {
      option: opt,
      total_quantity: qty,
      reserved_quantity: reserved_quantity2,
      available_quantity: available_quantity2,
      available: !inMaintToday && available_quantity2 > 0,
      reason: inMaintToday ? "maintenance_overlap" : null,
      booked_ranges: booked_ranges2
    };
  };
  const perTransStats = effectiveTransRows.map(computeForOption);
  const enrichedTransmissions = perTransStats.map((s) => ({
    ...s.option,
    total_quantity: s.total_quantity,
    reserved_quantity: s.reserved_quantity,
    available_quantity: s.available_quantity,
    is_available_for_dates: s.available,
    conflict_reason: s.reason
  }));
  if (transmission) {
    const found = perTransStats.find((s) => s.option.transmission === transmission);
    if (!found) {
      return {
        total_quantity: 0,
        reserved_quantity: 0,
        available_quantity: 0,
        available: false,
        reason: "reservation_overlap",
        booked_ranges: [],
        transmissions: enrichedTransmissions
      };
    }
    return {
      total_quantity: found.total_quantity,
      reserved_quantity: found.reserved_quantity,
      available_quantity: found.available_quantity,
      available: found.available,
      reason: found.reason,
      booked_ranges: found.booked_ranges,
      transmissions: enrichedTransmissions
    };
  }
  const enabledStats = perTransStats.filter((s) => s.option.enabled);
  const total_quantity = enabledStats.reduce((sum, s) => sum + s.total_quantity, 0);
  const reserved_quantity = enabledStats.reduce((sum, s) => sum + s.reserved_quantity, 0);
  const available_quantity = enabledStats.reduce((sum, s) => sum + s.available_quantity, 0);
  const available = Boolean(vehicleRow && vehicleRow.active !== 0 && enabledStats.some((s) => s.available));
  const reason = available ? null : enabledStats.length > 0 && enabledStats.every((s) => s.reason === "maintenance_overlap") ? "maintenance_overlap" : "reservation_overlap";
  const booked_ranges = enabledStats.length > 0 ? intersectBookedRanges(enabledStats.map((s) => s.booked_ranges)) : [];
  return {
    total_quantity,
    reserved_quantity,
    available_quantity,
    available,
    reason,
    booked_ranges,
    transmissions: enrichedTransmissions
  };
}
function checkDbVehicleAvailability(vehicleId, pickupDate, returnDate, excludeReservationId, transmission) {
  const inv = getDbVehicleInventory(
    vehicleId,
    pickupDate,
    returnDate,
    excludeReservationId,
    transmission
  );
  return {
    available: inv.available,
    reason: inv.reason
  };
}
function syncVehicleAvailabilityAndStatus(vehicleId, preserveMaintenanceTrans) {
  const today = todayISO();
  const vehicleRow = db.prepare("SELECT id, total_quantity, transmission FROM vehicles WHERE id = ?").get(vehicleId);
  if (!vehicleRow) return;
  const primaryTrans = vehicleRow.transmission === "Manuelle" ? "Manuelle" : "Automatique";
  const transOpts = getVehicleTransmissionsMap([vehicleId]).get(vehicleId) || [];
  db.prepare(
    `DELETE FROM vehicle_availability WHERE vehicle_id = ? AND type IN ('reservation', 'maintenance')`
  ).run(vehicleId);
  const activeRes = db.prepare(
    `SELECT id, reference, pickup_date, return_date, status, transmission
       FROM reservations
       WHERE vehicle_id = ? AND status IN ('pending', 'confirmed', 'ongoing')`
  ).all(vehicleId);
  const activeMaint = db.prepare(
    `SELECT id, title, start_date, end_date, status, transmission
       FROM maintenance_schedules
       WHERE vehicle_id = ? AND status IN ('scheduled', 'in_progress')`
  ).all(vehicleId);
  const insAvail = db.prepare(
    `INSERT INTO vehicle_availability (vehicle_id, start_date, end_date, type, reference_id, reason, transmission)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  for (const m of activeMaint) {
    insAvail.run(
      vehicleId,
      m.start_date,
      m.end_date,
      "maintenance",
      m.id,
      m.title,
      m.transmission || ""
    );
  }
  const tomorrow = addDaysISO(today, 1);
  if (transOpts.length > 0) {
    const updateTransStatus = db.prepare(
      `UPDATE vehicle_transmissions SET status = ?, updated_at = datetime('now') WHERE vehicle_id = ? AND transmission = ?`
    );
    for (const opt of transOpts) {
      const qty = Math.max(0, Math.floor(Number(opt.total_quantity ?? 0)));
      const resForT = activeRes.filter(
        (r) => r.transmission === opt.transmission || (!r.transmission || r.transmission === "") && opt.transmission === primaryTrans
      );
      const maintForT = activeMaint.filter(
        (m) => !m.transmission || m.transmission === "" || m.transmission === opt.transmission
      );
      if (opt.enabled) {
        const fullResRanges2 = getFullyBookedRanges({
          totalQuantity: qty,
          reservations: resForT,
          maintenanceSchedules: []
        });
        for (const range of fullResRanges2) {
          insAvail.run(
            vehicleId,
            range.start_date,
            range.end_date,
            "reservation",
            null,
            "Complet sur cette p\xE9riode",
            opt.transmission
          );
        }
      }
      const hasCurrentMaint2 = maintForT.some(
        (m) => m.status === "in_progress" || m.start_date <= today && m.end_date >= today
      );
      const ongoingToday2 = calculatePeakConcurrentReservations(
        today,
        tomorrow,
        resForT.filter((r) => r.status === "ongoing")
      );
      const blockingToday2 = calculatePeakConcurrentReservations(today, tomorrow, resForT);
      let tStatus = "available";
      if (preserveMaintenanceTrans?.has(opt.transmission) || hasCurrentMaint2 || opt.manual_status === "maintenance") {
        tStatus = "maintenance";
      } else if (qty > 0 && ongoingToday2 >= qty) {
        tStatus = "rented";
      } else if (opt.manual_status === "rented") {
        tStatus = "rented";
      } else if (qty > 0 && blockingToday2 >= qty) {
        tStatus = "reserved";
      } else if (opt.manual_status === "reserved") {
        tStatus = "reserved";
      }
      updateTransStatus.run(tStatus, vehicleId, opt.transmission);
    }
    recomputeVehicleSummaryFromTransmissions(vehicleId);
    return;
  }
  const totalQty = Math.max(0, Math.floor(Number(vehicleRow.total_quantity ?? 1)));
  const fullResRanges = getFullyBookedRanges({
    totalQuantity: totalQty,
    reservations: activeRes,
    maintenanceSchedules: []
  });
  for (const range of fullResRanges) {
    insAvail.run(
      vehicleId,
      range.start_date,
      range.end_date,
      "reservation",
      null,
      "Complet sur cette p\xE9riode",
      ""
    );
  }
  const hasCurrentMaint = activeMaint.some(
    (m) => m.status === "in_progress" || m.start_date <= today && m.end_date >= today
  );
  const ongoingToday = calculatePeakConcurrentReservations(
    today,
    tomorrow,
    activeRes.filter((r) => r.status === "ongoing")
  );
  const blockingToday = calculatePeakConcurrentReservations(today, tomorrow, activeRes);
  let nextStatus = "available";
  if (hasCurrentMaint) {
    nextStatus = "maintenance";
  } else if (totalQty > 0 && ongoingToday >= totalQty) {
    nextStatus = "rented";
  } else if (totalQty > 0 && blockingToday >= totalQty) {
    nextStatus = "reserved";
  }
  db.prepare(
    `UPDATE vehicles SET status = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(nextStatus, vehicleId);
}
function seedHotelsRiadsDb() {
  const countRow = db.prepare("SELECT COUNT(*) AS c FROM hotels_riads").get();
  if (countRow.c > 0) return;
  const hotels = [
    "2Ciels Boutique H\xF4tel",
    "AG Hotel & Spa",
    "Amanjena Marrakech",
    "Appart Hotel Amina Resort",
    "Aqua Mirage Club Marrakech",
    "Barcel\xF3 Palmeraie Oasis Resort",
    "Be Live Collection Marrakech",
    "Dellarosa Boutique Hotel",
    "Diwane Hotel & Spa Marrakech",
    "Es Saadi Marrakech Resort",
    "Fairmont Royal Palm Marrakech",
    "Four Seasons Resort Marrakech",
    "Grand Plaza Marrakech",
    "Hotel du Golf By Pickalbatros",
    "Hotel du Golf Rotana",
    "Hotel Jadali & Spa",
    "Hotel Racine Marrakech",
    "Iberostar Club Palmeraie Marrakech",
    "Jaal Riad Resort",
    "Kech Boutique Hotel & Spa",
    "Kenzi Club Agdal Medina",
    "Kenzi Menara Palace",
    "Kenzi Rose Garden",
    "La Mamounia",
    "La Maison des Oliviers",
    "Labranda Targa Club Aquapark",
    "Longue Vie Hotels",
    "Mandarin Oriental Marrakech",
    "Marrakech Ryads Parc & Spa",
    "Medina Gardens Marrakech Adults Only",
    "M\xF6venpick Hotel Mansour Eddahbi Marrakech",
    "Nobu Hotel Marrakech",
    "Palais Namaskar",
    "Park Hyatt Marrakech",
    "Pickalbatros Aqua Fun Club Resort",
    "Pickalbatros Sungo Club",
    "Pickalbatros H\xF4tel du Golf \u2013 Adults Friendly",
    "Rawabi Hotel & Spa Marrakech",
    "RIU Tikida Palmeraie",
    "Savoy Le Grand Hotel Marrakech",
    "Selman Marrakech",
    "Sirayane Boutique Hotel & Spa",
    "Sofitel Marrakech Palais Imp\xE9rial & Spa",
    "Sol Oasis Marrakech",
    "Taj Atlas Wellness Boutique",
    "The Oberoi Marrakech",
    "Valeria Dar Atlas Resort",
    "Valeria Madina Club Resort",
    "ZALAGH Kasbah Hotel & Spa",
    "H\xF4tel El Andalous Lounge & Spa",
    "Adam Park Marrakech Hotel & Spa",
    "Grand Mogador Menara & Spa",
    "Grand Mogador Agdal",
    "Le M\xE9ridien N'Fis",
    "Atlas Asni",
    "Hotel Oudaya & Spa",
    "H\xF4tel Almas",
    "Hotel Lawrence d'Arabie",
    "Hotel Farah Marrakech",
    "Imperial Holiday H\xF4tel & Spa",
    "Hotel Marrakech Le Semiramis",
    "Wazo Hotel",
    "Ibis Marrakech Palmeraie",
    "Kennedy Hospitality Resort",
    "Pestana CR7 Marrakech"
  ];
  const riads = [
    "Angsana Riads Collection",
    "El Fenn",
    "Maison Daouia",
    "Nelia Marrakech",
    "Riad Adore",
    "Riad Africa",
    "Riad Al Jazira",
    "Riad Al Ksar & Spa",
    "Riad Altair",
    "Riad Anabel",
    "Riad Armelle",
    "Riad BE Marrakech",
    "Riad Catalina",
    "Riad Chayma",
    "Riad Dar Al Assad",
    "Riad Dar Anika",
    "Riad Dar Bounouar",
    "Riad Dar One",
    "Riad Dar Saad",
    "Riad Dar Zaman",
    "Riad El Grably",
    "Riad Explore",
    "Riad Idra",
    "Riad Karmela",
    "Riad Karmela Princesse",
    "Riad Kheirredine",
    "Riad Kniza",
    "Riad Les Bougainvilliers",
    "Riad Les Hibiscus",
    "Riad Les Jardins de la Medina",
    "Riad Le Clos des Arts",
    "Riad L'Orangeraie",
    "Riad Noir d'Ivoire",
    "Riad O",
    "Riad Palais El Miria",
    "Riad Palais Sebban",
    "Riad Shaden",
    "Riad Yasmine",
    "Riad Zayane",
    "Riad Et Spa Misria Les Orangers",
    "Riad Les Yeux Bleus",
    "Riad Dar Kheir",
    "Riad Koutoubia Garden"
  ];
  const ins = db.prepare("INSERT OR IGNORE INTO hotels_riads (name, category, area) VALUES (?, ?, ?)");
  db.transaction(() => {
    for (const h of hotels) {
      ins.run(h, "Hotels & Resorts", "Marrakech");
    }
    for (const r of riads) {
      ins.run(r, "Riads", "Medina, Marrakech");
    }
  })();
}
function ensurePestanaCr7V1() {
  db.prepare(
    `INSERT OR IGNORE INTO hotels_riads (name, category, area) VALUES (?, 'Hotels & Resorts', 'Marrakech')`
  ).run("Pestana CR7 Marrakech");
}
function getHotelsRiads() {
  return db.prepare("SELECT * FROM hotels_riads ORDER BY category ASC, name ASC").all();
}
function findHotelRiadByName(name) {
  if (!name) return null;
  const clean = name.trim().toLowerCase();
  const exact = db.prepare("SELECT * FROM hotels_riads WHERE LOWER(name) = ?").get(clean);
  if (exact) return exact;
  const partial = db.prepare("SELECT * FROM hotels_riads WHERE LOWER(name) LIKE ?").get(`%${clean}%`);
  return partial || null;
}
function addHotelRiad(name, category, area = "Marrakech", address = "", latitude = null, longitude = null) {
  const finalAddress = address.trim() || `${name.trim()}, Marrakech, Morocco`;
  const info = db.prepare(
    `INSERT INTO hotels_riads (name, category, area, address, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(name.trim(), category, area.trim(), finalAddress, latitude, longitude);
  return Number(info.lastInsertRowid);
}
function updateHotelRiad(id, name, category, area = "Marrakech", address = "", latitude = null, longitude = null) {
  const finalAddress = address.trim() || `${name.trim()}, Marrakech, Morocco`;
  db.prepare(
    `UPDATE hotels_riads SET name = ?, category = ?, area = ?, address = ?, latitude = ?, longitude = ? WHERE id = ?`
  ).run(name.trim(), category, area.trim(), finalAddress, latitude, longitude, id);
}
function deleteHotelRiad(id) {
  db.prepare("DELETE FROM hotels_riads WHERE id = ?").run(id);
}

// server/notifications.ts
function logNotification(reservationId, result) {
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
async function sendBrevoEmail(params) {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const settings = getWebsiteSettings();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim() || settings.email;
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || settings.agency_name;
  if (!apiKey) {
    const res = {
      channel: "email",
      recipient: params.toEmail,
      event_type: params.eventType,
      status: "not_configured",
      details: "BREVO_API_KEY non configur\xE9e dans les variables d\u2019environnement. Aucun email envoy\xE9."
    };
    logNotification(params.reservationId, res);
    return res;
  }
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "content-type": "application/json",
        accept: "application/json"
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: params.toEmail, name: params.toName }],
        subject: params.subject,
        htmlContent: params.htmlContent
      })
    });
    if (!response.ok) {
      const errText = await response.text();
      const res2 = {
        channel: "email",
        recipient: params.toEmail,
        event_type: params.eventType,
        status: "failed",
        details: `Erreur Brevo (${response.status}): ${errText.slice(0, 220)}`
      };
      logNotification(params.reservationId, res2);
      return res2;
    }
    const res = {
      channel: "email",
      recipient: params.toEmail,
      event_type: params.eventType,
      status: "sent",
      details: "Email envoy\xE9 via Brevo SMTP API."
    };
    logNotification(params.reservationId, res);
    return res;
  } catch (err) {
    const res = {
      channel: "email",
      recipient: params.toEmail,
      event_type: params.eventType,
      status: "failed",
      details: `\xC9chec r\xE9seau Brevo: ${err instanceof Error ? err.message : "Erreur inconnue"}`
    };
    logNotification(params.reservationId, res);
    return res;
  }
}
async function sendWhatsAppMessage(params) {
  const apiUrl = process.env.WHATSAPP_API_URL?.trim();
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  if (!apiUrl || !accessToken) {
    const res = {
      channel: "whatsapp",
      recipient: params.phone,
      event_type: params.eventType,
      status: "not_configured",
      details: "API WhatsApp Business non configur\xE9e. Lien WhatsApp manuel disponible pour le client et l\u2019administrateur."
    };
    logNotification(params.reservationId, res);
    return res;
  }
  try {
    const cleanPhone = params.phone.replace(/[^\d]/g, "");
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: cleanPhone,
        type: "text",
        text: { body: params.message }
      })
    });
    if (!response.ok) {
      const errText = await response.text();
      const res2 = {
        channel: "whatsapp",
        recipient: params.phone,
        event_type: params.eventType,
        status: "failed",
        details: `Erreur WhatsApp API (${response.status}): ${errText.slice(0, 200)}`
      };
      logNotification(params.reservationId, res2);
      return res2;
    }
    const res = {
      channel: "whatsapp",
      recipient: params.phone,
      event_type: params.eventType,
      status: "sent",
      details: "Message WhatsApp envoy\xE9 via WhatsApp Cloud API."
    };
    logNotification(params.reservationId, res);
    return res;
  } catch (err) {
    const res = {
      channel: "whatsapp",
      recipient: params.phone,
      event_type: params.eventType,
      status: "failed",
      details: `\xC9chec r\xE9seau WhatsApp: ${err instanceof Error ? err.message : "Erreur inconnue"}`
    };
    logNotification(params.reservationId, res);
    return res;
  }
}
function buildBookingEmailHtml(ctx, heading) {
  const settings = getWebsiteSettings();
  const vehicleDisplay = ctx.transmission ? `${ctx.vehicleName} (${ctx.transmission})` : ctx.vehicleName;
  const matchedHotel = findHotelRiadByName(ctx.pickupLocation) || findHotelRiadByName(ctx.returnLocation);
  const hotelHtml = matchedHotel ? `<tr><td style="padding: 8px 0; color: #64748B;">H\xF4tel / Riad</td><td style="padding: 8px 0;"><strong>${matchedHotel.name}</strong><br/>${matchedHotel.address || `${matchedHotel.name}, Marrakech, Morocco`}<br/><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(matchedHotel.address || matchedHotel.name + " Marrakech Morocco")}" target="_blank" style="color: #C8A24A; font-weight: bold; text-decoration: underline;">Ouvrir sur Google Maps</a></td></tr>` : "";
  return `
    <div style="font-family: Arial, sans-serif; color: #0B192C; max-width: 600px; margin: 0 auto; border: 1px solid #E2E8F0; border-radius: 10px; overflow: hidden;">
      <div style="background: #0B192C; color: #FAFAFA; padding: 24px;">
        <h2 style="margin: 0; color: #C8A24A;">${settings.agency_name}</h2>
        <p style="margin: 6px 0 0; font-size: 14px; color: #CBD5E1;">${heading}</p>
      </div>
      <div style="padding: 24px;">
        <p>Bonjour <strong>${ctx.customerName}</strong>,</p>
        <p>Voici le r\xE9capitulatif de votre r\xE9servation :</p>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
          <tr><td style="padding: 8px 0; color: #64748B;">R\xE9f\xE9rence</td><td style="padding: 8px 0; font-weight: bold;">${ctx.reference}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B;">V\xE9hicule</td><td style="padding: 8px 0; font-weight: bold;">${vehicleDisplay}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B;">Prise en charge</td><td style="padding: 8px 0;">${ctx.pickupDate} \u2014 ${ctx.pickupLocation}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B;">Retour</td><td style="padding: 8px 0;">${ctx.returnDate} \u2014 ${ctx.returnLocation}</td></tr>
          ${hotelHtml}
          <tr><td style="padding: 8px 0; color: #64748B;">Statut</td><td style="padding: 8px 0; font-weight: bold;">${ctx.statusLabel}</td></tr>
          <tr><td style="padding: 8px 0; color: #64748B;">Prix Total</td><td style="padding: 8px 0; font-weight: bold; color: #0B192C;">${formatMAD(ctx.totalPrice, "fr")}</td></tr>
        </table>
        <p style="font-size: 13px; color: #475569;">Contact agence : ${settings.phone} | ${settings.email}</p>
      </div>
    </div>
  `;
}
async function dispatchNewReservationNotifications(ctx) {
  const settings = getWebsiteSettings();
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL?.trim() || settings.email;
  const results = [];
  const vehicleDisplay = ctx.transmission ? `${ctx.vehicleName} (${ctx.transmission})` : ctx.vehicleName;
  const matchedHotel = findHotelRiadByName(ctx.pickupLocation) || findHotelRiadByName(ctx.returnLocation);
  const hotelWa = matchedHotel ? ` - H\xF4tel/Riad: ${matchedHotel.name} (${matchedHotel.address || `${matchedHotel.name}, Marrakech, Morocco`}) - Map: https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(matchedHotel.address || matchedHotel.name + " Marrakech Morocco")}` : "";
  results.push(
    await sendBrevoEmail({
      toEmail: ctx.customerEmail,
      toName: ctx.customerName,
      subject: `Accus\xE9 de r\xE9servation ${ctx.reference} \u2013 ${settings.agency_name}`,
      htmlContent: buildBookingEmailHtml(ctx, "Accus\xE9 de r\xE9ception de r\xE9servation"),
      eventType: "reservation_created_customer",
      reservationId: ctx.reservationId
    })
  );
  results.push(
    await sendBrevoEmail({
      toEmail: adminEmail,
      toName: `Admin ${settings.agency_name}`,
      subject: `Nouvelle r\xE9servation ${ctx.reference} (${vehicleDisplay})`,
      htmlContent: buildBookingEmailHtml(ctx, "Nouvelle demande de r\xE9servation re\xE7ue"),
      eventType: "reservation_created_admin",
      reservationId: ctx.reservationId
    })
  );
  results.push(
    await sendWhatsAppMessage({
      phone: ctx.customerPhone,
      message: `${settings.agency_name} - R\xE9servation ${ctx.reference} enregistr\xE9e pour ${vehicleDisplay} (${ctx.pickupDate} au ${ctx.returnDate})${hotelWa}. Total: ${formatMAD(ctx.totalPrice, "fr")}.`,
      eventType: "reservation_created_customer",
      reservationId: ctx.reservationId
    })
  );
  return results;
}
async function dispatchReservationStatusNotification(ctx, eventType) {
  const settings = getWebsiteSettings();
  const vehicleDisplay = ctx.transmission ? `${ctx.vehicleName} (${ctx.transmission})` : ctx.vehicleName;
  const titles = {
    reservation_confirmed: "Votre r\xE9servation est confirm\xE9e",
    reservation_cancelled: "Annulation de votre r\xE9servation",
    reservation_modified: "Mise \xE0 jour de votre r\xE9servation"
  };
  const matchedHotel = findHotelRiadByName(ctx.pickupLocation) || findHotelRiadByName(ctx.returnLocation);
  const hotelWa = matchedHotel ? ` - H\xF4tel/Riad: ${matchedHotel.name} (${matchedHotel.address || `${matchedHotel.name}, Marrakech, Morocco`}) - Map: https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(matchedHotel.address || matchedHotel.name + " Marrakech Morocco")}` : "";
  const results = [];
  results.push(
    await sendBrevoEmail({
      toEmail: ctx.customerEmail,
      toName: ctx.customerName,
      subject: `${titles[eventType]} \u2013 ${ctx.reference}`,
      htmlContent: buildBookingEmailHtml(ctx, titles[eventType]),
      eventType,
      reservationId: ctx.reservationId
    })
  );
  results.push(
    await sendWhatsAppMessage({
      phone: ctx.customerPhone,
      message: `${settings.agency_name} (${ctx.reference}) : ${titles[eventType]}. V\xE9hicule: ${vehicleDisplay}, du ${ctx.pickupDate} au ${ctx.returnDate}${hotelWa}. Total: ${formatMAD(ctx.totalPrice, "fr")}.`,
      eventType,
      reservationId: ctx.reservationId
    })
  );
  return results;
}
function getIntegrationHealth() {
  return {
    brevo_configured: Boolean(process.env.BREVO_API_KEY?.trim()),
    whatsapp_api_configured: Boolean(
      process.env.WHATSAPP_API_URL?.trim() && process.env.WHATSAPP_ACCESS_TOKEN?.trim()
    )
  };
}

// src/i18n/publicCopy.ts
function translateCategory(category, lang) {
  if (lang === "fr") return category;
  const map = {
    "\xC9conomique": { en: "Economy", ar: "\u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629" },
    "Economique": { en: "Economy", ar: "\u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629" },
    "Compacte": { en: "Compact", ar: "\u0645\u062F\u0645\u062C\u0629" },
    "SUV": { en: "SUV", ar: "\u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A" },
    "Premium": { en: "Premium", ar: "\u0628\u0631\u064A\u0645\u064A\u0648\u0645" },
    "Luxe": { en: "Luxury", ar: "\u0641\u0627\u062E\u0631\u0629" },
    "Familiale": { en: "Family", ar: "\u0639\u0627\u0626\u0644\u064A\u0629" },
    "Berline": { en: "Sedan", ar: "\u0633\u064A\u062F\u0627\u0646" }
  };
  return map[category]?.[lang] || category;
}
function translateTransmission(transmission, lang) {
  if (lang === "fr") return transmission;
  if (transmission === "Automatique") return lang === "en" ? "Automatic" : "\u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643";
  if (transmission === "Manuelle") return lang === "en" ? "Manual" : "\u064A\u062F\u0648\u064A";
  return transmission;
}
function translateFuel(fuel, lang) {
  if (lang === "fr") return fuel;
  const map = {
    Diesel: { en: "Diesel", ar: "\u062F\u064A\u0632\u0644" },
    Essence: { en: "Petrol", ar: "\u0628\u0646\u0632\u064A\u0646" },
    Hybride: { en: "Hybrid", ar: "\u0647\u062C\u064A\u0646" },
    "\xC9lectrique": { en: "Electric", ar: "\u0643\u0647\u0631\u0628\u0627\u0626\u064A" }
  };
  return map[fuel]?.[lang] || fuel;
}
function isTransmissionMappedFuelModel(vehicle) {
  const raw = `${vehicle.name || ""} ${vehicle.brand || ""} ${vehicle.model || ""} ${vehicle.slug || ""}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return /\bclio\s*5\b/.test(raw) || /\bkardian\b/.test(raw) || /\bduster\b/.test(raw) || /\bsandero\b/.test(raw);
}
function resolveVehicleFuelType(vehicle, transmission) {
  const activeTrans = transmission || vehicle.transmission || "Manuelle";
  if (isTransmissionMappedFuelModel(vehicle)) {
    return activeTrans === "Automatique" ? "Essence" : "Diesel";
  }
  const rawFuel = String(vehicle.fuel_type || "Diesel").trim();
  if (rawFuel === "Essence" || rawFuel === "Diesel" || rawFuel === "Hybride" || rawFuel === "\xC9lectrique") {
    return rawFuel;
  }
  return activeTrans === "Automatique" ? "Essence" : "Diesel";
}
var PUBLIC_COPY = {
  fr: {
    nav: {
      home: "Accueil",
      fleet: "Notre Flotte",
      about: "\xC0 propos",
      services: "Services",
      how: "Comment \xE7a marche",
      contact: "Contact",
      bookCar: "R\xE9server une Voiture",
      mobileHome: "Accueil",
      mobileFleet: "Flotte",
      mobileBook: "R\xE9server",
      mobileContact: "Contact",
      languageLabel: "Langue",
      currencyLabel: "Devise"
    },
    hero: {
      eyebrow: "\xC9CONOMISEZ 20% EN R\xC9SERVANT EN LIGNE",
      badge: "\u2605 \xC9CONOMISEZ 20 % EN R\xC9SERVANT EN LIGNE",
      titlePrefix: "Location de Voiture \xE0 Marrakech et au Maroc avec",
      line1: "Location de voiture \xE0 Marrakech",
      line2: "et au Maroc avec BN.LOC",
      subtitle: "Voyagez en toute libert\xE9, profitez du confort et d\xE9couvrez le Maroc.",
      pickupDate: "Date de d\xE9part",
      returnDate: "Date de retour",
      pickupLocation: "Lieu de d\xE9part",
      returnLocation: "Lieu de retour",
      pickupLocationPlaceholder: "S\xE9lectionnez le lieu de d\xE9part",
      returnLocationPlaceholder: "S\xE9lectionnez le lieu de retour",
      errPickupLocation: "Veuillez s\xE9lectionner un lieu de d\xE9part.",
      errReturnLocation: "Veuillez s\xE9lectionner un lieu de retour.",
      pickupHotelLabel: "H\xF4tel / Riad (d\xE9part)",
      returnHotelLabel: "H\xF4tel / Riad (retour)",
      hotelNamePlaceholder: "Ex: La Mamounia, Marrakech",
      checkAvailability: "V\xE9rifier la disponibilit\xE9",
      trustItems: ["Livraison gratuite \xE0 Marrakech", "Prix transparents", "24/7 Assistance WhatsApp"]
    },
    home: {
      fleetTitle: "Notre Flotte",
      fleetSubtitle: "Des v\xE9hicules r\xE9cents, entretenus et pr\xE9par\xE9s avec soin pour tous vos d\xE9placements au Maroc.",
      viewAll: "Voir tout",
      whyTitle: "Pourquoi choisir BN.LOC",
      whySubtitle: "Une exp\xE9rience de location simple, rapide et fiable partout au Maroc.",
      whyCards: [
        {
          title: "Livraison A\xE9roport",
          desc: "Accueil personnalis\xE9 \xE0 votre arriv\xE9e dans tous les grands a\xE9roports du Maroc, de jour comme de nuit."
        },
        {
          title: "Livraison H\xF4tel & Riad",
          desc: "Nous livrons et r\xE9cup\xE9rons votre v\xE9hicule directement \xE0 votre h\xF4tel, riad ou r\xE9sidence priv\xE9e."
        },
        {
          title: "Prix Comp\xE9titifs",
          desc: "Des tarifs justes en dirhams marocains (MAD), convertibles en EUR, USD ou GBP en un clic."
        },
        {
          title: "Dur\xE9es Flexibles",
          desc: "Location courte ou longue dur\xE9e pour voyages d\u2019affaires, vacances ou escapades week-end. R\xE9ductions sur les packs assurance pour les locations \xE0 partir de 10 jours."
        },
        {
          title: "Service Client",
          desc: "Assistance d\xE9di\xE9e 24h/24 et 7j/7 par t\xE9l\xE9phone et WhatsApp pendant toute la dur\xE9e de votre location."
        },
        {
          title: "Tarifs Transparents",
          desc: "Aucun frais cach\xE9 : assurance de base incluse, devis d\xE9taill\xE9 avant validation de votre r\xE9servation."
        }
      ],
      howTitle: "Comment \xE7a marche",
      howSubtitle: "R\xE9servez votre v\xE9hicule en trois \xE9tapes simples et profitez de votre s\xE9jour en toute s\xE9r\xE9nit\xE9.",
      howSteps: [
        {
          num: "1",
          title: "Choisissez vos dates",
          desc: "S\xE9lectionnez vos dates de d\xE9part et retour ainsi que le lieu de livraison (agence, a\xE9roport ou h\xF4tel)."
        },
        {
          num: "2",
          title: "Choisissez votre v\xE9hicule",
          desc: "Comparez nos v\xE9hicules disponibles et s\xE9lectionnez votre formule d\u2019assurance."
        },
        {
          num: "3",
          title: "Confirmez votre r\xE9servation",
          desc: "Recevez votre r\xE9f\xE9rence unique instantan\xE9ment et confirmez la remise des cl\xE9s via WhatsApp."
        }
      ],
      startBooking: "Commencer la r\xE9servation",
      faqTitle: "Questions fr\xE9quentes",
      faqSubtitle: "Tout ce qu\u2019il faut savoir avant de prendre la route avec BN.LOC.",
      faqs: [
        {
          q: "Quels documents faut-il pour louer une voiture ?",
          a: "Un permis de conduire valide (depuis au moins 1 an), une pi\xE8ce d\u2019identit\xE9 (CIN ou passeport) et une carte bancaire ou caution en esp\xE8ces selon la formule choisie."
        },
        {
          q: "Livrez-vous les voitures \xE0 l\u2019a\xE9roport ?",
          a: "Oui, BN.LOC assure la livraison et la reprise 24h/24 et 7j/7 dans les principaux a\xE9roports du Maroc (Casablanca Mohammed V, Marrakech Menara, Agadir)."
        },
        {
          q: "Pouvez-vous livrer la voiture \xE0 mon h\xF4tel ou riad ?",
          a: "Absolument ! Notre chauffeur livre votre v\xE9hicule directement devant votre h\xF4tel, riad ou r\xE9sidence \xE0 l\u2019heure convenue."
        },
        {
          q: "L\u2019assurance est-elle incluse dans le prix ?",
          a: "Oui, l\u2019Assurance Basique (Incluse) est comprise dans tous nos tarifs. Vous pouvez aussi opter pour l\u2019Assurance Standard (CDW) (150 MAD/j) ou l\u2019Assurance Premium (Protection Compl\xE8te) (300 MAD/j)."
        },
        {
          q: "Quelle est la caution ?",
          a: "Une caution standard est demand\xE9e \xE0 la remise des cl\xE9s selon la cat\xE9gorie du v\xE9hicule. Avec l\u2019Assurance Premium (Protection Compl\xE8te), la franchise est r\xE9duite ou nulle selon les conditions du contrat."
        },
        {
          q: "Comment confirmer ou modifier ma r\xE9servation ?",
          a: "Apr\xE8s votre demande en ligne, vous recevez imm\xE9diatement une r\xE9f\xE9rence unique (BNL-...). Vous pouvez confirmer ou ajuster vos horaires \xE0 tout moment via WhatsApp."
        }
      ],
      ctaTitlePrefix: "Atterrissez, Sortez et Conduisez avec",
      ctaSubtitle: "Nous vous livrons la voiture \xE0 l\u2019a\xE9roport ou \xE0 votre h\xF4tel. R\xE9servation simple et assistance toute la semaine.",
      ctaBook: "R\xE9server",
      ctaFleet: "Notre Flotte"
    },
    fleet: {
      title: "Notre Flotte",
      subtitle: "Choisissez parmi nos v\xE9hicules r\xE9cents et disponibles pour vos dates de voyage au Maroc.",
      searchPlaceholder: "Rechercher un mod\xE8le...",
      searchLabel: "Rechercher",
      searchInputPlaceholder: "Marque, mod\xE8le...",
      filtersBtn: "Filtres",
      category: "Cat\xE9gorie",
      allCategories: "Toutes les cat\xE9gories",
      transmission: "Transmission",
      allTransmissions: "Toutes",
      fuel: "Carburant",
      allFuels: "Tous",
      sortBy: "Trier par",
      orderDefault: "Ordre recommand\xE9",
      priceAsc: "Prix : croissant",
      priceDesc: "Prix : d\xE9croissant",
      pickupDate: "Date de d\xE9part",
      returnDate: "Date de retour",
      applyDates: "Appliquer les dates",
      clearFilters: "Effacer les filtres",
      foundCount: (count) => `${count} v\xE9hicule(s) trouv\xE9(s)`,
      emptyState: "Aucun v\xE9hicule ne correspond \xE0 vos filtres."
    },
    howPage: {
      title: "L'exp\xE9rience BN.LOC",
      subtitle: "De votre r\xE9servation en ligne jusqu'au retour du v\xE9hicule, tout est pens\xE9 pour que vous voyagiez en toute confiance.",
      topSteps: [
        {
          n: "1",
          t: "Choisissez vos dates & lieu",
          d: "Indiquez vos dates de s\xE9jour et votre point de retrait (agence, a\xE9roport ou h\xF4tel)."
        },
        {
          n: "2",
          t: "S\xE9lectionnez votre voiture",
          d: "Choisissez le mod\xE8le id\xE9al et votre formule d\u2019assurance en toute transparence."
        },
        {
          n: "3",
          t: "Prenez la route au Maroc",
          d: "Notre agent vous accueille \xE0 l\u2019heure pr\xE9vue pour la remise rapide des cl\xE9s."
        }
      ],
      processTitle: "Comment se d\xE9roule votre location",
      processCards: [
        {
          title: "Demande & Examen",
          desc: "Vous soumettez vos dates et coordonn\xE9es en moins de 2 minutes. Notre syst\xE8me bloque instantan\xE9ment la disponibilit\xE9."
        },
        {
          title: "Confirmation",
          desc: "Notre \xE9quipe confirme votre dossier et vous envoie le r\xE9capitulatif et le point de rendez-vous sur WhatsApp."
        },
        {
          title: "Remise du v\xE9hicule",
          desc: "\xC9tat des lieux rapide, signature du contrat et remise des cl\xE9s \xE0 l\u2019a\xE9roport, \xE0 votre h\xF4tel ou en agence."
        },
        {
          title: "Retour & Assistance",
          desc: "Support 24h/24 pendant tout votre s\xE9jour et restitution simple au lieu convenu."
        }
      ],
      includedTitle: "Ce qui est inclus",
      includedCards: [
        {
          title: "Assurance",
          desc: "Assurance Basique (Incluse) comprise, avec options Standard (CDW) et Premium (Protection Compl\xE8te)."
        },
        {
          title: "Politique carburant",
          desc: "Politique \xE9quitable m\xEAme niveau au d\xE9part et au retour, sans surfacturation."
        },
        {
          title: "Kilom\xE9trage",
          desc: "Kilom\xE9trage illimit\xE9 sur la plupart de nos locations pour explorer tout le Maroc."
        },
        {
          title: "Caution",
          desc: "Conditions claires et transparentes communiqu\xE9es d\xE8s la confirmation."
        }
      ],
      readyTitle: "Pr\xEAt \xE0 partir ?",
      ourFleet: "Notre Flotte",
      startBooking: "Commencer la r\xE9servation"
    },
    contact: {
      title: "Contactez-nous",
      subtitle: "Notre \xE9quipe r\xE9pond en quelques minutes pendant les horaires d'ouverture",
      detailsHeading: "Coordonn\xE9es",
      whatsappLabel: "WHATSAPP",
      emailLabel: "E-MAIL",
      addressLabel: "ADRESSE",
      hoursLabel: "HORAIRES D'OUVERTURE",
      formHeading: "Contactez-nous",
      sentTitle: "Message envoy\xE9 avec succ\xE8s !",
      sentDesc: "Merci de nous avoir contact\xE9s. Notre \xE9quipe vous r\xE9pondra tr\xE8s rapidement sur WhatsApp.",
      sendAnother: "Envoyer un autre message",
      nameLabel: "Nom",
      optional: "(facultatif)",
      whatsappInputLabel: "Num\xE9ro WhatsApp",
      messageLabel: "Votre message",
      sending: "Envoi...",
      sendBtn: "Envoyer le message",
      locationHeading: "Notre emplacement",
      agencyPrefix: "Agence",
      viewOnMaps: "Voir l'emplacement sur Google Maps"
    },
    footer: {
      description: "Location de voitures premium au Maroc. Livraison a\xE9roport, h\xF4tel & riad 24h/24 et 7j/7 avec des tarifs transparents.",
      quickLinks: "LIENS RAPIDES",
      servicesHeading: "NOS SERVICES",
      services: [
        "Livraison A\xE9roport 24/7",
        "Livraison H\xF4tel & Riad",
        "Location Courte & Longue Dur\xE9e",
        "Assurance Standard (CDW) & Premium"
      ],
      contactHeading: "CONTACT",
      rights: "Tous droits r\xE9serv\xE9s."
    },
    detail: {
      backToFleet: "Retour \xE0 la flotte",
      specsTitle: "Caract\xE9ristiques",
      aboutTitle: "\xC0 propos de ce v\xE9hicule",
      insuranceTitle: "Assurance",
      insuranceFallback: "Assurance Basique (TPL) incluse. Options Assurance Standard (CDW) et Assurance Premium (Protection Compl\xE8te) disponibles lors de la r\xE9servation.",
      pricePerDay: "Prix par jour",
      perDay: "/ jour",
      pickupDate: "Date de d\xE9part",
      returnDate: "Date de retour",
      bookThisCar: "R\xE9server cette voiture",
      yes: "Oui",
      no: "Non",
      transmissionLabel: "Transmission",
      specLabels: {
        transmission: "TRANSMISSION",
        fuel: "CARBURANT",
        seats: "PLACES",
        doors: "PORTES",
        ac: "CLIMATISATION",
        year: "ANN\xC9E"
      }
    },
    booking: {
      noVehicles: "Aucun v\xE9hicule disponible pour le moment.",
      title: "R\xE9servez votre v\xE9hicule",
      subtitle: "Indiquez vos dates et vos informations ci-dessous pour demander votre r\xE9servation",
      pricePerDay: "Prix par jour",
      perDay: "/ jour",
      pickupDate: "Date de d\xE9part",
      pickupTime: "Heure de prise en charge",
      returnDate: "Date de retour",
      returnTime: "Heure de retour",
      choosePickupTime: "Choisir l\u2019heure de prise en charge",
      chooseReturnTime: "Choisir l\u2019heure de retour",
      otherTime: "Autre heure",
      pickupPlace: "Lieu de prise en charge",
      returnPlace: "Lieu de retour",
      journeyHeading: "Prise en charge & Retour",
      pickupCardTitle: "PRISE EN CHARGE",
      returnCardTitle: "RETOUR",
      rentalDaySingular: "jour de location",
      rentalDayPlural: "jours de location",
      freeDeliveryLabel: "Livraison GRATUITE",
      pickupPlaceholder: "S\xE9lectionnez le lieu de d\xE9part",
      returnPlaceholder: "S\xE9lectionnez le lieu de retour",
      errPickupLocation: "Veuillez s\xE9lectionner un lieu de prise en charge.",
      errReturnLocation: "Veuillez s\xE9lectionner un lieu de retour.",
      agency: "Agence BN.LOC",
      airport: "A\xE9roport",
      hotelRiad: "H\xF4tel / Riad",
      airportLabel: "A\xE9roport",
      returnAirportLabel: "A\xE9roport de retour",
      hotelLabel: "H\xF4tel / Riad (prise en charge)",
      returnHotelLabel: "H\xF4tel / Riad (retour)",
      hotelPlaceholder: "Ex: La Mamounia, Marrakech",
      selectedVehicle: "V\xC9HICULE S\xC9LECTIONN\xC9",
      changeVehicle: "Changer de v\xE9hicule",
      transmissionLabel: "Transmission",
      selectTransmission: "Choisir la bo\xEEte de vitesses",
      transmissionConflict: "Cette transmission est indisponible pour les dates s\xE9lectionn\xE9es. Veuillez choisir une autre option ou modifier vos dates.",
      noTransmissionAvailable: "Aucune transmission disponible pour ce v\xE9hicule aux dates s\xE9lectionn\xE9es.",
      perDayShort: "/ j",
      maintenanceConflict: "Ce v\xE9hicule est en maintenance sur la p\xE9riode choisie. S\xE9lectionnez un autre mod\xE8le ou d\u2019autres dates.",
      reservationConflict: "Ce v\xE9hicule est d\xE9j\xE0 r\xE9serv\xE9 sur tout ou partie de ces dates. Choisissez d\u2019autres dates ou changez de v\xE9hicule.",
      clientInfo: "Informations client",
      clientInfoSubtitle: "Veuillez saisir vos coordonn\xE9es afin que nous puissions confirmer votre r\xE9servation.",
      fullName: "Nom complet",
      fullNamePlaceholder: "Ex: Karim Benali",
      phone: "Num\xE9ro de t\xE9l\xE9phone",
      email: "Adresse e-mail",
      optional: "Facultatif",
      flightNumber: "Num\xE9ro de vol",
      message: "Message",
      messagePlaceholder: "Retard de vol, demande particuli\xE8re...",
      requiredNote: "Les champs marqu\xE9s d\u2019un * sont obligatoires pour confirmer votre r\xE9servation.",
      insuranceHeading: "COUVERTURE D'ASSURANCE",
      insuranceSubtitle: "Voyagez en toute confiance. Choisissez le niveau de protection adapt\xE9 \xE0 votre trajet.",
      insuranceNote: "Note : Les garanties, les dommages \xE9ligibles et les exclusions applicables sont r\xE9gis par le contrat de location sign\xE9 et les conditions de la police d\u2019assurance.",
      popular: "POPULAIRE",
      free: "GRATUIT",
      rentalDuration: "Dur\xE9e de location",
      daySingular: "jour",
      dayPlural: "jours",
      dailyRate: "Tarif journalier",
      insurancePrefix: "Assurance",
      deliveryFeePrefix: "Frais de lieu",
      pickupFeeLabel: "Frais de prise en charge",
      returnFeeLabel: "Frais de retour",
      sameLocationNote: "",
      totalLocationChargesLabel: "Total frais de livraison",
      marrakechGroupLabel: "Marrakech \u2013 Livraison Gratuite",
      otherCitiesGroupLabel: "Casablanca & Agadir (A\xE9roports)",
      total: "Total",
      submitting: "Enregistrement en cours...",
      bookThisCar: "R\xE9server cette voiture",
      confirmedTitle: "Demande de r\xE9servation enregistr\xE9e !",
      confirmedSubtitle: "Votre demande est enregistr\xE9e en attente de confirmation. Notre \xE9quipe vous contactera rapidement par WhatsApp ou t\xE9l\xE9phone.",
      vehicleLabel: "V\xE9hicule",
      datesLabel: "Dates",
      pickupLabel: "Prise en charge",
      returnLabel: "Retour",
      insuranceLabel: "Assurance",
      deliveryFeeLabel: "Frais de livraison",
      durationDiscount: "Remise dur\xE9e",
      confirmWhatsapp: "Confirmer sur WhatsApp",
      receiptPdfPrint: "Re\xE7u PDF / Imprimer",
      backToFleet: "Retour \xE0 la flotte BN.LOC",
      receiptModalTitle: "Re\xE7u de r\xE9servation",
      downloadPdf: "T\xE9l\xE9charger PDF",
      copyReceipt: "Copier le re\xE7u",
      copied: "Copi\xE9 !",
      printDirectly: "Imprimer directement",
      close: "Fermer",
      errDates: "La date de retour doit \xEAtre post\xE9rieure \xE0 la date de d\xE9part.",
      errPickupDate: "Veuillez choisir la date de prise en charge.",
      errReturnDate: "Veuillez choisir la date de retour.",
      selectDatesPrompt: "Choisir les dates",
      errDateTime: "La date et l\u2019heure de retour doivent \xEAtre post\xE9rieures \xE0 la prise en charge.",
      hoursLabel: "Heures",
      minutesLabel: "Minutes",
      confirmTimeLabel: "Valider",
      errNamePhone: "Veuillez renseigner votre nom complet et votre num\xE9ro de t\xE9l\xE9phone.",
      errFullName: "Veuillez renseigner votre nom complet.",
      errPhone: "Veuillez renseigner votre num\xE9ro de t\xE9l\xE9phone.",
      errHotel: "Veuillez indiquer le nom ou l\u2019adresse de votre h\xF4tel / riad.",
      errReturnHotel: "Veuillez indiquer le nom ou l\u2019adresse de votre h\xF4tel / riad de retour.",
      errGeneric: "Erreur lors de la r\xE9servation."
    },
    calendar: {
      title: "Calendrier de disponibilit\xE9",
      subtitle: "Disponibilit\xE9s en temps r\xE9el",
      selectDate: "Choisir une date",
      selectPickupPrompt: "Choisissez votre date de d\xE9part",
      selectReturnPrompt: "Choisissez votre date de retour",
      selectedRangeLabel: "P\xE9riode s\xE9lectionn\xE9e",
      availableLegend: "Disponible",
      unavailableLegend: "Indisponible",
      selectedLegend: "S\xE9lectionn\xE9",
      pastLegend: "Pass\xE9",
      prevMonth: "Mois pr\xE9c\xE9dent",
      nextMonth: "Mois suivant",
      clearDates: "R\xE9initialiser",
      loading: "Actualisation des disponibilit\xE9s...",
      conflictSpanError: "La p\xE9riode choisie chevauche des dates d\xE9j\xE0 r\xE9serv\xE9es ou bloqu\xE9es. Choisissez une autre plage.",
      minDaysError: (min) => `La dur\xE9e minimale de location est de ${min} jour(s).`,
      unavailableDayError: "Cette date est indisponible pour ce v\xE9hicule.",
      estimatedRental: "Tarif v\xE9hicule estim\xE9",
      discountBadge: (pct) => `-${pct}% longue dur\xE9e`,
      discountSavings: (pct, amount) => `Remise -${pct}% appliqu\xE9e (-${amount})`,
      weekdays: ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]
    },
    receipt: {
      subtitle: "Location de voitures",
      reservation: "R\xE9servation :",
      client: "Client :",
      vehicle: "V\xE9hicule :",
      transmission: "Transmission :",
      departure: "D\xE9part :",
      returnLabel: "Retour :",
      duration: "Dur\xE9e :",
      location: "Lieu :",
      rental: "Location",
      discount: "Remise",
      insurance: "Assurance",
      options: "Options",
      delivery: "Livraison",
      total: "TOTAL",
      whatsapp: "WhatsApp :",
      thanks: "Merci pour votre confiance"
    }
  },
  en: {
    nav: {
      home: "Home",
      fleet: "Our Fleet",
      about: "About Us",
      services: "Services",
      how: "How It Works",
      contact: "Contact",
      bookCar: "Book a Car",
      mobileHome: "Home",
      mobileFleet: "Fleet",
      mobileBook: "Book",
      mobileContact: "Contact",
      languageLabel: "Language",
      currencyLabel: "Currency"
    },
    hero: {
      eyebrow: "SAVE 20% WHEN YOU BOOK ONLINE",
      badge: "\u2605 SAVE 20% WHEN YOU BOOK ONLINE",
      titlePrefix: "Car Rental in Marrakech and Morocco with",
      line1: "Car Rental in Marrakech and",
      line2: "Morocco with BN.LOC",
      subtitle: "Travel with freedom, enjoy comfort and discover Morocco.",
      pickupDate: "Pickup Date",
      returnDate: "Return Date",
      pickupLocation: "Pickup Location",
      returnLocation: "Return Location",
      pickupLocationPlaceholder: "Select pickup location",
      returnLocationPlaceholder: "Select return location",
      errPickupLocation: "Please select a pickup location.",
      errReturnLocation: "Please select a return location.",
      pickupHotelLabel: "Pickup Hotel / Riad",
      returnHotelLabel: "Return Hotel / Riad",
      hotelNamePlaceholder: "E.g. La Mamounia, Marrakech",
      checkAvailability: "Check Availability",
      trustItems: ["Free delivery in Marrakech", "Transparent Pricing", "24/7 WhatsApp Support"]
    },
    home: {
      fleetTitle: "Our Fleet",
      fleetSubtitle: "Recent, meticulously maintained vehicles ready for all your journeys across Morocco.",
      viewAll: "View All",
      whyTitle: "Why Choose BN.LOC",
      whySubtitle: "A simple, fast, and dependable car rental experience across Morocco.",
      whyCards: [
        {
          title: "Airport Delivery",
          desc: "Personal meet-and-greet upon arrival at Morocco\u2019s major airports, day and night."
        },
        {
          title: "Hotel & Riad Delivery",
          desc: "We deliver and collect your vehicle directly at your hotel, riad, or private residence."
        },
        {
          title: "Competitive Prices",
          desc: "Fair pricing in Moroccan Dirhams (MAD), instantly viewable in EUR, USD, or GBP."
        },
        {
          title: "Flexible Durations",
          desc: "Short-term or long-term rentals for business, holidays, or weekend getaways. Discounts on insurance packs for rentals over 10 days."
        },
        {
          title: "Customer Support",
          desc: "Dedicated 24/7 support by phone and WhatsApp throughout your entire rental period."
        },
        {
          title: "Transparent Pricing",
          desc: "No hidden fees: standard insurance included and a clear quote before confirming."
        }
      ],
      howTitle: "How It Works",
      howSubtitle: "Book your car in three simple steps and travel across Morocco with complete confidence.",
      howSteps: [
        {
          num: "1",
          title: "Choose Your Dates",
          desc: "Select your pickup and return dates along with your delivery point (agency, airport, or hotel)."
        },
        {
          num: "2",
          title: "Select Your Vehicle",
          desc: "Compare our available cars and pick the insurance coverage that fits your trip."
        },
        {
          num: "3",
          title: "Confirm Your Booking",
          desc: "Receive your unique booking reference immediately and confirm handover via WhatsApp."
        }
      ],
      startBooking: "Start Booking",
      faqTitle: "Frequently Asked Questions",
      faqSubtitle: "Everything you need to know before hitting the road with BN.LOC.",
      faqs: [
        {
          q: "What documents are required to rent a car?",
          a: "A valid driving license (held for at least 1 year), an ID or passport, and a bank card or cash deposit depending on the chosen plan."
        },
        {
          q: "Do you deliver cars to the airport?",
          a: "Yes, BN.LOC provides 24/7 airport delivery and pickup at Morocco\u2019s main airports (Casablanca Mohammed V, Marrakech Menara, Agadir)."
        },
        {
          q: "Can you deliver the car to my hotel or riad?",
          a: "Absolutely! Our agent delivers your vehicle directly to your hotel, riad, or residence at your preferred time."
        },
        {
          q: "Is insurance included in the price?",
          a: "Yes, Basic Insurance (Included) is included in all rates. You can also upgrade to Standard Insurance (CDW) (150 MAD/day) or Premium Insurance (Full Protection) (300 MAD/day)."
        },
        {
          q: "What is the security deposit?",
          a: "A standard refundable deposit is required at handover depending on the vehicle class. With Premium Insurance (Full Protection), excess is reduced or zero depending on the policy."
        },
        {
          q: "How can I confirm or modify my reservation?",
          a: "After booking online, you immediately receive a unique reference (BNL-...). You can confirm or adjust your schedule anytime via WhatsApp."
        }
      ],
      ctaTitlePrefix: "Land, Step Out, and Drive with",
      ctaSubtitle: "We bring the car to the airport or your hotel. Easy booking, and we help you all week.",
      ctaBook: "Book Now",
      ctaFleet: "Our Fleet"
    },
    fleet: {
      title: "Our Fleet",
      subtitle: "Choose from our modern, available vehicles for your travel dates in Morocco.",
      searchPlaceholder: "Search a model...",
      searchLabel: "Search",
      searchInputPlaceholder: "Brand, model...",
      filtersBtn: "Filters",
      category: "Category",
      allCategories: "All categories",
      transmission: "Transmission",
      allTransmissions: "All",
      fuel: "Fuel",
      allFuels: "All",
      sortBy: "Sort by",
      orderDefault: "Featured order",
      priceAsc: "Price: Low to High",
      priceDesc: "Price: High to Low",
      pickupDate: "Pickup Date",
      returnDate: "Return Date",
      applyDates: "Apply Dates",
      clearFilters: "Clear Filters",
      foundCount: (count) => `${count} vehicle${count === 1 ? "" : "s"} found`,
      emptyState: "No vehicles match your current filters."
    },
    howPage: {
      title: "The BN.LOC Experience",
      subtitle: "From online reservation to vehicle return, every detail is crafted so you can travel with confidence.",
      topSteps: [
        {
          n: "1",
          t: "Pick Dates & Location",
          d: "Enter your travel dates and preferred handover location (agency, airport, or hotel)."
        },
        {
          n: "2",
          t: "Select Your Car",
          d: "Choose the right model and insurance coverage with clear, upfront pricing."
        },
        {
          n: "3",
          t: "Hit the Road in Morocco",
          d: "Our agent greets you on schedule for a quick, seamless key handover."
        }
      ],
      processTitle: "How Your Rental Works",
      processCards: [
        {
          title: "Request & Review",
          desc: "Submit your dates and details in under 2 minutes. Our system immediately reserves availability."
        },
        {
          title: "Confirmation",
          desc: "Our team confirms your booking and sends your summary and meeting point via WhatsApp."
        },
        {
          title: "Vehicle Handover",
          desc: "Quick inspection, simple contract signing, and key handover at the airport, hotel, or agency."
        },
        {
          title: "Return & Support",
          desc: "24/7 assistance throughout your trip and effortless drop-off at the agreed location."
        }
      ],
      includedTitle: "What's Included",
      includedCards: [
        {
          title: "Insurance",
          desc: "Basic Insurance (Included) included, with optional Standard (CDW) and Premium (Full Protection) upgrades."
        },
        {
          title: "Fuel Policy",
          desc: "Fair same-to-same fuel policy at pickup and return with no extra markups."
        },
        {
          title: "Mileage",
          desc: "Unlimited mileage on most rentals so you can explore Morocco freely."
        },
        {
          title: "Deposit",
          desc: "Clear, transparent deposit terms shared upfront upon confirmation."
        }
      ],
      readyTitle: "Ready to drive?",
      ourFleet: "Our Fleet",
      startBooking: "Start Booking"
    },
    contact: {
      title: "Contact Us",
      subtitle: "Our team replies within minutes during opening hours",
      detailsHeading: "Contact Details",
      whatsappLabel: "WHATSAPP",
      emailLabel: "E-MAIL",
      addressLabel: "ADDRESS",
      hoursLabel: "OPENING HOURS",
      formHeading: "Send Us a Message",
      sentTitle: "Message sent successfully!",
      sentDesc: "Thank you for reaching out. Our team will reply shortly on WhatsApp.",
      sendAnother: "Send another message",
      nameLabel: "Full Name",
      optional: "(optional)",
      whatsappInputLabel: "WhatsApp Number",
      messageLabel: "Your Message",
      sending: "Sending...",
      sendBtn: "Send Message",
      locationHeading: "Our Location",
      agencyPrefix: "Agency",
      viewOnMaps: "View Location on Google Maps"
    },
    footer: {
      description: "Premium car rental in Morocco. 24/7 airport, hotel & riad delivery with transparent pricing.",
      quickLinks: "QUICK LINKS",
      servicesHeading: "OUR SERVICES",
      services: [
        "24/7 Airport Delivery",
        "Hotel & Riad Delivery",
        "Short & Long Term Rental",
        "Standard (CDW) & Premium Insurance"
      ],
      contactHeading: "CONTACT",
      rights: "All rights reserved."
    },
    detail: {
      backToFleet: "Back to fleet",
      specsTitle: "Specifications",
      aboutTitle: "About this vehicle",
      insuranceTitle: "Insurance",
      insuranceFallback: "Basic Insurance (TPL) included. Standard Insurance (CDW) and Premium Insurance (Full Protection) upgrades available during booking.",
      pricePerDay: "Price per day",
      perDay: "/ day",
      pickupDate: "Pickup date",
      returnDate: "Return date",
      bookThisCar: "Book this car",
      yes: "Yes",
      no: "No",
      transmissionLabel: "Transmission",
      specLabels: {
        transmission: "TRANSMISSION",
        fuel: "FUEL",
        seats: "SEATS",
        doors: "DOORS",
        ac: "AIR CONDITIONING",
        year: "YEAR"
      }
    },
    booking: {
      noVehicles: "No vehicles are available at the moment.",
      title: "Book your vehicle",
      subtitle: "Enter your dates and details below to request your reservation",
      pricePerDay: "Price per day",
      perDay: "/ day",
      pickupDate: "Pickup date",
      pickupTime: "Pickup time",
      returnDate: "Return date",
      returnTime: "Return time",
      choosePickupTime: "Choose pickup time",
      chooseReturnTime: "Choose return time",
      otherTime: "Other time",
      pickupPlace: "Pickup location",
      returnPlace: "Return location",
      journeyHeading: "Pick-up & Return",
      pickupCardTitle: "PICK-UP",
      returnCardTitle: "RETURN",
      rentalDaySingular: "rental day",
      rentalDayPlural: "rental days",
      freeDeliveryLabel: "FREE delivery",
      pickupPlaceholder: "Select pickup location",
      returnPlaceholder: "Select return location",
      errPickupLocation: "Please select a pickup location.",
      errReturnLocation: "Please select a return location.",
      agency: "BN.LOC Agency",
      airport: "Airport",
      hotelRiad: "Hotel / Riad",
      airportLabel: "Airport",
      returnAirportLabel: "Return airport",
      hotelLabel: "Pickup hotel / riad name",
      returnHotelLabel: "Return hotel / riad name",
      hotelPlaceholder: "E.g. La Mamounia, Marrakech",
      selectedVehicle: "SELECTED VEHICLE",
      changeVehicle: "Change vehicle",
      transmissionLabel: "Transmission",
      selectTransmission: "Select transmission",
      transmissionConflict: "This transmission is unavailable for the selected dates. Please pick another option or adjust your dates.",
      noTransmissionAvailable: "No transmission option is available for this vehicle on the selected dates.",
      perDayShort: "/ d",
      maintenanceConflict: "This vehicle is scheduled for maintenance on the selected dates. Please choose another car or dates.",
      reservationConflict: "This vehicle is already reserved for part or all of these dates. Please pick different dates or another vehicle.",
      clientInfo: "Customer Information",
      clientInfoSubtitle: "Please enter your details so we can confirm your reservation.",
      fullName: "Full name",
      fullNamePlaceholder: "E.g. Karim Benali",
      phone: "Phone number",
      email: "Email address",
      optional: "Optional",
      flightNumber: "Flight number",
      message: "Message",
      messagePlaceholder: "Flight delay, special request...",
      requiredNote: "Fields marked with * are required to confirm your reservation.",
      insuranceHeading: "INSURANCE COVERAGE",
      insuranceSubtitle: "Travel with confidence. Select the level of protection tailored to your journey.",
      insuranceNote: "Note: Coverage benefits, eligible damages, and applicable exclusions are governed by the signed rental agreement and insurance policy terms.",
      popular: "POPULAR",
      free: "FREE",
      rentalDuration: "Rental duration",
      daySingular: "day",
      dayPlural: "days",
      dailyRate: "Daily rate",
      insurancePrefix: "Insurance",
      deliveryFeePrefix: "Location charges",
      pickupFeeLabel: "Pickup fee",
      returnFeeLabel: "Return fee",
      sameLocationNote: "",
      totalLocationChargesLabel: "Total delivery fee",
      marrakechGroupLabel: "Marrakech \u2013 Free Delivery",
      otherCitiesGroupLabel: "Casablanca & Agadir (Airports)",
      total: "Total",
      submitting: "Submitting reservation...",
      bookThisCar: "Book this car",
      confirmedTitle: "Reservation Request Received!",
      confirmedSubtitle: "Your request is recorded and pending confirmation. Our team will reach out shortly via WhatsApp or phone.",
      vehicleLabel: "Vehicle",
      datesLabel: "Dates",
      pickupLabel: "Pickup",
      returnLabel: "Return",
      insuranceLabel: "Insurance",
      deliveryFeeLabel: "Delivery fee",
      durationDiscount: "Duration discount",
      confirmWhatsapp: "Confirm on WhatsApp",
      receiptPdfPrint: "PDF Receipt / Print",
      backToFleet: "Back to BN.LOC fleet",
      receiptModalTitle: "Booking Receipt",
      downloadPdf: "Download PDF",
      copyReceipt: "Copy receipt",
      copied: "Copied!",
      printDirectly: "Print directly",
      close: "Close",
      errDates: "Return date must be after pickup date.",
      errPickupDate: "Please select a pick-up date.",
      errReturnDate: "Please select a return date.",
      selectDatesPrompt: "Select dates",
      errDateTime: "Return date and time must be after pickup date and time.",
      hoursLabel: "Hours",
      minutesLabel: "Minutes",
      confirmTimeLabel: "Done",
      errNamePhone: "Please enter your full name and phone number.",
      errFullName: "Please enter your full name.",
      errPhone: "Please enter your phone number.",
      errHotel: "Please enter your hotel or riad name / address.",
      errReturnHotel: "Please enter your return hotel or riad name / address.",
      errGeneric: "An error occurred while submitting your reservation."
    },
    calendar: {
      title: "Availability Calendar",
      subtitle: "Live vehicle availability",
      selectDate: "Select date",
      selectPickupPrompt: "Select your pickup date",
      selectReturnPrompt: "Select your return date",
      selectedRangeLabel: "Selected dates",
      availableLegend: "Available",
      unavailableLegend: "Unavailable",
      selectedLegend: "Selected",
      pastLegend: "Past",
      prevMonth: "Previous month",
      nextMonth: "Next month",
      clearDates: "Reset",
      loading: "Checking live availability...",
      conflictSpanError: "The selected period overlaps reserved or blocked dates. Please choose an available range.",
      minDaysError: (min) => `Minimum rental duration is ${min} day(s).`,
      unavailableDayError: "This date is unavailable for this vehicle.",
      estimatedRental: "Estimated vehicle rate",
      discountBadge: (pct) => `${pct}% long-stay off`,
      discountSavings: (pct, amount) => `${pct}% duration discount (-${amount})`,
      weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    },
    receipt: {
      subtitle: "Car Rental",
      reservation: "Reservation:",
      client: "Client:",
      vehicle: "Vehicle:",
      transmission: "Transmission:",
      departure: "Pickup:",
      returnLabel: "Return:",
      duration: "Duration:",
      location: "Location:",
      rental: "Rental",
      discount: "Discount",
      insurance: "Insurance",
      options: "Extras",
      delivery: "Delivery",
      total: "TOTAL",
      whatsapp: "WhatsApp:",
      thanks: "Thank you for your trust"
    }
  },
  ar: {
    nav: {
      home: "\u0627\u0644\u0631\u0626\u064A\u0633\u064A\u0629",
      fleet: "\u0623\u0633\u0637\u0648\u0644\u0646\u0627",
      about: "\u0645\u0639\u0644\u0648\u0645\u0627\u062A \u0639\u0646\u0627",
      services: "\u062E\u062F\u0645\u0627\u062A\u0646\u0627",
      how: "\u0643\u064A\u0641 \u062A\u0639\u0645\u0644 \u0627\u0644\u062E\u062F\u0645\u0629",
      contact: "\u0627\u062A\u0635\u0644 \u0628\u0646\u0627",
      bookCar: "\u0627\u062D\u062C\u0632 \u0633\u064A\u0627\u0631\u0629",
      mobileHome: "\u0627\u0644\u0631\u0626\u064A\u0633\u064A\u0629",
      mobileFleet: "\u0627\u0644\u0623\u0633\u0637\u0648\u0644",
      mobileBook: "\u0627\u062D\u062C\u0632",
      mobileContact: "\u0627\u062A\u0635\u0644 \u0628\u0646\u0627",
      languageLabel: "\u0627\u0644\u0644\u063A\u0629",
      currencyLabel: "\u0627\u0644\u0639\u0645\u0644\u0629"
    },
    hero: {
      eyebrow: "\u0648\u0641\u0631 20% \u0639\u0646\u062F \u0627\u0644\u062D\u062C\u0632 \u0639\u0628\u0631 \u0627\u0644\u0625\u0646\u062A\u0631\u0646\u062A",
      badge: "\u2605 \u0648\u0641\u0631 20% \u0639\u0646\u062F \u0627\u0644\u062D\u062C\u0632 \u0639\u0628\u0631 \u0627\u0644\u0625\u0646\u062A\u0631\u0646\u062A",
      titlePrefix: "\u0643\u0631\u0627\u0621 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0641\u064A \u0645\u0631\u0627\u0643\u0634 \u0648\u0627\u0644\u0645\u063A\u0631\u0628 \u0645\u0639",
      line1: "\u062A\u0623\u062C\u064A\u0631 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0641\u064A \u0645\u0631\u0627\u0643\u0634",
      line2: "\u0648\u0627\u0644\u0645\u063A\u0631\u0628 \u0645\u0639 BN.LOC",
      subtitle: "\u0633\u0627\u0641\u0631 \u0628\u0643\u0644 \u062D\u0631\u064A\u0629\u060C \u0648\u0627\u0633\u062A\u0645\u062A\u0639 \u0628\u0627\u0644\u0631\u0627\u062D\u0629 \u0648\u0627\u0643\u062A\u0634\u0641 \u0627\u0644\u0645\u063A\u0631\u0628.",
      pickupDate: "\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      returnDate: "\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      pickupLocation: "\u0645\u0643\u0627\u0646 \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      returnLocation: "\u0645\u0643\u0627\u0646 \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      pickupLocationPlaceholder: "\u0627\u062E\u062A\u0631 \u0645\u0643\u0627\u0646 \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      returnLocationPlaceholder: "\u0627\u062E\u062A\u0631 \u0645\u0643\u0627\u0646 \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      errPickupLocation: "\u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u0645\u0643\u0627\u0646 \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645.",
      errReturnLocation: "\u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u0645\u0643\u0627\u0646 \u0627\u0644\u0625\u0631\u062C\u0627\u0639.",
      pickupHotelLabel: "\u0641\u0646\u062F\u0642 / \u0631\u064A\u0627\u0636 \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      returnHotelLabel: "\u0641\u0646\u062F\u0642 / \u0631\u064A\u0627\u0636 \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      hotelNamePlaceholder: "\u0645\u062B\u0627\u0644: \u0641\u0646\u062F\u0642 \u0627\u0644\u0645\u0627\u0645\u0648\u0646\u064A\u0629\u060C \u0645\u0631\u0627\u0643\u0634",
      checkAvailability: "\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u062A\u0648\u0641\u0631",
      trustItems: ["\u062A\u0648\u0635\u064A\u0644 \u0645\u062C\u0627\u0646\u064A \u0641\u064A \u0645\u0631\u0627\u0643\u0634", "\u0623\u0633\u0639\u0627\u0631 \u0634\u0641\u0627\u0641\u0629 \u0648\u0648\u0627\u0636\u062D\u0629", "\u062F\u0639\u0645 \u0648\u0627\u062A\u0633\u0627\u0628 24/7"]
    },
    home: {
      fleetTitle: "\u0623\u0633\u0637\u0648\u0644\u0646\u0627",
      fleetSubtitle: "\u0633\u064A\u0627\u0631\u0627\u062A \u062D\u062F\u064A\u062B\u0629\u060C \u0646\u0638\u064A\u0641\u0629 \u0648\u0645\u062C\u0647\u0632\u0629 \u0628\u0639\u0646\u0627\u064A\u0629 \u0644\u062C\u0645\u064A\u0639 \u062A\u0646\u0642\u0644\u0627\u062A\u0643\u0645 \u0641\u064A \u0645\u062E\u062A\u0644\u0641 \u0645\u062F\u0646 \u0627\u0644\u0645\u063A\u0631\u0628.",
      viewAll: "\u0639\u0631\u0636 \u0627\u0644\u0643\u0644",
      whyTitle: "\u0644\u0645\u0627\u0630\u0627 \u062A\u062E\u062A\u0627\u0631 BN.LOC",
      whySubtitle: "\u062A\u062C\u0631\u0628\u0629 \u0643\u0631\u0627\u0621 \u0633\u064A\u0627\u0631\u0627\u062A \u0628\u0633\u064A\u0637\u0629\u060C \u0633\u0631\u064A\u0639\u0629 \u0648\u0645\u0648\u062B\u0648\u0642\u0629 \u0641\u064A \u062C\u0645\u064A\u0639 \u0623\u0646\u062D\u0627\u0621 \u0627\u0644\u0645\u063A\u0631\u0628.",
      whyCards: [
        {
          title: "\u0627\u0644\u062A\u0648\u0635\u064A\u0644 \u0625\u0644\u0649 \u0627\u0644\u0645\u0637\u0627\u0631",
          desc: "\u0627\u0633\u062A\u0642\u0628\u0627\u0644 \u0634\u062E\u0635\u064A \u0639\u0646\u062F \u0648\u0635\u0648\u0644\u0643\u0645 \u0641\u064A \u0623\u0643\u0628\u0631 \u0627\u0644\u0645\u0637\u0627\u0631\u0627\u062A \u0627\u0644\u0645\u063A\u0631\u0628\u064A\u0629 \u0644\u064A\u0644\u0627\u064B \u0648\u0646\u0647\u0627\u0631\u0627\u064B."
        },
        {
          title: "\u0627\u0644\u062A\u0648\u0635\u064A\u0644 \u0625\u0644\u0649 \u0627\u0644\u0641\u0646\u062F\u0642 \u0648\u0627\u0644\u0631\u064A\u0627\u0636",
          desc: "\u0646\u0642\u0648\u0645 \u0628\u062A\u0633\u0644\u064A\u0645 \u0648\u0627\u0633\u062A\u0644\u0627\u0645 \u0633\u064A\u0627\u0631\u062A\u0643 \u0645\u0628\u0627\u0634\u0631\u0629 \u0623\u0645\u0627\u0645 \u0627\u0644\u0641\u0646\u062F\u0642 \u0623\u0648 \u0627\u0644\u0631\u064A\u0627\u0636 \u0623\u0648 \u0625\u0642\u0627\u0645\u062A\u0643 \u0627\u0644\u062E\u0627\u0635\u0629."
        },
        {
          title: "\u0623\u0633\u0639\u0627\u0631 \u062A\u0646\u0627\u0641\u0633\u064A\u0629",
          desc: "\u0623\u0633\u0639\u0627\u0631 \u0645\u0646\u0627\u0633\u0628\u0629 \u0628\u0627\u0644\u062F\u0631\u0647\u0645 \u0627\u0644\u0645\u063A\u0631\u0628\u064A (MAD) \u0645\u0639 \u0625\u0645\u0643\u0627\u0646\u064A\u0629 \u0627\u0644\u0639\u0631\u0636 \u0628\u0627\u0644\u064A\u0648\u0631\u0648 \u0623\u0648 \u0627\u0644\u062F\u0648\u0644\u0627\u0631 \u0623\u0648 \u0627\u0644\u062C\u0646\u064A\u0647."
        },
        {
          title: "\u0645\u062F\u062F \u0643\u0631\u0627\u0621 \u0645\u0631\u0646\u0629",
          desc: "\u0643\u0631\u0627\u0621 \u0642\u0635\u064A\u0631 \u0623\u0648 \u0637\u0648\u064A\u0644 \u0627\u0644\u0623\u0645\u062F \u0644\u0644\u0639\u0645\u0644 \u0623\u0648 \u0627\u0644\u0639\u0637\u0644\u0627\u062A \u0623\u0648 \u0639\u0637\u0644\u0629 \u0646\u0647\u0627\u064A\u0629 \u0627\u0644\u0623\u0633\u0628\u0648\u0639. \u062A\u062E\u0641\u064A\u0636\u0627\u062A \u0639\u0644\u0649 \u0628\u0627\u0642\u0627\u062A \u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0644\u0644\u062D\u062C\u0648\u0632\u0627\u062A \u0644\u0623\u0643\u062B\u0631 \u0645\u0646 10 \u0623\u064A\u0627\u0645."
        },
        {
          title: "\u062E\u062F\u0645\u0629 \u0627\u0644\u0639\u0645\u0644\u0627\u0621",
          desc: "\u0645\u0633\u0627\u0639\u062F\u0629 \u0645\u062E\u0635\u0635\u0629 \u0639\u0644\u0649 \u0645\u062F\u0627\u0631 \u0627\u0644\u0633\u0627\u0639\u0629 24/7 \u0639\u0628\u0631 \u0627\u0644\u0647\u0627\u062A\u0641 \u0648\u0648\u0627\u062A\u0633\u0627\u0628 \u0637\u0648\u0627\u0644 \u0641\u062A\u0631\u0629 \u0627\u0644\u0643\u0631\u0627\u0621."
        },
        {
          title: "\u0623\u0633\u0639\u0627\u0631 \u0634\u0641\u0627\u0641\u0629",
          desc: "\u0628\u062F\u0648\u0646 \u0631\u0633\u0648\u0645 \u062E\u0641\u064A\u0629: \u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0623\u0633\u0627\u0633\u064A \u0645\u0634\u0645\u0648\u0644 \u0648\u062A\u0641\u0627\u0635\u064A\u0644 \u0627\u0644\u0633\u0639\u0631 \u0648\u0627\u0636\u062D\u0629 \u0642\u0628\u0644 \u062A\u0623\u0643\u064A\u062F \u0627\u0644\u062D\u062C\u0632."
        }
      ],
      howTitle: "\u0643\u064A\u0641 \u062A\u0639\u0645\u0644 \u0627\u0644\u062E\u062F\u0645\u0629",
      howSubtitle: "\u0627\u062D\u062C\u0632 \u0633\u064A\u0627\u0631\u062A\u0643 \u0641\u064A \u062B\u0644\u0627\u062B \u062E\u0637\u0648\u0627\u062A \u0628\u0633\u064A\u0637\u0629 \u0648\u0627\u0633\u062A\u0645\u062A\u0639 \u0628\u0625\u0642\u0627\u0645\u062A\u0643 \u0641\u064A \u0627\u0644\u0645\u063A\u0631\u0628 \u0628\u0643\u0644 \u0631\u0627\u062D\u0629.",
      howSteps: [
        {
          num: "1",
          title: "\u0627\u062E\u062A\u0631 \u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0648\u0627\u0644\u0645\u0643\u0627\u0646",
          desc: "\u062D\u062F\u062F \u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645 \u0648\u0627\u0644\u0625\u0631\u062C\u0627\u0639 \u0648\u0645\u0643\u0627\u0646 \u0627\u0644\u062A\u0633\u0644\u064A\u0645 \u0627\u0644\u0645\u0646\u0627\u0633\u0628 \u0644\u0643 (\u0627\u0644\u0648\u0643\u0627\u0644\u0629\u060C \u0627\u0644\u0645\u0637\u0627\u0631 \u0623\u0648 \u0627\u0644\u0641\u0646\u062F\u0642)."
        },
        {
          num: "2",
          title: "\u0627\u062E\u062A\u0631 \u0633\u064A\u0627\u0631\u062A\u0643",
          desc: "\u0642\u0627\u0631\u0646 \u0628\u064A\u0646 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0627\u0644\u0645\u062A\u0648\u0641\u0631\u0629 \u0648\u0627\u062E\u062A\u0631 \u0628\u0627\u0642\u0629 \u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u062A\u064A \u062A\u0646\u0627\u0633\u0628 \u0631\u062D\u0644\u062A\u0643."
        },
        {
          num: "3",
          title: "\u0623\u0643\u062F \u062D\u062C\u0632\u0643",
          desc: "\u0627\u062D\u0635\u0644 \u0641\u0648\u0631\u0627\u064B \u0639\u0644\u0649 \u0631\u0642\u0645 \u0627\u0644\u062D\u062C\u0632 \u0627\u0644\u0645\u0631\u062C\u0639\u064A \u0648\u0623\u0643\u062F \u0645\u0648\u0639\u062F \u062A\u0633\u0644\u064A\u0645 \u0627\u0644\u0645\u0641\u0627\u062A\u064A\u062D \u0639\u0628\u0631 \u0648\u0627\u062A\u0633\u0627\u0628."
        }
      ],
      startBooking: "\u0627\u0628\u062F\u0623 \u0627\u0644\u062D\u062C\u0632 \u0627\u0644\u0622\u0646",
      faqTitle: "\u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u0627\u0644\u0634\u0627\u0626\u0639\u0629",
      faqSubtitle: "\u0643\u0644 \u0645\u0627 \u062A\u062D\u062A\u0627\u062C \u0645\u0639\u0631\u0641\u062A\u0647 \u0642\u0628\u0644 \u0627\u0633\u062A\u0644\u0627\u0645 \u0633\u064A\u0627\u0631\u062A\u0643 \u0645\u0639 BN.LOC.",
      faqs: [
        {
          q: "\u0645\u0627 \u0647\u064A \u0627\u0644\u0648\u062B\u0627\u0626\u0642 \u0627\u0644\u0645\u0637\u0644\u0648\u0628\u0629 \u0644\u0643\u0631\u0627\u0621 \u0633\u064A\u0627\u0631\u0629\u061F",
          a: "\u0631\u062E\u0635\u0629 \u0633\u064A\u0627\u0642\u0629 \u0633\u0627\u0631\u064A\u0629 \u0627\u0644\u0645\u0641\u0639\u0648\u0644 (\u0644\u0645\u062F\u0629 \u0633\u0646\u0629 \u0648\u0627\u062D\u062F\u0629 \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644)\u060C \u0628\u0637\u0627\u0642\u0629 \u0627\u0644\u0647\u0648\u064A\u0629 \u0627\u0644\u0648\u0637\u0646\u064A\u0629 \u0623\u0648 \u062C\u0648\u0627\u0632 \u0627\u0644\u0633\u0641\u0631\u060C \u0648\u0636\u0645\u0627\u0646\u0629 \u062D\u0633\u0628 \u0627\u0644\u0635\u064A\u063A\u0629 \u0627\u0644\u0645\u062E\u062A\u0627\u0631\u0629."
        },
        {
          q: "\u0647\u0644 \u062A\u0642\u0648\u0645\u0648\u0646 \u0628\u062A\u0648\u0635\u064A\u0644 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0625\u0644\u0649 \u0627\u0644\u0645\u0637\u0627\u0631\u061F",
          a: "\u0646\u0639\u0645\u060C \u062A\u0648\u0641\u0631 BN.LOC \u062E\u062F\u0645\u0629 \u0627\u0644\u062A\u0633\u0644\u064A\u0645 \u0648\u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645 \u0639\u0644\u0649 \u0645\u062F\u0627\u0631 \u0627\u0644\u0633\u0627\u0639\u0629 24/7 \u0641\u064A \u0627\u0644\u0645\u0637\u0627\u0631\u0627\u062A \u0627\u0644\u0631\u0626\u064A\u0633\u064A\u0629 \u0628\u0627\u0644\u0645\u063A\u0631\u0628 (\u0627\u0644\u062F\u0627\u0631 \u0627\u0644\u0628\u064A\u0636\u0627\u0621 \u0645\u062D\u0645\u062F \u0627\u0644\u062E\u0627\u0645\u0633\u060C \u0645\u0631\u0627\u0643\u0634 \u0627\u0644\u0645\u0646\u0627\u0631\u0629\u060C \u0623\u0643\u0627\u062F\u064A\u0631)."
        },
        {
          q: "\u0647\u0644 \u064A\u0645\u0643\u0646 \u062A\u0648\u0635\u064A\u0644 \u0627\u0644\u0633\u064A\u0627\u0631\u0629 \u0625\u0644\u0649 \u0627\u0644\u0641\u0646\u062F\u0642 \u0623\u0648 \u0627\u0644\u0631\u064A\u0627\u0636\u061F",
          a: "\u0628\u0627\u0644\u062A\u0623\u0643\u064A\u062F! \u064A\u0642\u0648\u0645 \u0633\u0627\u0626\u0642\u0646\u0627 \u0628\u062A\u0633\u0644\u064A\u0645 \u0633\u064A\u0627\u0631\u062A\u0643 \u0645\u0628\u0627\u0634\u0631\u0629 \u0623\u0645\u0627\u0645 \u0627\u0644\u0641\u0646\u062F\u0642 \u0623\u0648 \u0627\u0644\u0631\u064A\u0627\u0636 \u0623\u0648 \u0627\u0644\u0625\u0642\u0627\u0645\u0629 \u0641\u064A \u0627\u0644\u0648\u0642\u062A \u0627\u0644\u0645\u062A\u0641\u0642 \u0639\u0644\u064A\u0647."
        },
        {
          q: "\u0647\u0644 \u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0645\u0634\u0645\u0648\u0644 \u0641\u064A \u0627\u0644\u0633\u0639\u0631\u061F",
          a: "\u0646\u0639\u0645\u060C \u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0623\u0633\u0627\u0633\u064A (\u0645\u0634\u0645\u0648\u0644) \u0636\u0645\u0646 \u062C\u0645\u064A\u0639 \u0623\u0633\u0639\u0627\u0631\u0646\u0627. \u064A\u0645\u0643\u0646\u0643 \u0623\u064A\u0636\u0627\u064B \u0627\u062E\u062A\u064A\u0627\u0631 \u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0642\u064A\u0627\u0633\u064A (CDW) (150 \u062F\u0631\u0647\u0645/\u0627\u0644\u064A\u0648\u0645) \u0623\u0648 \u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0645\u0645\u064A\u0632 (\u062D\u0645\u0627\u064A\u0629 \u0634\u0627\u0645\u0644\u0629) (300 \u062F\u0631\u0647\u0645/\u0627\u0644\u064A\u0648\u0645)."
        },
        {
          q: "\u0645\u0627 \u0647\u064A \u0642\u064A\u0645\u0629 \u0627\u0644\u0636\u0645\u0627\u0646\u0629\u061F",
          a: "\u062A\u064F\u0637\u0644\u0628 \u0636\u0645\u0627\u0646\u0629 \u0642\u064A\u0627\u0633\u064A\u0629 \u0639\u0646\u062F \u062A\u0633\u0644\u064A\u0645 \u0627\u0644\u0645\u0641\u0627\u062A\u064A\u062D \u062D\u0633\u0628 \u0641\u0626\u0629 \u0627\u0644\u0633\u064A\u0627\u0631\u0629. \u0645\u0639 \u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0645\u0645\u064A\u0632 (\u062D\u0645\u0627\u064A\u0629 \u0634\u0627\u0645\u0644\u0629) \u064A\u0646\u062E\u0641\u0636 \u0645\u0628\u0644\u063A \u0627\u0644\u062A\u062D\u0645\u0644 \u0623\u0648 \u064A\u064F\u0644\u063A\u0649 \u062D\u0633\u0628 \u0634\u0631\u0648\u0637 \u0627\u0644\u0639\u0642\u062F."
        },
        {
          q: "\u0643\u064A\u0641 \u0623\u0624\u0643\u062F \u0623\u0648 \u0623\u0639\u062F\u0644 \u062D\u062C\u0632\u064A\u061F",
          a: "\u0628\u0639\u062F \u0625\u0631\u0633\u0627\u0644 \u0637\u0644\u0628\u0643 \u0639\u0628\u0631 \u0627\u0644\u0645\u0648\u0642\u0639\u060C \u062A\u062D\u0635\u0644 \u0641\u0648\u0631\u0627\u064B \u0639\u0644\u0649 \u0631\u0642\u0645 \u0645\u0631\u062C\u0639\u064A \u0641\u0631\u064A\u062F (BNL-...)\u060C \u0648\u064A\u0645\u0643\u0646\u0643 \u0627\u0644\u062A\u0623\u0643\u064A\u062F \u0623\u0648 \u062A\u0639\u062F\u064A\u0644 \u0627\u0644\u0645\u0648\u0627\u0639\u064A\u062F \u0641\u064A \u0623\u064A \u0648\u0642\u062A \u0639\u0628\u0631 \u0648\u0627\u062A\u0633\u0627\u0628."
        }
      ],
      ctaTitlePrefix: "\u0627\u0647\u0628\u0637\u060C \u0627\u062E\u0631\u062C\u060C \u0648\u0627\u0646\u0637\u0644\u0642 \u0645\u0639",
      ctaSubtitle: "\u0646\u064F\u0648\u0635\u0644 \u0644\u0643 \u0627\u0644\u0633\u064A\u0627\u0631\u0629 \u0625\u0644\u0649 \u0627\u0644\u0645\u0637\u0627\u0631 \u0623\u0648 \u0641\u0646\u062F\u0642\u0643. \u062D\u062C\u0632 \u0633\u0647\u0644\u060C \u0648\u0646\u0633\u0627\u0639\u062F\u0643 \u0637\u0648\u0627\u0644 \u0627\u0644\u0623\u0633\u0628\u0648\u0639.",
      ctaBook: "\u0627\u062D\u062C\u0632 \u0627\u0644\u0622\u0646",
      ctaFleet: "\u0623\u0633\u0637\u0648\u0644\u0646\u0627"
    },
    fleet: {
      title: "\u0623\u0633\u0637\u0648\u0644\u0646\u0627",
      subtitle: "\u0627\u062E\u062A\u0631 \u0645\u0646 \u0628\u064A\u0646 \u0633\u064A\u0627\u0631\u0627\u062A\u0646\u0627 \u0627\u0644\u062D\u062F\u064A\u062B\u0629 \u0648\u0627\u0644\u0645\u062A\u0648\u0641\u0631\u0629 \u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0631\u062D\u0644\u062A\u0643 \u0641\u064A \u0627\u0644\u0645\u063A\u0631\u0628.",
      searchPlaceholder: "\u0627\u0628\u062D\u062B \u0639\u0646 \u0633\u064A\u0627\u0631\u0629...",
      searchLabel: "\u0628\u062D\u062B",
      searchInputPlaceholder: "\u0627\u0644\u0645\u0627\u0631\u0643\u0629\u060C \u0627\u0644\u0645\u0648\u062F\u064A\u0644...",
      filtersBtn: "\u0627\u0644\u0641\u0644\u0627\u062A\u0631",
      category: "\u0627\u0644\u0641\u0626\u0629",
      allCategories: "\u062C\u0645\u064A\u0639 \u0627\u0644\u0641\u0626\u0627\u062A",
      transmission: "\u0646\u0627\u0642\u0644 \u0627\u0644\u062D\u0631\u0643\u0629",
      allTransmissions: "\u0627\u0644\u0643\u0644",
      fuel: "\u0627\u0644\u0648\u0642\u0648\u062F",
      allFuels: "\u0627\u0644\u0643\u0644",
      sortBy: "\u062A\u0631\u062A\u064A\u0628 \u062D\u0633\u0628",
      orderDefault: "\u0627\u0644\u062A\u0631\u062A\u064A\u0628 \u0627\u0644\u0627\u0641\u062A\u0631\u0627\u0636\u064A",
      priceAsc: "\u0627\u0644\u0633\u0639\u0631: \u0645\u0646 \u0627\u0644\u0623\u0642\u0644 \u0644\u0644\u0623\u0639\u0644\u0649",
      priceDesc: "\u0627\u0644\u0633\u0639\u0631: \u0645\u0646 \u0627\u0644\u0623\u0639\u0644\u0649 \u0644\u0644\u0623\u0642\u0644",
      pickupDate: "\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      returnDate: "\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      applyDates: "\u062A\u0637\u0628\u064A\u0642 \u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E",
      clearFilters: "\u0645\u0633\u062D \u0627\u0644\u0641\u0644\u0627\u062A\u0631",
      foundCount: (count) => `\u062A\u0645 \u0627\u0644\u0639\u062B\u0648\u0631 \u0639\u0644\u0649 ${count} \u0633\u064A\u0627\u0631\u0629`,
      emptyState: "\u0644\u0627 \u062A\u0648\u062C\u062F \u0633\u064A\u0627\u0631\u0627\u062A \u062A\u0637\u0627\u0628\u0642 \u0645\u0639\u0627\u064A\u064A\u0631 \u0627\u0644\u0628\u062D\u062B \u0627\u0644\u062D\u0627\u0644\u064A\u0629."
    },
    howPage: {
      title: "\u062A\u062C\u0631\u0628\u0629 BN.LOC",
      subtitle: "\u0645\u0646 \u0627\u0644\u062D\u062C\u0632 \u0639\u0628\u0631 \u0627\u0644\u0625\u0646\u062A\u0631\u0646\u062A \u0625\u0644\u0649 \u0625\u0631\u062C\u0627\u0639 \u0627\u0644\u0633\u064A\u0627\u0631\u0629\u060C \u0643\u0644 \u0634\u064A\u0621 \u0645\u0635\u0645\u0645 \u0644\u0631\u0627\u062D\u062A\u0643 \u0648\u0627\u0637\u0645\u0626\u0646\u0627\u0646\u0643.",
      topSteps: [
        {
          n: "1",
          t: "\u0627\u062E\u062A\u0631 \u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0648\u0627\u0644\u0645\u0643\u0627\u0646",
          d: "\u062D\u062F\u062F \u062A\u0648\u0627\u0631\u064A\u062E \u0625\u0642\u0627\u0645\u062A\u0643 \u0648\u0646\u0642\u0637\u0629 \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645 \u0627\u0644\u0645\u0641\u0636\u0644\u0629 (\u0627\u0644\u0648\u0643\u0627\u0644\u0629\u060C \u0627\u0644\u0645\u0637\u0627\u0631 \u0623\u0648 \u0627\u0644\u0641\u0646\u062F\u0642)."
        },
        {
          n: "2",
          t: "\u0627\u062E\u062A\u0631 \u0633\u064A\u0627\u0631\u062A\u0643",
          d: "\u0627\u062E\u062A\u0631 \u0627\u0644\u0645\u0648\u062F\u064A\u0644 \u0627\u0644\u0645\u0646\u0627\u0633\u0628 \u0648\u0635\u064A\u063A\u0629 \u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0628\u0643\u0644 \u0634\u0641\u0627\u0641\u064A\u0629 \u0648\u0648\u0636\u0648\u062D."
        },
        {
          n: "3",
          t: "\u0627\u0646\u0637\u0644\u0642 \u0641\u064A \u0631\u062D\u0644\u062A\u0643 \u0628\u0627\u0644\u0645\u063A\u0631\u0628",
          d: "\u064A\u0633\u062A\u0642\u0628\u0644\u0643 \u0648\u0643\u064A\u0644\u0646\u0627 \u0641\u064A \u0627\u0644\u0648\u0642\u062A \u0627\u0644\u0645\u062D\u062F\u062F \u0644\u062A\u0633\u0644\u064A\u0645 \u0627\u0644\u0645\u0641\u0627\u062A\u064A\u062D \u0628\u0633\u0631\u0639\u0629 \u0648\u0633\u0647\u0648\u0644\u0629."
        }
      ],
      processTitle: "\u0643\u064A\u0641 \u062A\u062A\u0645 \u0639\u0645\u0644\u064A\u0629 \u0627\u0644\u0643\u0631\u0627\u0621",
      processCards: [
        {
          title: "\u0627\u0644\u0637\u0644\u0628 \u0648\u0627\u0644\u0645\u0631\u0627\u062C\u0639\u0629",
          desc: "\u0623\u0631\u0633\u0644 \u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0648\u0628\u064A\u0627\u0646\u0627\u062A\u0643 \u0641\u064A \u0623\u0642\u0644 \u0645\u0646 \u062F\u0642\u064A\u0642\u062A\u064A\u0646 \u0644\u064A\u062A\u0645 \u062D\u062C\u0632 \u0627\u0644\u062A\u0648\u0641\u0631 \u0641\u0648\u0631\u0627\u064B."
        },
        {
          title: "\u0627\u0644\u062A\u0623\u0643\u064A\u062F",
          desc: "\u064A\u0624\u0643\u062F \u0641\u0631\u064A\u0642\u0646\u0627 \u0645\u0644\u0641\u0643 \u0648\u064A\u0631\u0633\u0644 \u0644\u0643 \u0627\u0644\u0645\u0644\u062E\u0635 \u0648\u0646\u0642\u0637\u0629 \u0627\u0644\u0644\u0642\u0627\u0621 \u0639\u0628\u0631 \u0648\u0627\u062A\u0633\u0627\u0628."
        },
        {
          title: "\u062A\u0633\u0644\u064A\u0645 \u0627\u0644\u0633\u064A\u0627\u0631\u0629",
          desc: "\u0645\u0639\u0627\u064A\u0646\u0629 \u0633\u0631\u064A\u0639\u0629\u060C \u062A\u0648\u0642\u064A\u0639 \u0627\u0644\u0639\u0642\u062F \u0648\u062A\u0633\u0644\u064A\u0645 \u0627\u0644\u0645\u0641\u0627\u062A\u064A\u062D \u0641\u064A \u0627\u0644\u0645\u0637\u0627\u0631 \u0623\u0648 \u0627\u0644\u0641\u0646\u062F\u0642 \u0623\u0648 \u0627\u0644\u0648\u0643\u0627\u0644\u0629."
        },
        {
          title: "\u0627\u0644\u0625\u0631\u062C\u0627\u0639 \u0648\u0627\u0644\u0645\u0633\u0627\u0639\u062F\u0629",
          desc: "\u062F\u0639\u0645 \u0645\u062A\u0648\u0627\u0635\u0644 24/7 \u0637\u0648\u0627\u0644 \u0625\u0642\u0627\u0645\u062A\u0643 \u0648\u0625\u0631\u062C\u0627\u0639 \u0633\u0647\u0644 \u0641\u064A \u0627\u0644\u0645\u0643\u0627\u0646 \u0627\u0644\u0645\u062A\u0641\u0642 \u0639\u0644\u064A\u0647."
        }
      ],
      includedTitle: "\u0645\u0627 \u0647\u0648 \u0645\u0634\u0645\u0648\u0644",
      includedCards: [
        {
          title: "\u0627\u0644\u062A\u0623\u0645\u064A\u0646",
          desc: "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0623\u0633\u0627\u0633\u064A \u0645\u0634\u0645\u0648\u0644 \u0641\u064A \u0627\u0644\u0633\u0639\u0631 \u0645\u0639 \u062E\u064A\u0627\u0631\u0627\u062A \u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0642\u064A\u0627\u0633\u064A (CDW) \u0648\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0645\u0645\u064A\u0632 (\u062D\u0645\u0627\u064A\u0629 \u0634\u0627\u0645\u0644\u0629)."
        },
        {
          title: "\u0633\u064A\u0627\u0633\u0629 \u0627\u0644\u0648\u0642\u0648\u062F",
          desc: "\u0633\u064A\u0627\u0633\u0629 \u0639\u0627\u062F\u0644\u0629 \u0628\u0646\u0641\u0633 \u0645\u0633\u062A\u0648\u0649 \u0627\u0644\u0648\u0642\u0648\u062F \u0639\u0646\u062F \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645 \u0648\u0627\u0644\u0625\u0631\u062C\u0627\u0639 \u062F\u0648\u0646 \u0631\u0633\u0648\u0645 \u0625\u0636\u0627\u0641\u064A\u0629."
        },
        {
          title: "\u0627\u0644\u0643\u064A\u0644\u0648\u0645\u062A\u0631\u0627\u062A",
          desc: "\u0643\u064A\u0644\u0648\u0645\u062A\u0631\u0627\u062A \u063A\u064A\u0631 \u0645\u062D\u062F\u0648\u062F\u0629 \u0639\u0644\u0649 \u0623\u063A\u0644\u0628 \u0627\u0644\u062D\u062C\u0648\u0632\u0627\u062A \u0644\u0627\u0643\u062A\u0634\u0627\u0641 \u0627\u0644\u0645\u063A\u0631\u0628 \u0628\u062D\u0631\u064A\u0629."
        },
        {
          title: "\u0627\u0644\u0636\u0645\u0627\u0646\u0629",
          desc: "\u0634\u0631\u0648\u0637 \u0648\u0627\u0636\u062D\u0629 \u0648\u0634\u0641\u0627\u0641\u0629 \u064A\u062A\u0645 \u0625\u0628\u0644\u0627\u063A\u0643 \u0628\u0647\u0627 \u0641\u0648\u0631 \u062A\u0623\u0643\u064A\u062F \u0627\u0644\u062D\u062C\u0632."
        }
      ],
      readyTitle: "\u0647\u0644 \u0623\u0646\u062A \u0645\u0633\u062A\u0639\u062F \u0644\u0644\u0627\u0646\u0637\u0644\u0627\u0642\u061F",
      ourFleet: "\u0623\u0633\u0637\u0648\u0644\u0646\u0627",
      startBooking: "\u0627\u0628\u062F\u0623 \u0627\u0644\u062D\u062C\u0632 \u0627\u0644\u0622\u0646"
    },
    contact: {
      title: "\u0627\u062A\u0635\u0644 \u0628\u0646\u0627",
      subtitle: "\u064A\u062C\u064A\u0628 \u0641\u0631\u064A\u0642\u0646\u0627 \u062E\u0644\u0627\u0644 \u062F\u0642\u0627\u0626\u0642 \u0645\u0639\u062F\u0648\u062F\u0629 \u0637\u0648\u0627\u0644 \u0633\u0627\u0639\u0627\u062A \u0627\u0644\u0639\u0645\u0644",
      detailsHeading: "\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u062A\u0648\u0627\u0635\u0644",
      whatsappLabel: "\u0648\u0627\u062A\u0633\u0627\u0628",
      emailLabel: "\u0627\u0644\u0628\u0631\u064A\u062F \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A",
      addressLabel: "\u0627\u0644\u0639\u0646\u0648\u0627\u0646",
      hoursLabel: "\u0633\u0627\u0639\u0627\u062A \u0627\u0644\u0639\u0645\u0644",
      formHeading: "\u0623\u0631\u0633\u0644 \u0644\u0646\u0627 \u0631\u0633\u0627\u0644\u0629",
      sentTitle: "\u062A\u0645 \u0625\u0631\u0633\u0627\u0644 \u0631\u0633\u0627\u0644\u062A\u0643 \u0628\u0646\u062C\u0627\u062D!",
      sentDesc: "\u0634\u0643\u0631\u0627\u064B \u0644\u062A\u0648\u0627\u0635\u0644\u0643 \u0645\u0639\u0646\u0627. \u0633\u064A\u0631\u062F \u0639\u0644\u064A\u0643 \u0641\u0631\u064A\u0642\u0646\u0627 \u0641\u064A \u0623\u0642\u0631\u0628 \u0648\u0642\u062A \u0639\u0628\u0631 \u0648\u0627\u062A\u0633\u0627\u0628.",
      sendAnother: "\u0625\u0631\u0633\u0627\u0644 \u0631\u0633\u0627\u0644\u0629 \u0623\u062E\u0631\u0649",
      nameLabel: "\u0627\u0644\u0627\u0633\u0645 \u0627\u0644\u0643\u0627\u0645\u0644",
      optional: "(\u0627\u062E\u062A\u064A\u0627\u0631\u064A)",
      whatsappInputLabel: "\u0631\u0642\u0645 \u0648\u0627\u062A\u0633\u0627\u0628",
      messageLabel: "\u0631\u0633\u0627\u0644\u062A\u0643",
      sending: "\u062C\u0627\u0631\u064A \u0627\u0644\u0625\u0631\u0633\u0627\u0644...",
      sendBtn: "\u0625\u0631\u0633\u0627\u0644 \u0627\u0644\u0631\u0633\u0627\u0644\u0629",
      locationHeading: "\u0645\u0648\u0642\u0639\u0646\u0627",
      agencyPrefix: "\u0648\u0643\u0627\u0644\u0629",
      viewOnMaps: "\u0639\u0631\u0636 \u0627\u0644\u0645\u0648\u0642\u0639 \u0639\u0644\u0649 \u062E\u0631\u0627\u0626\u0637 \u062C\u0648\u062C\u0644"
    },
    footer: {
      description: "\u0643\u0631\u0627\u0621 \u0633\u064A\u0627\u0631\u0627\u062A \u0641\u0627\u062E\u0631\u0629 \u0641\u064A \u0627\u0644\u0645\u063A\u0631\u0628. \u062A\u0648\u0635\u064A\u0644 \u0625\u0644\u0649 \u0627\u0644\u0645\u0637\u0627\u0631 \u0648\u0627\u0644\u0641\u0646\u062F\u0642 \u0648\u0627\u0644\u0631\u064A\u0627\u0636 24/7 \u0628\u0623\u0633\u0639\u0627\u0631 \u0634\u0641\u0627\u0641\u0629.",
      quickLinks: "\u0631\u0648\u0627\u0628\u0637 \u0633\u0631\u064A\u0639\u0629",
      servicesHeading: "\u062E\u062F\u0645\u0627\u062A\u0646\u0627",
      services: [
        "\u0627\u0644\u062A\u0648\u0635\u064A\u0644 \u0644\u0644\u0645\u0637\u0627\u0631 24/7",
        "\u0627\u0644\u062A\u0648\u0635\u064A\u0644 \u0644\u0644\u0641\u0646\u0627\u062F\u0642 \u0648\u0627\u0644\u0631\u064A\u0627\u0636",
        "\u0643\u0631\u0627\u0621 \u0642\u0635\u064A\u0631 \u0648\u0637\u0648\u064A\u0644 \u0627\u0644\u0645\u062F\u0649",
        "\u062A\u0623\u0645\u064A\u0646 \u0642\u064A\u0627\u0633\u064A (CDW) \u0648\u0645\u0645\u064A\u0632"
      ],
      contactHeading: "\u0627\u0644\u062A\u0648\u0627\u0635\u0644",
      rights: "\u062C\u0645\u064A\u0639 \u0627\u0644\u062D\u0642\u0648\u0642 \u0645\u062D\u0641\u0648\u0638\u0629."
    },
    detail: {
      backToFleet: "\u0627\u0644\u0639\u0648\u062F\u0629 \u0625\u0644\u0649 \u0627\u0644\u0623\u0633\u0637\u0648\u0644",
      specsTitle: "\u0627\u0644\u0645\u0648\u0627\u0635\u0641\u0627\u062A",
      aboutTitle: "\u062D\u0648\u0644 \u0647\u0630\u0647 \u0627\u0644\u0633\u064A\u0627\u0631\u0629",
      insuranceTitle: "\u0627\u0644\u062A\u0623\u0645\u064A\u0646",
      insuranceFallback: "\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0623\u0633\u0627\u0633\u064A (TPL) \u0645\u0634\u0645\u0648\u0644 \u0641\u064A \u0627\u0644\u0633\u0639\u0631. \u062A\u062A\u0648\u0641\u0631 \u062E\u064A\u0627\u0631\u0627\u062A \u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0642\u064A\u0627\u0633\u064A (CDW) \u0648\u0627\u0644\u062A\u0623\u0645\u064A\u0646 \u0627\u0644\u0645\u0645\u064A\u0632 (\u062D\u0645\u0627\u064A\u0629 \u0634\u0627\u0645\u0644\u0629) \u0623\u062B\u0646\u0627\u0621 \u0627\u0644\u062D\u062C\u0632.",
      pricePerDay: "\u0627\u0644\u0633\u0639\u0631 \u0644\u0644\u064A\u0648\u0645",
      perDay: "/ \u064A\u0648\u0645",
      pickupDate: "\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      returnDate: "\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      bookThisCar: "\u0627\u062D\u062C\u0632 \u0647\u0630\u0647 \u0627\u0644\u0633\u064A\u0627\u0631\u0629",
      yes: "\u0646\u0639\u0645",
      no: "\u0644\u0627",
      transmissionLabel: "\u0646\u0627\u0642\u0644 \u0627\u0644\u062D\u0631\u0643\u0629",
      specLabels: {
        transmission: "\u0646\u0627\u0642\u0644 \u0627\u0644\u062D\u0631\u0643\u0629",
        fuel: "\u0627\u0644\u0648\u0642\u0648\u062F",
        seats: "\u0627\u0644\u0645\u0642\u0627\u0639\u062F",
        doors: "\u0627\u0644\u0623\u0628\u0648\u0627\u0628",
        ac: "\u0627\u0644\u062A\u0643\u064A\u064A\u0641",
        year: "\u0627\u0644\u0633\u0646\u0629"
      }
    },
    booking: {
      noVehicles: "\u0644\u0627 \u062A\u0648\u062C\u062F \u0633\u064A\u0627\u0631\u0627\u062A \u0645\u062A\u0648\u0641\u0631\u0629 \u062D\u0627\u0644\u064A\u0627\u064B.",
      title: "\u0627\u062D\u062C\u0632 \u0633\u064A\u0627\u0631\u062A\u0643",
      subtitle: "\u0623\u062F\u062E\u0644 \u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0648\u0645\u0639\u0644\u0648\u0645\u0627\u062A\u0643 \u0623\u062F\u0646\u0627\u0647 \u0644\u0625\u0631\u0633\u0627\u0644 \u0637\u0644\u0628 \u0627\u0644\u062D\u062C\u0632",
      pricePerDay: "\u0627\u0644\u0633\u0639\u0631 \u0644\u0644\u064A\u0648\u0645",
      perDay: "/ \u064A\u0648\u0645",
      pickupDate: "\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      pickupTime: "\u0633\u0627\u0639\u0629 \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      returnDate: "\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      returnTime: "\u0633\u0627\u0639\u0629 \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      choosePickupTime: "\u0627\u062E\u062A\u0631 \u0648\u0642\u062A \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      chooseReturnTime: "\u0627\u062E\u062A\u0631 \u0648\u0642\u062A \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      otherTime: "\u0648\u0642\u062A \u0622\u062E\u0631",
      pickupPlace: "\u0645\u0643\u0627\u0646 \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      returnPlace: "\u0645\u0643\u0627\u0646 \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      journeyHeading: "\u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645 \u0648\u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      pickupCardTitle: "\u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      returnCardTitle: "\u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      rentalDaySingular: "\u064A\u0648\u0645 \u0643\u0631\u0627\u0621",
      rentalDayPlural: "\u0623\u064A\u0627\u0645 \u0643\u0631\u0627\u0621",
      freeDeliveryLabel: "\u062A\u0648\u0635\u064A\u0644 \u0645\u062C\u0627\u0646\u064A",
      pickupPlaceholder: "\u0627\u062E\u062A\u0631 \u0645\u0643\u0627\u0646 \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      returnPlaceholder: "\u0627\u062E\u062A\u0631 \u0645\u0643\u0627\u0646 \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      errPickupLocation: "\u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u0645\u0643\u0627\u0646 \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645.",
      errReturnLocation: "\u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u0645\u0643\u0627\u0646 \u0627\u0644\u0625\u0631\u062C\u0627\u0639.",
      agency: "\u0648\u0643\u0627\u0644\u0629 BN.LOC",
      airport: "\u0627\u0644\u0645\u0637\u0627\u0631",
      hotelRiad: "\u0627\u0644\u0641\u0646\u062F\u0642 / \u0627\u0644\u0631\u064A\u0627\u0636",
      airportLabel: "\u0627\u0644\u0645\u0637\u0627\u0631",
      returnAirportLabel: "\u0645\u0637\u0627\u0631 \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      hotelLabel: "\u0641\u0646\u062F\u0642 / \u0631\u064A\u0627\u0636 \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      returnHotelLabel: "\u0641\u0646\u062F\u0642 / \u0631\u064A\u0627\u0636 \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      hotelPlaceholder: "\u0645\u062B\u0627\u0644: \u0641\u0646\u062F\u0642 \u0627\u0644\u0645\u0627\u0645\u0648\u0646\u064A\u0629\u060C \u0645\u0631\u0627\u0643\u0634",
      selectedVehicle: "\u0627\u0644\u0633\u064A\u0627\u0631\u0629 \u0627\u0644\u0645\u062E\u062A\u0627\u0631\u0629",
      changeVehicle: "\u062A\u063A\u064A\u064A\u0631 \u0627\u0644\u0633\u064A\u0627\u0631\u0629",
      transmissionLabel: "\u0646\u0627\u0642\u0644 \u0627\u0644\u062D\u0631\u0643\u0629",
      selectTransmission: "\u0627\u062E\u062A\u0631 \u0646\u0627\u0642\u0644 \u0627\u0644\u062D\u0631\u0643\u0629",
      transmissionConflict: "\u0646\u0627\u0642\u0644 \u0627\u0644\u062D\u0631\u0643\u0629 \u0647\u0630\u0627 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D \u0641\u064A \u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0627\u0644\u0645\u062E\u062A\u0627\u0631\u0629. \u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u062E\u064A\u0627\u0631 \u0622\u062E\u0631 \u0623\u0648 \u062A\u0639\u062F\u064A\u0644 \u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E.",
      noTransmissionAvailable: "\u0644\u0627 \u064A\u062A\u0648\u0641\u0631 \u0623\u064A \u0646\u0627\u0642\u0644 \u062D\u0631\u0643\u0629 \u0644\u0647\u0630\u0647 \u0627\u0644\u0633\u064A\u0627\u0631\u0629 \u0641\u064A \u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0627\u0644\u0645\u062E\u062A\u0627\u0631\u0629.",
      perDayShort: "/ \u064A\u0648\u0645",
      maintenanceConflict: "\u0647\u0630\u0647 \u0627\u0644\u0633\u064A\u0627\u0631\u0629 \u0641\u064A \u0627\u0644\u0635\u064A\u0627\u0646\u0629 \u062E\u0644\u0627\u0644 \u0627\u0644\u0641\u062A\u0631\u0629 \u0627\u0644\u0645\u062E\u062A\u0627\u0631\u0629. \u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u0633\u064A\u0627\u0631\u0629 \u0623\u062E\u0631\u0649 \u0623\u0648 \u062A\u0648\u0627\u0631\u064A\u062E \u0645\u062E\u062A\u0644\u0641\u0629.",
      reservationConflict: "\u0647\u0630\u0647 \u0627\u0644\u0633\u064A\u0627\u0631\u0629 \u0645\u062D\u062C\u0648\u0632\u0629 \u0628\u0627\u0644\u0641\u0639\u0644 \u062E\u0644\u0627\u0644 \u0647\u0630\u0647 \u0627\u0644\u0641\u062A\u0631\u0629. \u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u062A\u0648\u0627\u0631\u064A\u062E \u0623\u062E\u0631\u0649 \u0623\u0648 \u062A\u063A\u064A\u064A\u0631 \u0627\u0644\u0633\u064A\u0627\u0631\u0629.",
      clientInfo: "\u0645\u0639\u0644\u0648\u0645\u0627\u062A \u0627\u0644\u0632\u0628\u0648\u0646",
      clientInfoSubtitle: "\u064A\u0631\u062C\u0649 \u0625\u062F\u062E\u0627\u0644 \u0628\u064A\u0627\u0646\u0627\u062A\u0643 \u0644\u0646\u062A\u0645\u0643\u0646 \u0645\u0646 \u062A\u0623\u0643\u064A\u062F \u062D\u062C\u0632\u0643.",
      fullName: "\u0627\u0644\u0627\u0633\u0645 \u0627\u0644\u0643\u0627\u0645\u0644",
      fullNamePlaceholder: "\u0645\u062B\u0627\u0644: \u0643\u0631\u064A\u0645 \u0628\u0646\u0639\u0644\u064A",
      phone: "\u0631\u0642\u0645 \u0627\u0644\u0647\u0627\u062A\u0641",
      email: "\u0627\u0644\u0628\u0631\u064A\u062F \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A",
      optional: "\u0627\u062E\u062A\u064A\u0627\u0631\u064A",
      flightNumber: "\u0631\u0642\u0645 \u0627\u0644\u0631\u062D\u0644\u0629 \u0627\u0644\u062C\u0648\u064A\u0629",
      message: "\u0645\u0644\u0627\u062D\u0638\u0627\u062A \u0625\u0636\u0627\u0641\u064A\u0629",
      messagePlaceholder: "\u062A\u0623\u062E\u0631 \u0627\u0644\u0631\u062D\u0644\u0629\u060C \u0637\u0644\u0628 \u062E\u0627\u0635...",
      requiredNote: "\u0627\u0644\u062D\u0642\u0648\u0644 \u0627\u0644\u0645\u062D\u062F\u062F\u0629 \u0628\u0639\u0644\u0627\u0645\u0629 * \u0625\u062C\u0628\u0627\u0631\u064A\u0629 \u0644\u062A\u0623\u0643\u064A\u062F \u062D\u062C\u0632\u0643.",
      insuranceHeading: "\u062A\u063A\u0637\u064A\u0629 \u0627\u0644\u062A\u0623\u0645\u064A\u0646",
      insuranceSubtitle: "\u0633\u0627\u0641\u0631 \u0628\u0643\u0644 \u062B\u0642\u0629. \u0627\u062E\u062A\u0631 \u0645\u0633\u062A\u0648\u0649 \u0627\u0644\u062D\u0645\u0627\u064A\u0629 \u0627\u0644\u0645\u0635\u0645\u0645 \u062E\u0635\u064A\u0635\u0627\u064B \u0644\u0631\u062D\u0644\u062A\u0643.",
      insuranceNote: "\u0645\u0644\u0627\u062D\u0638\u0629: \u062A\u062E\u0636\u0639 \u0645\u0632\u0627\u064A\u0627 \u0627\u0644\u062A\u063A\u0637\u064A\u0629 \u0648\u0627\u0644\u0623\u0636\u0631\u0627\u0631 \u0627\u0644\u0645\u0634\u0645\u0648\u0644\u0629 \u0648\u0627\u0644\u0627\u0633\u062A\u062B\u0646\u0627\u0621\u0627\u062A \u0627\u0644\u0645\u0637\u0628\u0642\u0629 \u0644\u0634\u0631\u0648\u0637 \u0639\u0642\u062F \u0627\u0644\u0643\u0631\u0627\u0621 \u0627\u0644\u0645\u0648\u0642\u0639 \u0648\u0628\u0648\u0644\u064A\u0635\u0629 \u0627\u0644\u062A\u0623\u0645\u064A\u0646.",
      popular: "\u0627\u0644\u0623\u0643\u062B\u0631 \u0627\u062E\u062A\u064A\u0627\u0631\u0627\u064B",
      free: "\u0645\u062C\u0627\u0646\u064A",
      rentalDuration: "\u0645\u062F\u0629 \u0627\u0644\u0643\u0631\u0627\u0621",
      daySingular: "\u064A\u0648\u0645",
      dayPlural: "\u0623\u064A\u0627\u0645",
      dailyRate: "\u0627\u0644\u0633\u0639\u0631 \u0627\u0644\u064A\u0648\u0645\u064A",
      insurancePrefix: "\u0627\u0644\u062A\u0623\u0645\u064A\u0646",
      deliveryFeePrefix: "\u0631\u0633\u0648\u0645 \u0627\u0644\u0645\u0648\u0642\u0639",
      pickupFeeLabel: "\u0631\u0633\u0648\u0645 \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      returnFeeLabel: "\u0631\u0633\u0648\u0645 \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      sameLocationNote: "",
      totalLocationChargesLabel: "\u0625\u062C\u0645\u0627\u0644\u064A \u0631\u0633\u0648\u0645 \u0627\u0644\u062A\u0648\u0635\u064A\u0644",
      marrakechGroupLabel: "\u0645\u0631\u0627\u0643\u0634 \u2013 \u062A\u0648\u0635\u064A\u0644 \u0645\u062C\u0627\u0646\u064A",
      otherCitiesGroupLabel: "\u0627\u0644\u062F\u0627\u0631 \u0627\u0644\u0628\u064A\u0636\u0627\u0621 \u0648\u0623\u0643\u0627\u062F\u064A\u0631 (\u0627\u0644\u0645\u0637\u0627\u0631\u0627\u062A)",
      total: "\u0627\u0644\u0645\u062C\u0645\u0648\u0639",
      submitting: "\u062C\u0627\u0631\u064A \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062D\u062C\u0632...",
      bookThisCar: "\u0627\u062D\u062C\u0632 \u0647\u0630\u0647 \u0627\u0644\u0633\u064A\u0627\u0631\u0629",
      confirmedTitle: "\u062A\u0645 \u0627\u0633\u062A\u0644\u0627\u0645 \u0637\u0644\u0628 \u0627\u0644\u062D\u062C\u0632 \u0628\u0646\u062C\u0627\u062D!",
      confirmedSubtitle: "\u062A\u0645 \u062A\u0633\u062C\u064A\u0644 \u0637\u0644\u0628\u0643 \u0648\u0647\u0648 \u0641\u064A \u0627\u0646\u062A\u0638\u0627\u0631 \u0627\u0644\u062A\u0623\u0643\u064A\u062F. \u0633\u064A\u062A\u0648\u0627\u0635\u0644 \u0645\u0639\u0643 \u0641\u0631\u064A\u0642\u0646\u0627 \u0642\u0631\u064A\u0628\u0627\u064B \u0639\u0628\u0631 \u0648\u0627\u062A\u0633\u0627\u0628 \u0623\u0648 \u0627\u0644\u0647\u0627\u062A\u0641.",
      vehicleLabel: "\u0627\u0644\u0633\u064A\u0627\u0631\u0629",
      datesLabel: "\u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E",
      pickupLabel: "\u0645\u0643\u0627\u0646 \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      returnLabel: "\u0645\u0643\u0627\u0646 \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      insuranceLabel: "\u0627\u0644\u062A\u0623\u0645\u064A\u0646",
      deliveryFeeLabel: "\u0631\u0633\u0648\u0645 \u0627\u0644\u062A\u0648\u0635\u064A\u0644",
      durationDiscount: "\u062E\u0635\u0645 \u0627\u0644\u0645\u062F\u0629",
      confirmWhatsapp: "\u062A\u0623\u0643\u064A\u062F \u0639\u0628\u0631 \u0648\u0627\u062A\u0633\u0627\u0628",
      receiptPdfPrint: "\u0648\u0635\u0644 PDF / \u0637\u0628\u0627\u0639\u0629",
      backToFleet: "\u0627\u0644\u0639\u0648\u062F\u0629 \u0625\u0644\u0649 \u0623\u0633\u0637\u0648\u0644 BN.LOC",
      receiptModalTitle: "\u0648\u0635\u0644 \u0627\u0644\u062D\u062C\u0632",
      downloadPdf: "\u062A\u062D\u0645\u064A\u0644 PDF",
      copyReceipt: "\u0646\u0633\u062E \u0627\u0644\u0648\u0635\u0644",
      copied: "\u062A\u0645 \u0627\u0644\u0646\u0633\u062E!",
      printDirectly: "\u0637\u0628\u0627\u0639\u0629 \u0645\u0628\u0627\u0634\u0631\u0629",
      close: "\u0625\u063A\u0644\u0627\u0642",
      errDates: "\u064A\u062C\u0628 \u0623\u0646 \u064A\u0643\u0648\u0646 \u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0625\u0631\u062C\u0627\u0639 \u0628\u0639\u062F \u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645.",
      errPickupDate: "\u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645.",
      errReturnDate: "\u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0625\u0631\u062C\u0627\u0639.",
      selectDatesPrompt: "\u0627\u062E\u062A\u0631 \u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E",
      errDateTime: "\u064A\u062C\u0628 \u0623\u0646 \u064A\u0643\u0648\u0646 \u062A\u0627\u0631\u064A\u062E \u0648\u0648\u0642\u062A \u0627\u0644\u0625\u0631\u062C\u0627\u0639 \u0628\u0639\u062F \u062A\u0627\u0631\u064A\u062E \u0648\u0648\u0642\u062A \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645.",
      hoursLabel: "\u0627\u0644\u0633\u0627\u0639\u0627\u062A",
      minutesLabel: "\u0627\u0644\u062F\u0642\u0627\u0626\u0642",
      confirmTimeLabel: "\u062A\u0623\u0643\u064A\u062F",
      errNamePhone: "\u064A\u0631\u062C\u0649 \u0625\u062F\u062E\u0627\u0644 \u0627\u0644\u0627\u0633\u0645 \u0627\u0644\u0643\u0627\u0645\u0644 \u0648\u0631\u0642\u0645 \u0627\u0644\u0647\u0627\u062A\u0641.",
      errFullName: "\u064A\u0631\u062C\u0649 \u0625\u062F\u062E\u0627\u0644 \u0627\u0644\u0627\u0633\u0645 \u0627\u0644\u0643\u0627\u0645\u0644.",
      errPhone: "\u064A\u0631\u062C\u0649 \u0625\u062F\u062E\u0627\u0644 \u0631\u0642\u0645 \u0627\u0644\u0647\u0627\u062A\u0641.",
      errHotel: "\u064A\u0631\u062C\u0649 \u0625\u062F\u062E\u0627\u0644 \u0627\u0633\u0645 \u0623\u0648 \u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0641\u0646\u062F\u0642 \u0623\u0648 \u0627\u0644\u0631\u064A\u0627\u0636.",
      errReturnHotel: "\u064A\u0631\u062C\u0649 \u0625\u062F\u062E\u0627\u0644 \u0627\u0633\u0645 \u0623\u0648 \u0639\u0646\u0648\u0627\u0646 \u0641\u0646\u062F\u0642 \u0623\u0648 \u0631\u064A\u0627\u0636 \u0627\u0644\u0625\u0631\u062C\u0627\u0639.",
      errGeneric: "\u062D\u062F\u062B \u062E\u0637\u0623 \u0623\u062B\u0646\u0627\u0621 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062D\u062C\u0632."
    },
    calendar: {
      title: "\u062A\u0642\u0648\u064A\u0645 \u0627\u0644\u062A\u0648\u0641\u0631",
      subtitle: "\u0627\u0644\u062A\u0648\u0641\u0631 \u0627\u0644\u0645\u0628\u0627\u0634\u0631 \u0644\u0644\u0633\u064A\u0627\u0631\u0629",
      selectDate: "\u0627\u062E\u062A\u0631 \u0627\u0644\u062A\u0627\u0631\u064A\u062E",
      selectPickupPrompt: "\u0627\u062E\u062A\u0631 \u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645",
      selectReturnPrompt: "\u0627\u062E\u062A\u0631 \u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0625\u0631\u062C\u0627\u0639",
      selectedRangeLabel: "\u0627\u0644\u0641\u062A\u0631\u0629 \u0627\u0644\u0645\u062E\u062A\u0627\u0631\u0629",
      availableLegend: "\u0645\u062A\u0648\u0641\u0631",
      unavailableLegend: "\u063A\u064A\u0631 \u0645\u062A\u0648\u0641\u0631",
      selectedLegend: "\u0645\u062E\u062A\u0627\u0631",
      pastLegend: "\u062A\u0627\u0631\u064A\u062E \u0633\u0627\u0628\u0642",
      prevMonth: "\u0627\u0644\u0634\u0647\u0631 \u0627\u0644\u0633\u0627\u0628\u0642",
      nextMonth: "\u0627\u0644\u0634\u0647\u0631 \u0627\u0644\u062A\u0627\u0644\u064A",
      clearDates: "\u0625\u0639\u0627\u062F\u0629 \u0636\u0628\u0637",
      loading: "\u062C\u0627\u0631\u064A \u062A\u062D\u062F\u064A\u062B \u0627\u0644\u062A\u0648\u0641\u0631...",
      conflictSpanError: "\u0627\u0644\u0641\u062A\u0631\u0629 \u0627\u0644\u0645\u062E\u062A\u0627\u0631\u0629 \u062A\u062A\u062F\u0627\u062E\u0644 \u0645\u0639 \u062A\u0648\u0627\u0631\u064A\u062E \u0645\u062D\u062C\u0648\u0632\u0629 \u0623\u0648 \u0645\u062D\u0638\u0648\u0631\u0629. \u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u0641\u062A\u0631\u0629 \u0645\u062A\u0627\u062D\u0629.",
      minDaysError: (min) => `\u0627\u0644\u062D\u062F \u0627\u0644\u0623\u062F\u0646\u0649 \u0644\u0645\u062F\u0629 \u0627\u0644\u0643\u0631\u0627\u0621 \u0647\u0648 ${min} \u064A\u0648\u0645.`,
      unavailableDayError: "\u0647\u0630\u0627 \u0627\u0644\u062A\u0627\u0631\u064A\u062E \u063A\u064A\u0631 \u0645\u062A\u0627\u062D \u0644\u0647\u0630\u0647 \u0627\u0644\u0633\u064A\u0627\u0631\u0629.",
      estimatedRental: "\u062A\u0643\u0644\u0641\u0629 \u0627\u0644\u0643\u0631\u0627\u0621 \u0627\u0644\u062A\u0642\u062F\u064A\u0631\u064A\u0629",
      discountBadge: (pct) => `\u062E\u0635\u0645 -${pct}%`,
      discountSavings: (pct, amount) => `\u062A\u0645 \u062A\u0637\u0628\u064A\u0642 \u062E\u0635\u0645 -${pct}% (-${amount})`,
      weekdays: ["\u0625\u062B\u0646\u064A\u0646", "\u062B\u0644\u0627\u062B\u0627\u0621", "\u0623\u0631\u0628\u0639\u0627\u0621", "\u062E\u0645\u064A\u0633", "\u062C\u0645\u0639\u0629", "\u0633\u0628\u062A", "\u0623\u062D\u062F"]
    },
    receipt: {
      subtitle: "\u0643\u0631\u0627\u0621 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A",
      reservation: "\u0631\u0642\u0645 \u0627\u0644\u062D\u062C\u0632:",
      client: "\u0627\u0644\u0632\u0628\u0648\u0646:",
      vehicle: "\u0627\u0644\u0633\u064A\u0627\u0631\u0629:",
      transmission: "\u0646\u0627\u0642\u0644 \u0627\u0644\u062D\u0631\u0643\u0629:",
      departure: "\u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645:",
      returnLabel: "\u0627\u0644\u0625\u0631\u062C\u0627\u0639:",
      duration: "\u0627\u0644\u0645\u062F\u0629:",
      location: "\u0627\u0644\u0645\u0643\u0627\u0646:",
      rental: "\u0627\u0644\u0643\u0631\u0627\u0621",
      discount: "\u0627\u0644\u062E\u0635\u0645",
      insurance: "\u0627\u0644\u062A\u0623\u0645\u064A\u0646",
      options: "\u062E\u064A\u0627\u0631\u0627\u062A \u0625\u0636\u0627\u0641\u064A\u0629",
      delivery: "\u0627\u0644\u062A\u0648\u0635\u064A\u0644",
      total: "\u0627\u0644\u0645\u062C\u0645\u0648\u0639",
      whatsapp: "\u0648\u0627\u062A\u0633\u0627\u0628:",
      thanks: "\u0634\u0643\u0631\u0627\u064B \u0644\u062B\u0642\u062A\u0643\u0645 \u0628\u0646\u0627"
    }
  }
};

// src/seo/seoConfig.ts
var CANONICAL_ORIGIN = "https://www.bnloc.com";
var DEFAULT_HERO_IMAGE = "/assets/aistudio/b__Photorealistic_nigh_0afbd72b.webp";
var DEFAULT_LOGO_IMAGE = "/assets/bnloc-logo-wide-2x.png";
var SUPPORTED_LANGUAGES = ["fr", "en", "ar"];
var STATIC_INDEXABLE_ROUTES = [
  { kind: "home", basePath: "/", priority: "1.0", changefreq: "daily" },
  {
    kind: "car-rental-marrakech",
    basePath: "/car-rental-marrakech",
    priority: "0.9",
    changefreq: "weekly"
  },
  {
    kind: "automatic-car-rental-marrakech",
    basePath: "/automatic-car-rental-marrakech",
    priority: "0.9",
    changefreq: "weekly"
  },
  { kind: "fleet", basePath: "/fleet", priority: "0.9", changefreq: "daily" },
  { kind: "how", basePath: "/how-it-works", priority: "0.7", changefreq: "monthly" },
  { kind: "contact", basePath: "/contact", priority: "0.8", changefreq: "monthly" }
];
function stripTrailingSlash(p) {
  if (!p || p === "/") return "/";
  return p.replace(/\/+$/, "") || "/";
}
function buildLocalizedPath(basePath, lang) {
  const clean = stripTrailingSlash(basePath);
  if (lang === "fr") return clean;
  return clean === "/" ? `/${lang}` : `/${lang}${clean}`;
}
function parseRoutePath(rawPathname, fallbackLang = "fr") {
  const normalized = stripTrailingSlash(rawPathname.split("?")[0].split("#")[0] || "/");
  const segments = normalized.split("/").filter(Boolean);
  let lang = fallbackLang;
  let explicitLangInUrl = false;
  let restSegments = segments;
  if (segments[0] === "fr" || segments[0] === "en" || segments[0] === "ar") {
    lang = segments[0];
    explicitLangInUrl = true;
    restSegments = segments.slice(1);
  }
  const restPath = "/" + restSegments.join("/");
  if (restPath === "/admin" || restPath.startsWith("/admin/")) {
    return {
      lang: "fr",
      explicitLangInUrl: false,
      kind: "admin",
      canonicalPath: "/admin",
      basePath: "/admin",
      indexable: false
    };
  }
  if (restPath === "/login" || restPath.startsWith("/login/")) {
    return {
      lang: "fr",
      explicitLangInUrl: false,
      kind: "login",
      canonicalPath: "/login",
      basePath: "/login",
      indexable: false
    };
  }
  if (restPath === "/book" || restPath.startsWith("/book/")) {
    const slug = restSegments[1];
    const basePath = slug ? `/book/${encodeURIComponent(decodeURIComponent(slug))}` : "/book";
    return {
      lang,
      explicitLangInUrl,
      kind: "book",
      slug,
      canonicalPath: buildLocalizedPath(basePath, lang),
      basePath,
      indexable: false
    };
  }
  if (restPath === "/cars" && !restSegments[1]) {
    return {
      lang,
      explicitLangInUrl,
      kind: "fleet",
      canonicalPath: buildLocalizedPath("/fleet", lang),
      basePath: "/fleet",
      indexable: true
    };
  }
  if (restSegments[0] === "cars" && restSegments[1]) {
    const slug = decodeURIComponent(restSegments[1]);
    const basePath = `/cars/${encodeURIComponent(slug)}`;
    return {
      lang,
      explicitLangInUrl,
      kind: "vehicle",
      slug,
      canonicalPath: buildLocalizedPath(basePath, lang),
      basePath,
      indexable: true
    };
  }
  if (restPath === "/fleet" || restPath === "/flotte") {
    return {
      lang,
      explicitLangInUrl,
      kind: "fleet",
      canonicalPath: buildLocalizedPath("/fleet", lang),
      basePath: "/fleet",
      indexable: true
    };
  }
  if (restPath === "/car-rental-marrakech" || restPath === "/location-voiture-marrakech" || restPath === "/rent-a-car-marrakech") {
    return {
      lang,
      explicitLangInUrl,
      kind: "car-rental-marrakech",
      canonicalPath: buildLocalizedPath("/car-rental-marrakech", lang),
      basePath: "/car-rental-marrakech",
      indexable: true
    };
  }
  if (restPath === "/automatic-car-rental-marrakech" || restPath === "/location-voiture-automatique-marrakech" || restPath === "/automatic-car-rental") {
    return {
      lang,
      explicitLangInUrl,
      kind: "automatic-car-rental-marrakech",
      canonicalPath: buildLocalizedPath("/automatic-car-rental-marrakech", lang),
      basePath: "/automatic-car-rental-marrakech",
      indexable: true
    };
  }
  if (restPath === "/how-it-works" || restPath === "/comment-ca-marche") {
    return {
      lang,
      explicitLangInUrl,
      kind: "how",
      canonicalPath: buildLocalizedPath("/how-it-works", lang),
      basePath: "/how-it-works",
      indexable: true
    };
  }
  if (restPath === "/contact") {
    return {
      lang,
      explicitLangInUrl,
      kind: "contact",
      canonicalPath: buildLocalizedPath("/contact", lang),
      basePath: "/contact",
      indexable: true
    };
  }
  return {
    lang,
    explicitLangInUrl,
    kind: "home",
    canonicalPath: buildLocalizedPath("/", lang),
    basePath: "/",
    indexable: true
  };
}
function getCanonicalRedirectTarget(rawPathname) {
  const cleanPath = rawPathname.split("?")[0].split("#")[0] || "/";
  const parsed = parseRoutePath(cleanPath, "fr");
  if (parsed.kind === "admin" || parsed.kind === "login") {
    return null;
  }
  if (parsed.kind === "vehicle" && parsed.slug && parsed.slug.toLowerCase() === "hyundai-tucson-2023") {
    return buildLocalizedPath("/cars/hyundai-tucson", parsed.lang);
  }
  if (cleanPath === "/fr" || cleanPath.startsWith("/fr/")) {
    return parsed.canonicalPath;
  }
  const knownAliases = /* @__PURE__ */ new Set([
    "/flotte",
    "/cars",
    "/location-voiture-marrakech",
    "/rent-a-car-marrakech",
    "/location-voiture-automatique-marrakech",
    "/automatic-car-rental",
    "/comment-ca-marche"
  ]);
  const stripped = stripTrailingSlash(cleanPath);
  const segs = stripped.split("/").filter(Boolean);
  const withoutLang = segs[0] === "en" || segs[0] === "ar" || segs[0] === "fr" ? "/" + segs.slice(1).join("/") : stripped;
  if (knownAliases.has(withoutLang.toLowerCase())) {
    return parsed.canonicalPath;
  }
  if (cleanPath.length > 1 && cleanPath.endsWith("/")) {
    return stripped;
  }
  return null;
}
function resolveAbsoluteUrl(origin, maybeRelative) {
  const cleanOrigin = origin.replace(/\/+$/, "");
  if (!maybeRelative) return `${cleanOrigin}${DEFAULT_HERO_IMAGE}`;
  if (/^https?:\/\//i.test(maybeRelative)) return maybeRelative;
  const pathPart = maybeRelative.startsWith("/") ? maybeRelative : `/${maybeRelative}`;
  return `${cleanOrigin}${pathPart}`;
}
function formatVehicleDisplayName(vehicle) {
  const yearStr = String(vehicle.year);
  return vehicle.name.includes(yearStr) ? vehicle.name : `${vehicle.name} (${yearStr})`;
}
function buildVehicleImageAlt(vehicle, lang, photoIndex) {
  const suffix = typeof photoIndex === "number" && photoIndex > 0 ? ` \u2013 ${photoIndex + 1}` : "";
  const nameWithYear = vehicle.name.includes(String(vehicle.year)) ? vehicle.name : `${vehicle.name} ${vehicle.year}`;
  const catLabel = translateCategory(vehicle.category, lang);
  const transLabel = translateTransmission(vehicle.transmission, lang);
  if (lang === "en") {
    return `${nameWithYear} (${catLabel}, ${transLabel}) car rental in Marrakech \u2013 BN.LOC${suffix}`;
  }
  if (lang === "ar") {
    return `${nameWithYear} (${catLabel}\u060C ${transLabel}) \u0644\u0643\u0631\u0627\u0621 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0641\u064A \u0645\u0631\u0627\u0643\u0634 \u2013 BN.LOC${suffix}`;
  }
  return `${nameWithYear} (${catLabel}, ${transLabel}) en location \xE0 Marrakech \u2013 BN.LOC${suffix}`;
}
function getVehicleLowestDailyPrice(vehicle) {
  const enabledPrices = (vehicle.transmissions || []).filter((t) => t.enabled && t.daily_price > 0).map((t) => t.daily_price);
  if (enabledPrices.length > 0) {
    return Math.min(...enabledPrices);
  }
  return vehicle.daily_price;
}
function getPriceRangeText(vehicles) {
  const prices = vehicles.flatMap((v) => {
    const tp = (v.transmissions || []).filter((t) => t.enabled).map((t) => t.daily_price);
    return tp.length > 0 ? tp : [v.daily_price];
  }).filter((p) => Number.isFinite(p) && p > 0);
  if (prices.length === 0) return void 0;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max ? `${min} MAD` : `${min} - ${max} MAD`;
}
function getOgLocale(lang) {
  if (lang === "en") return "en_US";
  if (lang === "ar") return "ar_MA";
  return "fr_MA";
}
function getOgAlternateLocales(lang) {
  return SUPPORTED_LANGUAGES.filter((l) => l !== lang).map(getOgLocale);
}
function getHomeBreadcrumbLabel(lang) {
  return lang === "en" ? "Home" : lang === "ar" ? "\u0627\u0644\u0631\u0626\u064A\u0633\u064A\u0629" : "Accueil";
}
function getFleetBreadcrumbLabel(lang) {
  return lang === "en" ? "Our Fleet" : lang === "ar" ? "\u0627\u0644\u0623\u0633\u0637\u0648\u0644" : "Notre Flotte";
}
function buildOrganizationSchema(origin, settings, vehicles) {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const brandName = settings?.agency_name?.trim() || "BN.LOC";
  const phone = settings?.phone?.trim() || "+212 777882400";
  const email = settings?.email?.trim() || "contact@bnloc.com";
  const streetAddress = settings?.address?.trim() || "Gh1 N\xB020 Imm9, Jardins Abrar, 4eme Etage, Mhamid, Marrakech 40000";
  const city = settings?.city?.trim() || "Marrakech";
  const mapsUrl = settings?.google_maps_url?.trim() || "https://maps.app.goo.gl/j8e2zXNxcrYMU4MJ9";
  const sameAs = [settings?.facebook_url, settings?.instagram_url, mapsUrl].filter(
    (u) => Boolean(u && u.trim())
  );
  const priceRange = getPriceRangeText(vehicles);
  const is247 = /24/i.test(settings?.opening_hours || "24h/24 et 7j/7");
  return {
    "@context": "https://schema.org",
    "@type": ["LocalBusiness", "CarRental"],
    "@id": `${cleanOrigin}/#organization`,
    name: brandName,
    description: "Car rental agency in Marrakech, Morocco offering 24/7 Marrakech Menara Airport delivery, hotel and riad delivery, and manual or automatic vehicles.",
    url: cleanOrigin,
    logo: resolveAbsoluteUrl(cleanOrigin, settings?.logo_url || DEFAULT_LOGO_IMAGE),
    image: resolveAbsoluteUrl(cleanOrigin, DEFAULT_HERO_IMAGE),
    telephone: phone,
    email,
    currenciesAccepted: "MAD, EUR, USD, GBP",
    ...priceRange ? { priceRange } : {},
    address: {
      "@type": "PostalAddress",
      streetAddress,
      addressLocality: city,
      postalCode: "40000",
      addressCountry: "MA"
    },
    hasMap: mapsUrl,
    areaServed: [
      { "@type": "City", name: "Marrakech" },
      { "@type": "Airport", name: "Marrakech Menara Airport (RAK)" },
      { "@type": "Country", name: "Morocco" }
    ],
    ...is247 ? {
      openingHoursSpecification: [
        {
          "@type": "OpeningHoursSpecification",
          dayOfWeek: [
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday",
            "Saturday",
            "Sunday"
          ],
          opens: "00:00",
          closes: "23:59"
        }
      ]
    } : {},
    contactPoint: {
      "@type": "ContactPoint",
      telephone: phone,
      email,
      contactType: "reservations",
      availableLanguage: ["French", "English", "Arabic"]
    },
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: "BN.LOC Car Rental Services in Marrakech",
      itemListElement: [
        {
          "@type": "Offer",
          itemOffered: {
            "@type": "Service",
            name: "Marrakech Menara Airport Car Delivery"
          }
        },
        {
          "@type": "Offer",
          itemOffered: {
            "@type": "Service",
            name: "Marrakech Hotel & Riad Car Delivery"
          }
        },
        {
          "@type": "Offer",
          itemOffered: {
            "@type": "Service",
            name: "Manual and Automatic Car Rentals in Marrakech"
          }
        }
      ]
    },
    ...sameAs.length > 0 ? { sameAs } : {}
  };
}
function buildWebsiteSchema(origin, settings, lang) {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const brandName = settings?.agency_name?.trim() || "BN.LOC";
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${cleanOrigin}/#website`,
    url: cleanOrigin,
    name: brandName,
    inLanguage: ["fr", "en", "ar"],
    publisher: { "@id": `${cleanOrigin}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${cleanOrigin}${buildLocalizedPath("/fleet", lang)}?q={search_term_string}`
      },
      "query-input": "required name=search_term_string"
    }
  };
}
function buildBreadcrumbSchema(origin, items) {
  const cleanOrigin = origin.replace(/\/+$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: `${cleanOrigin}${item.path}`
    }))
  };
}
function buildFaqSchema(faqs) {
  if (!faqs || faqs.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a
      }
    }))
  };
}
function buildVehicleSchema(origin, vehicle, lang, pagePath) {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const enabledTrans = (vehicle.transmissions || []).filter((t) => t.enabled);
  const price = getVehicleLowestDailyPrice(vehicle);
  const maxPrice = enabledTrans.length > 0 ? Math.max(...enabledTrans.map((t) => t.daily_price)) : vehicle.daily_price;
  const isAvailable = vehicle.status !== "maintenance" && vehicle.is_available_for_dates !== false;
  const description = lang === "en" ? vehicle.description_en || vehicle.description_fr : lang === "ar" ? vehicle.description_ar || vehicle.description_fr : vehicle.description_fr;
  const images = (vehicle.images || []).filter(Boolean).map((img) => resolveAbsoluteUrl(cleanOrigin, img));
  const transLabel = enabledTrans.length > 1 ? enabledTrans.map((t) => translateTransmission(t.transmission, lang)).join(" / ") : translateTransmission(vehicle.transmission, lang);
  const offer = enabledTrans.length > 1 && price !== maxPrice ? {
    "@type": "AggregateOffer",
    priceCurrency: "MAD",
    lowPrice: price,
    highPrice: maxPrice,
    offerCount: enabledTrans.length,
    availability: isAvailable ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    url: `${cleanOrigin}${pagePath}`,
    offeredBy: { "@id": `${cleanOrigin}/#organization` }
  } : {
    "@type": "Offer",
    priceCurrency: "MAD",
    price,
    availability: isAvailable ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    url: `${cleanOrigin}${pagePath}`,
    seller: { "@id": `${cleanOrigin}/#organization` }
  };
  return {
    "@context": "https://schema.org",
    "@type": ["Car", "Product"],
    "@id": `${cleanOrigin}${pagePath}#vehicle`,
    name: formatVehicleDisplayName(vehicle),
    description: description || buildVehicleImageAlt(vehicle, lang),
    sku: vehicle.slug,
    brand: {
      "@type": "Brand",
      name: vehicle.brand
    },
    model: vehicle.model,
    vehicleModelDate: String(vehicle.year),
    bodyType: translateCategory(vehicle.category, lang),
    fuelType: translateFuel(resolveVehicleFuelType(vehicle), lang),
    vehicleTransmission: transLabel,
    seatingCapacity: vehicle.seats,
    numberOfDoors: vehicle.doors || 4,
    image: images.length > 0 ? images : [resolveAbsoluteUrl(cleanOrigin, "")],
    url: `${cleanOrigin}${pagePath}`,
    offers: offer
  };
}
function buildSeoMetadata(params) {
  const cleanOrigin = params.origin.replace(/\/+$/, "");
  const { route, settings } = params;
  const vehicles = params.vehicles || [];
  const brandName = settings?.agency_name?.trim() || "BN.LOC";
  const lang = route.lang;
  const defaultOgImage = resolveAbsoluteUrl(cleanOrigin, DEFAULT_HERO_IMAGE);
  if (!route.indexable || params.notFound) {
    const title2 = params.notFound ? lang === "en" ? `Vehicle Not Found | ${brandName}` : lang === "ar" ? `\u0627\u0644\u0633\u064A\u0627\u0631\u0629 \u063A\u064A\u0631 \u0645\u062A\u0648\u0641\u0631\u0629 | ${brandName}` : `V\xE9hicule introuvable | ${brandName}` : route.kind === "admin" || route.kind === "login" ? `${brandName} \u2013 Administration` : lang === "en" ? `Complete Your Booking \u2013 ${brandName}` : lang === "ar" ? `\u0625\u062A\u0645\u0627\u0645 \u0627\u0644\u062D\u062C\u0632 \u2013 ${brandName}` : `Finaliser votre r\xE9servation \u2013 ${brandName}`;
    return {
      title: title2,
      description: params.notFound ? `Ce v\xE9hicule n'est plus disponible dans notre flotte ${brandName}.` : `R\xE9servation et gestion priv\xE9e ${brandName}.`,
      robots: "noindex, nofollow",
      canonicalUrl: `${cleanOrigin}${route.canonicalPath}`,
      ogType: "website",
      ogLocale: getOgLocale(lang),
      ogAlternateLocales: [],
      ogImage: defaultOgImage,
      siteName: brandName,
      hreflangs: [],
      breadcrumbs: [],
      h1: title2,
      summaryText: title2,
      schemas: []
    };
  }
  const hreflangs = [
    ...SUPPORTED_LANGUAGES.map((l) => ({
      hreflang: l,
      href: `${cleanOrigin}${buildLocalizedPath(route.basePath, l)}`
    })),
    {
      hreflang: "x-default",
      href: `${cleanOrigin}${buildLocalizedPath(route.basePath, "fr")}`
    }
  ];
  const homePath = buildLocalizedPath("/", lang);
  const fleetPath = buildLocalizedPath("/fleet", lang);
  const canonicalUrl = `${cleanOrigin}${route.canonicalPath}`;
  const minPrice = vehicles.length ? Math.min(...vehicles.map((v) => getVehicleLowestDailyPrice(v))) : null;
  const fromPriceFr = minPrice ? ` d\xE8s ${minPrice} MAD/j` : "";
  const fromPriceEn = minPrice ? ` from ${minPrice} MAD/day` : "";
  const fromPriceAr = minPrice ? ` \u0627\u0628\u062A\u062F\u0627\u0621\u064B \u0645\u0646 ${minPrice} \u062F\u0631\u0647\u0645/\u064A\u0648\u0645` : "";
  const orgSchema = buildOrganizationSchema(cleanOrigin, settings, vehicles);
  const websiteSchema = buildWebsiteSchema(cleanOrigin, settings, lang);
  if (route.kind === "vehicle" && params.vehicle) {
    const v = params.vehicle;
    const vMin = getVehicleLowestDailyPrice(v);
    const displayName = formatVehicleDisplayName(v);
    const transLabel = translateTransmission(v.transmission, lang);
    const fuelLabel = translateFuel(resolveVehicleFuelType(v), lang);
    const vTitle = lang === "en" ? `Rent ${v.name} in Marrakech \u2013 ${vMin} MAD/day | ${brandName}` : lang === "ar" ? `\u0643\u0631\u0627\u0621 ${v.name} \u0645\u0631\u0627\u0643\u0634 \u2013 ${vMin} \u062F\u0631\u0647\u0645/\u064A\u0648\u0645 | ${brandName}` : `Location ${v.name} Marrakech \u2013 ${vMin} MAD/j | ${brandName}`;
    const vDesc = lang === "en" ? `Rent ${displayName} (${transLabel}, ${fuelLabel}, ${v.seats} seats) in Marrakech${vMin ? ` from ${vMin} MAD/day` : ""}. 24/7 airport, hotel & riad delivery with ${brandName}.` : lang === "ar" ? `\u0627\u062D\u062C\u0632 ${displayName} (${transLabel}\u060C ${fuelLabel}\u060C ${v.seats} \u0645\u0642\u0627\u0639\u062F) \u0641\u064A \u0645\u0631\u0627\u0643\u0634 \u0627\u0628\u062A\u062F\u0627\u0621\u064B \u0645\u0646 ${vMin} \u062F\u0631\u0647\u0645/\u064A\u0648\u0645 \u0645\u0639 \u062A\u0648\u0635\u064A\u0644 \u0644\u0644\u0645\u0637\u0627\u0631 \u0648\u0627\u0644\u0641\u0646\u062F\u0642 24/7 \u0645\u0646 ${brandName}.` : `Louez ${displayName} (${transLabel}, ${fuelLabel}, ${v.seats} places) \xE0 Marrakech d\xE8s ${vMin} MAD/j. Livraison a\xE9roport Menara, h\xF4tel et riad 24h/24.`;
    const breadcrumbs2 = [
      { name: getHomeBreadcrumbLabel(lang), path: homePath },
      { name: getFleetBreadcrumbLabel(lang), path: fleetPath },
      { name: v.name, path: route.canonicalPath }
    ];
    const vImg = resolveAbsoluteUrl(cleanOrigin, v.images?.[0] || "");
    return {
      title: vTitle,
      description: vDesc,
      robots: "index, follow",
      canonicalUrl,
      ogType: "product",
      ogLocale: getOgLocale(lang),
      ogAlternateLocales: getOgAlternateLocales(lang),
      ogImage: vImg,
      siteName: brandName,
      hreflangs,
      breadcrumbs: breadcrumbs2,
      h1: v.name,
      summaryText: vDesc,
      schemas: [
        orgSchema,
        websiteSchema,
        buildVehicleSchema(cleanOrigin, v, lang, route.canonicalPath),
        buildBreadcrumbSchema(cleanOrigin, breadcrumbs2)
      ]
    };
  }
  let title = "";
  let description = "";
  let h1 = "";
  let breadcrumbs = [{ name: getHomeBreadcrumbLabel(lang), path: homePath }];
  let pageFaqs = params.faqs || [];
  switch (route.kind) {
    case "car-rental-marrakech":
      title = lang === "en" ? `Car Rental Marrakech \u2013 Hotel & Riad Delivery | ${brandName}` : lang === "ar" ? `\u0643\u0631\u0627\u0621 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0645\u0631\u0627\u0643\u0634 \u2013 \u062A\u0648\u0635\u064A\u0644 \u0644\u0644\u0641\u0646\u0627\u062F\u0642 | ${brandName}` : `Location Voiture Marrakech \u2013 Livraison H\xF4tel | ${brandName}`;
      description = lang === "en" ? `Book a car in Marrakech${fromPriceEn} with direct hotel or riad delivery. Choose compact, SUV, manual, or automatic rentals with ${brandName}.` : lang === "ar" ? `\u0643\u0631\u0627\u0621 \u0633\u064A\u0627\u0631\u0627\u062A \u0641\u064A \u0645\u0631\u0627\u0643\u0634${fromPriceAr} \u0645\u0639 \u062A\u0648\u0635\u064A\u0644 \u0645\u0628\u0627\u0634\u0631 \u0644\u0644\u0641\u0646\u0627\u062F\u0642 \u0648\u0627\u0644\u0631\u064A\u0627\u0636 \u0648\u0623\u0633\u0639\u0627\u0631 \u0648\u0627\u0636\u062D\u0629 \u0628\u0627\u0644\u062F\u0631\u0647\u0645 \u0644\u062F\u0649 ${brandName}.` : `Location de voiture \xE0 Marrakech${fromPriceFr} avec livraison \xE0 votre h\xF4tel ou riad. Citadines, SUV, bo\xEEtes manuelles et automatiques chez ${brandName}.`;
      h1 = lang === "en" ? "Car Rental in Marrakech" : lang === "ar" ? "\u0643\u0631\u0627\u0621 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0641\u064A \u0645\u0631\u0627\u0643\u0634" : "Location de Voiture \xE0 Marrakech";
      breadcrumbs = [
        { name: getHomeBreadcrumbLabel(lang), path: homePath },
        { name: h1, path: route.canonicalPath }
      ];
      break;
    case "automatic-car-rental-marrakech":
      title = lang === "en" ? `Automatic Car Rental in Marrakech | ${brandName}` : lang === "ar" ? `\u0643\u0631\u0627\u0621 \u0633\u064A\u0627\u0631\u0627\u062A \u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643 \u0641\u064A \u0645\u0631\u0627\u0643\u0634 | ${brandName}` : `Location Voiture Automatique Marrakech | ${brandName}`;
      description = lang === "en" ? `Rent an automatic car in Marrakech${fromPriceEn} with ${brandName}. Modern SUVs, sedans, and family cars with 24/7 airport, hotel, and riad delivery.` : lang === "ar" ? `\u0627\u062D\u062C\u0632 \u0633\u064A\u0627\u0631\u0629 \u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643 \u0641\u064A \u0645\u0631\u0627\u0643\u0634 \u0645\u0639 ${brandName}: \u0633\u064A\u0627\u0631\u0627\u062A \u062F\u0641\u0639 \u0631\u0628\u0627\u0639\u064A \u0648\u0639\u0627\u0626\u0644\u064A\u0629 \u0645\u0639 \u062A\u0648\u0635\u064A\u0644 \u0644\u0644\u0645\u0637\u0627\u0631 \u0648\u0627\u0644\u0641\u0646\u062F\u0642 \u0648\u0627\u0644\u0631\u064A\u0627\u0636 24/7.` : `Louez une voiture automatique \xE0 Marrakech${fromPriceFr} : SUV, berlines et familiales livr\xE9s \xE0 l'a\xE9roport ou \xE0 votre h\xF4tel par ${brandName}.`;
      h1 = lang === "en" ? "Automatic Car Rental in Marrakech" : lang === "ar" ? "\u0643\u0631\u0627\u0621 \u0633\u064A\u0627\u0631\u0627\u062A \u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643 \u0641\u064A \u0645\u0631\u0627\u0643\u0634" : "Location de Voiture Automatique \xE0 Marrakech";
      breadcrumbs = [
        { name: getHomeBreadcrumbLabel(lang), path: homePath },
        {
          name: lang === "en" ? "Automatic Car Rental" : lang === "ar" ? "\u0633\u064A\u0627\u0631\u0627\u062A \u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643" : "Voiture Automatique",
          path: route.canonicalPath
        }
      ];
      break;
    case "fleet":
      title = lang === "en" ? `Our Car Rental Fleet in Marrakech | ${brandName}` : lang === "ar" ? `\u0623\u0633\u0637\u0648\u0644 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0641\u064A \u0645\u0631\u0627\u0643\u0634 | ${brandName}` : `Notre Flotte de Voitures \xE0 Marrakech | ${brandName}`;
      description = lang === "en" ? `Browse ${vehicles.length || "our"} well-maintained cars in Marrakech${fromPriceEn}. Filter by manual or automatic transmission, SUV, economy, and live dates.` : lang === "ar" ? `\u062A\u0635\u0641\u062D \u0623\u0633\u0637\u0648\u0644 \u0633\u064A\u0627\u0631\u0627\u062A ${brandName} \u0641\u064A \u0645\u0631\u0627\u0643\u0634${fromPriceAr}. \u0627\u062E\u062A\u0631 \u0628\u064A\u0646 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0627\u0644\u0627\u0642\u062A\u0635\u0627\u062F\u064A\u0629 \u0648\u0627\u0644\u0623\u0648\u062A\u0648\u0645\u0627\u062A\u064A\u0643 \u0648\u0627\u0644\u064A\u062F\u0648\u064A\u0629 \u0648\u0627\u0644\u062F\u0641\u0639 \u0627\u0644\u0631\u0628\u0627\u0639\u064A.` : `Comparez les ${vehicles.length || ""} v\xE9hicules ${brandName} \xE0 Marrakech${fromPriceFr}. Filtrez par bo\xEEte manuelle ou automatique, cat\xE9gorie et disponibilit\xE9s.`;
      h1 = getFleetBreadcrumbLabel(lang);
      breadcrumbs = [
        { name: getHomeBreadcrumbLabel(lang), path: homePath },
        { name: getFleetBreadcrumbLabel(lang), path: route.canonicalPath }
      ];
      break;
    case "how":
      title = lang === "en" ? `How Car Rental Works in Marrakech | ${brandName}` : lang === "ar" ? `\u0643\u064A\u0641 \u064A\u062A\u0645 \u0643\u0631\u0627\u0621 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0641\u064A \u0645\u0631\u0627\u0643\u0634 | ${brandName}` : `Comment Louer une Voiture \xE0 Marrakech | ${brandName}`;
      description = lang === "en" ? `Book in 3 simple steps: pick your dates, choose airport, hotel, or riad delivery in Marrakech, and get instant confirmation from ${brandName}.` : lang === "ar" ? `\u062E\u0637\u0648\u0627\u062A \u0628\u0633\u064A\u0637\u0629 \u0644\u0643\u0631\u0627\u0621 \u0633\u064A\u0627\u0631\u0629 \u0641\u064A \u0645\u0631\u0627\u0643\u0634 \u0645\u0639 ${brandName}: \u0627\u062E\u062A\u0631 \u0627\u0644\u062A\u0648\u0627\u0631\u064A\u062E \u0648\u0645\u0643\u0627\u0646 \u0627\u0644\u0627\u0633\u062A\u0644\u0627\u0645 \u0628\u0627\u0644\u0645\u0637\u0627\u0631 \u0623\u0648 \u0627\u0644\u0641\u0646\u062F\u0642 \u0648\u0627\u0644\u0631\u064A\u0627\u0636 \u0648\u0627\u062D\u062C\u0632 \u0641\u064A \u062F\u0642\u0627\u0626\u0642.` : `R\xE9servez en 3 \xE9tapes \xE0 Marrakech : choisissez vos dates, le lieu de livraison (a\xE9roport, h\xF4tel ou riad) et confirmez votre voiture avec ${brandName}.`;
      h1 = lang === "en" ? `How It Works with ${brandName}` : lang === "ar" ? `\u0643\u064A\u0641 \u062A\u0639\u0645\u0644 \u0627\u0644\u062E\u062F\u0645\u0629 \u0645\u0639 ${brandName}` : `Comment \xE7a marche avec ${brandName}`;
      breadcrumbs = [
        { name: getHomeBreadcrumbLabel(lang), path: homePath },
        {
          name: lang === "en" ? "How It Works" : lang === "ar" ? "\u0643\u064A\u0641 \u062A\u0639\u0645\u0644 \u0627\u0644\u062E\u062F\u0645\u0629" : "Comment \xE7a marche",
          path: route.canonicalPath
        }
      ];
      break;
    case "contact":
      title = lang === "en" ? `Contact ${brandName} \u2013 Marrakech Car Rental 24/7` : lang === "ar" ? `\u0627\u062A\u0635\u0644 \u0628\u0640 ${brandName} \u2013 \u0643\u0631\u0627\u0621 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0645\u0631\u0627\u0643\u0634 24/7` : `Contact ${brandName} \u2013 Agence Location Marrakech 24/7`;
      description = lang === "en" ? `Reach ${brandName} in Marrakech (+212 777882400) by WhatsApp, email, or at our Mhamid office for 24/7 airport, hotel, and riad car delivery.` : lang === "ar" ? `\u062A\u0648\u0627\u0635\u0644 \u0645\u0639 ${brandName} \u0641\u064A \u0645\u0631\u0627\u0643\u0634 (+212 777882400) \u0639\u0628\u0631 \u0648\u0627\u062A\u0633\u0627\u0628 \u0623\u0648 \u0627\u0644\u0628\u0631\u064A\u062F \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A \u0644\u062A\u0648\u0635\u064A\u0644 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0644\u0644\u0645\u0637\u0627\u0631 \u0648\u0627\u0644\u0641\u0646\u0627\u062F\u0642 24/7.` : `Contactez ${brandName} \xE0 Marrakech (+212 777882400) via WhatsApp, e-mail ou \xE0 Mhamid, Jardins Abrar pour toute livraison a\xE9roport et h\xF4tel 24h/24.`;
      h1 = lang === "en" ? "Contact Us" : lang === "ar" ? "\u0627\u062A\u0635\u0644 \u0628\u0646\u0627" : "Contactez-nous";
      breadcrumbs = [
        { name: getHomeBreadcrumbLabel(lang), path: homePath },
        { name: h1, path: route.canonicalPath }
      ];
      break;
    case "home":
    default:
      title = lang === "en" ? `${brandName} \u2013 Car Rental in Marrakech, Morocco` : lang === "ar" ? `${brandName} \u2013 \u0643\u0631\u0627\u0621 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0641\u064A \u0645\u0631\u0627\u0643\u0634 \u0648\u0627\u0644\u0645\u063A\u0631\u0628` : `${brandName} \u2013 Location de Voitures \xE0 Marrakech & Maroc`;
      description = lang === "en" ? `Rent a car in Marrakech with ${brandName}${fromPriceEn}. 24/7 Marrakech airport, hotel & riad delivery with manual and automatic cars.` : lang === "ar" ? `\u0643\u0631\u0627\u0621 \u0627\u0644\u0633\u064A\u0627\u0631\u0627\u062A \u0641\u064A \u0645\u0631\u0627\u0643\u0634 \u0648\u0627\u0644\u0645\u063A\u0631\u0628${fromPriceAr} \u0645\u0639 \u062A\u0648\u0635\u064A\u0644 \u0644\u0645\u0637\u0627\u0631 \u0645\u0631\u0627\u0643\u0634 \u0627\u0644\u0645\u0646\u0627\u0631\u0629 \u0648\u0627\u0644\u0641\u0646\u0627\u062F\u0642 \u0648\u0627\u0644\u0631\u064A\u0627\u0636 24/7 \u0644\u062F\u0649 ${brandName}.` : `Louez une voiture \xE0 Marrakech avec ${brandName}${fromPriceFr}. Livraison 24h/24 \xE0 l'a\xE9roport Menara, h\xF4tel ou riad. Bo\xEEte manuelle et automatique.`;
      h1 = lang === "en" ? `Rent a Car in Morocco with ${brandName}` : lang === "ar" ? `\u0627\u0633\u062A\u0623\u062C\u0631 \u0633\u064A\u0627\u0631\u0629 \u0641\u064A \u0627\u0644\u0645\u063A\u0631\u0628 \u0645\u0639 ${brandName}` : `Louez une Voiture au Maroc avec ${brandName}`;
      breadcrumbs = [{ name: getHomeBreadcrumbLabel(lang), path: homePath }];
      if (pageFaqs.length === 0) {
        pageFaqs = PUBLIC_COPY[lang].home.faqs;
      }
      break;
  }
  const schemas = [
    orgSchema,
    websiteSchema,
    buildBreadcrumbSchema(cleanOrigin, breadcrumbs)
  ];
  const faqSchema = buildFaqSchema(pageFaqs);
  if (faqSchema) {
    schemas.push(faqSchema);
  }
  return {
    title,
    description,
    robots: "index, follow",
    canonicalUrl,
    ogType: "website",
    ogLocale: getOgLocale(lang),
    ogAlternateLocales: getOgAlternateLocales(lang),
    ogImage: defaultOgImage,
    siteName: brandName,
    hreflangs,
    breadcrumbs,
    h1,
    summaryText: description,
    schemas
  };
}

// server/seo.ts
function escapeHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function escapeXml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function resolveRequestOrigin(req) {
  const host = req.get("host");
  if (host) {
    const cleanHost = host.split(":")[0].toLowerCase();
    if (cleanHost === "bnloc.com" || cleanHost === "www.bnloc.com") {
      return CANONICAL_ORIGIN;
    }
  }
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== "MY_APP_URL" && /^https?:\/\/.+/i.test(configured)) {
    const cleanConfigured = configured.replace(/\/+$/, "");
    if (/^https?:\/\/(www\.)?bnloc\.com$/i.test(cleanConfigured)) {
      return CANONICAL_ORIGIN;
    }
    return cleanConfigured;
  }
  const forwardedProto = req.headers["x-forwarded-proto"];
  const proto = typeof forwardedProto === "string" && forwardedProto.length > 0 ? forwardedProto.split(",")[0].trim() : req.protocol || "https";
  if (host) {
    return `${proto}://${host}`.replace(/\/+$/, "");
  }
  return CANONICAL_ORIGIN;
}
function loadPublicVehiclesForSeo(dbInstance) {
  const rows = dbInstance.prepare("SELECT * FROM vehicles WHERE active = 1 ORDER BY display_order ASC, id ASC").all();
  const transMap = getVehicleTransmissionsMap(rows.map((r) => Number(r.id)));
  return rows.map((row) => {
    const id = Number(row.id);
    const hydrated = hydrateVehicle(row, transMap.get(id));
    return toPublicVehicle(hydrated);
  });
}
function buildRobotsTxt(origin) {
  const cleanOrigin = origin.replace(/\/+$/, "");
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /admin/",
    "Disallow: /login",
    "Disallow: /login/",
    "Disallow: /en/admin",
    "Disallow: /en/login",
    "Disallow: /ar/admin",
    "Disallow: /ar/login",
    "Disallow: /book",
    "Disallow: /book/",
    "Disallow: /en/book",
    "Disallow: /en/book/",
    "Disallow: /ar/book",
    "Disallow: /ar/book/",
    "Disallow: /api/",
    "Disallow: /uploads/documents/",
    "",
    `Sitemap: ${cleanOrigin}/sitemap.xml`,
    ""
  ].join("\n");
}
function buildSitemapXml(origin, dbInstance) {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const vehicles = loadPublicVehiclesForSeo(dbInstance);
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const entries = [];
  for (const r of STATIC_INDEXABLE_ROUTES) {
    entries.push({
      basePath: r.basePath,
      lastmod: today,
      changefreq: r.changefreq,
      priority: r.priority
    });
  }
  for (const v of vehicles) {
    if (!v.slug) continue;
    const lastmod = typeof v.updated_at === "string" && /^\d{4}-\d{2}-\d{2}/.test(v.updated_at) ? v.updated_at.slice(0, 10) : today;
    entries.push({
      basePath: `/cars/${encodeURIComponent(v.slug)}`,
      lastmod,
      changefreq: "weekly",
      priority: v.featured ? "0.85" : "0.8"
    });
  }
  const urlBlocks = [];
  for (const entry of entries) {
    const alternates = [
      ...SUPPORTED_LANGUAGES.map(
        (l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${escapeXml(
          `${cleanOrigin}${buildLocalizedPath(entry.basePath, l)}`
        )}" />`
      ),
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(
        `${cleanOrigin}${buildLocalizedPath(entry.basePath, "fr")}`
      )}" />`
    ].join("\n");
    for (const lang of SUPPORTED_LANGUAGES) {
      const loc = `${cleanOrigin}${buildLocalizedPath(entry.basePath, lang)}`;
      urlBlocks.push(
        [
          "  <url>",
          `    <loc>${escapeXml(loc)}</loc>`,
          `    <lastmod>${entry.lastmod}</lastmod>`,
          `    <changefreq>${entry.changefreq}</changefreq>`,
          `    <priority>${entry.priority}</priority>`,
          alternates,
          "  </url>"
        ].join("\n")
      );
    }
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urlBlocks,
    "</urlset>",
    ""
  ].join("\n");
}
function shouldHandleSeoHtmlRequest(req) {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  const p = req.path || "/";
  if (p === "/hero.html" || p === "/trust-badges" || p.startsWith("/trust-badges/") || p.startsWith("/api") || p.startsWith("/assets/") || p.startsWith("/uploads/") || p.startsWith("/src/") || p.startsWith("/@") || p.startsWith("/node_modules/")) {
    return false;
  }
  if (/\.(js|mjs|ts|tsx|jsx|css|png|jpg|jpeg|webp|gif|svg|ico|woff|woff2|ttf|eot|map|json|xml|txt|pdf)$/i.test(
    p
  )) {
    return false;
  }
  return true;
}
function renderSeoHtml(templateHtml, req, dbInstance) {
  const origin = resolveRequestOrigin(req);
  const route = parseRoutePath(req.path, "fr");
  const settings = getWebsiteSettings();
  const vehicles = loadPublicVehiclesForSeo(dbInstance);
  const matchedVehicle = route.kind === "vehicle" && route.slug ? vehicles.find((v) => v.slug.toLowerCase() === route.slug.toLowerCase()) || null : null;
  const notFound = route.kind === "vehicle" && !matchedVehicle;
  const meta = buildSeoMetadata({
    origin,
    route,
    settings,
    vehicles,
    vehicle: matchedVehicle,
    notFound
  });
  const dir = route.lang === "ar" ? "rtl" : "ltr";
  const gscToken = (process.env.GOOGLE_SITE_VERIFICATION || process.env.VITE_GOOGLE_SITE_VERIFICATION || "").trim();
  const ga4Id = (process.env.GA4_MEASUREMENT_ID || process.env.VITE_GA4_MEASUREMENT_ID || "").trim();
  const hreflangTags = meta.hreflangs.map(
    (alt) => `    <link rel="alternate" hreflang="${escapeHtml(alt.hreflang)}" href="${escapeHtml(alt.href)}" />`
  ).join("\n");
  const ogAlternateTags = meta.ogAlternateLocales.map(
    (loc) => `    <meta property="og:locale:alternate" content="${escapeHtml(loc)}" />`
  ).join("\n");
  const gscMeta = gscToken ? `    <meta name="google-site-verification" content="${escapeHtml(gscToken)}" />` : "";
  const ga4Scripts = ga4Id && /^G-[A-Z0-9]+$/i.test(ga4Id) && route.kind !== "admin" && route.kind !== "login" ? `    <script async src="https://www.googletagmanager.com/gtag/js?id=${escapeHtml(ga4Id)}"></script>
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      gtag('js', new Date());
      gtag('config', '${escapeHtml(ga4Id)}');
    </script>` : "";
  const jsonLdScript = meta.schemas.length > 0 ? `    <script id="bnloc-jsonld" type="application/ld+json">${JSON.stringify(
    meta.schemas.length === 1 ? meta.schemas[0] : meta.schemas
  ).replace(/<\/script/gi, "<\\/script")}</script>` : "";
  const injectedHead = [
    `    <title>${escapeHtml(meta.title)}</title>`,
    `    <meta name="description" content="${escapeHtml(meta.description)}" />`,
    `    <meta name="robots" content="${escapeHtml(meta.robots)}" />`,
    `    <link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />`,
    hreflangTags,
    gscMeta,
    `    <meta property="og:type" content="${escapeHtml(meta.ogType)}" />`,
    `    <meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `    <meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `    <meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />`,
    `    <meta property="og:image" content="${escapeHtml(meta.ogImage)}" />`,
    `    <meta property="og:site_name" content="${escapeHtml(meta.siteName)}" />`,
    `    <meta property="og:locale" content="${escapeHtml(meta.ogLocale)}" />`,
    ogAlternateTags,
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `    <meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `    <meta name="twitter:image" content="${escapeHtml(meta.ogImage)}" />`,
    jsonLdScript,
    ga4Scripts
  ].filter(Boolean).join("\n");
  let html = templateHtml.replace(
    /<html[^>]*>/i,
    `<html lang="${escapeHtml(route.lang)}" dir="${dir}">`
  );
  html = html.replace(/<title>[\s\S]*?<\/title>/gi, "").replace(/<meta\s+name=["']description["'][\s\S]*?\/>/gi, "").replace(/<meta\s+name=["']robots["'][\s\S]*?\/>/gi, "").replace(/<link\s+rel=["']canonical["'][\s\S]*?\/>/gi, "").replace(/<link\s+rel=["']alternate["'][^>]*hreflang=[\s\S]*?\/>/gi, "").replace(/<meta\s+property=["']og:[^"']+["'][\s\S]*?\/>/gi, "").replace(/<meta\s+name=["']twitter:[^"']+["'][\s\S]*?\/>/gi, "").replace(/<script\s+id=["']bnloc-jsonld["'][\s\S]*?<\/script>/gi, "");
  html = html.replace("</head>", `${injectedHead}
  </head>`);
  if (route.indexable && !notFound) {
    const vehicleLinksHtml = vehicles.map(
      (v) => `<li><a href="${escapeHtml(
        buildLocalizedPath(`/cars/${encodeURIComponent(v.slug)}`, route.lang)
      )}">${escapeHtml(v.name)} (${v.year}) - ${v.daily_price} MAD/j</a></li>`
    ).join("");
    const noscriptBlock = `    <noscript>
      <main>
        <h1>${escapeHtml(meta.h1)}</h1>
        <p>${escapeHtml(meta.summaryText)}</p>
        <p>${escapeHtml(settings.agency_name)} \u2014 ${escapeHtml(settings.address)}, ${escapeHtml(settings.city)} | ${escapeHtml(settings.phone)} | ${escapeHtml(settings.email)}</p>
        <nav>
          <ul>
            <li><a href="${escapeHtml(buildLocalizedPath("/", route.lang))}">Accueil</a></li>
            <li><a href="${escapeHtml(buildLocalizedPath("/car-rental-marrakech", route.lang))}">Car rental Marrakech</a></li>
            <li><a href="${escapeHtml(buildLocalizedPath("/automatic-car-rental-marrakech", route.lang))}">Automatic car rental Marrakech</a></li>
            <li><a href="${escapeHtml(buildLocalizedPath("/fleet", route.lang))}">Our fleet</a></li>
            <li><a href="${escapeHtml(buildLocalizedPath("/contact", route.lang))}">Contact us</a></li>
            ${vehicleLinksHtml}
          </ul>
        </nav>
      </main>
    </noscript>`;
    html = html.replace('<div id="root"></div>', `<div id="root"></div>
${noscriptBlock}`);
  }
  return { html, route, notFound };
}

// server/pg.ts
import { Pool } from "pg";
function hasRealDatabaseUrl(rawUrl = process.env.DATABASE_URL) {
  const url = (rawUrl || "").trim();
  if (!url) return false;
  if (!/^postgres(ql)?:\/\//i.test(url)) return false;
  if (url.includes("[YOUR-DATABASE-PASSWORD]") || url.includes("YOUR-DATABASE-PASSWORD")) {
    return false;
  }
  return true;
}
function getSupabaseConfigStatus() {
  return {
    supabase_url_configured: Boolean(process.env.SUPABASE_URL?.trim()),
    supabase_publishable_key_configured: Boolean(process.env.SUPABASE_PUBLISHABLE_KEY?.trim()),
    supabase_secret_key_configured: Boolean(process.env.SUPABASE_SECRET_KEY?.trim()),
    postgres_url_configured: hasRealDatabaseUrl(),
    db_client: (process.env.DB_CLIENT || "sqlite").trim().toLowerCase()
  };
}

// server.ts
initDatabase();
var isVercelRuntime2 = Boolean(process.env.VERCEL);
var UPLOADS_ROOT = process.env.UPLOADS_DIR?.trim() ? path2.resolve(process.env.UPLOADS_DIR.trim()) : isVercelRuntime2 ? path2.join(os2.tmpdir(), "bnloc-uploads") : path2.resolve(process.cwd(), "uploads");
var VEHICLE_UPLOADS_DIR = path2.join(UPLOADS_ROOT, "vehicles");
var DOCUMENT_UPLOADS_DIR = path2.join(UPLOADS_ROOT, "documents");
fs2.mkdirSync(VEHICLE_UPLOADS_DIR, { recursive: true });
fs2.mkdirSync(DOCUMENT_UPLOADS_DIR, { recursive: true });
var ALLOWED_IMAGE_MIME = /* @__PURE__ */ new Set(["image/jpeg", "image/png", "image/webp"]);
var ALLOWED_DOC_MIME = /* @__PURE__ */ new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf"
]);
function safeExtFromMime(mime) {
  switch (mime) {
    case "image/jpeg":
      return ".jpg";
    case "image/png":
      return ".png";
    case "image/webp":
      return ".webp";
    case "application/pdf":
      return ".pdf";
    default:
      return ".bin";
  }
}
var vehiclePhotoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, VEHICLE_UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const rand = crypto2.randomBytes(12).toString("hex");
      cb(null, `veh_${Date.now()}_${rand}${safeExtFromMime(file.mimetype)}`);
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 8 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIME.has(file.mimetype)) cb(null, true);
    else cb(new Error("Format image non pris en charge (JPG, PNG, WEBP uniquement)."));
  }
});
var customerDocUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, DOCUMENT_UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const rand = crypto2.randomBytes(12).toString("hex");
      cb(null, `doc_${Date.now()}_${rand}${safeExtFromMime(file.mimetype)}`);
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_DOC_MIME.has(file.mimetype)) cb(null, true);
    else cb(new Error("Format document non pris en charge (JPG, PNG, WEBP, PDF)."));
  }
});
var STATUS_LABELS_FR = {
  pending: "En attente",
  confirmed: "Confirm\xE9e",
  ongoing: "Location en cours",
  completed: "Termin\xE9e",
  cancelled: "Annul\xE9e"
};
function parseTransmissionParam(raw) {
  if (typeof raw !== "string") return void 0;
  const trimmed = raw.trim();
  if (trimmed === "Manuelle" || trimmed === "Automatique") return trimmed;
  return void 0;
}
function hydrateReservation(row) {
  let extras = [];
  try {
    extras = JSON.parse(String(row.extras_json || "[]"));
  } catch {
    extras = [];
  }
  let vehicleImage = "";
  try {
    const imgs = JSON.parse(String(row.vehicle_images_json || "[]"));
    if (Array.isArray(imgs) && imgs.length > 0) vehicleImage = String(imgs[0]);
  } catch {
    vehicleImage = "";
  }
  const rawTrans = row.transmission ? String(row.transmission).trim() : "";
  const fallbackTrans = row.vehicle_default_transmission ? String(row.vehicle_default_transmission).trim() : "";
  const effectiveTrans = parseTransmissionParam(rawTrans) || parseTransmissionParam(fallbackTrans) || "";
  return {
    id: Number(row.id),
    reference: String(row.reference),
    vehicle_id: row.vehicle_id !== null && row.vehicle_id !== void 0 ? Number(row.vehicle_id) : null,
    transmission: effectiveTrans,
    customer_id: Number(row.customer_id),
    pickup_date: String(row.pickup_date),
    return_date: String(row.return_date),
    pickup_time: row.pickup_time ? String(row.pickup_time) : "10:00",
    return_time: row.return_time ? String(row.return_time) : "10:00",
    pickup_location: String(row.pickup_location),
    return_location: String(row.return_location),
    flight_number: row.flight_number ? String(row.flight_number) : "",
    pickup_fee: Number(row.pickup_fee || 0),
    return_fee: Number(row.return_fee || 0),
    delivery_fee: Number(row.delivery_fee || 0),
    days_count: Number(row.days_count),
    daily_rate: Number(row.daily_rate),
    base_price: Number(row.base_price),
    discount_percent: Number(row.discount_percent || 0),
    discount_amount: Number(row.discount_amount || 0),
    insurance_option_id: row.insurance_option_id !== null && row.insurance_option_id !== void 0 ? Number(row.insurance_option_id) : null,
    insurance_name: String(row.insurance_name || ""),
    insurance_price: Number(row.insurance_price || 0),
    insurance_original_price: Number(row.insurance_original_price || row.insurance_price || 0),
    insurance_discount_percent: Number(row.insurance_discount_percent || 0),
    insurance_discount_amount: Number(row.insurance_discount_amount || 0),
    extras,
    extras_price: Number(row.extras_price || 0),
    total_price: Number(row.total_price),
    status: String(row.status),
    payment_status: String(row.payment_status),
    amount_paid: row.amount_paid !== void 0 ? Number(row.amount_paid) : void 0,
    notes: String(row.notes || ""),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    vehicle_name: row.vehicle_name ? String(row.vehicle_name) : void 0,
    vehicle_brand: row.vehicle_brand ? String(row.vehicle_brand) : void 0,
    vehicle_image: vehicleImage || void 0,
    vehicle_plate: row.vehicle_plate ? String(row.vehicle_plate) : void 0,
    customer_name: row.customer_name ? String(row.customer_name) : void 0,
    customer_email: row.customer_email ? String(row.customer_email) : void 0,
    customer_phone: row.customer_phone ? String(row.customer_phone) : void 0,
    customer_country: row.customer_country ? String(row.customer_country) : void 0
  };
}
function getReservationFullById(id) {
  const row = db.prepare(
    `SELECT r.*,
              COALESCE(v.name, NULLIF(r.archived_vehicle_name, ''), 'V\xE9hicule archiv\xE9') AS vehicle_name,
              COALESCE(v.brand, NULLIF(r.archived_vehicle_brand, ''), '') AS vehicle_brand,
              COALESCE(v.images_json, CASE WHEN r.archived_vehicle_image != '' THEN json_array(r.archived_vehicle_image) ELSE '[]' END) AS vehicle_images_json,
              COALESCE(v.license_plate, '') AS vehicle_plate,
              COALESCE(v.transmission, NULLIF(r.transmission, ''), '') AS vehicle_default_transmission,
              c.full_name AS customer_name, c.email AS customer_email, c.phone AS customer_phone, c.country AS customer_country,
              COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.reservation_id = r.id AND p.status = 'completed'), 0) AS amount_paid
       FROM reservations r
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       JOIN customers c ON c.id = r.customer_id
       WHERE r.id = ?`
  ).get(id);
  if (!row) return null;
  const reservation = hydrateReservation(row);
  reservation.payments = db.prepare("SELECT * FROM payments WHERE reservation_id = ? ORDER BY paid_at DESC").all(id);
  reservation.notifications = db.prepare("SELECT * FROM notification_logs WHERE reservation_id = ? ORDER BY created_at DESC").all(id);
  return reservation;
}
function slugify(input) {
  return input.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") + "-" + crypto2.randomBytes(2).toString("hex");
}
var app = express();
app.set("trust proxy", 1);
app.use(compression());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});
app.use("/assets", express.static(path2.resolve(process.cwd(), "public/assets"), { maxAge: "7d" }));
app.use("/assets", express.static(path2.resolve(process.cwd(), "dist/assets"), { maxAge: "7d" }));
app.use("/trust-badges", express.static(path2.resolve(process.cwd(), "public/trust-badges")));
app.use("/uploads/vehicles", express.static(VEHICLE_UPLOADS_DIR, { maxAge: "7d" }));
app.get("/api/health", (_req, res) => {
  try {
    const row = db.prepare("SELECT COUNT(*) AS count FROM vehicles WHERE active = 1").get();
    const sbStatus = getSupabaseConfigStatus();
    res.json({
      ok: true,
      database: "sqlite",
      active_vehicles: row?.count ?? 0,
      runtime: isVercelRuntime2 ? "vercel-serverless" : "node",
      supabase_configured: sbStatus.supabase_url_configured && sbStatus.supabase_publishable_key_configured,
      postgres_configured: sbStatus.postgres_url_configured
    });
  } catch (err) {
    console.error("Health check failed:", err);
    res.status(500).json({ ok: false, error: "Database unavailable." });
  }
});
function enrichVehicleWithInventory(row, transMap, pickupDate, returnDate, isPublic = false) {
  const v = hydrateVehicle(row, transMap.get(Number(row.id)));
  const inv = getDbVehicleInventory(
    v.id,
    pickupDate || void 0,
    returnDate || void 0
  );
  v.transmissions = inv.transmissions;
  v.total_quantity = inv.total_quantity;
  v.reserved_quantity = inv.reserved_quantity;
  v.available_quantity = inv.available_quantity;
  v.is_available_for_dates = inv.available;
  v.conflict_reason = inv.reason;
  if (isPublic) {
    const enabled = inv.transmissions.filter((t) => t.enabled);
    const availableOpts = enabled.filter((t) => t.is_available_for_dates !== false);
    const displayPool = availableOpts.length > 0 ? availableOpts : enabled;
    if (displayPool.length > 0) {
      v.daily_price = Math.min(...displayPool.map((t) => t.daily_price));
      v.transmission = displayPool[0].transmission;
    }
    return toPublicVehicle(v);
  }
  return v;
}
app.get("/api/public/bootstrap", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const pickupDate = typeof req.query.pickup_date === "string" ? req.query.pickup_date : "";
  const returnDate = typeof req.query.return_date === "string" ? req.query.return_date : "";
  const settings = getWebsiteSettings();
  const vehicleRows = db.prepare("SELECT * FROM vehicles WHERE active = 1 ORDER BY display_order ASC, id ASC").all();
  const transMap = getVehicleTransmissionsMap(vehicleRows.map((r) => Number(r.id)));
  const vehicles = vehicleRows.map(
    (row) => enrichVehicleWithInventory(row, transMap, pickupDate || void 0, returnDate || void 0, true)
  );
  const insurance_options = db.prepare("SELECT * FROM insurance_options WHERE active = 1 ORDER BY sort_order ASC, id ASC").all().map((r) => ({ ...r, active: Boolean(r.active) }));
  const additional_services = db.prepare("SELECT * FROM additional_services WHERE active = 1 ORDER BY sort_order ASC, id ASC").all().map((r) => ({ ...r, active: Boolean(r.active) }));
  res.json({
    settings,
    vehicles,
    insurance_options,
    additional_services,
    hotels_riads: getHotelsRiads()
  });
});
app.get("/api/public/vehicles", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const pickupDate = typeof req.query.pickup_date === "string" ? req.query.pickup_date : "";
  const returnDate = typeof req.query.return_date === "string" ? req.query.return_date : "";
  const category = typeof req.query.category === "string" ? req.query.category : "";
  const transmission = typeof req.query.transmission === "string" ? req.query.transmission : "";
  const fuel = typeof req.query.fuel === "string" ? req.query.fuel : "";
  const minSeats = req.query.seats ? Number(req.query.seats) : 0;
  const maxPrice = req.query.max_price ? Number(req.query.max_price) : 0;
  const statusFilter = typeof req.query.status === "string" ? req.query.status : "";
  const rows = db.prepare("SELECT * FROM vehicles WHERE active = 1 ORDER BY display_order ASC, id ASC").all();
  const transMap = getVehicleTransmissionsMap(rows.map((r) => Number(r.id)));
  let vehicles = rows.map(
    (row) => enrichVehicleWithInventory(row, transMap, pickupDate || void 0, returnDate || void 0, true)
  );
  if (category && category !== "all") {
    vehicles = vehicles.filter((v) => v.category.toLowerCase() === category.toLowerCase());
  }
  if (transmission && transmission !== "all") {
    vehicles = vehicles.filter((v) => {
      const enabledTrans = (v.transmissions || []).filter(
        (t) => t.enabled && t.is_available_for_dates !== false
      );
      if (enabledTrans.length > 0) {
        return enabledTrans.some(
          (t) => t.transmission.toLowerCase() === transmission.toLowerCase()
        );
      }
      return v.transmission.toLowerCase() === transmission.toLowerCase();
    });
  }
  if (fuel && fuel !== "all") {
    vehicles = vehicles.filter((v) => v.fuel_type.toLowerCase() === fuel.toLowerCase());
  }
  if (minSeats > 0) {
    vehicles = vehicles.filter((v) => v.seats >= minSeats);
  }
  if (maxPrice > 0) {
    vehicles = vehicles.filter((v) => v.daily_price <= maxPrice);
  }
  if (statusFilter === "available_only") {
    vehicles = vehicles.filter((v) => v.is_available_for_dates);
  } else if (statusFilter && statusFilter !== "all") {
    vehicles = vehicles.filter((v) => v.status === statusFilter);
  }
  res.json({ vehicles });
});
app.get("/api/public/vehicles/:id/availability", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const vehicleId = Number(req.params.id);
  const pickupDate = String(req.query.pickup_date || "").trim();
  const returnDate = String(req.query.return_date || "").trim();
  const rawTransmission = typeof req.query.transmission === "string" ? req.query.transmission.trim() : "";
  const requestedTrans = parseTransmissionParam(rawTransmission);
  if (rawTransmission && !requestedTrans) {
    res.status(400).json({ error: "Type de transmission invalide." });
    return;
  }
  const row = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(vehicleId);
  if (!row || Number(row.active) === 0) {
    res.status(404).json({ error: "V\xE9hicule introuvable." });
    return;
  }
  const transList = getVehicleTransmissionsMap([vehicleId]).get(vehicleId);
  const hydrated = hydrateVehicle(row, transList);
  const settings = getWebsiteSettings();
  const inv = getDbVehicleInventory(
    vehicleId,
    pickupDate || void 0,
    returnDate || void 0,
    void 0,
    requestedTrans
  );
  hydrated.transmissions = inv.transmissions;
  const publicVehicle = toPublicVehicle(hydrated);
  const publicTrans = publicVehicle.transmissions || [];
  const selectedOpt = requestedTrans ? publicTrans.find((t) => t.transmission === requestedTrans) : publicTrans.find((t) => t.is_available_for_dates !== false) || publicTrans[0];
  res.json({
    vehicle_id: vehicleId,
    transmission: selectedOpt?.transmission || hydrated.transmission,
    daily_price: selectedOpt?.daily_price ?? hydrated.daily_price,
    min_rental_days: settings.min_rental_days,
    available: inv.available,
    reason: inv.reason,
    booked_ranges: inv.booked_ranges,
    transmissions: publicTrans
  });
});
app.post("/api/public/reservations", customerDocUpload.single("document"), async (req, res) => {
  try {
    const body = req.body || {};
    const vehicleId = Number(body.vehicle_id);
    const pickupDate = String(body.pickup_date || "").trim();
    const returnDate = String(body.return_date || "").trim();
    const pickupTime = String(body.pickup_time || "10:00").trim() || "10:00";
    const returnTime = String(body.return_time || "10:00").trim() || "10:00";
    const pickupLocation = String(body.pickup_location || "").trim();
    const returnLocation = String(body.return_location || pickupLocation).trim();
    const deliveryType = String(body.delivery_type || "").trim().toLowerCase();
    const flightNumber = String(body.flight_number || "").trim();
    const fullName = String(body.full_name || "").trim();
    const rawEmail = String(body.email || "").trim().toLowerCase();
    const phone = String(body.phone || "").trim();
    const country = String(body.country || "Maroc").trim();
    const driverLicense = String(body.driver_license_number || "").trim();
    const notes = String(body.notes || "").trim();
    const insuranceOptionId = body.insurance_option_id ? Number(body.insurance_option_id) : null;
    let extraIds = [];
    if (Array.isArray(body.extra_ids)) {
      extraIds = body.extra_ids.map(Number).filter((n) => Number.isFinite(n));
    } else if (typeof body.extra_ids === "string" && body.extra_ids.trim()) {
      try {
        const parsed = JSON.parse(body.extra_ids);
        if (Array.isArray(parsed)) extraIds = parsed.map(Number).filter(Number.isFinite);
      } catch {
        extraIds = body.extra_ids.split(",").map(Number).filter(Number.isFinite);
      }
    }
    if (!vehicleId || !pickupDate || !returnDate || !pickupLocation) {
      res.status(400).json({ error: "Veuillez renseigner le v\xE9hicule, les dates et le lieu de prise en charge." });
      return;
    }
    if (!fullName || fullName.length < 2) {
      res.status(400).json({ error: "Veuillez saisir votre nom complet." });
      return;
    }
    if (rawEmail && !isValidEmail(rawEmail)) {
      res.status(400).json({ error: "Adresse email invalide." });
      return;
    }
    if (!isValidPhone(phone)) {
      res.status(400).json({ error: "Num\xE9ro de t\xE9l\xE9phone invalide." });
      return;
    }
    const email = rawEmail || `client-${phone.replace(/\D/g, "")}@bnloc.local`;
    if (!isValidTime24(pickupTime) || !isValidTime24(returnTime)) {
      res.status(400).json({ error: "Format d\u2019heure invalide (format 24h HH:MM requis)." });
      return;
    }
    const days = calculateRentalDays(pickupDate, returnDate, pickupTime, returnTime);
    if (days === null) {
      res.status(400).json({
        error: "La date et l\u2019heure de retour doivent \xEAtre post\xE9rieures \xE0 la prise en charge."
      });
      return;
    }
    const settings = getWebsiteSettings();
    if (days < settings.min_rental_days) {
      res.status(400).json({
        error: `La dur\xE9e minimale de location est de ${settings.min_rental_days} jour(s).`
      });
      return;
    }
    const rawTransmission = String(body.transmission || "").trim();
    const requestedTransmission = parseTransmissionParam(rawTransmission);
    if (rawTransmission && !requestedTransmission) {
      res.status(400).json({ error: "Type de transmission invalide." });
      return;
    }
    const uploadedDocFilename = req.file ? req.file.filename : null;
    const txResult = db.transaction(() => {
      const vehicleRow = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(vehicleId);
      if (!vehicleRow || Number(vehicleRow.active) === 0) {
        return { error: "V\xE9hicule introuvable.", status: 404 };
      }
      const transList = getVehicleTransmissionsMap([vehicleId]).get(vehicleId);
      const vehicle = hydrateVehicle(vehicleRow, transList);
      const inv = getDbVehicleInventory(vehicleId, pickupDate, returnDate);
      let targetTrans;
      if (requestedTransmission) {
        targetTrans = requestedTransmission;
      } else {
        const firstAvail = inv.transmissions.find((t) => t.enabled && t.is_available_for_dates);
        const firstEnabled = inv.transmissions.find((t) => t.enabled);
        targetTrans = firstAvail?.transmission || firstEnabled?.transmission || vehicle.transmission;
      }
      const transOpt = inv.transmissions.find((t) => t.transmission === targetTrans);
      if (transOpt && !transOpt.enabled) {
        return {
          error: "Cette transmission n\u2019est pas disponible pour ce mod\xE8le.",
          code: "TRANSMISSION_DISABLED",
          status: 400
        };
      }
      const conflict = checkDbVehicleAvailability(
        vehicleId,
        pickupDate,
        returnDate,
        void 0,
        targetTrans
      );
      if (!conflict.available) {
        return {
          error: conflict.reason === "maintenance_overlap" ? "Ce v\xE9hicule est en maintenance sur la p\xE9riode s\xE9lectionn\xE9e. Veuillez choisir d\u2019autres dates ou un autre v\xE9hicule." : "Ce v\xE9hicule est d\xE9j\xE0 r\xE9serv\xE9 sur tout ou partie de ces dates. Veuillez choisir d\u2019autres dates ou un autre mod\xE8le.",
          code: "DOUBLE_BOOKING_CONFLICT",
          status: 409
        };
      }
      const selectedDailyPrice = transOpt ? transOpt.daily_price : vehicle.daily_price;
      let insuranceRow;
      if (insuranceOptionId) {
        insuranceRow = db.prepare("SELECT id, code, name_fr, daily_price FROM insurance_options WHERE id = ? AND active = 1").get(insuranceOptionId);
      }
      if (!insuranceRow) {
        insuranceRow = db.prepare("SELECT id, code, name_fr, daily_price FROM insurance_options WHERE active = 1 ORDER BY sort_order ASC LIMIT 1").get();
      }
      const selectedExtras = [];
      if (extraIds.length > 0) {
        const placeholders = extraIds.map(() => "?").join(",");
        const svcRows = db.prepare(
          `SELECT id, code, name_fr, price, pricing_type FROM additional_services WHERE active = 1 AND id IN (${placeholders})`
        ).all(...extraIds);
        for (const s of svcRows) {
          selectedExtras.push({
            id: s.id,
            code: s.code,
            name: s.name_fr,
            price: s.price,
            pricing_type: s.pricing_type
          });
        }
      }
      const locationPricing = calculateLocationFees(
        pickupLocation,
        returnLocation,
        settings.delivery_locations,
        {
          airportEnabled: settings.airport_delivery_enabled,
          airportFallbackFee: settings.airport_delivery_fee,
          hotelEnabled: settings.hotel_delivery_enabled,
          hotelFallbackFee: settings.hotel_delivery_fee
        }
      );
      const breakdown = calculatePriceBreakdown({
        dailyPrice: selectedDailyPrice,
        days,
        insuranceDailyPrice: insuranceRow ? insuranceRow.daily_price : 0,
        insuranceCode: insuranceRow ? insuranceRow.code : void 0,
        insuranceName: insuranceRow ? insuranceRow.name_fr : void 0,
        extras: selectedExtras,
        deliveryFee: locationPricing.totalLocationFee
      });
      let existingCustomer = db.prepare("SELECT id, document_filename FROM customers WHERE email = ?").get(email);
      let customerId;
      if (existingCustomer) {
        customerId = existingCustomer.id;
        db.prepare(
          `UPDATE customers
           SET full_name = ?, phone = ?, country = ?,
               driver_license_number = CASE WHEN ? != '' THEN ? ELSE driver_license_number END,
               document_filename = COALESCE(?, document_filename),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          fullName,
          phone,
          country,
          driverLicense,
          driverLicense,
          uploadedDocFilename,
          customerId
        );
      } else {
        const cInfo = db.prepare(
          `INSERT INTO customers (full_name, email, phone, country, driver_license_number, document_filename)
             VALUES (?, ?, ?, ?, ?, ?)`
        ).run(fullName, email, phone, country, driverLicense, uploadedDocFilename);
        customerId = Number(cInfo.lastInsertRowid);
      }
      let reference = generateReservationReference();
      while (db.prepare("SELECT id FROM reservations WHERE reference = ?").get(reference)) {
        reference = generateReservationReference();
      }
      const rInfo = db.prepare(
        `INSERT INTO reservations
            (reference, vehicle_id, transmission, customer_id, pickup_date, return_date, pickup_time, return_time, pickup_location, return_location, flight_number, pickup_fee, return_fee, delivery_fee, days_count, daily_rate, base_price, discount_percent, discount_amount, insurance_option_id, insurance_name, insurance_price, insurance_original_price, insurance_discount_percent, insurance_discount_amount, extras_json, extras_price, total_price, status, payment_status, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'unpaid', ?)`
      ).run(
        reference,
        vehicleId,
        targetTrans,
        customerId,
        pickupDate,
        returnDate,
        pickupTime,
        returnTime,
        pickupLocation,
        returnLocation,
        flightNumber,
        locationPricing.pickupFee,
        locationPricing.effectiveReturnFee,
        breakdown.deliveryFee,
        breakdown.days,
        breakdown.dailyRate,
        breakdown.basePrice,
        breakdown.discountPercent,
        breakdown.discountAmount,
        insuranceRow ? insuranceRow.id : null,
        insuranceRow ? insuranceRow.name_fr : "Assurance Basique (Incluse)",
        breakdown.insurancePrice,
        breakdown.insuranceOriginalPrice,
        breakdown.insuranceDiscountPercent,
        breakdown.insuranceDiscountAmount,
        JSON.stringify(breakdown.extrasItems),
        breakdown.extrasPrice,
        breakdown.totalPrice,
        notes
      );
      const reservationId = Number(rInfo.lastInsertRowid);
      syncVehicleAvailabilityAndStatus(vehicleId);
      return {
        status: 201,
        reservationId,
        reference,
        vehicleName: vehicle.name,
        transmission: targetTrans,
        totalPrice: breakdown.totalPrice
      };
    })();
    if ("error" in txResult) {
      res.status(txResult.status).json({ error: txResult.error, code: txResult.code });
      return;
    }
    const notifications = await dispatchNewReservationNotifications({
      reservationId: txResult.reservationId,
      reference: txResult.reference,
      customerName: fullName,
      customerEmail: email,
      customerPhone: phone,
      vehicleName: txResult.vehicleName,
      transmission: txResult.transmission,
      pickupDate,
      returnDate,
      pickupLocation,
      returnLocation,
      totalPrice: txResult.totalPrice,
      statusLabel: STATUS_LABELS_FR.pending
    });
    const reservation = getReservationFullById(txResult.reservationId);
    res.status(201).json({
      reservation,
      notifications
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : "Erreur lors de la cr\xE9ation de la r\xE9servation."
    });
  }
});
app.get("/api/public/reservations/lookup", (req, res) => {
  const reference = String(req.query.reference || "").trim().toUpperCase();
  const email = String(req.query.email || "").trim().toLowerCase();
  if (!reference || !email) {
    res.status(400).json({ error: "R\xE9f\xE9rence et email requis." });
    return;
  }
  const row = db.prepare(
    `SELECT r.*,
              COALESCE(v.name, NULLIF(r.archived_vehicle_name, ''), 'V\xE9hicule archiv\xE9') AS vehicle_name,
              COALESCE(v.brand, NULLIF(r.archived_vehicle_brand, ''), '') AS vehicle_brand,
              COALESCE(v.images_json, CASE WHEN r.archived_vehicle_image != '' THEN json_array(r.archived_vehicle_image) ELSE '[]' END) AS vehicle_images_json,
              COALESCE(v.transmission, NULLIF(r.transmission, ''), '') AS vehicle_default_transmission,
              c.full_name AS customer_name, c.email AS customer_email, c.phone AS customer_phone
       FROM reservations r
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       JOIN customers c ON c.id = r.customer_id
       WHERE UPPER(r.reference) = ? AND LOWER(c.email) = ?`
  ).get(reference, email);
  if (!row) {
    res.status(404).json({ error: "Aucune r\xE9servation trouv\xE9e avec cette r\xE9f\xE9rence et cet email." });
    return;
  }
  res.json({ reservation: hydrateReservation(row) });
});
app.post("/api/public/contact", (req, res) => {
  const fullName = String(req.body?.full_name || "").trim();
  const email = String(req.body?.email || "").trim();
  const whatsapp = String(req.body?.whatsapp || "").trim();
  const message = String(req.body?.message || "").trim();
  if (!fullName || !whatsapp || !message) {
    res.status(400).json({ error: "Veuillez renseigner votre nom, num\xE9ro WhatsApp et message." });
    return;
  }
  const info = db.prepare(
    `INSERT INTO contact_messages (full_name, email, whatsapp, message) VALUES (?, ?, ?, ?)`
  ).run(fullName, email, whatsapp, message);
  res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
});
app.post("/api/admin/login", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!email || !password) {
    res.status(400).json({ error: "Email et mot de passe requis." });
    return;
  }
  const user = db.prepare("SELECT id, name, email, password_hash, role FROM admin_users WHERE LOWER(email) = ?").get(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: "Identifiants administrateur invalides." });
    return;
  }
  const token = signSessionToken({ uid: user.id, email: user.email, role: user.role });
  setAdminSessionCookie(res, token, req);
  res.json({
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
    token
  });
});
app.post("/api/admin/logout", (req, res) => {
  clearAdminSessionCookie(res, req);
  res.json({ ok: true });
});
app.get("/api/admin/me", (req, res) => {
  const user = extractAdminFromRequest(req);
  if (!user) {
    res.status(200).json({ authenticated: false, user: null });
    return;
  }
  res.json({ authenticated: true, user });
});
app.put("/api/admin/password", requireAdmin, (req, res) => {
  const currentPassword = String(req.body?.current_password || "");
  const newPassword = String(req.body?.new_password || "");
  if (newPassword.length < 8) {
    res.status(400).json({ error: "Le nouveau mot de passe doit contenir au moins 8 caract\xE8res." });
    return;
  }
  const row = db.prepare("SELECT id, password_hash FROM admin_users WHERE id = ?").get(req.adminUser.id);
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: "Mot de passe actuel incorrect." });
    return;
  }
  db.prepare("UPDATE admin_users SET password_hash = ? WHERE id = ?").run(
    hashPassword(newPassword),
    row.id
  );
  res.json({ ok: true });
});
app.get("/api/admin/dashboard", requireAdmin, (_req, res) => {
  const vehicleRows = db.prepare("SELECT * FROM vehicles").all();
  const transMap = getVehicleTransmissionsMap(vehicleRows.map((r) => Number(r.id)));
  let totalVehiclesUnits = 0;
  let availableVehiclesUnits = 0;
  let reservedVehiclesUnits = 0;
  let maintenanceVehiclesUnits = 0;
  for (const row of vehicleRows) {
    const v = hydrateVehicle(row, transMap.get(Number(row.id)));
    const inv = getDbVehicleInventory(v.id);
    const enabledTrans = inv.transmissions.filter((t) => t.enabled);
    if (enabledTrans.length > 0) {
      for (const t of enabledTrans) {
        const qty = Math.max(0, Math.floor(Number(t.total_quantity ?? 0)));
        totalVehiclesUnits += qty;
        if (t.status === "maintenance" || t.conflict_reason === "maintenance_overlap") {
          maintenanceVehiclesUnits += qty;
        } else {
          availableVehiclesUnits += Math.max(0, Number(t.available_quantity ?? 0));
          reservedVehiclesUnits += Math.max(0, Number(t.reserved_quantity ?? 0));
        }
      }
    } else {
      totalVehiclesUnits += inv.total_quantity;
      if (v.status === "maintenance") {
        maintenanceVehiclesUnits += inv.total_quantity;
      } else {
        availableVehiclesUnits += inv.available_quantity;
        reservedVehiclesUnits += inv.reserved_quantity;
      }
    }
  }
  const ongoingRow = db.prepare(`SELECT COUNT(*) AS c FROM reservations WHERE status = 'ongoing'`).get();
  const publishedVehiclesCount = vehicleRows.filter((r) => Number(r.active ?? 1) === 1).length;
  const vStats = {
    total_vehicles: totalVehiclesUnits,
    published_vehicles: publishedVehiclesCount,
    total_models: vehicleRows.length,
    available_vehicles: availableVehiclesUnits,
    rented_vehicles: Number(ongoingRow.c || 0),
    reserved_vehicles: reservedVehiclesUnits,
    maintenance_vehicles: maintenanceVehiclesUnits
  };
  const rStats = db.prepare(
    `SELECT
         COUNT(*) AS total_reservations,
         SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_reservations,
         SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed_reservations,
         SUM(CASE WHEN status = 'ongoing' THEN 1 ELSE 0 END) AS ongoing_reservations,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_reservations,
         SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_reservations
       FROM reservations`
  ).get();
  const now = /* @__PURE__ */ new Date();
  const currentMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const monthlyRevRow = db.prepare(
    `SELECT COALESCE(SUM(total_price), 0) AS rev
       FROM reservations
       WHERE status IN ('confirmed', 'ongoing', 'completed') AND strftime('%Y-%m', pickup_date) = ?`
  ).get(currentMonthKey);
  const totalRevRow = db.prepare(
    `SELECT COALESCE(SUM(total_price), 0) AS rev
       FROM reservations
       WHERE status != 'cancelled'`
  ).get();
  const customerCountRow = db.prepare("SELECT COUNT(*) AS c FROM customers").get();
  const monthNamesFr = ["Jan", "F\xE9v", "Mar", "Avr", "Mai", "Juin", "Juil", "Ao\xFBt", "Sep", "Oct", "Nov", "D\xE9c"];
  const monthly_reservations = [];
  for (let i = 5; i >= 0; i--) {
    const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
    const agg = db.prepare(
      `SELECT COUNT(*) AS bookings,
                COALESCE(SUM(CASE WHEN status IN ('confirmed', 'ongoing', 'completed') THEN total_price ELSE 0 END), 0) AS revenue
         FROM reservations
         WHERE strftime('%Y-%m', pickup_date) = ?`
    ).get(key);
    monthly_reservations.push({
      month_key: key,
      label: `${monthNamesFr[dt.getUTCMonth()]} ${String(dt.getUTCFullYear()).slice(2)}`,
      bookings: Number(agg.bookings || 0),
      revenue: Number(agg.revenue || 0)
    });
  }
  const status_breakdown = [
    {
      status: "pending",
      label: "En attente",
      count: Number(rStats.pending_reservations || 0),
      color: "#F59E0B"
    },
    {
      status: "confirmed",
      label: "Confirm\xE9e",
      count: Number(rStats.confirmed_reservations || 0),
      color: "#0D9488"
    },
    {
      status: "ongoing",
      label: "Location en cours",
      count: Number(rStats.ongoing_reservations || 0),
      color: "#2563EB"
    },
    {
      status: "completed",
      label: "Termin\xE9e",
      count: Number(rStats.completed_reservations || 0),
      color: "#16A34A"
    },
    {
      status: "cancelled",
      label: "Annul\xE9e",
      count: Number(rStats.cancelled_reservations || 0),
      color: "#EF4444"
    }
  ];
  const recentRows = db.prepare(
    `SELECT r.*,
              COALESCE(v.name, NULLIF(r.archived_vehicle_name, ''), 'V\xE9hicule archiv\xE9') AS vehicle_name,
              COALESCE(v.brand, NULLIF(r.archived_vehicle_brand, ''), '') AS vehicle_brand,
              COALESCE(v.images_json, CASE WHEN r.archived_vehicle_image != '' THEN json_array(r.archived_vehicle_image) ELSE '[]' END) AS vehicle_images_json,
              COALESCE(v.license_plate, '') AS vehicle_plate,
              COALESCE(v.transmission, NULLIF(r.transmission, ''), '') AS vehicle_default_transmission,
              c.full_name AS customer_name, c.email AS customer_email, c.phone AS customer_phone, c.country AS customer_country
       FROM reservations r
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       JOIN customers c ON c.id = r.customer_id
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 8`
  ).all();
  res.json({
    stats: {
      total_vehicles: Number(vStats.total_vehicles || 0),
      published_vehicles: Number(vStats.published_vehicles || 0),
      total_models: Number(vStats.total_models || 0),
      available_vehicles: Number(vStats.available_vehicles || 0),
      rented_vehicles: Number(vStats.rented_vehicles || 0),
      reserved_vehicles: Number(vStats.reserved_vehicles || 0),
      maintenance_vehicles: Number(vStats.maintenance_vehicles || 0),
      total_reservations: Number(rStats.total_reservations || 0),
      pending_reservations: Number(rStats.pending_reservations || 0),
      confirmed_reservations: Number(rStats.confirmed_reservations || 0),
      ongoing_reservations: Number(rStats.ongoing_reservations || 0),
      completed_reservations: Number(rStats.completed_reservations || 0),
      cancelled_reservations: Number(rStats.cancelled_reservations || 0),
      monthly_revenue: Number(monthlyRevRow.rev || 0),
      total_revenue: Number(totalRevRow.rev || 0),
      total_customers: Number(customerCountRow.c || 0)
    },
    monthly_reservations,
    status_breakdown,
    recent_reservations: recentRows.map(hydrateReservation),
    integrations: getIntegrationHealth()
  });
});
app.get("/api/admin/hotels-riads", requireAdmin, (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ hotels_riads: getHotelsRiads() });
});
app.post("/api/admin/hotels-riads", requireAdmin, (req, res) => {
  const name = String(req.body?.name || "").trim();
  const category = String(req.body?.category || "").trim();
  const area = String(req.body?.area || "Marrakech").trim();
  const address = String(req.body?.address || "").trim();
  const lat = req.body?.latitude !== void 0 && req.body?.latitude !== "" ? Number(req.body.latitude) : null;
  const lng = req.body?.longitude !== void 0 && req.body?.longitude !== "" ? Number(req.body.longitude) : null;
  if (!name || category !== "Hotels & Resorts" && category !== "Riads") {
    res.status(400).json({ error: "Nom et cat\xE9gorie valides (Hotels & Resorts ou Riads) requis." });
    return;
  }
  try {
    const id = addHotelRiad(name, category, area, address, Number.isFinite(lat) ? lat : null, Number.isFinite(lng) ? lng : null);
    res.status(201).json({ ok: true, id, hotels_riads: getHotelsRiads() });
  } catch (err) {
    res.status(400).json({ error: err?.message?.includes("UNIQUE") ? "Ce nom existe d\xE9j\xE0." : "Erreur lors de l\u2019ajout." });
  }
});
app.put("/api/admin/hotels-riads/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const name = String(req.body?.name || "").trim();
  const category = String(req.body?.category || "").trim();
  const area = String(req.body?.area || "Marrakech").trim();
  const address = String(req.body?.address || "").trim();
  const lat = req.body?.latitude !== void 0 && req.body?.latitude !== "" ? Number(req.body.latitude) : null;
  const lng = req.body?.longitude !== void 0 && req.body?.longitude !== "" ? Number(req.body.longitude) : null;
  if (!Number.isInteger(id) || id <= 0 || !name || category !== "Hotels & Resorts" && category !== "Riads") {
    res.status(400).json({ error: "Identifiant, nom et cat\xE9gorie valides requis." });
    return;
  }
  try {
    updateHotelRiad(id, name, category, area, address, Number.isFinite(lat) ? lat : null, Number.isFinite(lng) ? lng : null);
    res.json({ ok: true, hotels_riads: getHotelsRiads() });
  } catch (err) {
    res.status(400).json({ error: err?.message?.includes("UNIQUE") ? "Ce nom existe d\xE9j\xE0." : "Erreur lors de la modification." });
  }
});
app.delete("/api/admin/hotels-riads/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Identifiant invalide." });
    return;
  }
  deleteHotelRiad(id);
  res.json({ ok: true, hotels_riads: getHotelsRiads() });
});
app.get("/api/admin/vehicles", requireAdmin, (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const pickupDate = typeof req.query.pickup_date === "string" ? req.query.pickup_date.trim() : "";
  const returnDate = typeof req.query.return_date === "string" ? req.query.return_date.trim() : "";
  const rows = db.prepare("SELECT * FROM vehicles ORDER BY display_order ASC, id ASC").all();
  const transMap = getVehicleTransmissionsMap(rows.map((r) => Number(r.id)));
  const vehicles = rows.map(
    (row) => enrichVehicleWithInventory(row, transMap, pickupDate || void 0, returnDate || void 0, false)
  );
  res.json({ vehicles });
});
app.put("/api/admin/vehicles/order", requireAdmin, (req, res) => {
  const orderedIds = req.body?.ordered_ids;
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    res.status(400).json({ error: "Liste ordered_ids requise pour r\xE9organiser les voitures." });
    return;
  }
  const cleanIds = orderedIds.map(Number);
  if (cleanIds.some((id) => !Number.isInteger(id) || id <= 0)) {
    res.status(400).json({ error: "Identifiants de v\xE9hicules invalides." });
    return;
  }
  reorderVehiclesByIds(cleanIds);
  const rows = db.prepare("SELECT * FROM vehicles ORDER BY display_order ASC, id ASC").all();
  const transMap = getVehicleTransmissionsMap(rows.map((r) => Number(r.id)));
  const vehicles = rows.map(
    (row) => enrichVehicleWithInventory(row, transMap, void 0, void 0, false)
  );
  res.json({ ok: true, vehicles });
});
app.patch("/api/admin/vehicles/:id/order", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const position = req.body?.position;
  if (!Number.isInteger(id) || id <= 0 || typeof position !== "string" && typeof position !== "number") {
    res.status(400).json({ error: "Identifiant v\xE9hicule et position valides requis." });
    return;
  }
  const moved = moveVehicleToPosition(id, position);
  if (!moved) {
    res.status(404).json({ error: "V\xE9hicule ou position introuvable." });
    return;
  }
  const rows = db.prepare("SELECT * FROM vehicles ORDER BY display_order ASC, id ASC").all();
  const transMap = getVehicleTransmissionsMap(rows.map((r) => Number(r.id)));
  const vehicles = rows.map(
    (row) => enrichVehicleWithInventory(row, transMap, void 0, void 0, false)
  );
  res.json({ ok: true, vehicles });
});
app.get("/api/admin/vehicles/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const pickupDate = typeof req.query.pickup_date === "string" ? req.query.pickup_date.trim() : "";
  const returnDate = typeof req.query.return_date === "string" ? req.query.return_date.trim() : "";
  const row = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(id);
  if (!row) {
    res.status(404).json({ error: "V\xE9hicule introuvable." });
    return;
  }
  const transMap = getVehicleTransmissionsMap([id]);
  const vehicle = enrichVehicleWithInventory(
    row,
    transMap,
    pickupDate || void 0,
    returnDate || void 0,
    false
  );
  const maintenance_schedules = db.prepare("SELECT * FROM maintenance_schedules WHERE vehicle_id = ? ORDER BY start_date DESC").all(id);
  const reservations = db.prepare(
    `SELECT r.*, c.full_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
                v.name AS vehicle_name, v.images_json AS vehicle_images_json, v.transmission AS vehicle_default_transmission
         FROM reservations r
         JOIN customers c ON c.id = r.customer_id
         JOIN vehicles v ON v.id = r.vehicle_id
         WHERE r.vehicle_id = ?
         ORDER BY r.pickup_date DESC`
  ).all(id).map(hydrateReservation);
  res.json({ vehicle, maintenance_schedules, reservations });
});
function parseTransmissionsPayload(rawList) {
  if (!Array.isArray(rawList)) return {};
  const validStatuses = /* @__PURE__ */ new Set(["available", "reserved", "rented", "maintenance"]);
  const items = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const tName = parseTransmissionParam(item.transmission);
    if (!tName) {
      return { error: "Transmission invalide dans la configuration." };
    }
    const enabled = Boolean(item.enabled);
    const price = Number(item.daily_price ?? 0);
    const qtyRaw = item.total_quantity;
    const qty = qtyRaw === void 0 || qtyRaw === null || qtyRaw === "" ? enabled ? 1 : 0 : Number(qtyRaw);
    if (!Number.isFinite(price) || price < 0 || enabled && price <= 0) {
      return { error: `Le prix journalier pour ${tName} doit \xEAtre sup\xE9rieur \xE0 0.` };
    }
    if (!Number.isInteger(qty) || qty < 0 || qty > 1e4) {
      return { error: `La quantit\xE9 totale pour ${tName} doit \xEAtre un entier entre 0 et 10 000.` };
    }
    const rawStatus = String(item.status || "available");
    const status = validStatuses.has(rawStatus) ? rawStatus : "available";
    const images = Array.isArray(item.images) ? item.images.map(String).filter(Boolean) : void 0;
    items.push({
      transmission: tName,
      enabled,
      daily_price: price,
      total_quantity: qty,
      status,
      images
    });
  }
  if (items.length > 0 && !items.some((i) => i.enabled)) {
    return { error: "Au moins une transmission (Manuelle ou Automatique) doit \xEAtre activ\xE9e." };
  }
  return { items };
}
app.post("/api/admin/vehicles", requireAdmin, (req, res) => {
  const b = req.body || {};
  const name = String(b.name || "").trim();
  const brand = String(b.brand || "").trim();
  const model = String(b.model || "").trim();
  const parsedTrans = parseTransmissionsPayload(b.transmissions);
  if (parsedTrans.error) {
    res.status(400).json({ error: parsedTrans.error });
    return;
  }
  let transItems = parsedTrans.items;
  if (!transItems || transItems.length === 0) {
    const dailyPrice = Number(b.daily_price);
    const totalQuantity = b.total_quantity === void 0 || b.total_quantity === null || b.total_quantity === "" ? 1 : Number(b.total_quantity);
    const primaryTrans = parseTransmissionParam(b.transmission) || "Manuelle";
    const otherTrans = primaryTrans === "Manuelle" ? "Automatique" : "Manuelle";
    if (!Number.isFinite(dailyPrice) || dailyPrice <= 0) {
      res.status(400).json({ error: "Nom, marque et prix journalier positif requis." });
      return;
    }
    if (!Number.isInteger(totalQuantity) || totalQuantity < 0 || totalQuantity > 1e4) {
      res.status(400).json({ error: "Le nombre total de voitures doit \xEAtre un entier valide (0 \xE0 10 000)." });
      return;
    }
    transItems = [
      {
        transmission: primaryTrans,
        enabled: true,
        daily_price: dailyPrice,
        total_quantity: totalQuantity,
        status: String(b.status || "available") || "available",
        images: []
      },
      {
        transmission: otherTrans,
        enabled: false,
        daily_price: dailyPrice,
        total_quantity: 0,
        status: "available",
        images: []
      }
    ];
  }
  if (!name || !brand) {
    res.status(400).json({ error: "Nom et marque du v\xE9hicule requis." });
    return;
  }
  const enabledItems = transItems.filter((i) => i.enabled);
  const summaryPrice = Math.min(...enabledItems.map((i) => i.daily_price));
  const summaryTrans = enabledItems[0].transmission;
  const summaryQty = enabledItems.reduce((s, i) => s + i.total_quantity, 0);
  if (b.featured && b.active !== false) {
    const featuredCount = db.prepare("SELECT COUNT(*) as c FROM vehicles WHERE featured = 1 AND active = 1").get().c;
    if (featuredCount >= 8) {
      res.status(400).json({
        error: "Maximum 8 v\xE9hicules peuvent \xEAtre mis en vedette sur la page d\u2019accueil. D\xE9s\xE9lectionnez-en un autre d\u2019abord."
      });
      return;
    }
  }
  const images = Array.isArray(b.images) ? b.images : [];
  const createdId = db.transaction(() => {
    const nextOrder = db.prepare("SELECT COALESCE(MAX(display_order), 0) as max_order FROM vehicles").get().max_order + 1;
    const info = db.prepare(
      `INSERT INTO vehicles
          (slug, name, brand, model, year, category, daily_price, transmission, fuel_type, seats, doors, air_conditioning, luggage_capacity, insurance_info, description_fr, description_en, description_ar, status, license_plate, featured, active, total_quantity, display_order, images_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      slugify(name),
      name,
      brand,
      model || name,
      Number(b.year || 2026),
      String(b.category || "\xC9conomique"),
      summaryPrice,
      summaryTrans,
      String(b.fuel_type || "Diesel"),
      Number(b.seats || 5),
      Number(b.doors || 4),
      b.air_conditioning === false ? 0 : 1,
      Number(b.luggage_capacity || 3),
      String(b.insurance_info || "Assurance responsabilit\xE9 civile incluse"),
      String(b.description_fr || ""),
      String(b.description_en || b.description_fr || ""),
      String(b.description_ar || ""),
      String(b.status || "available"),
      String(b.license_plate || ""),
      b.featured ? 1 : 0,
      b.active === false ? 0 : 1,
      summaryQty,
      nextOrder,
      JSON.stringify(images)
    );
    const newId = Number(info.lastInsertRowid);
    upsertVehicleTransmissions(newId, transItems);
    const preserveMaint = new Set(
      transItems.filter((t) => t.status === "maintenance").map((t) => t.transmission)
    );
    syncVehicleAvailabilityAndStatus(
      newId,
      preserveMaint.size > 0 ? preserveMaint : void 0
    );
    if (b.target_position !== void 0 && b.target_position !== null && b.target_position !== "") {
      moveVehicleToPosition(newId, b.target_position);
    }
    return newId;
  })();
  const created = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(createdId);
  const transMap = getVehicleTransmissionsMap([createdId]);
  res.status(201).json({
    vehicle: enrichVehicleWithInventory(created, transMap, void 0, void 0, false)
  });
});
app.put("/api/admin/vehicles/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "V\xE9hicule introuvable." });
    return;
  }
  const b = req.body || {};
  const existingTransMap = getVehicleTransmissionsMap([id]);
  const current = hydrateVehicle(existing, existingTransMap.get(id));
  const parsedTrans = parseTransmissionsPayload(b.transmissions);
  if (parsedTrans.error) {
    res.status(400).json({ error: parsedTrans.error });
    return;
  }
  const hasExplicitTransFields = b.transmissions !== void 0 || b.daily_price !== void 0 || b.transmission !== void 0 || b.total_quantity !== void 0 || b.status !== void 0;
  let totalQuantity = b.total_quantity === void 0 || b.total_quantity === null || b.total_quantity === "" ? current.total_quantity ?? 1 : Number(b.total_quantity);
  if (!parsedTrans.items) {
    if (!Number.isInteger(totalQuantity) || totalQuantity < 0 || totalQuantity > 1e4) {
      res.status(400).json({ error: "Le nombre total de voitures doit \xEAtre un entier valide (0 \xE0 10 000)." });
      return;
    }
  } else {
    totalQuantity = parsedTrans.items.filter((t) => t.enabled).reduce((s, t) => s + t.total_quantity, 0);
  }
  const nextFeatured = Boolean(b.featured ?? current.featured);
  const nextActive = Boolean(b.active ?? current.active);
  if (nextFeatured && nextActive && !(current.featured && current.active)) {
    const featuredCount = db.prepare("SELECT COUNT(*) as c FROM vehicles WHERE featured = 1 AND active = 1 AND id != ?").get(id).c;
    if (featuredCount >= 8) {
      res.status(400).json({
        error: "Maximum 8 v\xE9hicules peuvent \xEAtre mis en vedette sur la page d\u2019accueil. D\xE9s\xE9lectionnez-en un autre d\u2019abord."
      });
      return;
    }
  }
  const images = Array.isArray(b.images) ? b.images : current.images;
  db.transaction(() => {
    db.prepare(
      `UPDATE vehicles SET
         name = ?, brand = ?, model = ?, year = ?, category = ?, daily_price = ?,
         transmission = ?, fuel_type = ?, seats = ?, doors = ?, air_conditioning = ?,
         luggage_capacity = ?, insurance_info = ?, description_fr = ?,
         description_en = ?, description_ar = ?, status = ?, license_plate = ?,
         featured = ?, active = ?, total_quantity = ?, images_json = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      String(b.name ?? current.name).trim(),
      String(b.brand ?? current.brand).trim(),
      String(b.model ?? current.model).trim(),
      Number(b.year ?? current.year),
      String(b.category ?? current.category),
      Number(b.daily_price ?? current.daily_price),
      String(b.transmission ?? current.transmission),
      String(b.fuel_type ?? current.fuel_type),
      Number(b.seats ?? current.seats),
      Number(b.doors ?? current.doors),
      b.air_conditioning ?? current.air_conditioning ? 1 : 0,
      Number(b.luggage_capacity ?? current.luggage_capacity),
      String(b.insurance_info ?? current.insurance_info),
      String(b.description_fr ?? current.description_fr),
      String(b.description_en ?? current.description_en),
      String(b.description_ar ?? current.description_ar),
      String(b.status ?? current.status),
      String(b.license_plate ?? current.license_plate),
      b.featured ?? current.featured ? 1 : 0,
      b.active ?? current.active ? 1 : 0,
      totalQuantity,
      JSON.stringify(images),
      id
    );
    const preserveMaint = /* @__PURE__ */ new Set();
    if (parsedTrans.items && parsedTrans.items.length > 0) {
      upsertVehicleTransmissions(id, parsedTrans.items);
      for (const t of parsedTrans.items) {
        if (t.status === "maintenance") preserveMaint.add(t.transmission);
      }
      syncVehicleAvailabilityAndStatus(id, preserveMaint.size > 0 ? preserveMaint : void 0);
    } else if (hasExplicitTransFields) {
      const targetTrans = parseTransmissionParam(b.transmission) || current.transmission;
      const prevOpts = current.transmissions || [];
      const hasExplicitQty = b.total_quantity !== void 0 && b.total_quantity !== null && b.total_quantity !== "";
      const mapped = ["Manuelle", "Automatique"].map((tName) => {
        const prev = prevOpts.find((p) => p.transmission === tName);
        if (tName === targetTrans) {
          return {
            transmission: tName,
            enabled: true,
            daily_price: Number(b.daily_price ?? prev?.daily_price ?? current.daily_price),
            total_quantity: hasExplicitQty ? Number(b.total_quantity) : prev?.total_quantity ?? 1,
            status: String(b.status ?? prev?.status ?? "available") || "available",
            images: prev?.images ?? []
          };
        }
        return {
          transmission: tName,
          enabled: prev?.enabled ?? false,
          daily_price: prev?.daily_price ?? Number(b.daily_price ?? current.daily_price),
          total_quantity: prev?.total_quantity ?? 0,
          status: prev?.status ?? "available",
          images: prev?.images ?? []
        };
      });
      upsertVehicleTransmissions(id, mapped);
      if (b.status === "maintenance") {
        preserveMaint.add(targetTrans);
      }
      syncVehicleAvailabilityAndStatus(id, preserveMaint.size > 0 ? preserveMaint : void 0);
    }
    if (b.target_position !== void 0 && b.target_position !== null && b.target_position !== "") {
      moveVehicleToPosition(id, b.target_position);
    }
  })();
  const updated = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(id);
  const transMap = getVehicleTransmissionsMap([id]);
  res.json({
    vehicle: enrichVehicleWithInventory(updated, transMap, void 0, void 0, false)
  });
});
app.delete("/api/admin/vehicles/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT id, name, brand, images_json FROM vehicles WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "V\xE9hicule introuvable." });
    return;
  }
  const activeCount = db.prepare(
    `SELECT COUNT(*) as c FROM reservations WHERE vehicle_id = ? AND status IN ('pending', 'confirmed', 'ongoing')`
  ).get(id).c;
  if (activeCount > 0) {
    res.status(409).json({
      error: "Impossible de supprimer un v\xE9hicule ayant des r\xE9servations actives. Annulez ou terminez-les d\u2019abord."
    });
    return;
  }
  let firstImage = "";
  try {
    const parsed = JSON.parse(String(existing.images_json || "[]"));
    if (Array.isArray(parsed) && parsed.length > 0) firstImage = String(parsed[0]);
  } catch {
    firstImage = "";
  }
  db.transaction(() => {
    db.prepare(
      `UPDATE reservations
       SET archived_vehicle_name = CASE WHEN archived_vehicle_name = '' THEN ? ELSE archived_vehicle_name END,
           archived_vehicle_brand = CASE WHEN archived_vehicle_brand = '' THEN ? ELSE archived_vehicle_brand END,
           archived_vehicle_image = CASE WHEN archived_vehicle_image = '' THEN ? ELSE archived_vehicle_image END,
           vehicle_id = NULL
       WHERE vehicle_id = ?`
    ).run(existing.name, existing.brand, firstImage, id);
    db.prepare("DELETE FROM maintenance_schedules WHERE vehicle_id = ?").run(id);
    db.prepare("DELETE FROM vehicle_availability WHERE vehicle_id = ?").run(id);
    db.prepare("DELETE FROM vehicle_transmissions WHERE vehicle_id = ?").run(id);
    db.prepare("DELETE FROM vehicles WHERE id = ?").run(id);
  })();
  normalizeVehicleDisplayOrders();
  res.json({ ok: true });
});
app.post(
  "/api/admin/vehicles/:id/photos",
  requireAdmin,
  vehiclePhotoUpload.array("photos", 8),
  (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(id);
    if (!existing) {
      res.status(404).json({ error: "V\xE9hicule introuvable." });
      return;
    }
    const files = req.files || [];
    if (files.length === 0) {
      res.status(400).json({ error: "Aucune photo valide s\xE9lectionn\xE9e." });
      return;
    }
    const rawTrans = typeof req.query.transmission === "string" ? req.query.transmission.trim() : "";
    const targetTrans = parseTransmissionParam(rawTrans);
    if (rawTrans && !targetTrans) {
      res.status(400).json({ error: "Type de transmission invalide pour l\u2019upload photo." });
      return;
    }
    const newUrls = files.map((f) => `/uploads/vehicles/${f.filename}`);
    const transList = getVehicleTransmissionsMap([id]).get(id) || [];
    const current = hydrateVehicle(existing, transList);
    if (targetTrans) {
      const existingTrans = transList.find((t) => t.transmission === targetTrans);
      if (existingTrans) {
        const merged = [...existingTrans.images, ...newUrls];
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = ?, updated_at = datetime('now') WHERE vehicle_id = ? AND transmission = ?`
        ).run(JSON.stringify(merged), id, targetTrans);
      } else {
        db.prepare(
          `INSERT INTO vehicle_transmissions (vehicle_id, transmission, enabled, daily_price, total_quantity, status, images_json)
           VALUES (?, ?, 1, ?, ?, ?, ?)`
        ).run(id, targetTrans, current.daily_price, current.total_quantity ?? 1, current.status, JSON.stringify(newUrls));
      }
      recomputeVehicleSummaryFromTransmissions(id);
    } else {
      const merged = [...current.images, ...newUrls];
      db.prepare(`UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`).run(
        JSON.stringify(merged),
        id
      );
    }
    const updated = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(id);
    const updatedTransMap = getVehicleTransmissionsMap([id]);
    res.json({
      vehicle: enrichVehicleWithInventory(updated, updatedTransMap, void 0, void 0, false),
      added: newUrls
    });
  }
);
app.post("/api/admin/vehicles/:id/maintenance", requireAdmin, (req, res) => {
  const vehicleId = Number(req.params.id);
  const title = String(req.body?.title || "").trim();
  const startDate = String(req.body?.start_date || "").trim();
  const endDate = String(req.body?.end_date || "").trim();
  const status = String(req.body?.status || "scheduled");
  const cost = Number(req.body?.cost || 0);
  const notes = String(req.body?.notes || "").trim();
  const rawTrans = String(req.body?.transmission || "").trim();
  const targetTrans = parseTransmissionParam(rawTrans) || "";
  if (rawTrans && !targetTrans) {
    res.status(400).json({ error: "Type de transmission invalide." });
    return;
  }
  if (!title || !startDate || !endDate || calculateRentalDays(startDate, endDate) === null) {
    res.status(400).json({ error: "Titre et p\xE9riode de maintenance valides requis." });
    return;
  }
  const info = db.prepare(
    `INSERT INTO maintenance_schedules (vehicle_id, transmission, title, start_date, end_date, status, cost, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(vehicleId, targetTrans, title, startDate, endDate, status, cost, notes);
  syncVehicleAvailabilityAndStatus(vehicleId);
  const created = db.prepare("SELECT * FROM maintenance_schedules WHERE id = ?").get(Number(info.lastInsertRowid));
  res.status(201).json({ maintenance: created });
});
app.put("/api/admin/maintenance/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM maintenance_schedules WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Entretien introuvable." });
    return;
  }
  const status = String(req.body?.status || existing.status);
  const cost = req.body?.cost !== void 0 ? Number(req.body.cost) : void 0;
  const notes = req.body?.notes !== void 0 ? String(req.body.notes) : void 0;
  db.prepare(
    `UPDATE maintenance_schedules
     SET status = ?,
         cost = COALESCE(?, cost),
         notes = COALESCE(?, notes)
     WHERE id = ?`
  ).run(status, cost ?? null, notes ?? null, id);
  syncVehicleAvailabilityAndStatus(existing.vehicle_id);
  const updated = db.prepare("SELECT * FROM maintenance_schedules WHERE id = ?").get(id);
  res.json({ maintenance: updated });
});
app.delete("/api/admin/maintenance/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT vehicle_id FROM maintenance_schedules WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Entretien introuvable." });
    return;
  }
  db.prepare("DELETE FROM maintenance_schedules WHERE id = ?").run(id);
  syncVehicleAvailabilityAndStatus(existing.vehicle_id);
  res.json({ ok: true });
});
app.get("/api/admin/reservations", requireAdmin, (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();
  const status = String(req.query.status || "").trim();
  const vehicleId = req.query.vehicle_id ? Number(req.query.vehicle_id) : 0;
  const dateFrom = String(req.query.date_from || "").trim();
  const dateTo = String(req.query.date_to || "").trim();
  const conditions = [];
  const params = [];
  if (q) {
    conditions.push(
      `(LOWER(r.reference) LIKE ? OR LOWER(c.full_name) LIKE ? OR LOWER(c.phone) LIKE ? OR LOWER(c.email) LIKE ?)`
    );
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (status && status !== "all") {
    conditions.push("r.status = ?");
    params.push(status);
  }
  if (vehicleId > 0) {
    conditions.push("r.vehicle_id = ?");
    params.push(vehicleId);
  }
  if (dateFrom) {
    conditions.push("r.return_date >= ?");
    params.push(dateFrom);
  }
  if (dateTo) {
    conditions.push("r.pickup_date <= ?");
    params.push(dateTo);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = db.prepare(
    `SELECT r.*,
              COALESCE(v.name, NULLIF(r.archived_vehicle_name, ''), 'V\xE9hicule archiv\xE9') AS vehicle_name,
              COALESCE(v.brand, NULLIF(r.archived_vehicle_brand, ''), '') AS vehicle_brand,
              COALESCE(v.images_json, CASE WHEN r.archived_vehicle_image != '' THEN json_array(r.archived_vehicle_image) ELSE '[]' END) AS vehicle_images_json,
              COALESCE(v.license_plate, '') AS vehicle_plate,
              COALESCE(v.transmission, NULLIF(r.transmission, ''), '') AS vehicle_default_transmission,
              c.full_name AS customer_name, c.email AS customer_email, c.phone AS customer_phone, c.country AS customer_country,
              COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.reservation_id = r.id AND p.status = 'completed'), 0) AS amount_paid
       FROM reservations r
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       JOIN customers c ON c.id = r.customer_id
       ${whereClause}
       ORDER BY r.created_at DESC, r.id DESC`
  ).all(...params);
  res.json({ reservations: rows.map(hydrateReservation) });
});
app.get("/api/admin/reservations/:id", requireAdmin, (req, res) => {
  const reservation = getReservationFullById(Number(req.params.id));
  if (!reservation) {
    res.status(404).json({ error: "R\xE9servation introuvable." });
    return;
  }
  res.json({ reservation });
});
app.patch("/api/admin/reservations/:id/status", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const nextStatus = String(req.body?.status || "");
  if (!["pending", "confirmed", "ongoing", "completed", "cancelled"].includes(nextStatus)) {
    res.status(400).json({ error: "Statut de r\xE9servation invalide." });
    return;
  }
  const current = getReservationFullById(id);
  if (!current) {
    res.status(404).json({ error: "R\xE9servation introuvable." });
    return;
  }
  const txResult = db.transaction(() => {
    if (["pending", "confirmed", "ongoing"].includes(nextStatus)) {
      if (!current.vehicle_id) {
        return {
          ok: false,
          error: "Ce v\xE9hicule n\u2019est plus au catalogue actif ; assignez un v\xE9hicule actif avant de r\xE9activer cette r\xE9servation.",
          status: 409
        };
      }
      const targetTrans = parseTransmissionParam(current.transmission);
      const conflict = checkDbVehicleAvailability(
        current.vehicle_id,
        current.pickup_date,
        current.return_date,
        id,
        targetTrans
      );
      if (!conflict.available) {
        return {
          ok: false,
          error: "Capacit\xE9 insuffisante ou conflit de maintenance sur ces dates pour ce mod\xE8le.",
          status: 409
        };
      }
    }
    db.prepare(`UPDATE reservations SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
      nextStatus,
      id
    );
    if (current.vehicle_id) {
      syncVehicleAvailabilityAndStatus(current.vehicle_id);
    }
    return { ok: true };
  })();
  if (!txResult.ok) {
    res.status(txResult.status).json({ error: txResult.error });
    return;
  }
  let notifications = [];
  if (nextStatus === "confirmed" || nextStatus === "cancelled") {
    notifications = await dispatchReservationStatusNotification(
      {
        reservationId: id,
        reference: current.reference,
        customerName: current.customer_name || "",
        customerEmail: current.customer_email || "",
        customerPhone: current.customer_phone || "",
        vehicleName: current.vehicle_name || "",
        transmission: current.transmission || "",
        pickupDate: current.pickup_date,
        returnDate: current.return_date,
        pickupLocation: current.pickup_location,
        returnLocation: current.return_location,
        totalPrice: current.total_price,
        statusLabel: STATUS_LABELS_FR[nextStatus]
      },
      nextStatus === "confirmed" ? "reservation_confirmed" : "reservation_cancelled"
    );
  }
  const updated = getReservationFullById(id);
  res.json({ reservation: updated, notifications });
});
app.put("/api/admin/reservations/:id", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const current = getReservationFullById(id);
  if (!current) {
    res.status(404).json({ error: "R\xE9servation introuvable." });
    return;
  }
  const b = req.body || {};
  const vehicleId = Number(b.vehicle_id ?? current.vehicle_id);
  const rawTransmission = b.transmission !== void 0 ? String(b.transmission).trim() : "";
  const requestedTrans = parseTransmissionParam(rawTransmission);
  if (b.transmission !== void 0 && rawTransmission && !requestedTrans) {
    res.status(400).json({ error: "Type de transmission invalide." });
    return;
  }
  const pickupDate = String(b.pickup_date ?? current.pickup_date).trim();
  const returnDate = String(b.return_date ?? current.return_date).trim();
  const pickupTime = String(b.pickup_time ?? current.pickup_time ?? "10:00").trim() || "10:00";
  const returnTime = String(b.return_time ?? current.return_time ?? "10:00").trim() || "10:00";
  const pickupLocation = String(b.pickup_location ?? current.pickup_location).trim();
  const returnLocation = String(b.return_location ?? current.return_location).trim();
  const notes = String(b.notes ?? current.notes).trim();
  if (!isValidTime24(pickupTime) || !isValidTime24(returnTime)) {
    res.status(400).json({ error: "Format d\u2019heure invalide (format 24h HH:MM requis)." });
    return;
  }
  const days = calculateRentalDays(pickupDate, returnDate, pickupTime, returnTime);
  if (days === null) {
    res.status(400).json({ error: "La date et l\u2019heure de retour doivent \xEAtre post\xE9rieures au d\xE9part." });
    return;
  }
  const settings = getWebsiteSettings();
  const locationPricing = calculateLocationFees(
    pickupLocation,
    returnLocation,
    settings.delivery_locations,
    {
      airportEnabled: settings.airport_delivery_enabled,
      airportFallbackFee: settings.airport_delivery_fee,
      hotelEnabled: settings.hotel_delivery_enabled,
      hotelFallbackFee: settings.hotel_delivery_fee
    }
  );
  const txResult = db.transaction(() => {
    const vehRow = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(vehicleId);
    if (!vehRow) {
      return { ok: false, error: "V\xE9hicule introuvable.", status: 404 };
    }
    const transList = getVehicleTransmissionsMap([vehicleId]).get(vehicleId) || [];
    const hydratedVeh = hydrateVehicle(vehRow, transList);
    const currentTrans = parseTransmissionParam(current.transmission);
    const enabledOpts = transList.filter((t) => t.enabled);
    const targetTrans = requestedTrans || (currentTrans && enabledOpts.some((o) => o.transmission === currentTrans) ? currentTrans : enabledOpts[0]?.transmission || hydratedVeh.transmission);
    const transOpt = transList.find((t) => t.transmission === targetTrans);
    if (transOpt && !transOpt.enabled) {
      return {
        ok: false,
        error: "Cette transmission est d\xE9sactiv\xE9e pour ce v\xE9hicule.",
        status: 400
      };
    }
    if (["pending", "confirmed", "ongoing"].includes(current.status)) {
      const conflict = checkDbVehicleAvailability(vehicleId, pickupDate, returnDate, id, targetTrans);
      if (!conflict.available) {
        return {
          ok: false,
          error: "Ce v\xE9hicule est indisponible sur la nouvelle p\xE9riode s\xE9lectionn\xE9e.",
          status: 409
        };
      }
    }
    const dailyRate = b.daily_rate !== void 0 ? Number(b.daily_rate) : transOpt?.daily_price ?? hydratedVeh.daily_price;
    let insDaily = 0;
    if (current.days_count > 0) {
      if (current.insurance_original_price && current.insurance_original_price > 0) {
        insDaily = current.insurance_original_price / current.days_count;
      } else {
        insDaily = (current.insurance_price + (current.insurance_discount_amount || 0)) / current.days_count;
      }
    }
    const breakdown = calculatePriceBreakdown({
      dailyPrice: dailyRate,
      days,
      insuranceDailyPrice: insDaily,
      insuranceName: current.insurance_name,
      deliveryFee: locationPricing.totalLocationFee,
      extras: current.extras.map((e) => ({
        id: e.id,
        code: e.code,
        name: e.name,
        price: e.price,
        pricing_type: e.pricing_type
      }))
    });
    db.prepare(
      `UPDATE reservations
       SET vehicle_id = ?, transmission = ?, pickup_date = ?, return_date = ?, pickup_time = ?, return_time = ?, pickup_location = ?, return_location = ?,
           pickup_fee = ?, return_fee = ?, delivery_fee = ?,
           days_count = ?, daily_rate = ?, base_price = ?, discount_percent = ?, discount_amount = ?,
           insurance_price = ?, insurance_original_price = ?, insurance_discount_percent = ?, insurance_discount_amount = ?,
           extras_json = ?, extras_price = ?, total_price = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      vehicleId,
      targetTrans,
      pickupDate,
      returnDate,
      pickupTime,
      returnTime,
      pickupLocation,
      returnLocation,
      locationPricing.pickupFee,
      locationPricing.effectiveReturnFee,
      breakdown.deliveryFee,
      breakdown.days,
      breakdown.dailyRate,
      breakdown.basePrice,
      breakdown.discountPercent,
      breakdown.discountAmount,
      breakdown.insurancePrice,
      breakdown.insuranceOriginalPrice,
      breakdown.insuranceDiscountPercent,
      breakdown.insuranceDiscountAmount,
      JSON.stringify(breakdown.extrasItems),
      breakdown.extrasPrice,
      breakdown.totalPrice,
      notes,
      id
    );
    if (current.vehicle_id) {
      syncVehicleAvailabilityAndStatus(current.vehicle_id);
    }
    if (vehicleId && vehicleId !== current.vehicle_id) {
      syncVehicleAvailabilityAndStatus(vehicleId);
    }
    return { ok: true };
  })();
  if (!txResult.ok) {
    res.status(txResult.status).json({ error: txResult.error });
    return;
  }
  const updated = getReservationFullById(id);
  const notifications = await dispatchReservationStatusNotification(
    {
      reservationId: id,
      reference: updated.reference,
      customerName: updated.customer_name || "",
      customerEmail: updated.customer_email || "",
      customerPhone: updated.customer_phone || "",
      vehicleName: updated.vehicle_name || "",
      transmission: updated.transmission || "",
      pickupDate: updated.pickup_date,
      returnDate: updated.return_date,
      pickupLocation: updated.pickup_location,
      returnLocation: updated.return_location,
      totalPrice: updated.total_price,
      statusLabel: STATUS_LABELS_FR[updated.status]
    },
    "reservation_modified"
  );
  res.json({ reservation: getReservationFullById(id), notifications });
});
app.post("/api/admin/reservations/:id/payments", requireAdmin, (req, res) => {
  const reservationId = Number(req.params.id);
  const current = getReservationFullById(reservationId);
  if (!current) {
    res.status(404).json({ error: "R\xE9servation introuvable." });
    return;
  }
  const amount = Number(req.body?.amount);
  const method = String(req.body?.method || "Esp\xE8ces").trim();
  const referenceNote = String(req.body?.reference_note || "").trim();
  if (!Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: "Veuillez saisir un montant valide en MAD." });
    return;
  }
  db.prepare(
    `INSERT INTO payments (reservation_id, amount, currency, method, status, reference_note)
     VALUES (?, ?, 'MAD', ?, 'completed', ?)`
  ).run(reservationId, amount, method, referenceNote);
  const sumRow = db.prepare(
    `SELECT COALESCE(SUM(amount), 0) AS total_paid FROM payments WHERE reservation_id = ? AND status = 'completed'`
  ).get(reservationId);
  let payStatus = "unpaid";
  if (sumRow.total_paid >= current.total_price) payStatus = "paid";
  else if (sumRow.total_paid > 0) payStatus = "partial";
  db.prepare(`UPDATE reservations SET payment_status = ?, updated_at = datetime('now') WHERE id = ?`).run(
    payStatus,
    reservationId
  );
  res.status(201).json({ reservation: getReservationFullById(reservationId) });
});
app.get("/api/admin/calendar", requireAdmin, (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const vehRows = db.prepare("SELECT * FROM vehicles ORDER BY display_order ASC, name ASC").all();
  const transMap = getVehicleTransmissionsMap(vehRows.map((r) => Number(r.id)));
  const vehicles = vehRows.map(
    (row) => enrichVehicleWithInventory(row, transMap, void 0, void 0, false)
  );
  const reservations = db.prepare(
    `SELECT r.*,
                COALESCE(v.name, NULLIF(r.archived_vehicle_name, ''), 'V\xE9hicule archiv\xE9') AS vehicle_name,
                COALESCE(v.images_json, CASE WHEN r.archived_vehicle_image != '' THEN json_array(r.archived_vehicle_image) ELSE '[]' END) AS vehicle_images_json,
                COALESCE(v.transmission, NULLIF(r.transmission, ''), '') AS vehicle_default_transmission,
                c.full_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email
         FROM reservations r
         LEFT JOIN vehicles v ON v.id = r.vehicle_id
         JOIN customers c ON c.id = r.customer_id
         ORDER BY r.pickup_date ASC`
  ).all().map(hydrateReservation);
  const maintenance = db.prepare(
    `SELECT m.*, v.name AS vehicle_name
       FROM maintenance_schedules m
       JOIN vehicles v ON v.id = m.vehicle_id
       ORDER BY m.start_date ASC`
  ).all();
  res.json({ vehicles, reservations, maintenance });
});
app.get("/api/admin/customers", requireAdmin, (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();
  const where = q ? `WHERE LOWER(c.full_name) LIKE ? OR LOWER(c.email) LIKE ? OR LOWER(c.phone) LIKE ? OR LOWER(c.country) LIKE ?` : "";
  const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`] : [];
  const rows = db.prepare(
    `SELECT c.*,
              COUNT(r.id) AS total_bookings,
              COALESCE(SUM(CASE WHEN r.status != 'cancelled' THEN r.total_price ELSE 0 END), 0) AS total_spent,
              (SELECT r2.pickup_date FROM reservations r2 WHERE r2.customer_id = c.id ORDER BY r2.created_at DESC LIMIT 1) AS last_reservation_date,
              (SELECT r2.status FROM reservations r2 WHERE r2.customer_id = c.id ORDER BY r2.created_at DESC LIMIT 1) AS last_reservation_status
       FROM customers c
       LEFT JOIN reservations r ON r.customer_id = c.id
       ${where}
       GROUP BY c.id
       ORDER BY c.created_at DESC`
  ).all(...params);
  res.json({ customers: rows });
});
app.get("/api/admin/customers/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const customer = db.prepare(
    `SELECT c.*,
              COUNT(r.id) AS total_bookings,
              COALESCE(SUM(CASE WHEN r.status != 'cancelled' THEN r.total_price ELSE 0 END), 0) AS total_spent
       FROM customers c
       LEFT JOIN reservations r ON r.customer_id = c.id
       WHERE c.id = ?
       GROUP BY c.id`
  ).get(id);
  if (!customer) {
    res.status(404).json({ error: "Client introuvable." });
    return;
  }
  const reservations = db.prepare(
    `SELECT r.*,
                COALESCE(v.name, NULLIF(r.archived_vehicle_name, ''), 'V\xE9hicule archiv\xE9') AS vehicle_name,
                COALESCE(v.images_json, CASE WHEN r.archived_vehicle_image != '' THEN json_array(r.archived_vehicle_image) ELSE '[]' END) AS vehicle_images_json,
                COALESCE(v.transmission, NULLIF(r.transmission, ''), '') AS vehicle_default_transmission,
                c.full_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email
         FROM reservations r
         LEFT JOIN vehicles v ON v.id = r.vehicle_id
         JOIN customers c ON c.id = r.customer_id
         WHERE r.customer_id = ?
         ORDER BY r.created_at DESC`
  ).all(id).map(hydrateReservation);
  res.json({ customer, reservations });
});
app.put("/api/admin/customers/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Client introuvable." });
    return;
  }
  const b = req.body || {};
  db.prepare(
    `UPDATE customers
     SET full_name = ?, email = ?, phone = ?, country = ?, driver_license_number = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    String(b.full_name ?? existing.full_name).trim(),
    String(b.email ?? existing.email).trim().toLowerCase(),
    String(b.phone ?? existing.phone).trim(),
    String(b.country ?? existing.country).trim(),
    String(b.driver_license_number ?? existing.driver_license_number).trim(),
    String(b.notes ?? existing.notes).trim(),
    id
  );
  const updated = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
  res.json({ customer: updated });
});
app.get("/api/admin/documents/:filename", requireAdmin, (req, res) => {
  const safeName = path2.basename(String(req.params.filename || ""));
  const filePath = path2.join(DOCUMENT_UPLOADS_DIR, safeName);
  if (!fs2.existsSync(filePath)) {
    res.status(404).json({ error: "Document introuvable." });
    return;
  }
  res.sendFile(filePath);
});
app.get("/api/admin/settings", requireAdmin, (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const settings = getWebsiteSettings();
  const insurance_options = db.prepare("SELECT * FROM insurance_options ORDER BY sort_order ASC, id ASC").all().map((r) => ({ ...r, active: Boolean(r.active) }));
  const additional_services = db.prepare("SELECT * FROM additional_services ORDER BY sort_order ASC, id ASC").all().map((r) => ({ ...r, active: Boolean(r.active) }));
  res.json({
    settings,
    insurance_options,
    additional_services,
    integrations: getIntegrationHealth()
  });
});
var ALLOWED_SETTING_KEYS = /* @__PURE__ */ new Set([
  "agency_name",
  "slogan",
  "logo_url",
  "phone",
  "whatsapp",
  "email",
  "address",
  "city",
  "google_maps_url",
  "opening_hours",
  "facebook_url",
  "instagram_url",
  "currency",
  "rate_eur",
  "rate_usd",
  "rate_gbp",
  "supported_languages",
  "min_rental_days",
  "deposit_amount_mad",
  "cancellation_policy_fr",
  "cancellation_policy_en",
  "cancellation_policy_ar",
  "rental_conditions_fr",
  "rental_conditions_en",
  "rental_conditions_ar",
  "airport_delivery_enabled",
  "airport_delivery_fee",
  "hotel_delivery_enabled",
  "hotel_delivery_fee",
  "locations",
  "delivery_locations"
]);
var URL_SETTING_KEYS = /* @__PURE__ */ new Set(["google_maps_url", "facebook_url", "instagram_url"]);
var POSITIVE_RATE_KEYS = /* @__PURE__ */ new Set(["rate_eur", "rate_usd", "rate_gbp"]);
var NON_NEGATIVE_NUM_KEYS = /* @__PURE__ */ new Set([
  "min_rental_days",
  "deposit_amount_mad",
  "airport_delivery_fee",
  "hotel_delivery_fee"
]);
var BOOLEAN_SETTING_KEYS = /* @__PURE__ */ new Set(["airport_delivery_enabled", "hotel_delivery_enabled"]);
app.put("/api/admin/settings", requireAdmin, (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const payload = req.body && typeof req.body === "object" ? req.body : {};
  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  try {
    const entries = [];
    let syncedActiveLocations = null;
    for (const [k, raw] of Object.entries(payload)) {
      if (!ALLOWED_SETTING_KEYS.has(k) || raw === void 0 || raw === null) continue;
      if (BOOLEAN_SETTING_KEYS.has(k)) {
        const boolVal = raw === true || raw === "true" || raw === 1 || raw === "1";
        entries.push([k, boolVal ? "true" : "false"]);
      } else if (POSITIVE_RATE_KEYS.has(k)) {
        const num = Number(typeof raw === "string" ? raw.replace(",", ".") : raw);
        if (!Number.isFinite(num) || num <= 0) {
          res.status(400).json({ error: `Taux de change invalide pour ${k}.` });
          return;
        }
        entries.push([k, String(num)]);
      } else if (NON_NEGATIVE_NUM_KEYS.has(k)) {
        const num = Number(typeof raw === "string" ? raw.replace(",", ".") : raw);
        if (!Number.isFinite(num) || num < 0) {
          res.status(400).json({ error: `Valeur num\xE9rique invalide pour ${k}.` });
          return;
        }
        entries.push([k, String(num)]);
      } else if (URL_SETTING_KEYS.has(k)) {
        let str = String(raw).trim();
        if (str && str !== "#" && !/^https?:\/\//i.test(str) && !str.startsWith("/")) {
          str = `https://${str}`;
        }
        entries.push([k, str]);
      } else if (k === "delivery_locations") {
        if (!Array.isArray(raw)) continue;
        const cleaned = [];
        for (let idx = 0; idx < raw.length; idx++) {
          const item = raw[idx];
          if (!item || typeof item.name !== "string" || !item.name.trim()) continue;
          const rawFee = item.fee === void 0 || item.fee === null || item.fee === "" ? 0 : item.fee;
          const parsedFee = Number(typeof rawFee === "string" ? rawFee.replace(",", ".") : rawFee);
          if (!Number.isFinite(parsedFee) || parsedFee < 0 || parsedFee > 1e5) {
            res.status(400).json({ error: `Tarif de lieu invalide pour ${item.name.trim()}.` });
            return;
          }
          const validType = item.type === "Agence" || item.type === "A\xE9roport" || item.type === "H\xF4tel" || item.type === "Gare" || item.type === "Ville" ? item.type : "A\xE9roport";
          cleaned.push({
            id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `loc-${Date.now()}-${idx}`,
            name: item.name.trim(),
            type: validType,
            fee: Math.round(parsedFee),
            active: Boolean(item.active)
          });
        }
        entries.push(["delivery_locations", JSON.stringify(cleaned)]);
        syncedActiveLocations = cleaned.filter((l) => l.active).map((l) => l.name);
        const hotelLoc = cleaned.find((l) => l.type === "H\xF4tel");
        if (hotelLoc && !("hotel_delivery_fee" in payload)) {
          entries.push(["hotel_delivery_fee", String(hotelLoc.fee)]);
        }
      } else if (k === "locations" || k === "supported_languages") {
        if (Array.isArray(raw)) {
          entries.push([k, JSON.stringify(raw)]);
        }
      } else {
        entries.push([k, typeof raw === "string" ? raw.trim() : JSON.stringify(raw)]);
      }
    }
    if ("hotel_delivery_fee" in payload && !("delivery_locations" in payload)) {
      const hotelFeeEntry = entries.find(([k]) => k === "hotel_delivery_fee");
      if (hotelFeeEntry) {
        const feeNum = Math.round(Number(hotelFeeEntry[1]) || 0);
        const currentSettings = getWebsiteSettings();
        const updatedLocations = currentSettings.delivery_locations.map(
          (loc) => loc.type === "H\xF4tel" ? { ...loc, fee: feeNum } : loc
        );
        entries.push(["delivery_locations", JSON.stringify(updatedLocations)]);
      }
    }
    if (syncedActiveLocations !== null) {
      const idx = entries.findIndex(([k]) => k === "locations");
      const serialized = JSON.stringify(syncedActiveLocations);
      if (idx >= 0) {
        entries[idx] = ["locations", serialized];
      } else {
        entries.push(["locations", serialized]);
      }
    }
    const tx = db.transaction(() => {
      for (const [k, v] of entries) {
        upsert.run(k, v);
      }
    });
    tx();
    res.json({ settings: getWebsiteSettings() });
  } catch (err) {
    console.error("Failed to save admin settings:", err);
    res.status(500).json({ error: "Impossible de sauvegarder les param\xE8tres." });
  }
});
app.post(
  "/api/admin/settings/logo",
  requireAdmin,
  vehiclePhotoUpload.single("logo"),
  (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: "Aucun fichier logo valide fourni." });
      return;
    }
    const logoUrl = `/uploads/vehicles/${req.file.filename}`;
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at)
       VALUES ('logo_url', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    ).run(logoUrl);
    res.json({ logo_url: logoUrl, settings: getWebsiteSettings() });
  }
);
app.post("/api/admin/insurance-options", requireAdmin, (req, res) => {
  const b = req.body || {};
  const code = slugify(String(b.name_fr || "ins")).slice(0, 24);
  const info = db.prepare(
    `INSERT INTO insurance_options
        (code, name_fr, name_en, name_ar, description_fr, description_en, description_ar, daily_price, coverage_details, active, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    code,
    String(b.name_fr || "").trim(),
    String(b.name_en || b.name_fr || "").trim(),
    String(b.name_ar || "").trim(),
    String(b.description_fr || "").trim(),
    String(b.description_en || b.description_fr || "").trim(),
    String(b.description_ar || "").trim(),
    Number(b.daily_price || 0),
    String(b.coverage_details || "").trim(),
    b.active === false ? 0 : 1,
    Number(b.sort_order || 10)
  );
  const item = db.prepare("SELECT * FROM insurance_options WHERE id = ?").get(Number(info.lastInsertRowid));
  res.status(201).json({ option: { ...item, active: Boolean(item.active) } });
});
app.put("/api/admin/insurance-options/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};
  db.prepare(
    `UPDATE insurance_options
     SET name_fr = ?, name_en = ?, name_ar = ?, description_fr = ?, description_en = ?, description_ar = ?,
         daily_price = ?, coverage_details = ?, active = ?
     WHERE id = ?`
  ).run(
    String(b.name_fr || "").trim(),
    String(b.name_en || b.name_fr || "").trim(),
    String(b.name_ar || "").trim(),
    String(b.description_fr || "").trim(),
    String(b.description_en || b.description_fr || "").trim(),
    String(b.description_ar || "").trim(),
    Number(b.daily_price || 0),
    String(b.coverage_details || "").trim(),
    b.active === false ? 0 : 1,
    id
  );
  const item = db.prepare("SELECT * FROM insurance_options WHERE id = ?").get(id);
  res.json({ option: { ...item, active: Boolean(item.active) } });
});
app.delete("/api/admin/insurance-options/:id", requireAdmin, (req, res) => {
  db.prepare("DELETE FROM insurance_options WHERE id = ?").run(Number(req.params.id));
  res.json({ ok: true });
});
app.post("/api/admin/additional-services", requireAdmin, (req, res) => {
  const b = req.body || {};
  const code = slugify(String(b.name_fr || "svc")).slice(0, 24);
  const info = db.prepare(
    `INSERT INTO additional_services
        (code, name_fr, name_en, name_ar, description_fr, description_en, description_ar, price, pricing_type, active, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    code,
    String(b.name_fr || "").trim(),
    String(b.name_en || b.name_fr || "").trim(),
    String(b.name_ar || "").trim(),
    String(b.description_fr || "").trim(),
    String(b.description_en || b.description_fr || "").trim(),
    String(b.description_ar || "").trim(),
    Number(b.price || 0),
    b.pricing_type === "flat" ? "flat" : "per_day",
    b.active === false ? 0 : 1,
    Number(b.sort_order || 10)
  );
  const item = db.prepare("SELECT * FROM additional_services WHERE id = ?").get(Number(info.lastInsertRowid));
  res.status(201).json({ service: { ...item, active: Boolean(item.active) } });
});
app.put("/api/admin/additional-services/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};
  db.prepare(
    `UPDATE additional_services
     SET name_fr = ?, name_en = ?, name_ar = ?, description_fr = ?, description_en = ?, description_ar = ?,
         price = ?, pricing_type = ?, active = ?
     WHERE id = ?`
  ).run(
    String(b.name_fr || "").trim(),
    String(b.name_en || b.name_fr || "").trim(),
    String(b.name_ar || "").trim(),
    String(b.description_fr || "").trim(),
    String(b.description_en || b.description_fr || "").trim(),
    String(b.description_ar || "").trim(),
    Number(b.price || 0),
    b.pricing_type === "flat" ? "flat" : "per_day",
    b.active === false ? 0 : 1,
    id
  );
  const item = db.prepare("SELECT * FROM additional_services WHERE id = ?").get(id);
  res.json({ service: { ...item, active: Boolean(item.active) } });
});
app.delete("/api/admin/additional-services/:id", requireAdmin, (req, res) => {
  db.prepare("DELETE FROM additional_services WHERE id = ?").run(Number(req.params.id));
  res.json({ ok: true });
});
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Route API introuvable." });
});
app.use("/api", (err, _req, res, _next) => {
  res.status(400).json({ error: err?.message || "Requ\xEAte invalide." });
});
app.get("/robots.txt", (req, res) => {
  const origin = resolveRequestOrigin(req);
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.send(buildRobotsTxt(origin));
});
app.get("/sitemap.xml", (req, res) => {
  const origin = resolveRequestOrigin(req);
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=1800");
  res.send(buildSitemapXml(origin, db));
});
function resolveDistDir() {
  const candidates = [
    path2.resolve(process.cwd(), "dist"),
    path2.resolve(process.cwd(), "..", "dist")
  ];
  for (const dir of candidates) {
    if (fs2.existsSync(path2.join(dir, "index.html"))) {
      return dir;
    }
  }
  return candidates[0];
}
function attachProductionStaticAndSpa() {
  const distDir = resolveDistDir();
  const distIndexPath = path2.join(distDir, "index.html");
  if (fs2.existsSync(distDir)) {
    app.use(express.static(distDir, { index: false }));
  }
  app.get("*", (req, res, next) => {
    if (!shouldHandleSeoHtmlRequest(req)) {
      return next();
    }
    const redirectTarget = getCanonicalRedirectTarget(req.path);
    if (redirectTarget) {
      const qs = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
      return res.redirect(301, `${redirectTarget}${qs}`);
    }
    if (!fs2.existsSync(distIndexPath)) {
      return next();
    }
    const rawHtml = fs2.readFileSync(distIndexPath, "utf-8");
    const { html, route, notFound } = renderSeoHtml(rawHtml, req, db);
    if (!route.indexable || notFound) {
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
    }
    res.status(notFound ? 404 : 200).setHeader("Content-Type", "text/html; charset=utf-8").send(html);
  });
}
if (isVercelRuntime2) {
  attachProductionStaticAndSpa();
}
async function startServer() {
  const PORT = Number(process.env.PORT) || 3e3;
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const viteReady = createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    viteReady.catch((err) => {
      console.error("Failed to initialize Vite dev server:", err);
    });
    app.use(async (req, res, next) => {
      if (!shouldHandleSeoHtmlRequest(req)) {
        return next();
      }
      let vite = null;
      try {
        const redirectTarget = getCanonicalRedirectTarget(req.path);
        if (redirectTarget) {
          const qs = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
          return res.redirect(301, `${redirectTarget}${qs}`);
        }
        vite = await viteReady;
        const indexPath = path2.resolve(process.cwd(), "index.html");
        const rawHtml = fs2.readFileSync(indexPath, "utf-8");
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const { html, route, notFound } = renderSeoHtml(transformed, req, db);
        if (!route.indexable || notFound) {
          res.setHeader("X-Robots-Tag", "noindex, nofollow");
        }
        res.status(notFound ? 404 : 200).setHeader("Content-Type", "text/html; charset=utf-8").end(html);
      } catch (err) {
        if (vite) vite.ssrFixStacktrace(err);
        next(err);
      }
    });
    app.use((req, res, next) => {
      viteReady.then((vite) => vite.middlewares(req, res, next)).catch(next);
    });
  } else {
    attachProductionStaticAndSpa();
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`BN.LOC server running on http://0.0.0.0:${PORT}`);
  });
}
var isDirectExecution = !isVercelRuntime2 && typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(path2.resolve(process.argv[1])).href;
if (isDirectExecution) {
  startServer();
}
var server_default = app;
export {
  app,
  server_default as default
};
