import {
  memo,
  useCallback,
  useEffect,
  useState,
  type ReactElement,
} from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookMarked,
  Compass,
  Heart,
  HeartIcon,
  MapPin,
  Route,
} from "lucide-react-native";
import { AppText } from "@/src/browse/components/ui";
import type { Plot } from "@/src/browse/features/map/types";
import { colors, radius, spacing } from "@/src/browse/theme";
import {
  formatINR,
  formatPlotArea,
  formatRatePerSqft,
} from "../utils/formatters";
import { formatCompactIndianCurrency } from "@/src/utils/priceFormatter";
import {
  isFavouriteProperty,
  toggleFavouriteProperty,
} from "@/src/services/favouritePropertyStore";
import { Alert } from "@/src/components/modals/themedAlert";

export const PropertyListCard = memo(function PropertyListCard({
  plot,
  onPress,
  onSavedChange,
}: {
  plot: Plot;
  onPress: (id: string) => void;
  onSavedChange?: (saved: boolean) => void;
}) {
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const price = plot.finalAmount ?? plot.areaSqft * plot.ratePerSqft;
  const priceLabel =
    plot.propertyType === "agriculturalLand"
      ? formatCompactIndianCurrency(price)
      : formatINR(price);
  useEffect(() => {
    let active = true;
    void isFavouriteProperty(plot)
      .then((value) => {
        if (active) setSaved(value);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [plot]);
  const performToggleSaved = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const next = await toggleFavouriteProperty(plot);
      setSaved(next);
      onSavedChange?.(next);
    } catch (error) {
      Alert.alert(
        "Unable to update saved properties",
        error instanceof Error ? error.message : "Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };
  const toggleSaved = () => {
    if (saving) return;
    if (!saved) {
      void performToggleSaved();
      return;
    }
    Alert.alert(
      "Are you sure?",
      "Are you sure you want to unsave this property?",
      [
        { text: "No", style: "cancel" },
        {
          text: "Yes",
          onPress: () => {
            void performToggleSaved();
          },
        },
      ],
    );
  };
  if (plot.propertyType === "agriculturalLand") {
    const agriculture = plot as Plot & {
      title?: string;
      total_area?: number | string;
      area_unit?: string;
      rate_per_unit?: number | string;
      total_amount?: number | string;
      land_type?: string;
      road_access?: string;
      water_sources?: unknown;
    };
    const areaValue = agriculture.total_area ?? plot.areaSqft;
    const areaUnit = agriculture.area_unit || "acre";
    const rateValue = agriculture.rate_per_unit;
    const waterSource = Array.isArray(agriculture.water_sources)
      ? agriculture.water_sources
          .map((source: any) => source?.type || source)
          .filter(Boolean)
          .join(", ")
      : typeof agriculture.water_sources === "string"
        ? agriculture.water_sources
        : "";
    return (
      <View style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            saved ? "Remove property from saved properties" : "Save property"
          }
          onPress={toggleSaved}
          disabled={saving}
          style={styles.bookmarkButton}
          hitSlop={8}
        >
          {saved ? (
            <HeartIcon size={20} color={colors.primary} fill={colors.primary} />
          ) : (
            <Heart size={20} color={colors.primary} />
          )}
        </Pressable>
        <AppText style={{fontWeight:600}} numberOfLines={1}>
          {agriculture.title || "Agricultural property"}
        </AppText>
        <AppText style={{fontWeight:600}} numberOfLines={1}>
          {areaValue != null
            ? `${Number(areaValue).toLocaleString("en-IN")} ${areaUnit}`
            : "Area unavailable"}
        </AppText>
        <View style={styles.addressRow}>
          <MapPin size={14} color={colors.primary} />
          <AppText style={styles.detailText} numberOfLines={2}>
            Address:{" "}
            {[plot.address, plot.town].filter(Boolean).join(", ") ||
              "Address unavailable"}
          </AppText>
        </View>
        {!!agriculture.land_type && (
          <View style={styles.detailRow}>
            <Compass size={14} color={colors.primary} />
            <AppText style={styles.detailText}>
              Land Type: {agriculture.land_type}
            </AppText>
          </View>
        )}
        {!!agriculture.road_access && (
          <View style={styles.detailRow}>
            <Route size={14} color={colors.primary} />
            <AppText style={styles.detailText}>
              Road Access: {agriculture.road_access}
            </AppText>
          </View>
        )}
        {!!waterSource && (
          <View style={styles.detailRow}>
            <Route size={14} color={colors.primary} />
            <AppText style={styles.detailText}>
              Water Source: {waterSource}
            </AppText>
          </View>
        )}
        <View style={styles.bottomRow}>
          <View style={styles.priceBlock}>
            <AppText style={styles.price}>
              {agriculture.total_amount != null
                ? formatCompactIndianCurrency(agriculture.total_amount)
                : priceLabel}
            </AppText>
            <AppText style={styles.rate}>
              {rateValue != null
                ? `${formatCompactIndianCurrency(rateValue)} / ${areaUnit}`
                : "Rate unavailable"}
            </AppText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View Sheti details"
            onPress={() => onPress(plot.id)}
            style={styles.viewButton}
          >
            <AppText style={styles.viewButtonText}>View Details</AppText>
            <ArrowRight size={15} color={colors.background} />
          </Pressable>
        </View>
      </View>
    );
  }
  const dimensions =
    plot.length != null && plot.width != null
      ? `${plot.length}ft × ${plot.width}ft`
      : "Dimensions unavailable";
  const area =
    Number.isFinite(plot.areaSqft) && plot.areaSqft > 0
      ? `(${Number(plot.areaSqft).toLocaleString("en-IN")} sqft)`
      : "(Area unavailable)";
  const address =
    [plot.address, plot.town].filter(Boolean).join(", ") ||
    "Address unavailable";
  const facing = plot.facing?.length
    ? plot.facing
        .map((value) => value.split(":")[0].trim())
        .filter(Boolean)
        .join(", ")
    : "Not provided";
  const roadDetails =
    plot.facing
      ?.map((value) => value.split(":").slice(1).join(":").trim())
      .filter(Boolean) || [];
  const roadValues = plot.facing_details?.trim()
    ? [plot.facing_details.trim()]
    : plot.roadWidths?.length
      ? plot.roadWidths
      : roadDetails;
  const roads = roadValues.length
    ? roadValues
        .map((value) => (/ft\b/i.test(value) ? value : `${value} ft`))
        .join(", ")
    : "Not provided";
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          saved ? "Remove property from saved properties" : "Save property"
        }
        onPress={toggleSaved}
        disabled={saving}
        style={styles.bookmarkButton}
        hitSlop={8}
      >
        {saved ? (
          <HeartIcon size={20} color={colors.primary} fill={colors.primary} />
        ) : (
          <Heart size={20} color={colors.primary} />
        )}
      </Pressable>
      <AppText style={styles.dimensions}>
        {dimensions} {area}
      </AppText>
      <View style={styles.addressRow}>
        <MapPin size={14} color={colors.primary} />
        <AppText style={styles.detailText} numberOfLines={2}>
          Address: {address}
        </AppText>
      </View>
      <View style={styles.detailRow}>
        <Compass size={14} color={colors.primary} />
        <AppText style={styles.detailText}>Facing: {facing}</AppText>
      </View>
      <View style={styles.detailRow}>
        <Route size={14} color={colors.primary} />
        <AppText style={styles.detailText}>Road Size: {roads}</AppText>
      </View>
      <View style={styles.bottomRow}>
        <View style={styles.priceBlock}>
          <AppText style={styles.price}>{priceLabel}</AppText>
          <AppText style={styles.rate}>
            {formatRatePerSqft(plot.ratePerSqft)}
          </AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View Plot"
          onPress={() => onPress(plot.id)}
          style={styles.viewButton}
        >
          <AppText style={styles.viewButtonText}>View Plot</AppText>
          <ArrowRight size={15} color={colors.background} />
        </Pressable>
      </View>
    </View>
  );
});

export function PropertyList({
  plots,
  onPressPlot,
  headerHeight,
  footer,
  emptyTitle = "No properties found.",
  emptyMessage,
  loading = false,
}: {
  plots: readonly Plot[];
  onPressPlot: (id: string) => void;
  headerHeight: number;
  footer?: ReactElement;
  emptyTitle?: string;
  emptyMessage?: string;
  loading?: boolean;
}) {
  const renderItem = useCallback(
    ({ item }: { item: Plot }) => (
      <PropertyListCard plot={item} onPress={onPressPlot} />
    ),
    [onPressPlot],
  );
  return (
    <FlatList
      data={plots}
      renderItem={renderItem}
      keyExtractor={(plot) => plot.id}
      contentContainerStyle={[
        styles.list,
        { paddingTop: headerHeight + spacing.xxl },
      ]}
      initialNumToRender={6}
      maxToRenderPerBatch={6}
      windowSize={5}
      updateCellsBatchingPeriod={40}
      removeClippedSubviews
      ListFooterComponent={footer}
      ListEmptyComponent={loading ? <View /> : (
        <View style={styles.emptyState}>
          <AppText variant="title">{emptyTitle}</AppText>
          {emptyMessage ? <AppText muted>{emptyMessage}</AppText> : null}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxxl * 3,
    gap: spacing.md,
  },
  emptyState: {
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
  },
  heading: { gap: spacing.xs, marginBottom: spacing.sm },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: "#929492",
    padding: spacing.md,
    gap: spacing.xs,
    position: "relative",
  },
  bookmarkButton: {
    position: "absolute",
    top: spacing.sm,
    right: spacing.sm,
    zIndex: 2,
    padding: spacing.xs,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  badge: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "700",
    flexShrink: 1,
  },
  dimensions: { color: "golden", fontSize: 14, fontWeight: "700" , },
  price: { color: colors.primary, fontWeight: "800", fontSize: 15 },
  addressRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.xs,
    padding: 0,
    borderRadius: radius.sm,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.xs,
  },
  detailText: { color: colors.text, flex: 1, fontSize: 13, lineHeight: 18 },
  bottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    marginTop: 2,
  },
  priceBlock: { alignItems: "flex-start", flexShrink: 1 },
  rate: { color: colors.muted, fontSize: 11, marginTop: 1 },
  viewButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
  },
  viewButtonText: { color: colors.background, fontWeight: "800", fontSize: 13 },
});
