import { memo } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";

import { AppText } from "@/src/browse/components/ui";
import { colors, spacing } from "@/src/browse/theme";
import type { Plot } from "@/src/browse/features/map/types";
import { getDisplayPropertyStatus } from "../../../../services/propertyStatus";

import {
  formatCompactIndianCurrency,
  formatPriceInLakhsCrores,
} from "../../../../utils/priceFormatter";
import { formatPlotArea, formatRatePerSqft } from "../utils/formatters";

type PlotWithDimensions = Plot & {
  width?: number | null;
  length?: number | null;
};

type PlotCardProps = {
  plot: PlotWithDimensions;
  onPress: () => void;
  onPressDetails?: () => void;
  mapVariant?: boolean;
  maxCardHeight?: number;
};

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

function Feature({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View style={styles.feature}>
      <MaterialCommunityIcons name={icon} size={14} color={colors.muted} />
      <AppText style={styles.featureText} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

function displayPrice(value: number): string {
  return formatPriceInLakhsCrores(value);
}

export const PlotCard = memo(function PlotCard({
  plot,
  onPress,
  onPressDetails,
  mapVariant = false,
  maxCardHeight,
}: PlotCardProps) {
  const basePrice = plot.areaSqft * plot.ratePerSqft;
  const agriculture = plot.propertyType === "agriculturalLand";
  const storedArea = plot as PlotWithDimensions & {
    total_area?: number;
    area_unit?: string;
    rate_per_unit?: number;
  };
  const agricultureRecord = plot as PlotWithDimensions & {
    title?: string;
    discount_percent?: number | string | null;
    total_amount?: number | string | null;
  };
  const areaLabel =
    agriculture && storedArea.total_area != null
      ? `${storedArea.total_area.toLocaleString("en-IN")} ${storedArea.area_unit || "acre"}`
      : formatPlotArea(plot.areaSqft);
  const rateLabel =
    agriculture && storedArea.rate_per_unit != null
      ? `${formatCompactIndianCurrency(storedArea.rate_per_unit)} / ${storedArea.area_unit || "acre"}`
      : formatRatePerSqft(plot.ratePerSqft);

  const finalPrice = plot.finalAmount ?? basePrice;

  const hasDiscount =
    Number.isFinite(basePrice) &&
    Number.isFinite(finalPrice) &&
    basePrice > 0 &&
    finalPrice >= 0 &&
    finalPrice < basePrice;

  const savings = hasDiscount ? basePrice - finalPrice : 0;

  const discountPercent = hasDiscount
    ? Math.round((savings / basePrice) * 100)
    : 0;

  const dimensions =
    plot.width != null && plot.length != null
      ? `${plot.width} × ${plot.length} ft`
      : null;

  const road = plot.facing_details || plot.road_details || plot.roadWidths?.[0];
  const roadDisplay = road != null && mapVariant && !/\bft\b/i.test(String(road))
    ? `${road} ft`
    : road;

  const location = plot.locality || plot.address || "Location not provided";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View property details, ${areaLabel}, ${agriculture ? formatCompactIndianCurrency(agricultureRecord.total_amount) : displayPrice(finalPrice)}`}
      onPress={onPress}
      style={[
        styles.card,
        maxCardHeight != null ? { maxHeight: maxCardHeight } : undefined,
      ]}
    >
      {plot.photoUri && (
        <Image
          source={{ uri: plot.photoUri }}
          style={styles.image}
          accessibilityLabel="Property image"
        />
      )}
      {/* Top drag indicator */}

      {/* Main two-column layout */}
      {agriculture ? (
        <View style={styles.infoRow}>
          <View style={styles.sizeColumn}>
            <AppText style={styles.verification}>
              {displayStatusText(plot)}
            </AppText>
            <AppText
              style={styles.dimensions}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {agricultureRecord.title || "Agricultural property"}
            </AppText>
            <AppText style={styles.area} numberOfLines={1} adjustsFontSizeToFit>
              {areaLabel}
            </AppText>
          </View>
          <View style={styles.priceColumn}>
            <AppText style={styles.rate} numberOfLines={1} adjustsFontSizeToFit>
              {rateLabel}
            </AppText>
            <View style={styles.discountBadge}>
              <MaterialCommunityIcons
                name="tag-outline"
                size={12}
                color="#101010"
              />
              <AppText style={styles.discountText}>
                {agricultureRecord.discount_percent != null
                  ? `${agricultureRecord.discount_percent}% OFF`
                  : "DISCOUNT N/A"}
              </AppText>
            </View>
            <AppText style={styles.finalLabel}>FINAL TOTAL AMOUNT</AppText>
            <AppText
              style={styles.finalPrice}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {agricultureRecord.total_amount != null
                ? formatCompactIndianCurrency(agricultureRecord.total_amount)
                : "Price unavailable"}
            </AppText>
          </View>
        </View>
      ) : (
        <View style={styles.infoRow}>
          {/* LEFT: PLOT SIZE */}
          <View style={styles.sizeColumn}>
            {/* Location */}
            <View style={styles.location}>
              <MaterialCommunityIcons
                name="map-marker-outline"
                size={16}
                color={colors.muted}
              />

              <AppText style={styles.locationText} numberOfLines={1}>
                {mapVariant ? `Address: ${location}` : location}
              </AppText>
            </View>

            <AppText
              style={styles.dimensions}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {mapVariant && dimensions
                ? dimensions.replace(' × ', ' ft × ').replace(' ft ft', ' ft')
                : dimensions ?? "Not specified"}

              <AppText
                style={styles.area}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {" "}
                ( {areaLabel} )
              </AppText>
            </AppText>

            <View style={styles.features}>
              {plot.primaryFacing && (
                <Feature
                  icon="compass-outline"
                  label={mapVariant
                    ? `${plot.primaryFacing} Facing`
                    : `${plot.primaryFacing} facing`}
                />
              )}

              {road != null && (
                <Feature
                  icon="road-variant"
                  label={mapVariant ? `Road Size: ${roadDisplay}` : `${road} road`}
                />
              )}
            </View>
          </View>

          {/* RIGHT: PRICE */}
          <View style={styles.priceColumn}>
            <AppText style={styles.rate} numberOfLines={1} adjustsFontSizeToFit>
              {rateLabel}
            </AppText>

            {hasDiscount && (
              <>
                <AppText style={styles.original}>
                  {displayPrice(basePrice)}
                </AppText>

                <View style={styles.discountBadge}>
                  <MaterialCommunityIcons
                    name="tag-outline"
                    size={12}
                    color="#101010"
                  />

                  <AppText style={styles.discountText}>
                    {discountPercent}% OFF
                  </AppText>
                </View>
              </>
            )}

            <AppText style={styles.finalLabel}>ASKING PRICE</AppText>

            <AppText
              style={styles.finalPrice}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {displayPrice(finalPrice)}
            </AppText>

            {hasDiscount && (
              <AppText style={styles.savings}>
                Save {displayPrice(savings)}
              </AppText>
            )}
          </View>
        </View>
      )}

      {/* Bottom action */}
      <View style={styles.divider} />

      <Pressable
        disabled={!onPressDetails}
        onPress={onPressDetails}
        style={styles.footer}
        accessibilityRole={onPressDetails ? "button" : undefined}
        accessibilityLabel={onPressDetails ? "View Property Details" : undefined}
      >
        <AppText style={styles.footerText}>
          {onPressDetails
            ? "VIEW PROPERTY DETAILS"
            : agriculture
              ? "VIEW SHETI DETAILS"
              : "VIEW PLOT DETAILS"}
        </AppText>

        <MaterialCommunityIcons
          name="arrow-top-right"
          size={18}
          color={colors.primary}
        />
      </Pressable>
    </Pressable>
  );
});

function displayStatusText(plot: Plot) {
  const displayStatus = getDisplayPropertyStatus({
    source_table:
      plot.propertyType === "agriculturalLand"
        ? "agricultural_properties"
        : "properties",
    verification_status: plot.verificationStatus,
    listing_status: plot.listing_status,
    status: plot.status,
  });
  return displayStatus.replaceAll("_", " ").toUpperCase();
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.xl,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 16,
    backgroundColor: colors.background,
    overflow: "hidden",
  },
  image: {
    width: "100%",
    height: 96,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: colors.surface,
  },
  verification: {
    color: colors.primary,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.5,
  },

  location: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },

  locationText: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 13,
    flexShrink: 1,
  },

  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 0,
  },

  sizeColumn: {
    flex: 1.2,
    minWidth: 0,
    alignItems: "flex-start",
    gap: 3,
  },

  priceColumn: {
    flex: 0.8,
    minWidth: 0,
    alignItems: "flex-end",
    gap: 3,
  },

  eyebrow: {
    color: colors.muted,
    fontSize: 8,
    lineHeight: 10,
    fontWeight: "700",
  },

  dimensions: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "800",
  },

  area: {
    color: colors.yellow,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
  },

  features: {
    alignItems: "flex-start",
    gap: 3,
    marginTop: 0,
  },

  feature: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#242424",
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 3,
    maxWidth: "100%",
  },

  featureText: {
    fontSize: 9,
    lineHeight: 12,
    color: colors.text,
    flexShrink: 1,
  },

  rate: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "700",
    textAlign: "right",
  },

  original: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 13,
    textDecorationLine: "line-through",
  },

  discountBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: colors.primary,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },

  discountText: {
    color: "#101010",
    fontSize: 8,
    lineHeight: 11,
    fontWeight: "800",
  },

  finalLabel: {
    color: colors.muted,
    fontSize: 8,
    lineHeight: 10,
    fontWeight: "700",
    marginTop: 0,
  },

  finalPrice: {
    color: colors.primary,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: "800",
    textAlign: "right",
  },

  savings: {
    color: colors.primary,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: "600",
  },

  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginTop: 7,
    marginBottom: 6,
  },

  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 1,
  },

  footerText: {
    color: colors.primary,
    fontSize: 9,
    lineHeight: 13,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
});
