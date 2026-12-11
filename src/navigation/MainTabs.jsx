import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Bookmark, House, Search, Tag, UserRound } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PropertyScreen from '../browse/PropertyScreen';
import OffersScreen from '../browse/OffersScreen';
import SearchScreen from '../screens/property/SearchScreen';
import SavedPlotsScreen from '../screens/profile/SavedPlotsScreen';
import PropertyWorkspace from './PropertyWorkspace';
import colorsV1 from '../theme/colors.v1';
import typographyV1 from '../theme/typography.v1';
const Tab = createBottomTabNavigator();
export default function MainTabs() {
 const insets = useSafeAreaInsets();
 return <Tab.Navigator backBehavior="history" screenOptions={{ headerShown: false, tabBarHideOnKeyboard: true, tabBarActiveTintColor: colorsV1.primaryColor, tabBarInactiveTintColor: colorsV1.textSecondary,
 tabBarStyle: { backgroundColor: colorsV1.backgroundColor, borderTopColor: colorsV1.borderColor, borderTopLeftRadius: 22, borderTopRightRadius: 22, height: 64 + insets.bottom, paddingTop: 5, paddingBottom: Math.max(insets.bottom, 5) }, tabBarLabelStyle: { ...typographyV1.caption, fontFamily: typographyV1.fontFamily, fontSize: 9, lineHeight: 11, fontWeight: '600' }, tabBarItemStyle: { paddingVertical: 1 } }}>
 <Tab.Screen name="Property" component={PropertyScreen} options={{ tabBarLabel: 'Home', tabBarAccessibilityLabel: 'Home', tabBarIcon: ({ color }) => <House size={21} color={color} /> }} />
 <Tab.Screen name="Search" component={SearchScreen} options={{ tabBarAccessibilityLabel: 'Search', tabBarIcon: ({ color }) => <Search size={21} color={color} /> }} />
 <Tab.Screen name="SavedProperties" component={SavedPlotsScreen} options={{ tabBarLabel: 'Saved Properties', tabBarAccessibilityLabel: 'Saved Properties', tabBarIcon: ({ color }) => <Bookmark size={21} color={color} /> }} />
 <Tab.Screen name="Offers" component={OffersScreen} options={{ tabBarAccessibilityLabel: 'Offers', tabBarIcon: ({ color }) => <Tag size={21} color={color} /> }} />
 <Tab.Screen name="Profile" component={PropertyWorkspace} options={{ tabBarIcon: ({ color }) => <UserRound size={21} color={color} /> }} />
 </Tab.Navigator>;
}
