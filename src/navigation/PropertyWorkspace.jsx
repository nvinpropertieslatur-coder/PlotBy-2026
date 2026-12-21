
import { Alert } from '../components/modals/themedAlert';
import MyPropertiesScreen from '../screens/property/MyPropertiesScreen';
import { supabase } from '../lib/supabase';

/** The sole My Properties screen is the Profile tab, retaining its original menu. */
export default function PropertyWorkspace({ navigation }) {
  const handleLogout = async () => {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) {
      Alert.alert('Sign out failed', sessionError.message);
      return;
    }

    if (!session) {
      navigation.navigate('SignIn');
      return;
    }

    const { error } = await supabase.auth.signOut();

    if (error) Alert.alert('Sign out failed', error.message);
    else navigation.navigate('SignIn');
  };

  return (
    <MyPropertiesScreen
      profileImage={undefined}
      navigation={navigation}

      onBack={() => navigation.navigate('Property')}
      onProfilePress={() => navigation.navigate('Profile')}
      onEditProfile={() => navigation.navigate('EditProfile')}
      onSubscription={() => navigation.navigate('Subscription')}
      onEnquiries={() => navigation.navigate('MyEnquiries')}

      onAddProperty={(propertyType) =>
        navigation.navigate('AddProperty', { propertyType })
      }

      onPropertyPress={(property) =>
        navigation.navigate('PropertyDetails', {
          propertyId: String(property.id),
          source: 'profile',
          sourceTable: property.source_table,
        })
      }

      onEditProperty={(property) =>
        navigation.navigate('AddProperty', {
          property,
          propertyType:
            property.source_table === 'agricultural_properties'
              ? 'agriculturalLand'
              : 'plot',
        })
      }

      onSignIn={() =>
        navigation.navigate('SignIn', { returnTo: 'MyProperties' })
      }
      onAgentLogin={() => navigation.navigate('SignIn')}
      onBuilderLogin={() => navigation.navigate('SignIn')}

      onSettings={() => navigation.navigate('Settings')}
      onHelp={() => navigation.navigate('Help')}

      onLogout={() => Alert.alert('Sign out?', 'Are you sure you want to sign out of PlotBy?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: handleLogout },
      ])}
    />
  );
}
