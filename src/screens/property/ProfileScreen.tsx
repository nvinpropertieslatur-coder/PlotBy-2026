// @ts-nocheck
import { supabase } from '../../lib/supabase';
import React, { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Camera, CalendarDays, UserRound } from 'lucide-react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  ActivityIndicator,
  Modal,
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  StyleSheet,
  Platform,
  Image,
  KeyboardAvoidingView,
  Animated,
  Easing,
} from 'react-native';
import { Alert } from '../../components/modals/themedAlert';

import colorsV1 from '../../theme/colors.v1';
import typographyV1 from '../../theme/typography.v1';

import GlassCardV1 from '../../components/GlassCardV1';
import ButtonV1 from '../../components/ButtonV1';



// DOB is a calendar date. Use local calendar parts without converting to UTC.
function dateKey(date) {
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function normalizeBirthDate(value) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  const legacy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(text);
  const key = legacy ? [legacy[3], legacy[2], legacy[1]].join('-') : text;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return '';
  const date = pickerDate(key);
  return dateKey(date) === key ? key : '';
}

function pickerDate(key) {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  return date;
}

const ProfileScreen = ({
  navigation,
}) => {

  /* =====================================================
     PERSONAL INFORMATION
     ===================================================== */

  const [name, setName] =
    useState('');

  const [dob, setDob] =
    useState('');

  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [region, setRegion] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [userId, setUserId] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [draftDate, setDraftDate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);
  const [loadError, setLoadError] = useState('');
  const busy = useRef(false);

const [showSuccess, setShowSuccess] = useState(false);

const [successScale] = useState(
  new Animated.Value(0.7)
);

const [successOpacity] = useState(
  new Animated.Value(0)
);

const [checkScale] = useState(
  new Animated.Value(0)
);

  /* =====================================================
     SAVE
     ===================================================== */


  useEffect(() => {
    let active = true;
    async function loadProfile() {
      try {
        setLoading(true);
        setLoadError('');
        const { data: { user }, error } = await supabase.auth.getUser();
        if (!active) return;
        if (!user) {
          const signedOut = error?.name === 'AuthSessionMissingError' || !error;
          if (!signedOut) throw error;
          const localProfile = await AsyncStorage.getItem('plotby:profile');
          const profile = localProfile ? JSON.parse(localProfile) : {};
          if (!active) return;
          setName(profile.full_name || '');
          setDob(normalizeBirthDate(profile.dob));
          setAddress(profile.address || [profile.city, profile.country].filter(Boolean).join(', '));
          setCity(profile.city || '');
          setRegion(profile.region || profile.country || '');
          setPostalCode(profile.postal_code || '');
          setPhoto(profile.avatar_url || null);
          return;
        }
        if (error) throw error;
        const { data: storedProfile, error: profileError } = await supabase
          .from('profiles')
          .select('id,full_name,phone,email,address,avatar_url')
          .eq('id', user.id)
          .maybeSingle();
        if (profileError) throw profileError;
        const metadata = { ...user.user_metadata, ...(storedProfile || {}) };
        setUserId(user.id);
        setName(metadata.full_name || '');
        setDob(normalizeBirthDate(metadata.dob));
        setAddress(metadata.address || [metadata.city, metadata.country].filter(Boolean).join(', '));
        setCity(metadata.city || '');
        setRegion(metadata.region || metadata.country || '');
        setPostalCode(metadata.postal_code || '');
        setPhoto(metadata.avatar_url || null);
        try {
          const localPhoto = await AsyncStorage.getItem('plotby:profile-photo:' + user.id);
          if (active && localPhoto) setPhoto(localPhoto);
        } catch {
          if (active) setLoadError('Unable to load the profile photo saved on this device.');
        }
      } catch (error) {
        if (active) setLoadError('Unable to load your profile. ' + error.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadProfile();
    return () => { active = false; };
  }, []);

  const handlePhoto = async () => {
    if (busy.current) return;
    busy.current = true;
    setPicking(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
        base64: true,
      });
      if (result.canceled) return;
      const base64 = result.assets[0]?.base64;
      if (!base64 || base64.length > 1_500_000) {
        Alert.alert('Choose a smaller photo', 'This photo could not be saved. Try a smaller image.');
        return;
      }
      const uri = 'data:image/jpeg;base64,' + base64;
      await AsyncStorage.setItem(userId ? 'plotby:profile-photo:' + userId : 'plotby:profile-photo:guest', uri);
      setPhoto(uri);
    } catch (error) {
      Alert.alert('Unable to change photo', error.message);
    } finally {
      busy.current = false;
      setPicking(false);
    }
  };

  const DateFieldContainer = Platform.OS === 'web' ? View : Pressable;
  const today = new Date();
  const todayKey = dateKey(today);
  const dateValue = dob && dob <= todayKey ? pickerDate(dob) : today;

  function openDatePicker() {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: dateValue,
        mode: 'date',
        display: 'calendar',
        maximumDate: today,
        onValueChange: (_, date) => { if (date) setDob(dateKey(date)); },
      });
    } else if (Platform.OS === 'ios') {
      setDraftDate(dateValue);
    }
  }

  const handleSave = async () => {
    if (busy.current) return;
    const profile = { full_name: name.trim(), dob, address: address.trim(), city: city.trim(), region: region.trim(), postal_code: postalCode.trim() };
    if (!profile.full_name || !profile.address || !profile.city) {
      Alert.alert('Complete your profile', 'Enter your name, city, and address.');
      return;
    }
    if (!dob || normalizeBirthDate(dob) !== dob || dob > dateKey(new Date())) {
      Alert.alert('Check your date of birth', 'Select a valid date of birth that is today or earlier.');
      return;
    }
    busy.current = true;
    setSaving(true);
    try {
      if (!userId) {
        const localPhoto = await AsyncStorage.getItem('plotby:profile-photo:guest');
        await AsyncStorage.setItem('plotby:profile', JSON.stringify({ ...profile, avatar_url: localPhoto || photo || null }));
        setShowSuccess(true);
        successScale.setValue(0.7);
        successOpacity.setValue(0);
        checkScale.setValue(0);
        Animated.parallel([
          Animated.spring(successScale, { toValue: 1, friction: 7, tension: 80, useNativeDriver: true }),
          Animated.timing(successOpacity, { toValue: 1, duration: 250, easing: Easing.out(Easing.ease), useNativeDriver: true }),
        ]).start(() => Animated.spring(checkScale, { toValue: 1, friction: 4, tension: 100, useNativeDriver: true }).start());
        return;
      }
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (user?.id !== userId) throw new Error('The active account changed. Reopen Edit Profile and try again.');
      const localPhoto = await AsyncStorage.getItem('plotby:profile-photo:' + userId);
      const profileWithPhoto = { ...profile, ...(localPhoto || photo ? { avatar_url: localPhoto || photo } : {}) };
      const { data, error } = await supabase.auth.updateUser({ data: profileWithPhoto });
      if (error) throw error;
      if (data?.user?.id !== userId ||
          Object.keys(profileWithPhoto).some(field => data.user.user_metadata?.[field] !== profileWithPhoto[field])) {
        throw new Error('Supabase did not confirm all profile changes. Please try again.');
      }
      // Confirm persistence from Supabase after the write. The profile screen
      // uses Auth user_metadata because this project has no profile table.
      const { data: confirmed, error: confirmationError } = await supabase.auth.getUser();
      if (confirmationError || confirmed?.user?.id !== userId) {
        throw confirmationError || new Error('Supabase did not return the saved profile.');
      }
      const confirmedMetadata = confirmed.user.user_metadata || {};
      if (Object.keys(profileWithPhoto).some(field => confirmedMetadata[field] !== profileWithPhoto[field])) {
        throw new Error('Supabase did not confirm the saved profile after reloading it.');
      }

      const profileRow = {
        id: userId,
        full_name: profile.full_name,
        phone: confirmed.user.phone || null,
        email: confirmed.user.email || null,
        address: profile.address,
        avatar_url: confirmedMetadata.avatar_url || null,
      };
      const { error: profileWriteError } = await supabase
        .from('profiles')
        .upsert(profileRow, { onConflict: 'id' });
      if (profileWriteError) throw profileWriteError;
      const { data: savedProfile, error: profileReadError } = await supabase
        .from('profiles')
        .select('id,full_name,phone,email,address,avatar_url')
        .eq('id', userId)
        .single();
      if (
        profileReadError ||
        savedProfile?.id !== userId ||
        savedProfile?.full_name !== profileRow.full_name ||
        savedProfile?.address !== profileRow.address ||
        savedProfile?.avatar_url !== profileRow.avatar_url
      ) {
        throw profileReadError || new Error('Supabase did not confirm the saved profile row.');
      }
      const persistedProfile = { ...confirmedMetadata, ...savedProfile };
      setName(persistedProfile.full_name || '');
      setDob(normalizeBirthDate(confirmedMetadata.dob));
      setAddress(persistedProfile.address || '');
      setCity(persistedProfile.city || '');
      setRegion(persistedProfile.region || '');
      setPostalCode(persistedProfile.postal_code || '');
      setPhoto(persistedProfile.avatar_url || null);
    } catch (error) {
      if (error?.name === 'AuthSessionMissingError') {
        setLoadError('Your session ended. Sign in to save your profile.');
      }
      Alert.alert('Unable to save profile', error.message);
      return;
    } finally {
      busy.current = false;
      setSaving(false);
    }

  setShowSuccess(true);

  successScale.setValue(0.7);
  successOpacity.setValue(0);
  checkScale.setValue(0);

  Animated.parallel([
    Animated.spring(successScale, {
      toValue: 1,
      friction: 7,
      tension: 80,
      useNativeDriver: true,
    }),

    Animated.timing(successOpacity, {
      toValue: 1,
      duration: 250,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }),
  ]).start(() => {
    Animated.spring(checkScale, {
      toValue: 1,
      friction: 4,
      tension: 100,
      useNativeDriver: true,
    }).start();
  });
};

const closeSuccess = () => {
  Animated.parallel([
    Animated.timing(successOpacity, {
      toValue: 0,
      duration: 180,
      useNativeDriver: true,
    }),

    Animated.timing(successScale, {
      toValue: 0.8,
      duration: 180,
      useNativeDriver: true,
    }),
  ]).start(() => {
    setShowSuccess(false);
  });
};

  /* =====================================================
     BOTTOM NAV
     ===================================================== */




  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.form} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={
          styles.scrollContent
        }
      >

        {/* =================================================
            HEADER
            ================================================= */}

        <View style={styles.editProfileHeader}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            accessibilityLabel="Back"
            accessibilityRole="button"
          >
            <MaterialCommunityIcons
              name="keyboard-backspace"
              size={32}
              color={colorsV1.primaryColor}
            />
          </Pressable>
          <Text style={styles.editProfileTitle}>Edit Profile</Text>
        </View>

        {/* =================================================
            PROFILE HERO
            ================================================= */}

        <View style={styles.profileHero}>

          <View style={styles.profileGlow} />

          <View style={styles.avatarOuter}>

            <Pressable style={styles.avatar}
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
              disabled={loading || saving || picking}
              onPress={handlePhoto}
            >

              {photo
                ? <Image source={{ uri: photo }} style={styles.avatarImage} />
                : <UserRound size={42} color={colorsV1.primaryColor} />}

            </Pressable>
            <Pressable
              style={styles.cameraButton}
              accessibilityRole="button"
              accessibilityLabel="Add profile photo"
              disabled={loading || saving || picking}
              onPress={handlePhoto}
            >
              {picking ? <ActivityIndicator size="small" color={colorsV1.black} /> : <Camera size={17} color={colorsV1.black} />}
            </Pressable>

          </View>


          <Text style={styles.profileName}>
            {name}
          </Text>


          {loading && <Text style={styles.label}>Loading profile…</Text>}
          {!!loadError && <Text accessibilityRole="alert" style={styles.label}>{loadError}</Text>}

        </View>


        {/* =================================================
            PERSONAL INFORMATION
            ================================================= */}

        <GlassCardV1
          style={styles.sectionCard}
        >

          <Text style={styles.sectionTitle}>
            PERSONAL INFORMATION
          </Text>


          <ProfileField
            label="Name"
            editable={!loading && !saving}
            value={name}
            onChangeText={setName}
          />

          <View style={styles.fieldContainer}>
            <Text style={styles.label}>Date of Birth</Text>
            <DateFieldContainer
              {...(Platform.OS === 'web' ? {} : {
                accessibilityRole: 'button',
                accessibilityLabel: 'Date of Birth',
                disabled: loading || saving,
                onPress: openDatePicker,
              })}
              style={[styles.input, styles.dateField]}
            >
              <Text style={[styles.dateText, !dob && styles.datePlaceholder]}>
                {dob ? dob.split('-').reverse().join('-') : 'DD-MM-YYYY'}
              </Text>
              <CalendarDays size={20} color={colorsV1.primaryColor} />
              {Platform.OS === 'web' && React.createElement('input', {
                type: 'date',
                'aria-label': 'Date of Birth',
                value: dob,
                max: todayKey,
                disabled: loading || saving,
                onClick: event => {
                  try { event.currentTarget.showPicker?.(); } catch { /* Browser handles the native input. */ }
                },
                onChange: event => {
                  const date = normalizeBirthDate(event.target.value);
                  if (date && date <= todayKey) setDob(date);
                },
                style: { position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' },
              })}
            </DateFieldContainer>
          </View>

          <ProfileField
            label="City"
            editable={!loading && !saving}
            value={city}
            onChangeText={setCity}
            placeholder="Enter your city"
          />

          <ProfileField
            label="State / Region"
            editable={!loading && !saving}
            value={region}
            onChangeText={setRegion}
            placeholder="Enter your state or region"
          />

          <ProfileField
            label="Postal Code"
            editable={!loading && !saving}
            value={postalCode}
            onChangeText={setPostalCode}
            placeholder="Enter your postal code"
            autoCapitalize="none"
          />

          <ProfileField
            label="Address"
            editable={!loading && !saving}
            value={address}
            onChangeText={setAddress}
            placeholder="Enter your address"
          />

        </GlassCardV1>

        {/* =================================================
            SAVE
            ================================================= */}

        <ButtonV1
          title={saving ? "Saving…" : "Save"}
          icon={saving ? <ActivityIndicator color={colorsV1.backgroundColor} /> : null}
          disabled={loading || saving || picking}
          onPress={handleSave}
          style={styles.saveButton}
        />


        <View style={styles.bottomSpace} />

      </ScrollView>
      </KeyboardAvoidingView>
      {draftDate && (
        <Modal transparent animationType="fade" onRequestClose={() => setDraftDate(null)}>
          <View style={styles.dateOverlay}>
            <View style={styles.dateDialog}>
              <Text style={styles.sectionTitle}>Date of Birth</Text>
              <DateTimePicker
                value={draftDate}
                mode="date"
                display="inline"
                maximumDate={today}
                themeVariant="dark"
                onValueChange={(_, date) => { if (date) setDraftDate(date); }}
              />
              <View style={styles.dateActions}>
                <ButtonV1 title="Cancel" variant="outline" onPress={() => setDraftDate(null)} />
                <ButtonV1 title="Done" onPress={() => { setDob(dateKey(draftDate)); setDraftDate(null); }} />
              </View>
            </View>
          </View>
        </Modal>
      )}
       {showSuccess && (
  <View style={styles.successOverlay}>

    <Animated.View
      style={[
        styles.successCard,
        {
          opacity: successOpacity,
          transform: [
            {
              scale: successScale,
            },
          ],
        },
      ]}
    >

      <Animated.View
        style={[
          styles.successCircle,
          {
            transform: [
              {
                scale: checkScale,
              },
            ],
          },
        ]}
      >
        <Text style={styles.checkMark}>
          ✓
        </Text>
      </Animated.View>

      <Text style={styles.successTitle}>
        Changes Saved!
      </Text>

      <Text style={styles.successMessage}>
        Your profile has been updated successfully.
      </Text>

      <Pressable
        style={({ pressed }) => [
          styles.successButton,
          pressed && styles.successButtonPressed,
        ]}
        onPress={closeSuccess}
      >
        <Text style={styles.successButtonText}>
          Done
        </Text>
      </Pressable>

    </Animated.View>

  </View>
)}

      {/* ===================================================
          BOTTOM NAV
          =================================================== */}

      

    </SafeAreaView>
  );
};


/* =========================================================
   PROFILE FIELD
   ========================================================= */

const ProfileField = ({
  label,
  value,
  onChangeText,
  placeholder,
  editable,
  autoCapitalize = "words",
}) => {

  return (
    <View style={styles.fieldContainer}>

      <Text style={styles.label}>
        {label}
      </Text>


      <View style={styles.inputWrapper}>

        <TextInput
          value={value}
          onChangeText={onChangeText}
          accessibilityLabel={label}
          editable={editable}
          autoCapitalize={autoCapitalize}
          placeholder={placeholder}
          style={styles.input}
          placeholderTextColor={colorsV1.textMuted}
          selectionColor={colorsV1.primaryColor}
        />
      </View>

    </View>
  );
};


/* =========================================================
   STYLES
   ========================================================= */

const styles = StyleSheet.create({

  screen: {
    flex: 1,

    backgroundColor:
      colorsV1.backgroundColor,
  },

  editProfileHeader: {
    width: '100%',
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
  },

  iconButton: {
    width: 42,
    height: 42,
    marginRight: 10,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colorsV1.cardBackground,
    borderWidth: 1,
    borderColor: colorsV1.borderColor,
  },

  editProfileTitle: {
    flex: 1,
    color: colorsV1.textPrimary,
    ...typographyV1.h1,
    fontSize: 24,
    fontWeight: '700',
  },

    successOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,

      backgroundColor: 'rgba(0, 0, 0, 0.72)',

      alignItems: 'center',
      justifyContent: 'center',

      paddingHorizontal: 30,

      zIndex: 999,
    },

    successCard: {
      width: '100%',
      maxWidth: 360,

      paddingHorizontal: 26,
      paddingVertical: 30,

      borderRadius: 26,

      backgroundColor: '#151515',

      borderWidth: 1,
      borderColor: 'rgba(124, 255, 61, 0.25)',

      alignItems: 'center',

      shadowColor: '#000',
      shadowOffset: {
        width: 0,
        height: 12,
      },
      shadowOpacity: 0.45,
      shadowRadius: 25,

      elevation: 15,
    },

    successCircle: {
      width: 76,
      height: 76,

      borderRadius: 38,

      backgroundColor: 'rgba(124, 255, 61, 0.12)',

      borderWidth: 2,
      borderColor: colorsV1.primaryColor,

      alignItems: 'center',
      justifyContent: 'center',

      marginBottom: 20,
    },

    checkMark: {
      color: colorsV1.primaryColor,

      fontSize: 42,
      fontWeight: '800',

      marginTop: -3,
    },

    successTitle: {
      color: colorsV1.textPrimary,

      fontSize: 24,
      fontWeight: '800',

      marginBottom: 8,

      textAlign: 'center',
    },

    successMessage: {
      color: colorsV1.textSecondary,

      fontSize: 15,
      lineHeight: 22,

      textAlign: 'center',

      marginBottom: 24,

      paddingHorizontal: 10,
    },

    successButton: {
      width: '100%',
      height: 48,

      borderRadius: 24,

      backgroundColor: colorsV1.primaryColor,

      alignItems: 'center',
      justifyContent: 'center',
    },

    successButtonPressed: {
      opacity: 0.7,
      transform: [
        {
          scale: 0.98,
        },
      ],
    },

    successButtonText: {
      color: colorsV1.black,

      fontSize: 16,
      fontWeight: '800',
    },

  scrollContent: {
    width: '100%',

    maxWidth: 900,

    alignSelf: 'center',

    paddingHorizontal: 20,

    paddingTop:
      Platform.OS === 'web'
        ? 24
        : 16,

    paddingBottom: 20,
  },


  /* =====================================================
     PROFILE HERO
     ===================================================== */

  profileHero: {
    alignItems: 'center',

    paddingTop: 12,

    paddingBottom: 22,

    position: 'relative',
  },



  /* =====================================================
     AVATAR
     ===================================================== */

  avatarOuter: {
    position: 'relative',

    marginTop: 4,
  },

  avatar: {
    width: 92,
    height: 92,

    borderRadius: 46,

    alignItems: 'center',
    justifyContent: 'center',

    backgroundColor:
      colorsV1.backgroundSecondary,

    borderWidth: 2,

    borderColor:
      colorsV1.primaryColor,

    shadowColor:
      colorsV1.primaryColor,

    shadowOffset: {
      width: 0,
      height: 0,
    },

    shadowOpacity: 0.25,

    shadowRadius: 16,

    elevation: 5,
  },

  avatarImage: { width: 88, height: 88, borderRadius: 44 },
  cameraButton: {
    position: 'absolute',
    right: -2,
    bottom: 0,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colorsV1.primaryColor,
    borderWidth: 3,
    borderColor: colorsV1.backgroundColor,
    zIndex: 2,
  },
  form: { flex: 1 },


  /* =====================================================
     CAMERA
     ===================================================== */




  /* =====================================================
     PROFILE TEXT
     ===================================================== */

  profileName: {
    marginTop: 12,

    color: colorsV1.textPrimary,

    ...typographyV1.h2,

    fontWeight: '700',
  },

  profileRole: {
    marginTop: 4,

    color: colorsV1.textSecondary,

    ...typographyV1.body,
  },


  /* =====================================================
     CARDS
     ===================================================== */

  sectionCard: {
    marginTop: 14,

    padding: 18,

    borderRadius: 20,
  },

  sectionTitle: {
    marginBottom: 18,

    color: colorsV1.primaryColor,

    ...typographyV1.label,

    fontWeight: '700',

    letterSpacing: 1,
  },


  /* =====================================================
     FIELDS
     ===================================================== */

  fieldContainer: {
    marginBottom: 14,
  },

  label: {
    marginBottom: 6,

    color: colorsV1.textSecondary,

    ...typographyV1.label,
  },

  dateField: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dateText: { color: colorsV1.textPrimary, ...typographyV1.body },
  datePlaceholder: { color: colorsV1.textMuted },
  dateOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.65)' },
  dateDialog: { width: '100%', maxWidth: 420, padding: 18, gap: 12, backgroundColor: '#121212', borderRadius: 18, borderWidth: 1, borderColor: '#303830' },
  dateActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  inputWrapper: {
    height: 50,
    position: 'relative',

    justifyContent: 'center',
  },

  input: {
    width: '100%',

    height: 50,
    paddingHorizontal: 14,

    paddingVertical: 0,

    borderRadius: 12,

    backgroundColor:
      colorsV1.cardBackgroundLight,

    borderWidth: 1,

    borderColor:
      colorsV1.borderColor,

    color: colorsV1.textPrimary,

    ...typographyV1.body,

  },

  dropdownInput: {
    paddingRight: 38,
  },

  dropdownIcon: {
    position: 'absolute',

    right: 14,

    color: colorsV1.textSecondary,

    fontSize: 18,

    pointerEvents: 'none',
  },


  /* =====================================================
     PASSWORD
     ===================================================== */

  passwordContainer: {
    height: 46,

    flexDirection: 'row',

    alignItems: 'center',

    borderRadius: 12,

    backgroundColor:
      colorsV1.cardBackgroundLight,

    borderWidth: 1,

    borderColor:
      colorsV1.borderColor,
  },

  passwordInput: {
    flex: 1,

    height: 46,

    paddingHorizontal: 14,

    color: colorsV1.textPrimary,

    ...typographyV1.body,
  },

  eyeButton: {
    width: 44,

    height: 44,

    alignItems: 'center',
    justifyContent: 'center',
  },

  eyeText: {
    color: colorsV1.textSecondary,

    fontSize: 17,
  },


  /* =====================================================
     SAVE
     ===================================================== */

  saveButton: {
    marginTop: 20,
    width: '100%',
    minHeight: 52,

    borderRadius: 24,
  },


  /* =====================================================
     PRESS
     ===================================================== */

  pressed: {
    opacity: 0.7,
  },


  bottomSpace: {
    height: 20,
  },

});

export default ProfileScreen;
