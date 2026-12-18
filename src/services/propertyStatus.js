export function getVerificationStatus(property) {
  const value = String(property?.verification_status || '').trim().toLowerCase();
  if (value === 'verified' || value === 'approved') return 'verified';
  if (value === 'rejected') return 'rejected';
  if (['unverified', 'pending', 'pending_verification', 'in_progress', ''].includes(value)) return 'unverified';
  return value;
}

export function getListingStatus(property) {
  if (!property) return '';
  const isAgriculture = property.source_table === 'agricultural_properties'
    || String(property.property_type || property.propertyType || '').replace(/[\s_-]/g, '').toLowerCase() === 'agriculturalland';
  const value = String(isAgriculture ? property.listing_status : property.status || '').trim().toLowerCase();
  if (value === 'sold' || value === 'sold_out') return 'sold_out';
  if (['active', 'archived', 'inactive', 'draft'].includes(value)) return value;
  return '';
}

export function listingStatusLabel(status) {
  const value = String(status || '').toLowerCase();
  if (value === 'sold' || value === 'sold_out') return 'Sold Out';
  if (value === 'active') return 'Active';
  if (value === 'archived') return 'Archived';
  return value ? value.replaceAll('_', ' ') : '';
}

export function verificationStatusLabel(status) {
  const value = String(status || '').toLowerCase();
  if (value === 'verified' || value === 'approved') return 'Verified';
  if (value === 'rejected') return 'Rejected';
  if (value === 'pending' || value === 'pending_verification' || value === 'in_progress') return 'Pending Verification';
  return 'Unverified';
}

export function getDisplayPropertyStatus(property) {
  const verification = getVerificationStatus(property);
  if (verification === 'rejected') return 'rejected';
  if (verification !== 'verified') return 'unverified';
  const listing = getListingStatus(property);
  // Verification is the primary profile/detail badge. Keep terminal listing
  // states visible, but don't label a verified active listing as "Active".
  return ['sold_out', 'archived'].includes(listing) ? listing : 'verified';
}
