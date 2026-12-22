import { useCallback, useMemo, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { ArrowLeft, Shuffle } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import SearchBarV1 from "../../components/SearchBarV1";
import { PropertyListCard } from "../../browse/features/plots/components/PropertyList";
import { propertyToPlot } from "../../browse/features/plots/propertyAdapter";
import { AppText } from "../../browse/components/ui";
import {
  applyPropertyChange,
  getProperties,
} from "../../services/propertyService";
import { subscribeToPropertyChanges } from "../../services/propertyRealtimeService";
import { filterAndSortProperties } from "../../utils/propertySearch";
import colorsV1 from "../../theme/colors.v1";
import typographyV1 from "../../theme/typography.v1";

const TYPES = [
  { key: "all", label: "All" },
  { key: "regular", label: "Plots" },
  { key: "agriculture", label: "Agriculture" },
];

export default function SearchScreen({ navigation }) {
  const [properties, setProperties] = useState([]);
  const [query, setQuery] = useState("");
  const [propertyType, setPropertyType] = useState("all");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minArea, setMinArea] = useState("");
  const [maxArea, setMaxArea] = useState("");
  const [sort, setSort] = useState("latest");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [discoverySeed, setDiscoverySeed] = useState(0);

  const load = useCallback(async (refresh = false, quiet = false) => {
    if (refresh) setRefreshing(true);
    else if (!quiet) setLoading(true);
    if (!quiet) setError("");
    try {
      setProperties(await getProperties());
    } catch (loadError) {
      if (!quiet) setError(loadError?.message || "Unable to load properties.");
    } finally {
      if (!quiet) setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      return subscribeToPropertyChanges((event) => {
        if (event.kind === "foreground" || event.kind === "reconnected")
          void load(false, true);
        else setProperties((current) => applyPropertyChange(current, event));
      });
    }, [load]),
  );

  const results = useMemo(() => {
    return filterAndSortProperties(properties, {
      query,
      propertyType,
      minPrice,
      maxPrice,
      minArea,
      maxArea,
      sort,
    });
  }, [
    maxArea,
    maxPrice,
    minArea,
    minPrice,
    properties,
    propertyType,
    query,
    sort,
  ]);

  const resultPlots = useMemo(
    () =>
      results
        .map((property) => ({
          property,
          plot: propertyToPlot(property, { allowMissingCoordinates: true }),
        }))
        .filter((entry) => entry.plot),
    [results],
  );

  const discoveryPlots = useMemo(() => {
    if (query.trim() || loading || error) return [];
    return [...properties]
      .sort(() => Math.random() - 0.5)
      .map((property) => ({
        property,
        plot: propertyToPlot(property, { allowMissingCoordinates: true }),
      }))
      .filter((entry) => entry.plot)
      .slice(0, 6);
  }, [discoverySeed, error, loading, properties, query]);

  const openProperty = (property) =>
    navigation.navigate("PropertyDetails", {
      propertyId: String(property.id),
      property,
      source: "home",
      sourceTable: property.source_table,
    });

  return (
    <SafeAreaView
      style={styles.screen}
      edges={["top", "bottom", "left", "right"]}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
            tintColor={colorsV1.primaryColor}
            colors={[colorsV1.primaryColor]}
          />
        }
      >
        <View style={styles.searchHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => navigation.goBack()}
            style={styles.backButton}
          >
            <ArrowLeft size={30} color={colorsV1.primaryColor} />
          </Pressable>
          <View style={styles.heading}>
            <AppText style={styles.title}>Search Properties</AppText>
            <AppText style={styles.subtitle}>
              Search plots, flats, locations, sheti...
            </AppText>
          </View>
        </View>

        <SearchBarV1
          value={query}
          onChangeText={setQuery}
          placeholder="Search plots, flats, locations, sheti..."
          showFilter={false}
          autoFocus
        />

        
        <View style={styles.section}>
          <AppText style={styles.label}>Property type</AppText>
          <View style={styles.chipRow}>
            {TYPES.map((option) => (
              <Choice
                key={option.key}
                label={option.label}
                selected={propertyType === option.key}
                onPress={() => setPropertyType(option.key)}
              />
            ))}
          </View>
        </View>
        <View style={styles.resultsHeader}>
          <AppText style={styles.resultsTitle}>Results</AppText>
          {!loading && !error && (
            <AppText style={styles.subtitle}>{results.length} found</AppText>
          )}
        </View>

        {loading && properties.length === 0 && (
          <View style={styles.state}>
            <ActivityIndicator color={colorsV1.primaryColor} />
            <AppText style={styles.subtitle}>Loading properties…</AppText>
          </View>
        )}
        {!!error && (
          <Pressable
            accessibilityRole="button"
            onPress={() => void load()}
            style={styles.errorCard}
          >
            <AppText style={styles.errorText}>{error}</AppText>
            <AppText style={styles.subtitle}>Tap to retry</AppText>
          </Pressable>
        )}
        {!loading &&
          !error &&
          resultPlots.map(({ property, plot }) => (
            <PropertyListCard
              key={`${property.source_table || "properties"}:${property.id}`}
              plot={plot}
              onPress={() => openProperty(property)}
            />
          ))}
        {!loading && !error && query.trim() && results.length === 0 && (
          <View style={styles.state}>
            <AppText style={styles.resultsTitle}>No Results Found</AppText>
            <AppText style={styles.subtitle}>
              Try searching with a different property name or location.
            </AppText>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Choice({ label, selected, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <AppText style={[styles.chipText, selected && styles.chipTextSelected]}>
        {label}
      </AppText>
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
  content: {
    width: "100%",
    maxWidth: 900,
    alignSelf: "center",
    padding: 7,
    paddingTop:10,
    paddingBottom: 32,
    gap: 8,
  },
  searchHeader: { flexDirection: "row", alignItems: "center", gap: 2 },
  backButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  heading: { gap: 0, flex: 1 ,},
  title: { color: colorsV1.textPrimary, ...typographyV1.h2Large , paddingBottom:0},
  subtitle: { color: colorsV1.textSecondary, fontSize:13 , paddingTop:0},
  section: { gap: 5 },
  label: { color: colorsV1.textPrimary, ...typographyV1.bodyMedium , paddingLeft:5 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingLeft:5  },
  sortRow: { gap: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 13,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colorsV1.backgroundSecondary,
    borderWidth: 1,
    borderColor: colorsV1.borderColor,
    
  },
  chipSelected: {
    backgroundColor: colorsV1.primaryColor,
    borderColor: colorsV1.primaryColor,
  },
  chipText: { color: colorsV1.textSecondary, ...typographyV1.caption },
  chipTextSelected: { color: colorsV1.backgroundColor, fontWeight: "700" },
  rangeRow: { flexDirection: "row", gap: 10 },
  input: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 13,
    borderRadius: 12,
    color: colorsV1.textPrimary,
    backgroundColor: colorsV1.backgroundSecondary,
    borderWidth: 1,
    borderColor: colorsV1.borderColor,
    ...typographyV1.body,
  },
  resultsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
    paddingLeft:8 
  },
  resultsTitle: { color: colorsV1.textPrimary, ...typographyV1.h3 },
  state: {
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  discoverySection: { gap: 12 },
  discoveryHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft:8 ,
    justifyContent: "space-between",
  },
  
  errorCard: {
    gap: 5,
    padding: 14,
    borderRadius: 12,
    backgroundColor: colorsV1.backgroundSecondary,
    borderWidth: 1,
    borderColor: colorsV1.errorColor,
  },
  errorText: { color: colorsV1.errorColor, ...typographyV1.body },
});
