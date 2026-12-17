import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import PropertyCardV1 from '../../components/PropertyCardV1';
import SearchBarV1 from '../../components/SearchBarV1';
import { AppText } from '../../browse/components/ui';
import { applyPropertyChange, getProperties } from '../../services/propertyService';
import { subscribeToPropertyChanges } from '../../services/propertyRealtimeService';
import { filterAndSortProperties } from '../../utils/propertySearch';
import colorsV1 from '../../theme/colors.v1';
import typographyV1 from '../../theme/typography.v1';

const TYPES = [
  { key: 'all', label: 'All' },
  { key: 'regular', label: 'Plots' },
  { key: 'agriculture', label: 'Agriculture' },
];
const SORTS = [
  { key: 'latest', label: 'Latest' },
  { key: 'price-asc', label: 'Price: Low to High' },
  { key: 'price-desc', label: 'Price: High to Low' },
];
export default function SearchScreen({ navigation }) {
  const [properties, setProperties] = useState([]);
  const [query, setQuery] = useState('');
  const [propertyType, setPropertyType] = useState('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minArea, setMinArea] = useState('');
  const [maxArea, setMaxArea] = useState('');
  const [sort, setSort] = useState('latest');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (refresh = false, quiet = false) => {
    if (refresh) setRefreshing(true);
    else if (!quiet) setLoading(true);
    if (!quiet) setError('');
    try {
      setProperties(await getProperties());
    } catch (loadError) {
      if (!quiet) setError(loadError?.message || 'Unable to load properties.');
    } finally {
      if (!quiet) setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load();
    return subscribeToPropertyChanges(event => {
      if (event.kind === 'foreground' || event.kind === 'reconnected') void load(false, true);
      else setProperties(current => applyPropertyChange(current, event));
    });
  }, [load]));

  const results = useMemo(() => {
    return filterAndSortProperties(properties, { query, propertyType, minPrice, maxPrice, minArea, maxArea, sort });
  }, [maxArea, maxPrice, minArea, minPrice, properties, propertyType, query, sort]);

  const openProperty = property => navigation.navigate('PropertyDetails', {
    propertyId: String(property.id),
    property,
    source: 'home',
    sourceTable: property.source_table,
  });

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colorsV1.primaryColor} colors={[colorsV1.primaryColor]} />}
      >
        <View style={styles.heading}>
          <AppText style={styles.title}>Search Properties</AppText>
          <AppText style={styles.subtitle}>Search plots and agricultural properties.</AppText>
        </View>

        <SearchBarV1 value={query} onChangeText={setQuery} placeholder="Search city, address or pincode" showFilter={false} />

        <View style={styles.section}>
          <AppText style={styles.label}>Property type</AppText>
          <View style={styles.chipRow}>
            {TYPES.map(option => (
              <Choice key={option.key} label={option.label} selected={propertyType === option.key} onPress={() => setPropertyType(option.key)} />
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <AppText style={styles.label}>Price range · ₹</AppText>
          <View style={styles.rangeRow}>
            <RangeInput value={minPrice} onChangeText={setMinPrice} placeholder="Minimum price" accessibilityLabel="Minimum price" />
            <RangeInput value={maxPrice} onChangeText={setMaxPrice} placeholder="Maximum price" accessibilityLabel="Maximum price" />
          </View>
        </View>

        <View style={styles.section}>
          <AppText style={styles.label}>Area range · sq.ft.</AppText>
          <View style={styles.rangeRow}>
            <RangeInput value={minArea} onChangeText={setMinArea} placeholder="Minimum area" accessibilityLabel="Minimum area in square feet" />
            <RangeInput value={maxArea} onChangeText={setMaxArea} placeholder="Maximum area" accessibilityLabel="Maximum area in square feet" />
          </View>
        </View>

        <View style={styles.section}>
          <AppText style={styles.label}>Sort by</AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortRow}>
            {SORTS.map(option => (
              <Choice key={option.key} label={option.label} selected={sort === option.key} onPress={() => setSort(option.key)} />
            ))}
          </ScrollView>
        </View>

        <View style={styles.resultsHeader}>
          <AppText style={styles.resultsTitle}>Results</AppText>
          {!loading && !error && <AppText style={styles.subtitle}>{results.length} found</AppText>}
        </View>

        {loading && properties.length === 0 && <View style={styles.state}><ActivityIndicator color={colorsV1.primaryColor} /><AppText style={styles.subtitle}>Loading properties…</AppText></View>}
        {!!error && <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.errorCard}><AppText style={styles.errorText}>{error}</AppText><AppText style={styles.subtitle}>Tap to retry</AppText></Pressable>}
        {!loading && !error && results.map(property => (
          <PropertyCardV1
            key={`${property.source_table || 'properties'}:${property.id}`}
            property={property}
            onPress={() => openProperty(property)}
          />
        ))}
        {!loading && !error && results.length === 0 && <View style={styles.state}><AppText style={styles.resultsTitle}>No matching properties</AppText><AppText style={styles.subtitle}>Try changing the location, type or price range.</AppText></View>}
      </ScrollView>
    </SafeAreaView>
  );
}

function Choice({ label, selected, onPress }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.chip, selected && styles.chipSelected]}>
      <AppText style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</AppText>
    </Pressable>
  );
}

function RangeInput({ value, onChangeText, placeholder, accessibilityLabel }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colorsV1.textMuted}
      keyboardType="numeric"
      accessibilityLabel={accessibilityLabel}
      style={styles.input}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colorsV1.backgroundColor },
  content: { width: '100%', maxWidth: 900, alignSelf: 'center', padding: 16, paddingBottom: 32, gap: 16 },
  heading: { gap: 4 },
  title: { color: colorsV1.textPrimary, ...typographyV1.h2Large },
  subtitle: { color: colorsV1.textSecondary, ...typographyV1.captionLarge },
  section: { gap: 8 },
  label: { color: colorsV1.textPrimary, ...typographyV1.bodyMedium },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sortRow: { gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 13, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colorsV1.backgroundSecondary, borderWidth: 1, borderColor: colorsV1.borderColor },
  chipSelected: { backgroundColor: colorsV1.primaryColor, borderColor: colorsV1.primaryColor },
  chipText: { color: colorsV1.textSecondary, ...typographyV1.caption },
  chipTextSelected: { color: colorsV1.backgroundColor, fontWeight: '700' },
  rangeRow: { flexDirection: 'row', gap: 10 },
  input: { flex: 1, minHeight: 46, paddingHorizontal: 13, borderRadius: 12, color: colorsV1.textPrimary, backgroundColor: colorsV1.backgroundSecondary, borderWidth: 1, borderColor: colorsV1.borderColor, ...typographyV1.body },
  resultsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  resultsTitle: { color: colorsV1.textPrimary, ...typographyV1.h3 },
  state: { minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 10 },
  errorCard: { gap: 5, padding: 14, borderRadius: 12, backgroundColor: colorsV1.backgroundSecondary, borderWidth: 1, borderColor: colorsV1.errorColor },
  errorText: { color: colorsV1.errorColor, ...typographyV1.body },
});
