export function verificationStatus(property) {
  if (!Object.prototype.hasOwnProperty.call(property, 'verification_status')) return 'unverified';
  const status = String(property.verification_status || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (['verified', 'approved'].includes(status)) return 'verified';
  if (status === 'rejected') return 'rejected';
  if (['', 'pending', 'pending_verification', 'in_progress', 'unverified', 'not_verified'].includes(status)) return 'unverified';
  return null;
}

export function listingStatus(property) {
  if (!['properties', 'agricultural_properties'].includes(property.source_table)) return null;
  const field = property.source_table === 'agricultural_properties' ? 'listing_status' : 'status';
  if (!Object.prototype.hasOwnProperty.call(property, field)) return null;
  return String(property[field] || '').trim().toLowerCase() || null;
}

export function isArchived(property) {
  return listingStatus(property) === 'archived';
}

export function isSold(property) {
  return ['sold', 'sold_out'].includes(listingStatus(property));
}

export function matchesPropertyCategory(property, category) {
  if (category === 'all') return true;
  if (['unverified', 'verified', 'rejected'].includes(category)) return verificationStatus(property) === category;
  if (category === 'active') return listingStatus(property) === 'active';
  if (category === 'sold') return isSold(property);
  if (category === 'archived') return isArchived(property);
  return false;
}

export function getManagementActionOptions(property) {
  const isAgriculture = property.source_table === 'agricultural_properties';
  const field = isAgriculture ? 'listing_status' : 'status';
  const hasListingStatus = Object.prototype.hasOwnProperty.call(property, field);
  const hasVerificationColumn = property.source_table === 'agricultural_properties' || Object.prototype.hasOwnProperty.call(property, 'verification_status');
  const verified = verificationStatus(property) === 'verified';
  const currentListingStatus = listingStatus(property);
  const missingListingStatusReason = 'This property table has no listing status field.';
  return [
    { id: 'verify', supported: hasVerificationColumn, reason: hasVerificationColumn ? '' : 'Apply the supplied regular-property verification migration first.' },
    { id: 'reject', supported: hasVerificationColumn, reason: hasVerificationColumn ? '' : 'Apply the supplied regular-property verification migration first.' },
    { id: 'sold', supported: hasListingStatus && verified, reason: !hasListingStatus ? missingListingStatusReason : !verified ? 'Only verified properties can be marked as Sold Out.' : '' },
    { id: 'archive', supported: hasListingStatus && (isAgriculture || verified), reason: !hasListingStatus ? missingListingStatusReason : !isAgriculture && !verified ? 'Only verified properties can be archived.' : '' },
    ...(hasListingStatus && currentListingStatus === 'sold' && (isAgriculture || verified) ? [{ id: 'activate', supported: true, reason: '' }] : []),
    { id: 'delete', supported: true, reason: '' },
  ];
}

export function getDashboardStatistics(properties) {
  return properties.reduce((stats, property) => {
    stats.total += 1;
    if (property.source_table === 'agricultural_properties') stats.agricultural += 1;
    else stats.plots += 1;
    const verification = verificationStatus(property);
    if (verification === 'unverified') stats.unverified += 1;
    if (verification === 'verified') stats.verified += 1;
    if (verification === 'rejected') stats.rejected += 1;
    if (listingStatus(property) === 'active') stats.active += 1;
    if (isSold(property)) stats.sold += 1;
    if (isArchived(property)) stats.archived += 1;
    return stats;
  }, { total: 0, plots: 0, agricultural: 0, unverified: 0, verified: 0, rejected: 0, active: 0, sold: 0, archived: 0 });
}

export function getTitle(property) {
  return property.title || property.property_title || property.property_name || property.address || property.city || `Property ${String(property.id).slice(0, 8)}`;
}

export function getType(property) {
  if (property.source_table === 'agricultural_properties') return 'Farm / Agricultural Land';
  return String(property.property_type || property.property_category || 'Plot');
}

export function getLocation(property) {
  return [property.address, property.city, property.pincode].filter(Boolean).join(', ') || 'Location not provided';
}

export function getContact(property) {
  return {
    name: property.owner_name || property.property_owner_name || property.agent_full_name || property.contact_name || 'Not provided',
    phone: property.agent_contact_number || property.contact_number || 'Not provided',
  };
}

export function friendlyStatus(status) {
  const names = {
    pending: 'Unverified', pending_verification: 'Unverified', in_progress: 'Unverified',
    verified: 'Verified', approved: 'Verified', unverified: 'Unverified', rejected: 'Rejected',
    archived: 'Archived', sold: 'Sold Out', sold_out: 'Sold Out', active: 'Active', inactive: 'Inactive', draft: 'Draft',
  };
  return names[status] || String(status || '').replaceAll('_', ' ').replace(/^\w/, value => value.toUpperCase());
}

export function formatDate(value) {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatMoney(value) {
  if (value === null || value === undefined || value === '') return '—';
  const amount = Number(value);
  return Number.isFinite(amount) ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount) : String(value);
}
