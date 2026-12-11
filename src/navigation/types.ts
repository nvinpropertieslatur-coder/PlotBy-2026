import type { SubscriptionPlanId } from '../services/subscriptionPlans';
import type { NavigatorScreenParams } from '@react-navigation/native';
export type MainTabParamList = { Property: { filters?: Record<string, unknown> } | undefined; Offers: undefined; Profile: undefined };
export type PropertyReturnTarget = 'AddProperty' | 'MyProperties' | 'EditProfile';
export type RootStackParamList = {
 MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
 EditProfile: undefined;
 AddProperty: { propertyType?: string; property?: Record<string, unknown> } | undefined;
 Subscription: undefined;
 OrderSummary: { planId: SubscriptionPlanId };
 Payment: { planId: SubscriptionPlanId };
 SignIn: { returnTo?: PropertyReturnTarget } | undefined;
 OTP: { mobileNumber: string; returnTo?: PropertyReturnTarget };
 PropertyDetails: { propertyId: string; source?: 'home' | 'profile' | 'favourites'; sourceTable?: string; plot?: any; property?: any };
 PropertyFilters: { filters?: Record<string, unknown>; candidates?: readonly any[] } | undefined;
};
