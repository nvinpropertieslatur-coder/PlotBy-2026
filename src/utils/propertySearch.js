const numberOrNull = value => String(value ?? '').trim() === '' ? null : Number(value);
const priceOf = property => {
  const price = Number(property.total_amount ?? property.finalAmount);
  return Number.isFinite(price) ? price : null;
};
const areaInSquareFeet = property => {
  const area = Number(property.total_area ?? property.areaSqft);
  if (!Number.isFinite(area)) return null;
  const unit = String(property.area_unit || '').trim().toLowerCase();
  if (unit === 'acre' || unit === 'acres') return area * 43560;
  if (['gunta', 'guntha', 'gunthas'].includes(unit)) return area * 1089;
  return area;
};
const locationText = property => [
  property.address, property.city, property.pincode, property.locality,
  property.agriculture_details?.state, property.agriculture_details?.town,
].filter(Boolean).join(' ').toLowerCase();
const isAgricultureProperty = property => {
  if (property.source_table === 'agricultural_properties') return true;
  return String(property.property_type || property.type || '').replace(/[\s_-]/g, '').toLowerCase() === 'agriculturalland';
};
const titleFor = property => property.title || property.property_title || property.property_name || 'Property';

export const isVerifiedAvailablePlot = property => {
  const verification = String(
    property.verification_status || property.verificationStatus || ''
  ).trim().toLowerCase();
  const listingStatus = String(property.status || '').trim().toLowerCase();

  return (
    (verification === 'verified' || verification === 'approved') &&
    ![
      'sold',
      'sold_out',
      'unavailable',
      'archived',
      'deleted',
      'inactive',
      'draft',
    ].includes(listingStatus)
  );
};

export function filterAndSortProperties(properties, filters) {
  const searchTerm = filters.query.trim().toLowerCase();
  const minPrice = numberOrNull(filters.minPrice);
  const maxPrice = numberOrNull(filters.maxPrice);
  const minimumArea = numberOrNull(filters.minArea);
  const maximumArea = numberOrNull(filters.maxArea);
  return properties.filter(property => {
    const agriculture = isAgricultureProperty(property);
    if (!agriculture && !isVerifiedAvailablePlot(property)) return false;
    const price = priceOf(property);
    const area = areaInSquareFeet(property);
    if (filters.propertyType === 'agriculture' && !agriculture) return false;
    if (filters.propertyType === 'regular' && agriculture) return false;
    if (searchTerm && !`${titleFor(property)} ${locationText(property)} ${property.contact_name || ''} ${property.agent_full_name || ''}`.toLowerCase().includes(searchTerm)) return false;
    if (minPrice !== null && (!Number.isFinite(minPrice) || price === null || price < minPrice)) return false;
    if (maxPrice !== null && (!Number.isFinite(maxPrice) || price === null || price > maxPrice)) return false;
    if (minimumArea !== null && (!Number.isFinite(minimumArea) || area === null || area < minimumArea)) return false;
    if (maximumArea !== null && (!Number.isFinite(maximumArea) || area === null || area > maximumArea)) return false;
    return true;
  }).sort((left, right) => {
    if (filters.sort === 'price-asc' || filters.sort === 'price-desc') {
      const first = priceOf(left), second = priceOf(right);
      if (first === null && second === null) return 0;
      if (first === null) return 1;
      if (second === null) return -1;
      return filters.sort === 'price-asc' ? first - second : second - first;
    }
    return new Date(right.created_at || 0).getTime() - new Date(left.created_at || 0).getTime();
  });
}
