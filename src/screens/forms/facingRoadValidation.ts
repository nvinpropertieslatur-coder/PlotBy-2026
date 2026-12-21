export type FacingRoadInput = {
  direction: string;
  selected: boolean;
  value?: string | number | null;
};

export function isPositiveIntegerRoadWidth(value: unknown): boolean {
  return /^[1-9]\d*$/.test(String(value ?? '').trim());
}

export function getFacingRoadWidthError(item: FacingRoadInput): string {
  if (!item.selected) return '';
  const value = String(item.value ?? '').trim();
  if (!value) return `Road details are required for ${item.direction}.`;
  if (!isPositiveIntegerRoadWidth(value)) {
    return `Please enter a valid positive integer road width for ${item.direction}.`;
  }
  return '';
}

export function getFacingRoadWidthErrors(facing: FacingRoadInput[] = []): Record<string, string> {
  return (Array.isArray(facing) ? facing : []).reduce<Record<string, string>>((errors, item) => {
    const error = getFacingRoadWidthError(item);
    if (error) errors[item.direction] = error;
    return errors;
  }, {});
}
