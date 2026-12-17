import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'plotby:favourite-properties';

const keyFor = item => `${item?.source_table || item?.sourceTable || 'properties'}:${item?.id}`;

export async function getFavouriteProperties() {
  const value = await AsyncStorage.getItem(STORAGE_KEY);
  if (!value) return [];
  const items = JSON.parse(value);
  return Array.isArray(items) ? items : [];
}

export async function isFavouriteProperty(item) {
  const key = keyFor(item);
  return (await getFavouriteProperties()).some(saved => keyFor(saved) === key);
}

export async function toggleFavouriteProperty(item) {
  if (!item?.id) throw new Error('This property cannot be saved because it has no ID.');
  const items = await getFavouriteProperties();
  const key = keyFor(item);
  const exists = items.some(saved => keyFor(saved) === key);
  const next = exists ? items.filter(saved => keyFor(saved) !== key) : [{ ...item, source_table: item.source_table || item.sourceTable || 'properties' }, ...items];
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return !exists;
}

export async function syncFavouriteProperty(item, sourceTable, deleted = false) {
  const items = await getFavouriteProperties();
  const key = `${sourceTable}:${item?.id}`;
  const next = deleted
    ? items.filter(saved => keyFor(saved) !== key)
    : items.map(saved => keyFor(saved) === key ? { ...saved, ...item, source_table: sourceTable } : saved);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export async function replaceFavouriteProperties(items) {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export async function clearFavouriteProperties() {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
