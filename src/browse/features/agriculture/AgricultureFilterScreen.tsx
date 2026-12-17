
import { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LocateFixed } from 'lucide-react-native';
import * as Location from 'expo-location';

import { AgricultureOptionGroup } from './AgricultureOptions';
import { agricultureOptionKeys, agricultureOptionLabels } from './options';
import { AppText } from '../../components/ui';
import { colors, spacing } from '../../theme';
import type { PropertyRecord } from '../plots/propertyAdapter';

import {
  border,
  Choice,
  FilterInput,
  green,
  RangeFields,
} from './FilterControls';

import {
  coordinateCenter,
  discountOptions,
  emptyAgricultureFilters,
  matchesAgriculture,
  numberField,
  perAcreRate,
  radii,
  selectedAgricultureFilters,
  validRange,
  type AgricultureFilters,
} from './filters';

const categories = [
  { label: 'Location' },
  { label: 'Road Access' },
  { label: 'Land Size' },
  { label: 'Price' },
  { label: 'Discount' },
  { label: 'Land Type' },
  { label: 'Water Source' },
] as const;

type Category = typeof categories[number]['label'];

function categoryCount(
  category: Category,
  filters: AgricultureFilters
) {
  if (category === 'Location') {
    return [
      filters.query,
      filters.state,
      filters.town,
      filters.city,
      filters.latitude,
      filters.longitude,
      filters.nearby,
    ].filter(Boolean).length;
  }

  if (category === 'Road Access') {
    return filters.options.roadAccess.length;
  }

  if (category === 'Land Size') {
    return [
      filters.area.min,
      filters.area.max,
      filters.guntha.min,
      filters.guntha.max,
    ].filter(Boolean).length;
  }

  if (category === 'Price') {
    return [
      filters.perAcre.min,
      filters.perAcre.max,
      filters.total.min,
      filters.total.max,
    ].filter(Boolean).length;
  }

  if (category === 'Discount') {
    return (filters.discountAvailable ? 1 : 0) + filters.discount.length;
  }

  if (category === 'Land Type') {
    return filters.options.landType.length;
  }

  return filters.options.waterSource.length;
}

type Props = {
  applied: AgricultureFilters;
  records: readonly PropertyRecord[];
  loading: boolean;
  error: string;
  onApply: (filters: AgricultureFilters) => void;
  onClose: () => void;
};

export function AgricultureFilterScreen({
  applied,
  records,
  loading,
  error,
  onApply,
  onClose,
}: Props) {

  const [filters, setFilters] = useState(applied);
  const [category, setCategory] = useState<Category>('Location');

  const transition = useMemo(() => new Animated.Value(1), []);

  const [citySearch, setCitySearch] = useState('');
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');

  const locationRequest = useRef(0);

  const update = (patch: Partial<AgricultureFilters>) => {
    setFilters(current => ({ ...current, ...patch }));
  };

  const selected = selectedAgricultureFilters(filters);

  const hasCoordinates = !!(
    filters.latitude.trim() || filters.longitude.trim()
  );

  const coordinatesValid = !hasCoordinates || !!coordinateCenter(filters);

  const valid =
    coordinatesValid &&
    [filters.area, filters.guntha, filters.perAcre, filters.total].every(
      validRange
    );

  const count = useMemo(
    () =>
      records.filter(record =>
        matchesAgriculture(record, filters)
      ).length,
    [records, filters]
  );

  const { cities, totalLimit, acreLimit } = useMemo(() => {
    const cities = new Map<string, string>();

    let totalLimit = 0;
    let acreLimit = 0;

    for (const record of records) {
      if (typeof record.city === 'string' && record.city.trim()) {
        cities.set(
          record.city.trim().toLowerCase(),
          record.city.trim()
        );
      }

      totalLimit = Math.max(
        totalLimit,
        numberField(record.total_amount) ?? 0
      );

      acreLimit = Math.max(
        acreLimit,
        perAcreRate(record) ?? 0
      );
    }

    return {
      cities: [...cities.values()].sort(),
      totalLimit: Math.ceil(totalLimit),
      acreLimit: Math.ceil(acreLimit),
    };
  }, [records]);

  const visibleCities = cities.filter(city =>
    city.toLowerCase().includes(citySearch.trim().toLowerCase())
  );

  function selectCategory(next: Category) {
    if (next === category) return;

    Animated.timing(transition, {
      toValue: 0,
      duration: 110,
      useNativeDriver: true,
    }).start(() => {
      setCategory(next);

      Animated.timing(transition, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }).start();
    });
  }

  async function requestCurrentLocation() {
    const request = ++locationRequest.current;

    setLocating(true);
    setLocationError('');

    try {
      const permission =
        await Location.requestForegroundPermissionsAsync();

      if (request !== locationRequest.current) return;

      if (!permission.granted) {
        setLocationError(
          'Allow location access to search nearby land.'
        );
        return;
      }

      const {
        coords: { latitude, longitude },
      } = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      if (request === locationRequest.current) {
        setFilters(current => ({
          ...current,
          latitude: '',
          longitude: '',
          nearby: {
            latitude,
            longitude,
            radiusKm: current.radiusKm,
          },
        }));
      }
    } catch {
      if (request === locationRequest.current) {
        setLocationError(
          'Current location is unavailable. Try again or search by city.'
        );
      }
    } finally {
      if (request === locationRequest.current) {
        setLocating(false);
      }
    }
  }

  function clearAll() {
    locationRequest.current++;

    setLocating(false);
    setLocationError('');
    setCitySearch('');
    setFilters(emptyAgricultureFilters);
  }

  return (
    <SafeAreaView
      style={styles.screen}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* HEADER */}
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to property listing"
            onPress={onClose}
            style={styles.backButton}
          >
            <AppText style={styles.backArrow}>‹</AppText>

            <View style={styles.titleBlock}>
              <AppText style={styles.headerTitle} variant="title">
                Filters
              </AppText>

              <AppText muted variant="caption">
                {selected.length}{' '}
                {selected.length === 1 ? 'filter' : 'filters'} applied
              </AppText>
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear all filters"
            onPress={clearAll}
            style={styles.clearButton}
          >
            <AppText
              style={[
                styles.clear,
                selected.length === 0 && styles.clearDisabled,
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
            { paddingBottom: 70 },
          ]}
        >
          {/* LEFT CATEGORY SIDEBAR */}
          <ScrollView
            style={styles.categories}
            contentContainerStyle={styles.categoryContent}
          >
            {categories.map(({ label }) => {
              const currentCount = categoryCount(label, filters);

              return (
                <Pressable
                  key={label}
                  accessibilityRole="tab"
                  accessibilityState={{
                    selected: category === label,
                  }}
                  onPress={() => selectCategory(label)}
                  style={[
                    styles.category,
                    category === label && styles.categorySelected,
                  ]}
                >
                  {category === label && (
                    <View style={styles.indicator} />
                  )}

                  <AppText
                    style={
                      category === label
                        ? styles.categoryTextSelected
                        : styles.categoryText
                    }
                  >
                    {label}
                  </AppText>

                  {currentCount > 0 && (
                    <AppText style={styles.categoryCount}>
                      {currentCount}
                    </AppText>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>

          {/* RIGHT FILTER PANEL */}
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
              key={category}
              style={styles.flex}
              contentContainerStyle={styles.panelContent}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.panelHeading}>
                <AppText variant="title">{category}</AppText>

                <AppText variant="caption" muted>
                  Refine your Sheti listings
                </AppText>
              </View>

              {/* LOCATION */}
              {category === 'Location' && (
                <>
                  <FilterInput
                    label="Address, city or PIN"
                    value={filters.query}
                    onChange={query => update({ query })}
                  />

                  <FilterInput
                    label="State"
                    value={filters.state}
                    onChange={state => update({ state })}
                  />

                  <FilterInput
                    label="Town"
                    value={filters.town}
                    onChange={town => update({ town })}
                  />

                  <FilterInput
                    label="City"
                    value={filters.city}
                    onChange={city => update({ city })}
                  />

                  {!!cities.length && (
                    <FilterInput
                      label="Find a listed city"
                      value={citySearch}
                      onChange={setCitySearch}
                    />
                  )}

                  <View style={styles.wrap}>
                    {visibleCities.slice(0, 30).map(city => (
                      <Choice
                        key={city}
                        label={city}
                        selected={city === filters.city}
                        onPress={() =>
                          update({
                            city:
                              city === filters.city ? '' : city,
                          })
                        }
                      />
                    ))}
                  </View>

                  {!!cities.length && !visibleCities.length && (
                    <AppText muted>No matching cities.</AppText>
                  )}

                  {visibleCities.length > 30 && (
                    <AppText muted>
                      Search to narrow the city list.
                    </AppText>
                  )}

                  <AppText variant="caption" muted>
                    Enter coordinates to search within a radius.
                  </AppText>

                  <FilterInput
                    label="Latitude"
                    value={filters.latitude}
                    onChange={latitude =>
                      update({ latitude, nearby: null })
                    }
                  />

                  <FilterInput
                    label="Longitude"
                    value={filters.longitude}
                    onChange={longitude =>
                      update({ longitude, nearby: null })
                    }
                  />

                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ busy: locating }}
                    disabled={locating}
                    onPress={() => void requestCurrentLocation()}
                    style={styles.locate}
                  >
                    {locating ? (
                      <ActivityIndicator color={green} />
                    ) : (
                      <LocateFixed size={17} color={green} />
                    )}

                    <AppText style={styles.green}>
                      {locating
                        ? 'Finding location…'
                        : 'Use Current Location'}
                    </AppText>
                  </Pressable>

                  {!!locationError && (
                    <AppText muted>{locationError}</AppText>
                  )}

                  {(filters.nearby || hasCoordinates) && (
                    <View style={styles.wrap}>
                      {radii.map(radiusKm => (
                        <Choice
                          key={radiusKm}
                          label={`${radiusKm} km`}
                          selected={filters.radiusKm === radiusKm}
                          onPress={() => {
                            update({
                              radiusKm,
                              nearby: filters.nearby
                                ? {
                                    ...filters.nearby,
                                    radiusKm,
                                  }
                                : null,
                            });
                          }}
                        />
                      ))}
                    </View>
                  )}
                </>
              )}

              {/* LAND SIZE */}
              {category === 'Land Size' && (
                <>
                  <RangeFields
                    label="Acreage"
                    value={filters.area}
                    onChange={area => update({ area })}
                  />

                  <RangeFields
                    label="Guntha"
                    value={filters.guntha}
                    onChange={guntha => update({ guntha })}
                  />
                </>
              )}

              {/* PRICE */}
              {category === 'Price' && (
                <>
                  <RangeFields
                    label="Rate per acre"
                    price
                    value={filters.perAcre}
                    limit={acreLimit}
                    onChange={perAcre => update({ perAcre })}
                  />

                  <RangeFields
                    label="Total price"
                    price
                    value={filters.total}
                    limit={totalLimit}
                    onChange={total => update({ total })}
                  />
                </>
              )}

              {/* DISCOUNT */}
              {category === 'Discount' && (
                <>
                  <Choice
                    label="Discount available"
                    selected={filters.discountAvailable}
                    onPress={() =>
                      update({
                        discountAvailable: !filters.discountAvailable,
                      })
                    }
                  />

                  <AppText variant="caption" muted>
                    Discount percentage
                  </AppText>

                  {discountOptions.map(option => (
                    <Choice
                      key={option.id}
                      label={option.label}
                      selected={filters.discount.includes(option.id)}
                      onPress={() =>
                        update({
                          discount: filters.discount.includes(option.id)
                            ? filters.discount.filter(
                                id => id !== option.id
                              )
                            : [...filters.discount, option.id],
                        })
                      }
                    />
                  ))}
                </>
              )}

              {/* AGRICULTURE-SPECIFIC OPTIONS */}
              {agricultureOptionKeys
                .filter(
                  field => agricultureOptionLabels[field] === category
                )
                .map(field => (
                  <AgricultureOptionGroup
                    key={field}
                    field={field}
                    selected={filters.options[field]}
                    onChange={values =>
                      update({
                        options: {
                          ...filters.options,
                          [field]: values,
                        },
                      })
                    }
                  />
                ))}
            </ScrollView>
          </Animated.View>
        </View>

        {/* FIXED BOTTOM ACTION BAR */}
        <View
          style={[
            styles.actions,
            { paddingBottom: spacing.lg },
          ]}
        >
          <View style={styles.resultSummary}>
            <AppText style={styles.resultNumber}>
              {count}
            </AppText>

            <AppText muted variant="caption">
              Properties Found
            </AppText>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Apply filters"
            disabled={!valid}
            onPress={() => onApply(filters)}
            style={[
              styles.apply,
              !valid && styles.disabled,
            ]}
          >
            <AppText style={styles.applyText}>
              Apply
            </AppText>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#101212',
  },

  flex: {
    flex: 1,
    minWidth: 0,
  },

  header: {
    minHeight: 70,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.12)',
  },

  backButton: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },

  backArrow: {
    color: '#75FF32',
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
    fontWeight: '500',
  },

  clearButton: {
    flexShrink: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingLeft: spacing.xs,
  },

  clear: {
    color: '#75FF32',
    fontWeight: '900',
    fontSize: 16,
  },

  clearDisabled: {
    color: 'rgba(255,255,255,0.4)',
  },

  workspace: {
    flex: 1,
    flexDirection: 'row',
   
  },

  categories: {
    width: '30%',
    maxWidth: 150,
    backgroundColor: '#111E28',
    borderRightWidth: 1,
    borderRightColor: 'rgba(255,255,255,0.08)',
  },

  categoryContent: {
    paddingVertical: spacing.md,
  },

  category: {
    minHeight: 50,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },

  categorySelected: {
    backgroundColor: 'transparent',
  },

  indicator: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: '#75FF32',
  },


  categoryText: {
    flex: 1,
    color: 'rgba(255,255,255,0.65)',
    fontSize: 16,
    left: 0,
  },

  categoryTextSelected: {
    flex: 1,
    color: '#75FF32',
    fontSize: 16,
    fontWeight: '700',
    left: 0,
  },

  categoryCount: {
    color: '#75FF32',
    fontSize: 14,
    fontWeight: '700',
  },

  panel: {
    flex: 1,
    minWidth: 0,
  },

  panelHeading: {
    gap: 0,
    paddingBottom: 2,
  },

  panelContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom:20,
    gap: spacing.sm,
  },

  wrap: {
    flexDirection: 'column',
    gap: 2,
  },

  locate: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: border,
    borderRadius: 14,
    backgroundColor: '#202020',
  },

  green: {
    color: '#A8FF60',
  },

  actions: {
    position: 'absolute',
    left: 0,
    right: 0,
    maxHeight:70,
    bottom: 0,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    paddingLeft: spacing.lg,
    paddingRight: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#111E28',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },

  resultSummary: {
    minWidth: 110,
    alignItems: 'center',
  },

  resultNumber: {
    color: '#75FF32',
    fontWeight: '800',
    fontSize: 24,
  },

  apply: {
    width: '50%',
    maxWidth: '50%',
    flexShrink: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: '#7CFF3D',
    shadowColor: '#7CFF3D',
    shadowOpacity: 0.22,
    shadowRadius: 8,
  },

  applyText: {
    color: '#101212',
    fontWeight: '800',
    letterSpacing: 0.8,
  },

  disabled: {
    opacity: 0.4,
  },
});
