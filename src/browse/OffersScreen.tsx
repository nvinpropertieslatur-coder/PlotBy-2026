import { useNavigation } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Pressable, StyleSheet, View } from "react-native";
import { ArrowLeft, Tag } from "lucide-react-native";
import { AppEmptyState, AppText } from "@/src/browse/components/ui";
import { colors, radius, spacing } from "@/src/browse/theme";

export default function OffersScreen() {
  const navigation = useNavigation<any>();
  const goHome = () => navigation.navigate("MainTabs", { screen: "Property" });

  return (
    <SafeAreaView edges={["top", "bottom"]} style={styles.container}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go to Home"
          onPress={goHome}
          style={styles.backButton}
        >
          <ArrowLeft size={23} color={colors.primary} />
        </Pressable>
        <View style={styles.heading}>
          <AppText style={styles.title}>Offers</AppText>
          <AppText style={styles.subtitle}>
            Value picks with special pricing
          </AppText>
        </View>
      </View>
      <View style={styles.content}>
        <View style={styles.emptyIcon}>
          <Tag size={24} color={colors.primary} />
        </View>
        <AppEmptyState
          title="No Offers Available"
          message="There are currently no active offers. Please check back later."
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: 20,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 58,
    gap: spacing.sm,
    borderBottomColor: colors.border,
  },
  backButton: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  heading: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 23, fontWeight: "800" },
  subtitle: { color: colors.muted, fontSize: 13 },
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(124,255,61,0.10)",
    borderWidth: 1,
    borderColor: "rgba(124,255,61,0.22)",
  },
});
