import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Alert } from "../../components/modals/themedAlert";
import { useFocusEffect } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { AppText } from "../../browse/components/ui";
import { spacing, radius } from "../../browse/theme";
import colorsV1 from "../../theme/colors.v1";
import typographyV1 from "../../theme/typography.v1";
import {
  getFavouriteProperties,
  replaceFavouriteProperties,
  syncFavouriteProperty,
  toggleFavouriteProperty,
} from "../../services/favouritePropertyStore";
import {
  getPropertyDetails,
  REGULAR_TABLE,
} from "../../services/propertyService";
import { subscribeToPropertyChanges } from "../../services/propertyRealtimeService";
import { getDisplayPropertyStatus } from "../../services/propertyStatus";
import { PropertyListCard } from "../../browse/features/plots/components/PropertyList";
import { propertyToPlot } from "../../browse/features/plots/propertyAdapter";

const titleFor = (item) =>
  item.title ||
  item.property_title ||
  item.property_name ||
  item.property_type ||
  item.propertyType ||
  "Property";
const locationFor = (item) =>
  [item.address || item.locality, item.city || item.town, item.pincode]
    .filter(Boolean)
    .join(", ");

export default function SavedPlotsScreen({ navigation, route }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const saved = await getFavouriteProperties();
      // Saved references are device-local. Reconcile them with the source
      // tables on every screen focus so deletes made while this device was
      // offline cannot leave orphaned cards behind.
      const reconciled = await Promise.all(saved.map(async (item) => {
        const table = item.source_table || item.sourceTable || REGULAR_TABLE;
        try {
          const { property } = await getPropertyDetails(item.id, table);
          return property ? { ...item, ...property, source_table: table } : null;
        } catch {
          // A transient read failure is not evidence that the property was
          // deleted; retain the saved reference and let a later focus retry.
          return item;
        }
      }));
      const next = reconciled.filter(Boolean);
      if (next.length !== saved.length) await replaceFavouriteProperties(next);
      setItems(next);
    } catch (loadError) {
      setError(loadError?.message || "Unable to load saved properties.");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void load();
      const unsubscribe = subscribeToPropertyChanges(async (event) => {
        if (event.kind === "foreground" || event.kind === "reconnected") {
          const saved = await getFavouriteProperties().catch(() => []);
          const refreshed = await Promise.all(
            saved.map(async (item) => {
              const table =
                item.source_table || item.sourceTable || REGULAR_TABLE;
              try {
                return (
                  (await getPropertyDetails(item.id, table)).property || null
                );
              } catch {
                return item;
              }
            }),
          );
          const next = refreshed.filter(Boolean);
          await replaceFavouriteProperties(next);
          if (active) setItems(next);
          return;
        }
        const row =
          event.eventType === "DELETE" ? event.oldRecord : event.record;
        if (!row?.id) return;
        const table = event.table;
        const deleted = event.eventType === "DELETE";
        if (active)
          setItems((current) =>
            deleted
              ? current.filter(
                  (item) =>
                    !(
                      String(item.id) === String(row.id) &&
                      (item.source_table ||
                        item.sourceTable ||
                        REGULAR_TABLE) === table
                    ),
                )
              : current.map((item) =>
                  String(item.id) === String(row.id) &&
                  (item.source_table || item.sourceTable || REGULAR_TABLE) ===
                    table
                    ? { ...item, ...row, source_table: table }
                    : item,
                ),
          );
        const existing = await getFavouriteProperties().catch(() => []);
        const savedItem = existing.find(
          (item) =>
            String(item.id) === String(row.id) &&
            (item.source_table || item.sourceTable || REGULAR_TABLE) === table,
        );
        if (savedItem)
          await syncFavouriteProperty({ ...savedItem, ...row }, table, deleted);
      });
      return () => {
        active = false;
        unsubscribe();
      };
    }, [load]),
  );

  const remove = async (item) => {
    try {
      await toggleFavouriteProperty(item);
      setItems((current) =>
        current.filter((saved) => {
          const sameId = saved.id === item.id;
          const sameSource =
            (saved.source_table || "properties") ===
            (item.source_table || "properties");
          return !sameId || !sameSource;
        }),
      );
    } catch (removeError) {
      Alert.alert(
        "Unable to remove saved property",
        removeError?.message || "Please try again.",
      );
    }
  };
  const showBackButton = route?.name !== "SavedProperties";

  return (
    <SafeAreaView
      style={styles.screen}
      edges={["top", "bottom", "left", "right"]}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {showBackButton && (
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.goBack()}
            style={styles.backButton}
          >
            <AppText style={styles.back}>‹ Back</AppText>
          </Pressable>
        )}
        <View style={styles.titleHeader}>
          <Pressable onPress={() => navigation.goBack()} style={styles.iconButton} accessibilityLabel="Back">
              <MaterialCommunityIcons name='keyboard-backspace' size={32} color= {colorsV1.primaryColor}/>
          </Pressable>
          <View style={{display:'flex' , flexDirection:'column'}}>
            <AppText variant="title" style={{fontSize:20, fontWeight:500}}>Saved Properties</AppText>
            <AppText muted style={{fontSize:14}}>Your saved properties are kept on this device.</AppText>
          </View>
        </View>
        
        {loading ? <AppText muted>Loading saved properties…</AppText> : null}
        {!!error && <AppText style={styles.error}>{error}</AppText>}

        {!loading &&
          !error &&
          items.map((item) => {
            const plot = propertyToPlot(item, { allowMissingCoordinates: true });
            if (!plot) return null;
            return <PropertyListCard
              key={`${item.source_table || "properties"}:${item.id}`}
              plot={plot}
              onPress={() => navigation.navigate("PropertyDetails", {
                propertyId: String(item.id),
                property: item,
                source: "favourites",
                sourceTable: item.source_table,
              })}
              onSavedChange={(saved) => { if (!saved) setItems(current => current.filter(savedItem => !(String(savedItem.id) === String(item.id) && (savedItem.source_table || REGULAR_TABLE) === (item.source_table || REGULAR_TABLE)))); }}
            />;
          })}

        {!loading && !error && items.length === 0 && (
          <View style={styles.empty}>
            <MaterialCommunityIcons
              name="heart-outline"
              size={54}
              color={colorsV1.primaryColor}
            />
            <AppText variant="title">No saved properties yet</AppText>
            <AppText muted style={{fontSize:15}}>
              Tap the bookmark on any property to save it here.
            </AppText>
            <Pressable
              onPress={() =>
                navigation.navigate("MainTabs", { screen: "Property" })
              }
              style={styles.button}
            >
              <AppText style={styles.buttonText}>Explore Properties</AppText>
            </Pressable>
          </View>
        )}
        {!loading && error ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void load()}
            style={styles.button}
          >
            <AppText style={styles.buttonText}>Try again</AppText>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colorsV1.backgroundColor },
  content: { flexGrow: 1, padding: spacing.lg, gap: spacing.md },
  titleHeader: { flexDirection: 'row', gap: 8, marginBottom: spacing.md },
  backButton: { alignSelf: "flex-start", paddingVertical: spacing.xs },
  back: {
    color: colorsV1.primaryColor,
    fontFamily: typographyV1.fontFamily,
    fontSize: 18,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colorsV1.backgroundSecondary,
    borderWidth: 1,
    borderColor: colorsV1.borderColor,
    gap: spacing.sm,
  },
  cardBody: { flex: 1, gap: spacing.xs, paddingVertical: spacing.xs },
  price: {
    color: colorsV1.primaryColor,
    fontFamily: typographyV1.fontFamily,
    fontWeight: "800",
  },
  openLabel: {
    color: colorsV1.primaryColor,
    fontFamily: typographyV1.fontFamily,
    fontWeight: "700",
    marginTop: spacing.xs,
  },
  status: {
    color: colorsV1.primaryColor,
    fontFamily: typographyV1.fontFamily,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  removeButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: {
    flex: 1,
    minHeight: 300,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  emptyCopy: { textAlign: "center" },
  button: {
    alignSelf: "center",
    marginTop: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: 999,
    backgroundColor: colorsV1.primaryColor,
  },
  buttonText: {
    color: colorsV1.backgroundColor,
    fontFamily: typographyV1.fontFamily,
    fontWeight: "800",
  },
  error: { color: colorsV1.errorColor },
});
