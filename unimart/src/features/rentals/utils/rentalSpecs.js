import { parseSpecifications } from './rentalDetails';

export const FUEL_POLICIES = {
  full_to_full: {
    key: 'full_to_full',
    label: 'Full-to-Full',
    title: 'Full-to-Full Fuel Policy',
    help: 'Delivered with a full tank of fuel; renter must refill before return.',
  },
  same_to_same: {
    key: 'same_to_same',
    label: 'Same-to-Same',
    title: 'Same-to-Same Fuel Policy',
    help: 'Return the vehicle with the same fuel level as at pickup.',
  },
  included: {
    key: 'included',
    label: 'Fuel Included',
    title: 'Fuel Included',
    help: 'Fuel is included in the daily rental rate within the included distance.',
  },
};

export function normalizePaidAddon(addon, index = 0) {
  if (!addon || typeof addon !== 'object') return null;
  const name = typeof addon.name === 'string' ? addon.name.trim() : '';
  const pricePerDay = Number(addon.pricePerDay);
  const maxQty = Math.max(1, Math.min(20, Number.parseInt(addon.maxQty, 10) || 1));
  if (!name || !Number.isFinite(pricePerDay) || pricePerDay < 0) return null;
  return {
    id: typeof addon.id === 'string' && addon.id.trim() ? addon.id.trim() : `addon_${index + 1}`,
    name,
    pricePerDay: Math.round(pricePerDay * 100) / 100,
    maxQty,
  };
}

export function serializeRentalMeta(meta) {
  const payload = {
    __unimartRentalMeta: 1,
    specsText: typeof meta.specsText === 'string' ? meta.specsText.trim() : '',
    securityDeposit:
      meta.securityDeposit !== null && meta.securityDeposit !== undefined && Number.isFinite(Number(meta.securityDeposit))
        ? Number(meta.securityDeposit)
        : null,
    mileageLimitEnabled: Boolean(meta.mileageLimitEnabled),
    includedKmPerDay:
      meta.mileageLimitEnabled && Number.isFinite(Number(meta.includedKmPerDay)) && Number(meta.includedKmPerDay) > 0
        ? Math.round(Number(meta.includedKmPerDay))
        : null,
    extraKmRate:
      meta.mileageLimitEnabled && Number.isFinite(Number(meta.extraKmRate)) && Number(meta.extraKmRate) >= 0
        ? Math.round(Number(meta.extraKmRate) * 100) / 100
        : null,
    minDays: Math.max(1, Number.parseInt(meta.minDays, 10) || 1),
    maxDays: Math.max(1, Number.parseInt(meta.maxDays, 10) || 7),
    transmission: typeof meta.transmission === 'string' ? meta.transmission.trim() : '',
    fuelPolicy: FUEL_POLICIES[meta.fuelPolicy] ? meta.fuelPolicy : 'full_to_full',
    capacitySpec: typeof meta.capacitySpec === 'string' ? meta.capacitySpec.trim() : '',
    returnRule: typeof meta.returnRule === 'string' ? meta.returnRule.trim() : '',
    freeItems: Array.isArray(meta.freeItems)
      ? meta.freeItems.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean)
      : [],
    paidAddons: Array.isArray(meta.paidAddons)
      ? meta.paidAddons.map((addon, idx) => normalizePaidAddon(addon, idx)).filter(Boolean)
      : [],
    requireApproval: meta.requireApproval !== false,
  };

  if (payload.maxDays < payload.minDays) {
    payload.maxDays = payload.minDays;
  }

  return JSON.stringify(payload);
}

export function parseRentalMeta(specifications, rental = null) {
  const raw = typeof specifications === 'string' ? specifications.trim() : '';
  const isEquipment = rental?.itemType === 'EQUIPMENT';

  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.__unimartRentalMeta === 1) {
        const minDays = Math.max(1, Number.parseInt(parsed.minDays, 10) || 1);
        const maxDays = Math.max(minDays, Number.parseInt(parsed.maxDays, 10) || 7);
        const paidAddons = Array.isArray(parsed.paidAddons)
          ? parsed.paidAddons.map((addon, idx) => normalizePaidAddon(addon, idx)).filter(Boolean)
          : [];
        const freeItems = Array.isArray(parsed.freeItems)
          ? parsed.freeItems.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean)
          : [];
        const mileageLimitEnabled = Boolean(parsed.mileageLimitEnabled);
        return {
          isStructured: true,
          specsText: typeof parsed.specsText === 'string' ? parsed.specsText.trim() : '',
          securityDeposit:
            parsed.securityDeposit !== null &&
            parsed.securityDeposit !== undefined &&
            Number.isFinite(Number(parsed.securityDeposit))
              ? Number(parsed.securityDeposit)
              : null,
          mileageLimitEnabled,
          includedKmPerDay:
            mileageLimitEnabled && Number.isFinite(Number(parsed.includedKmPerDay))
              ? Number(parsed.includedKmPerDay)
              : null,
          extraKmRate:
            mileageLimitEnabled && Number.isFinite(Number(parsed.extraKmRate))
              ? Number(parsed.extraKmRate)
              : null,
          minDays,
          maxDays,
          transmission: typeof parsed.transmission === 'string' ? parsed.transmission.trim() : '',
          fuelPolicy: FUEL_POLICIES[parsed.fuelPolicy] ? parsed.fuelPolicy : 'full_to_full',
          capacitySpec: typeof parsed.capacitySpec === 'string' ? parsed.capacitySpec.trim() : '',
          returnRule: typeof parsed.returnRule === 'string' ? parsed.returnRule.trim() : '',
          freeItems,
          paidAddons,
          requireApproval: parsed.requireApproval !== false,
        };
      }
    } catch {
      // Fall back to legacy plain-text specification parser below
    }
  }

  const legacy = parseSpecifications(raw);
  const findLegacy = (label) =>
    legacy.labelled.find((item) => item.label.toLowerCase() === label.toLowerCase())?.value ?? '';

  return {
    isStructured: false,
    specsText: raw,
    securityDeposit: null,
    mileageLimitEnabled: false,
    includedKmPerDay: null,
    extraKmRate: null,
    minDays: 1,
    maxDays: 30,
    transmission: isEquipment ? '' : findLegacy('Transmission'),
    fuelPolicy: 'full_to_full',
    capacitySpec: isEquipment ? findLegacy('Capacity') || legacy.features.join(', ') : '',
    returnRule: '',
    freeItems: [],
    paidAddons: [],
    requireApproval: true,
  };
}
