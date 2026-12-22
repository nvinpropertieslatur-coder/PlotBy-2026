import type { Plot } from '../map/types';
export type PropertyRecord = Record<string, unknown> & { id: string | number };
const text = (value: unknown) => typeof value === 'string' ? value : '';
const numeric = (value: unknown): number | undefined => {
 if (value == null || typeof value === 'boolean' || (typeof value === 'string' && !value.trim())) return undefined;
 const result = Number(value); return Number.isFinite(result) ? result : undefined;
};
export function propertyToPlot(record: PropertyRecord, options?: { allowMissingCoordinates?: boolean }): Plot | null {
 const latitude = numeric(record.latitude), longitude = numeric(record.longitude);
 if (!options?.allowMissingCoordinates && (latitude === undefined || longitude === undefined || Math.abs(latitude) > 90 || Math.abs(longitude) > 180)) return null;
 const facing = Array.isArray(record.facing)
   ? record.facing.filter((item): item is string => typeof item === 'string')
   : typeof record.facing === 'string'
     ? record.facing.split(',').map(value => value.trim()).filter(Boolean)
     : [];
 const images = Array.isArray(record.images) ? record.images.filter((item): item is string => typeof item === 'string') : [];
 const agriculture = text(record.property_type) === 'agriculturalLand' || text(record.source_table) === 'agricultural_properties';
 const verificationStatus = text(record.verification_status).toLowerCase();
 const listingStatus = text(agriculture ? record.listing_status : record.status).toLowerCase();
 const storedArea = numeric(record.total_area) ?? 0;
 const areaSqft = agriculture && text(record.area_unit).toLowerCase() === 'acre' ? storedArea * 43560 : storedArea;
 const ratePerSqft = agriculture ? (numeric(record.rate_per_unit) ?? 0) / 43560 : numeric(record.rate_per_sqft) ?? 0;
 return { ...record, id: String(record.id), cityId: text(record.city).trim().toLowerCase().replace(/\s+/g, '-'), latitude: latitude ?? NaN, longitude: longitude ?? NaN,
 areaSqft, ratePerSqft,
 finalAmount: numeric(record.total_amount), length: numeric(record.length), width: numeric(record.width),
 address: text(record.address), town: text(record.city), pincode: text(record.pincode), facing,
 primaryFacing: facing[0], imageUris: images, photoUri: images[0], contactName: text(record.agent_full_name) || text(record.contact_name),
 contactNumber: text(record.agent_contact_number) || text(record.contact_number), description: text(record.description),
 verified: verificationStatus === 'verified' || verificationStatus === 'approved', verificationStatus,
 reraRegistered: record.maha_rera_registered === true,
 naType: text(record.na_layout),
 propertyType: text(record.property_type) || text(record.type) || 'Property',
 landDetails: record.land_details && typeof record.land_details === 'object' ? record.land_details as Record<string, unknown> : undefined,
 status: ['active', 'sold', 'sold_out', 'archived', 'inactive', 'draft'].includes(listingStatus) ? listingStatus as Plot['status'] : undefined };
}
