/**
 * PlotBy Price Formatter
 * Formats property prices in Indian real estate notation (Lakhs and Crores).
 *
 * Rules:
 * | Stored amount | Display format |
 * | 200000        | ₹2 Lakh        |
 * | 500000        | ₹5 Lakh        |
 * | 1500000       | ₹15 Lakh       |
 * | 7500000       | ₹75 Lakh       |
 * | 10000000      | ₹1 Cr          |
 * | 20000000      | ₹2 Cr          |
 * | 200000000     | ₹20 Cr         |
 *
 * Additional examples:
 * - 25000000      -> ₹2.5 Cr
 * - 7550000       -> ₹75.5 Lakh
 * - 12500000      -> ₹1.25 Cr
 */

/**
 * Format a numeric amount into Indian real estate format (Lakhs / Crores).
 *
 * @param {number|string|null|undefined} value - Raw stored numeric amount
 * @param {object} [options]
 * @param {boolean} [options.compact] - Use 'L' instead of 'Lakh'
 * @param {string} [options.fallback] - Fallback text if invalid/null
 * @returns {string}
 */
export function formatPriceInLakhsCrores(value, options = {}) {
  const fallback = options.fallback ?? 'Price unavailable';

  if (value === null || value === undefined || value === '') {
    return fallback;
  }

  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    return fallback;
  }

  if (amount === 0) {
    return '₹0';
  }

  const isNegative = amount < 0;
  const absAmount = Math.abs(amount);
  const prefix = isNegative ? '-₹' : '₹';

  // 1 Crore = 10,000,000 (10^7)
  if (absAmount >= 10000000) {
    const crValue = absAmount / 10000000;
    // Format up to 2 decimal places and strip unnecessary trailing zeros
    const rounded = Number(crValue.toFixed(2));
    const formatted = rounded.toLocaleString('en-IN', {
      maximumFractionDigits: 2,
    });
    return `${prefix}${formatted} Cr`;
  }

  // 1 Lakh = 100,000 (10^5)
  if (absAmount >= 100000) {
    const lakhValue = absAmount / 100000;
    const rounded = Number(lakhValue.toFixed(2));
    const formatted = rounded.toLocaleString('en-IN', {
      maximumFractionDigits: 2,
    });
    const unit = options.compact ? 'L' : 'Lakh';
    return `${prefix}${formatted} ${unit}`;
  }

  // Amounts under 1 Lakh: standard Indian comma grouping
  return `${prefix}${Math.round(absAmount).toLocaleString('en-IN')}`;
}

/** Compact Indian units without converting a mixed Crore/Lakh amount to a
 * decimal crore (for example, 17,600,000 -> ₹1 Cr 76 Lakh). */
export function formatCompactIndianCurrency(value, fallback = 'Price unavailable') {
  if (value === null || value === undefined || value === '') return fallback;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return fallback;
  if (amount === 0) return '₹0';
  const sign = amount < 0 ? '-₹' : '₹';
  const absAmount = Math.abs(amount);
  if (absAmount >= 100000 && absAmount < 10000000) {
    const lakh = Number((absAmount / 100000).toFixed(2));
    return `${sign}${lakh.toLocaleString('en-IN', { maximumFractionDigits: 2 })} Lakh`;
  }
  if (absAmount < 100000) {
    if (absAmount >= 1000) {
      const thousand = Number((absAmount / 1000).toFixed(2));
      return `${sign}${thousand.toLocaleString('en-IN', { maximumFractionDigits: 2 })} Thousand`;
    }
    return `${sign}${Math.round(absAmount).toLocaleString('en-IN')}`;
  }
  let remaining = Math.abs(amount);
  const parts = [];
  const crore = Math.floor(remaining / 10000000);
  remaining -= crore * 10000000;
  const lakh = Math.floor(remaining / 100000);
  remaining -= lakh * 100000;
  const thousand = Math.floor(remaining / 1000);
  remaining -= thousand * 1000;
  if (crore) parts.push(`${crore.toLocaleString('en-IN')} Cr`);
  if (lakh) parts.push(`${lakh.toLocaleString('en-IN')} Lakh`);
  if (thousand) parts.push(`${thousand.toLocaleString('en-IN')} Thousand`);
  if (remaining) parts.push(remaining.toLocaleString('en-IN'));
  return `${sign}${parts.join(' ') || '0'}`;
}

const hasNumericValue = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));

export function formatEnquiryBudgetRange(min, max) {
  const minimum = hasNumericValue(min) ? formatCompactIndianCurrency(min) : null;
  const maximum = hasNumericValue(max) ? formatCompactIndianCurrency(max) : null;
  if (minimum && maximum) return `${minimum} – ${maximum}`;
  return minimum || maximum || 'Any budget';
}

export function formatEnquiryAreaRange(min, max, unit) {
  const minimum = hasNumericValue(min) ? Number(min).toLocaleString('en-IN') : null;
  const maximum = hasNumericValue(max) ? Number(max).toLocaleString('en-IN') : null;
  const normalizedUnit = String(unit || '').trim().toLowerCase().replace(/[.\s]/g, '');
  const displayUnit = normalizedUnit.includes('acre') ? 'acre'
    : normalizedUnit.includes('guntha') || normalizedUnit.includes('gunta') ? 'guntha'
      : 'sqft';
  if (minimum && maximum) return `${minimum}–${maximum} ${displayUnit}`;
  if (minimum || maximum) return `${minimum || maximum} ${displayUnit}`;
  return 'Any area';
}

/**
 * Format rate per square foot separately from total property price.
 *
 * @param {number|string|null|undefined} value
 * @param {string} [fallback]
 * @returns {string}
 */
export function formatRatePerSqft(value, fallback = 'Not provided') {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }

  const rate = Number(value);
  if (!Number.isFinite(rate)) {
    return fallback;
  }

  return `₹${Math.round(rate).toLocaleString('en-IN')} / sq ft`;
}

export default formatPriceInLakhsCrores;
