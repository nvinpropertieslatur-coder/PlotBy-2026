
import { useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../browse/components/ui';
import { colors, radius, spacing } from '../../browse/theme';

export const emptyPropertyFilters = {
  sort: 'recommended',
  minPrice: '',
  maxPrice: '',
  minArea: '',
  maxArea: '',
  city: '',
  locality: '',
  facing: [],
  verification: 'all',
  naLayout: 'all',
  rera: false,
  recentlyAdded: '',
  addedBy: '',
};

const facingOptions = ['East', 'West', 'North', 'South'];

const categories = [
  ['sort', 'Sort'],
  ['price', 'Price'],
  ['area', 'Plot Size'],
  ['facing', 'Facing'],
  ['naLayout', 'NA'],
  ['recentlyAdded', 'Recently Added'],
  // Keep the section key compatible with the existing filter route key.
  ['AddedBy', 'Added By'],
  ['more', 'More'],
];

const categoryCount = (value, filters) => ({
  sort: filters.sort !== 'recommended' ? 1 : 0,
  location: filters.city || filters.locality ? 1 : 0,
  price: filters.minPrice || filters.maxPrice ? 1 : 0,
  area: filters.minArea || filters.maxArea ? 1 : 0,
  facing: filters.facing.length,
  naLayout: filters.naLayout !== 'all' ? 1 : 0,
  recentlyAdded: filters.recentlyAdded ? 1 : 0,
  AddedBy: filters.propertyAddedBy ? 1 : 0,
  more:
    (filters.verification !== 'all' ? 1 : 0) +
    (filters.rera ? 1 : 0),
}[value] || 0);

const toggle = (list, value) =>
  list.includes(value)
    ? list.filter(item => item !== value)
    : [...list, value];

const numberOrNull = value =>
  value.trim() === '' ? null : Number(value);

const normalizeNaLayout = value => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

const isVerifiedAvailablePlot = plot => {
  const verification = String(
    plot.verificationStatus || plot.verification_status || ''
  ).trim().toLowerCase();
  const listingStatus = String(plot.status || '').trim().toLowerCase();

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

const candidateMatches = (plot, filters) => {
  const price = plot.finalAmount ?? plot.areaSqft * plot.ratePerSqft;

  const minPrice = numberOrNull(filters.minPrice);
  const maxPrice = numberOrNull(filters.maxPrice);
  const minArea = numberOrNull(filters.minArea);
  const maxArea = numberOrNull(filters.maxArea);

  const location =
    `${plot.town || ''} ${plot.locality || ''} ${plot.address || ''}`.toLowerCase();
  const ageDays = { '24h': 1, '7d': 7, '15d': 15, '30d': 30 }[filters.recentlyAdded];
  const createdAt = Date.parse(plot.createdAt || plot.created_at || '');
  const role = String(plot.contact_role || '').trim().toLowerCase();
  const naLayout = normalizeNaLayout(plot.na_layout || plot.naLayout || plot.naType);
  const requestedNaLayout = normalizeNaLayout(filters.naLayout);

  return (
    isVerifiedAvailablePlot(plot) &&
    (minPrice == null || price >= minPrice) &&
    (maxPrice == null || price <= maxPrice) &&
    (minArea == null || plot.areaSqft >= minArea) &&
    (maxArea == null || plot.areaSqft <= maxArea) &&
    (!filters.city ||
      String(plot.town || '').toLowerCase().includes(filters.city.toLowerCase())) &&
    (!filters.locality || location.includes(filters.locality.toLowerCase())) &&
    (!filters.facing.length ||
      filters.facing.some(value =>
        (plot.facing || []).some(entry =>
          entry.toLowerCase().startsWith(value.toLowerCase())
        )
      )) &&
    (filters.verification === 'all' ||
      (filters.verification === 'verified'
        ? plot.verified === true
        : plot.verified !== true)) &&
    (!filters.rera || plot.reraRegistered === true)
    && (filters.naLayout === 'all' || naLayout === requestedNaLayout)
    && (!ageDays || (Number.isFinite(createdAt) && createdAt >= Date.now() - ageDays * 86400000))
    && (!filters.propertyAddedBy || (filters.propertyAddedBy === 'agent' ? role === 'agent' : filters.propertyAddedBy === 'developer' ? ['developer', 'builder'].includes(role) : role === 'owner'))
  );
};

export default function PropertyFilterScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();

  const [filters, setFilters] = useState(() => {
    const applied = route.params?.filters || {};

    return {
      ...emptyPropertyFilters,
      sort: applied.sort || 'recommended',
      minPrice: applied.minPrice || '',
      maxPrice: applied.maxPrice || '',
      minArea: applied.minArea || '',
      maxArea: applied.maxArea || '',
      city: applied.city || '',
      locality: applied.locality || '',
      facing: Array.isArray(applied.facing)
        ? applied.facing.filter(value => facingOptions.includes(value))
        : [],
      verification: applied.verification || 'all',
      naLayout: applied.naLayout || 'all',
      rera: applied.rera === true,
      recentlyAdded: applied.recentlyAdded || '',
      propertyAddedBy: applied.propertyAddedBy || '',
    };
  });

  const [category, setCategory] = useState('sort');
  const [error, setError] = useState('');

  const transition = useRef(new Animated.Value(1)).current;

  const activeCount = useMemo(
    () =>
      (filters.sort !== 'recommended' ? 1 : 0) +
      (filters.minPrice || filters.maxPrice ? 1 : 0) +
      (filters.minArea || filters.maxArea ? 1 : 0) +
      (filters.city || filters.locality ? 1 : 0) +
      (filters.facing.length ? 1 : 0) +
      (filters.verification !== 'all' ? 1 : 0) +
      (filters.naLayout !== 'all' ? 1 : 0) +
      (filters.rera ? 1 : 0),
    [filters]
  );

  const resultCount = useMemo(
    () =>
      Array.isArray(route.params?.candidates)
        ? route.params.candidates.filter(property =>
            candidateMatches(property, filters)
          ).length
        : null,
    [filters, route.params?.candidates]
  );

  const update = (key, value) => {
    setError('');
    setFilters(current => ({ ...current, [key]: value }));
  };

  const reset = () => {
    setError('');
    setFilters({ ...emptyPropertyFilters });
  };

  const resetApplied = () => {
    reset();
    navigation.navigate('MainTabs', {
      screen: 'Property',
      params: { filters: { ...emptyPropertyFilters } },
    });
  };

  const selectCategory = value => {
    if (value === category) return;

    Animated.timing(transition, {
      toValue: 0,
      duration: 110,
      useNativeDriver: true,
    }).start(() => {
      setCategory(value);

      Animated.timing(transition, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }).start();
    });
  };

  const apply = () => {
    const values = ['minPrice', 'maxPrice', 'minArea', 'maxArea'].map(
      key => numberOrNull(filters[key])
    );

    if (
      values.some(
        value => value != null && (!Number.isFinite(value) || value < 0)
      )
    ) {
      setError('Enter valid positive numeric ranges.');
      return;
    }

    if (values[0] != null && values[1] != null && values[0] > values[1]) {
      setError('Minimum price cannot be greater than maximum price.');
      return;
    }

    if (values[2] != null && values[3] != null && values[2] > values[3]) {
      setError('Minimum area cannot be greater than maximum area.');
      return;
    }

    navigation.navigate('MainTabs', {
      screen: 'Property',
      params: { filters },
    });
  };

  const panels = {
    sort: (
      <Section title="Sort Results">
        {[
          ['recommended', 'Recommended'],
          ['price-asc', 'Price: Low to High'],
          ['price-desc', 'Price: High to Low'],
          ['area-asc', 'Plot Size: Small to Large'],
          ['area-desc', 'Plot Size: Large to Small'],
        ].map(([value, label]) => (
          <Option
            key={value}
            label={label}
            selected={filters.sort === value}
            onPress={() => update('sort', value)}
          />
        ))}
      </Section>
    ),

    price: (
      <Section title="Price" subtitle="Amounts are in rupees">
        <RangeInputs
          first={filters.minPrice}
          second={filters.maxPrice}
          onFirst={value => update('minPrice', value)}
          onSecond={value => update('maxPrice', value)}
          firstLabel="Minimum price"
          secondLabel="Maximum price"
        />

        <AppText muted variant="caption">Popular ranges</AppText>

        <View style={styles.wrap}>
          {[
            [0, 1000000, 'Under ₹10Lakh'],
            [1000000, 2500000, '₹10Lakh–₹25Lakh'],
            [2500000, 5000000, '₹25Lakh–₹50Lakh'],
            [5000000, 10000000, '₹50Lakh–₹1Crore'],
            [10000000, '', '₹1Crore+'],
          ].map(([min, max, label]) => (
            <Chip
              key={label}
              single
              label={label}
              selected={
                String(filters.minPrice) === String(min) &&
                String(filters.maxPrice) === String(max)
              }
              onPress={() =>
                setFilters(current => ({
                  ...current,
                  minPrice: String(min),
                  maxPrice: String(max),
                }))
              }
            />
          ))}
        </View>
      </Section>
    ),

    area: (
      <Section title="Plot Size" subtitle="Square feet">
        <RangeInputs
          first={filters.minArea}
          second={filters.maxArea}
          onFirst={value => update('minArea', value)}
          onSecond={value => update('maxArea', value)}
          firstLabel="Minimum sq.ft."
          secondLabel="Maximum sq.ft."
        />

        <View style={styles.wrap}>
          {[
            [0, 500, 'Below 500 sqft'],
            [500, 1000, '500 sqft – 1000 sqft'],
            [1000, 1500, '1000 sqft – 1500 sqft'],
            [1500, 2500, '1500 sqft – 2500 sqft'],
            [2500, 5000, '2500 sqft – 5000 sqft'],
            [5000, '', '5000+ sqft'],
          ].map(([min, max, label]) => (
            <Chip
              key={label}
              single
              label={label}
              selected={
                String(filters.minArea) === String(min) &&
                String(filters.maxArea) === String(max)
              }
              onPress={() =>
                setFilters(current => ({
                  ...current,
                  minArea: String(min),
                  maxArea: String(max),
                }))
              }
            />
          ))}
        </View>
      </Section>
    ),

    facing: (
      <Section title="Facing" subtitle="Select one or more directions">
        <View style={styles.wrap}>
          {facingOptions.map(value => (
            <Chip
              key={value}
              label={value}
              selected={filters.facing.includes(value)}
              onPress={() =>
                update('facing', toggle(filters.facing, value))
              }
            />
          ))}
        </View>
      </Section>
    ),
    naLayout: (
      <Section title="NA / Layout Status" subtitle="Match the status saved with the property">
        {[
          ['all', 'All'],
          ['Final Layout Approved', 'Final Layout Approved'],
          ['Gunthewari', 'Gunthewari'],
          ['Without NA', 'Without NA'],
        ].map(([value, label]) => (
          <Chip
            key={value}
            single
            label={label}
            selected={filters.naLayout === value}
            onPress={() => update('naLayout', value)}
          />
        ))}
      </Section>
    ),
    recentlyAdded: (
      <Section title="Recently Added" subtitle="Show listings created within this period">
        {[['24h', 'Last 24 Hours'], ['7d', 'Last 7 Days'], ['15d', 'Last 15 Days'], ['30d', 'Last 30 Days']].map(([value, label]) => (
          <Chip key={value} single label={label} selected={filters.recentlyAdded === value} onPress={() => update('recentlyAdded', filters.recentlyAdded === value ? '' : value)} />
        ))}
      </Section>
    ),
    more: (
      <Section title="More Filters">
        <AppText muted variant="caption">
          Only fields supported by current property records are shown.
        </AppText>

        <AppText>Verification</AppText>

        <View style={styles.wrap}>
          {[
            ['all', 'All'],
            ['verified', 'Verified'],
            ['unverified', 'Unverified'],
          ].map(([value, label]) => (
            <Chip
              key={value}
              single
              label={label}
              selected={filters.verification === value}
              onPress={() => update('verification', value)}
            />
          ))}
        </View>

        <Chip
          label="RERA Registered"
          selected={filters.rera}
          onPress={() => update('rera', !filters.rera)}
        />
      </Section>
    ),
  };
  const categoryKey = String(category).toLowerCase().replace(/[^a-z]/g, '');

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>

      {/* HEADER */}
      <View style={styles.header}>

        {/* Arrow, Filters title and subtitle are all clickable */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to property listing"
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <AppText style={styles.backArrow}>‹</AppText>

          <View style={styles.titleBlock}>
            <AppText style={styles.headerTitle} variant="title">
              Filters
            </AppText>

            <AppText muted variant="caption">
              {activeCount} {activeCount === 1 ? 'filter' : 'filters'} applied
            </AppText>
          </View>
        </Pressable>

        {/* Clear Filters is a separate clickable button */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear all filters"
          onPress={resetApplied}
          style={styles.clearButton}
        >
          <AppText
            style={[
              styles.clear,
              activeCount === 0 && styles.clearDisabled,
            ]}
          >
            Clear Filters
          </AppText>
        </Pressable>

      </View>

      {/* FILTER WORKSPACE */}
      <View
        style={[
          styles.workspace,
          { paddingBottom: 65 + insets.bottom },
        ]}
      >
        <ScrollView
          style={styles.categories}
          contentContainerStyle={styles.categoryContent}
        >
          {categories.map(([value, label]) => {
            const count = categoryCount(value, filters);

            return (
              <Pressable
                key={value}
                accessibilityRole="tab"
                accessibilityState={{ selected: category === value }}
                onPress={() => selectCategory(value)}
                style={[
                  styles.category,
                  category === value && styles.categorySelected,
                ]}
              >
                {category === value && <View style={styles.indicator} />}

                <AppText
                  style={
                    category === value
                      ? styles.categoryTextSelected
                      : styles.categoryText
                  }
                >
                  {label}
                </AppText>

                {count > 0 && (
                  <AppText style={styles.categoryCount}>{count}</AppText>
                )}
              </Pressable>
            );
          })}
        </ScrollView>

        {/* ANIMATED FILTER PANEL */}
        <Animated.View
          style={[
            styles.panel,
            {
              opacity: transition,
              transform: [
                {
                  translateX: transition.interpolate({
                    inputRange: [0, 1],
                    outputRange: [10, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <ScrollView
            contentContainerStyle={styles.panelContent}
            keyboardShouldPersistTaps="handled"
          >
            {categoryKey === 'addedby' || categoryKey === 'propertyaddedby' ? (
              <Section title="Added By" subtitle="Choose a contact role">
                <Chip single label="Owner" selected={filters.propertyAddedBy === 'owner'} onPress={() => update('propertyAddedBy', filters.propertyAddedBy === 'owner' ? '' : 'owner')} />
                <Chip single label="Developer" selected={filters.propertyAddedBy === 'developer'} onPress={() => update('propertyAddedBy', filters.propertyAddedBy === 'developer' ? '' : 'developer')} />
                <Chip single label="Agent" selected={filters.propertyAddedBy === 'agent'} onPress={() => update('propertyAddedBy', filters.propertyAddedBy === 'agent' ? '' : 'agent')} />
              </Section>
            ) : panels[category]}
            {!!error && <AppText style={styles.error}>{error}</AppText>}
          </ScrollView>
        </Animated.View>
      </View>

      {/* BOTTOM ACTION BAR */}
      <View
        style={[
          styles.actions,
          { paddingBottom: spacing.md + insets.bottom },
        ]}
      >
        <View style={styles.resultSummary}>
          <AppText style={styles.resultNumber}>
            {resultCount == null ? activeCount : resultCount}
          </AppText>

          <AppText muted variant="caption">
            {resultCount == null ? 'filters' : 'Properties Found'}
          </AppText>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Apply filters"
          onPress={apply}
          style={styles.apply}
        >
          <AppText style={styles.applyText}>Apply</AppText>
        </Pressable>
      </View>

    </SafeAreaView>
  );
}

function Section({ title, subtitle, children }) {
  return (
    <View style={styles.section}>
      <AppText variant="title" style={styles.sectionTitle}>
        {title}
      </AppText>
      {subtitle && <AppText muted variant="caption">{subtitle}</AppText>}
      {children}
    </View>
  );
}

function Chip({ label, selected, onPress, single = false }) {
  return (
    <Pressable accessibilityRole={single ? 'radio' : 'checkbox'} accessibilityState={single ? { selected } : { checked: selected }} onPress={onPress} style={styles.option}>
      <View style={[single ? styles.radio : styles.checkbox, selected && (single ? styles.radioSelected : styles.checkboxSelected)]}>
        {selected && (single ? <View style={styles.radioDot} /> : <AppText style={styles.check}>✓</AppText>)}
      </View>
      <AppText style={selected ? styles.optionSelected : undefined}>
        {label}
      </AppText>
    </Pressable>
  );
}

function Option({ label, selected, onPress }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={styles.option}
    >
      <View style={[styles.radio, selected && styles.radioSelected]}>
        {selected && <View style={styles.radioDot} />}
      </View>
      <AppText style={selected ? styles.optionSelected : undefined}>
        {label}
      </AppText>
    </Pressable>
  );
}

function RangeInputs({
  first,
  second,
  onFirst,
  onSecond,
  firstLabel,
  secondLabel,
}) {
  return (
    <View style={styles.range}>
      <TextInput
        value={first}
        onChangeText={onFirst}
        keyboardType="numeric"
        placeholder={firstLabel}
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
      <TextInput
        value={second}
        onChangeText={onSecond}
        keyboardType="numeric"
        placeholder={secondLabel}
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#000000',
  },

  header: {
    minHeight: 72,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.12)',
  },

  backButton: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: spacing.xs,
  },

  backArrow: {
    color: '#7CFF00',
    fontSize: 34,
    lineHeight: 38,
  },

  titleBlock: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'center',
  },

  headerTitle: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '400',
  },

  clearButton: {
    flexShrink: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingLeft: spacing.xs,
    
  },

  clear: {
    color: '#7CFF00',
    fontWeight: '900',
    fontSize: 17,
  },

  clearDisabled: {
    color: 'rgba(255,255,255,0.4)',
  },

  workspace: {
    flex: 1,
    flexDirection: 'row',
  },

  categories: {
    width: '35%',
    maxWidth: 150,
    backgroundColor: '#121212',
    borderRightWidth: 1,
    borderRightColor: 'rgba(255,255,255,0.08)',
  },

  categoryContent: {
    paddingVertical: spacing.sm,
  },

  category: {
    minHeight: 50,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },

  categorySelected: {
    backgroundColor: 'transparent',
  },

  

  categoryText: {
    flex: 1,
    color: 'rgba(255,255,255,0.65)',
    fontSize: 16,
    left: 8,
  },

  categoryTextSelected: {
    flex: 1,
    color: '#7CFF00',
    fontSize: 16,
    fontWeight: '700',
    left: 10,
  },

  categoryCount: {
    color: '#7CFF00',
    fontSize: 14,
    fontWeight: '700',
  },

  panel: {
    flex: 1,
  },

  panelContent: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
  },

  section: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
    marginBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.10)',
  },

  sectionTitle: {
    fontSize: 20,
  },

  wrap: {
    flexDirection: 'column',
    gap: 2,
  },

  option: {
    minHeight: 37,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },

  checkbox: {
    width: 20,
    height: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  checkboxSelected: {
    borderColor: '#7CFF00',
    backgroundColor: '#7CFF00',
  },

  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  radioSelected: {
    borderColor: '#7CFF00',
  },

  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#7CFF00',
  },

  check: {
    color: '#000000',
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 17,
  },

  optionSelected: {
    color: '#B0FF65',
    fontWeight: '500',
  },

  range: {
    gap: spacing.sm,
  },

  input: {
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    color: colors.text,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },

  error: {
    color: colors.error,
    marginTop: spacing.sm,
  },

  actions: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 90,
    backgroundColor: '#121212',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },

  resultSummary: {
    minWidth: 52,
    alignItems: 'center',
    left: 15
  },

  resultNumber: {
    color: '#7CFF00',
    fontWeight: '800',
    fontSize: 20,
  },

  apply: {
    width: '50%',
    maxWidth: '50%',
    flexShrink: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: '#7CFF00',
    shadowColor: '#7CFF00',
    shadowOpacity: 0.22,
    shadowRadius: 8,
  },

  applyText: {
    color: '#000000',
    fontWeight: '800',
    letterSpacing: 0.8,
  },
});
