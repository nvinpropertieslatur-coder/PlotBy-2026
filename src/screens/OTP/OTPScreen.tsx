// @ts-nocheck
import React, {
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Alert } from '../../components/modals/themedAlert';

import { LinearGradient } from 'expo-linear-gradient';

import { Ionicons } from '@expo/vector-icons';

import { getAuthReturnState } from '../../navigation/authReturn';
import { showSuccessMessage } from '../../utils/showSuccessMessage';
import { supabase } from '../../lib/supabase';
import { sendWhatsAppOtp, verifyWhatsAppOtp } from '../../services/whatsappAuthService';

function safeAuthErrorMessage(value) {
  const message = value instanceof Error ? value.message : String(value || 'Authentication failed.');
  return message
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted token]')
    .replace(/\+?\d[\d\s()-]{7,}\d/g, '[redacted number]')
    .replace(/\b\d{6,}\b/g, '[redacted]');
}

export default function OTPScreen({
  route,
  navigation,
}) {

  // =====================================================
  // GET MOBILE NUMBER FROM SIGN IN SCREEN
  // =====================================================

  const mobileNumber =
    route?.params?.mobileNumber || '';

  const channel = route?.params?.channel || 'sms';
  const isWhatsApp = channel === 'whatsapp';

  // =====================================================
  // OTP STATE
  // =====================================================

  const otpLength = isWhatsApp ? 6 : 4;
  const [otp, setOtp] = useState(() => Array(otpLength).fill(''));

  // =====================================================
  // TIMER
  // =====================================================

  const [timeLeft, setTimeLeft] = useState(isWhatsApp ? 60 : 30);

  const [loading, setLoading] =
    useState(false);
  const verifyInFlight = useRef(false);

  // =====================================================
  // OTP INPUT REFERENCES
  // =====================================================

  const inputRefs = [
    useRef(null), useRef(null), useRef(null),
    useRef(null), useRef(null), useRef(null),
  ];

  // =====================================================
  // COUNTDOWN TIMER
  // =====================================================

  useEffect(() => {

    if (timeLeft <= 0) {
      return;
    }

    const timer = setInterval(() => {

      setTimeLeft(
        (previousTime) => {

          if (previousTime <= 1) {
            return 0;
          }

          return previousTime - 1;

        }
      );

    }, 1000);

    return () => {
      clearInterval(timer);
    };

  }, [timeLeft]);

  // =====================================================
  // OTP INPUT
  // =====================================================

  const handleOTPChange = (
    value,
    index
  ) => {

    const number = value.replace(/[^0-9]/g, '').slice(0, otpLength);
    const newOtp = [...otp];
    if (number.length > 1) {
      number.split('').forEach((digit, offset) => {
        if (index + offset < otpLength) newOtp[index + offset] = digit;
      });
    } else {
      newOtp[index] = number;
    }

    setOtp(newOtp);

    // Automatically move to next box
    if (
      number &&
      index + number.length < otpLength
    ) {

      inputRefs[index + number.length]
        .current
        ?.focus();

    }
  };

  // =====================================================
  // BACKSPACE
  // =====================================================

  const handleKeyPress = (
    event,
    index
  ) => {

    if (
      event.nativeEvent.key ===
        'Backspace' &&
      otp[index] === '' &&
      index > 0
    ) {

      inputRefs[index - 1]
        .current
        ?.focus();

    }
  };

  const returnToApp = (returnTo = route?.params?.returnTo) => {
    navigation.reset(getAuthReturnState(returnTo, navigation.getState().routes));
  };

  // =====================================================
  // VERIFY OTP WITH SUPABASE
  // =====================================================

  const handleVerify = async () => {

    const enteredOTP =
      otp.join('');

    // Check OTP length

    if (
      enteredOTP.length !== otpLength
    ) {

      Alert.alert(
        'Invalid OTP',
        `Please enter the complete ${otpLength}-digit OTP.`
      );

      return;
    }

    if (!mobileNumber) {

      Alert.alert(
        'Error',
        'Mobile number is missing. Please go back and try again.'
      );

      return;
    }

    if (verifyInFlight.current) return;
    verifyInFlight.current = true;
    let authStep = 'otp-verification';

    try {

      setLoading(true);

      // =================================================
      // WHATSAPP OTP VERIFICATION
      // =================================================

      if (isWhatsApp) {
        const result = await verifyWhatsAppOtp(mobileNumber, enteredOTP);

        if (!result.success) {
          const otpRejected = [
            'INVALID_OR_EXPIRED_OTP',
            'INVALID_OTP_FORMAT',
            'INVALID_OTP',
            'OTP_EXPIRED',
            'NO_OTP_FOUND',
            'MAX_ATTEMPTS_EXCEEDED',
          ].includes(result.code || '');
          Alert.alert(
            otpRejected ? 'Invalid OTP' : 'Verification failed',
            result.error || (otpRejected
              ? 'Incorrect or expired OTP. Please request a new code and try again.'
              : `The verification service did not confirm the request${result.code ? ` (${result.code})` : ''}. Please try again.`)
          );
          return;
        }

        if (!result.session?.access_token || !result.session?.refresh_token) {
          throw new Error('OTP was verified but the authentication server did not return a Supabase session. Please request a new code.');
        }

        authStep = 'client-set-session';
        console.info('[Auth] Applying Supabase session', {
          step: authStep,
          authFlowVersion: result.authFlowVersion || null,
          accessTokenPresent: typeof result.session.access_token === 'string',
          accessTokenFormatValid: result.session.access_token.split('.').length === 3,
          refreshTokenPresent: typeof result.session.refresh_token === 'string' && result.session.refresh_token.length > 0,
        });
        const { data: appliedSession, error: sessionError } = await supabase.auth.setSession({
          access_token: result.session.access_token,
          refresh_token: result.session.refresh_token,
        });
        if (sessionError) {
          console.error('[Auth] Supabase rejected returned session', {
            step: authStep,
            code: sessionError.code || null,
            errorName: sessionError.name,
            errorMessage: safeAuthErrorMessage(sessionError),
          });
          throw sessionError;
        }
        if (!appliedSession.session?.user?.id) throw new Error('Supabase setSession returned no authenticated user.');

        authStep = 'session-persistence-check';
        const { data: restored } = await supabase.auth.getSession();
        if (!restored.session?.user?.id) throw new Error('Supabase did not persist the verified session.');
        console.info('[Auth] WhatsApp Supabase session established.');

        // Sync public.users record
        if (result.user?.id) {
          try {
            await supabase
              .from('users')
              .upsert(
                {
                  id: result.user.id,
                  phone: mobileNumber,
                },
                {
                  onConflict: 'id',
                }
              );
          } catch (userErr) {
            console.warn('Profile table sync warning:', userErr);
          }
        }

        showSuccessMessage(
          'Verification Successful',
          'You have successfully signed in with WhatsApp!',
          () => returnToApp()
        );
        return;
      }





      // =================================================
      // VERIFY OTP USING SUPABASE
      // =================================================

      const {
        data,
        error,
      } =
        await supabase.auth.verifyOtp({
          phone: mobileNumber,
          token: enteredOTP,
          type: 'sms',
        });

      // =================================================
      // OTP ERROR
      // =================================================

      if (error) {

        console.log(
          'OTP Verification Error:',
          error.message
        );

        Alert.alert(
          'Invalid OTP',
          error.message
        );

        return;
      }

      if (!data?.session || !data?.user) throw new Error('Verification did not create a sign-in session. Please try again.');

      // =================================================
      // SAVE USER IN USERS TABLE
      // =================================================

      if (data?.user) {

        const {
          error: userError,
        } =
          await supabase
            .from('users')
            .upsert(
              {
                id: data.user.id,

                phone: mobileNumber,
              },
              {
                onConflict: 'id',
              }
            );

        // =================================================
        // DATABASE ERROR
        // =================================================

        if (userError) {
          // Authentication has succeeded; profile-table sync is a separate operation.
          console.warn('Signed in, but user profile sync needs attention:', userError.message);
        }

        console.log(
          'User saved successfully'
        );
      }

      // =================================================
      // SUCCESS
      // =================================================

      showSuccessMessage(
        'Verification Successful',
        'You have successfully signed in!',
        () => returnToApp()
      );

    } catch (error) {

      console.warn('OTP verification could not complete.', {
        step: authStep,
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorCode: error && typeof error === 'object' && 'code' in error ? error.code : null,
        errorMessage: safeAuthErrorMessage(error),
      });

      Alert.alert(
        'Error',
        safeAuthErrorMessage(error)
      );

    } finally {

      setLoading(false);
      verifyInFlight.current = false;

    }
  };

  // =====================================================
  // RESEND OTP
  // =====================================================

  const handleResend = async () => {

    if (timeLeft > 0) {
      return;
    }

    if (!mobileNumber) {

      Alert.alert(
        'Error',
        'Mobile number is missing.'
      );

      return;
    }

    try {

      setLoading(true);

      // =================================================
      // RESEND WHATSAPP OTP
      // =================================================

      if (isWhatsApp) {
        const res = await sendWhatsAppOtp(mobileNumber);
        if (!res.success) {
          Alert.alert('Error', res.error || 'Unable to resend WhatsApp OTP.');
          return;
        }

        setOtp(Array(otpLength).fill(''));
        setTimeLeft(res.cooldownSeconds || (isWhatsApp ? 60 : 30));
        setTimeout(() => inputRefs[0].current?.focus(), 100);

        Alert.alert(
          'OTP Sent',
          `A new OTP has been sent to your WhatsApp number ${mobileNumber}`
        );
        return;
      }

      // =================================================
      // REQUEST NEW OTP (SMS)
      // =================================================

      const {
        error,
      } =
        await supabase.auth.signInWithOtp({
          phone: mobileNumber,
        });

      if (error) {

        console.log(
          'Resend OTP Error:',
          error.message
        );

        Alert.alert(
          'Error',
          error.message
        );

        return;
      }

      // =================================================
      // CLEAR OLD OTP
      // =================================================

      setOtp(Array(otpLength).fill(''));

      // =================================================
      // RESET TIMER
      // =================================================

      setTimeLeft(24);

      // =================================================
      // FOCUS FIRST BOX
      // =================================================

      setTimeout(() => {

        inputRefs[0]
          .current
          ?.focus();

      }, 100);

      Alert.alert(
        'OTP Sent',
        `A new OTP has been sent to ${mobileNumber}`
      );

    } catch (error) {

      console.log(
        'Resend error:',
        error
      );

      Alert.alert(
        'Error',
        'Unable to resend OTP.'
      );

    } finally {

      setLoading(false);

    }
  };

  // =====================================================
  // TIMER FORMAT
  // =====================================================

  const formattedTime =
    `00:${String(timeLeft).padStart(
      2,
      '0'
    )}`;

  // =====================================================
  // SCREEN
  // =====================================================

  return (

    <LinearGradient
      colors={[
        '#020604',
        '#061009',
        '#020604',
      ]}
      style={styles.container}
    >

      <View style={styles.content}>

        {/* ==========================================
            BACK BUTTON
        ========================================== */}

        <TouchableOpacity
          style={styles.backButton}
          onPress={() =>
            navigation.goBack()
          }
        >

          <Ionicons
            name="chevron-back"
            size={20}
            color="#FFFFFF"
          />

        </TouchableOpacity>

        {/* ==========================================
            VERIFICATION ICON
        ========================================== */}

        <View style={styles.iconOuter}>

          <View style={styles.iconInner}>

            <Ionicons
              name="shield-checkmark-outline"
              size={27}
              color="#7CFF36"
            />

          </View>

        </View>

        {/* ==========================================
            HEADING
        ========================================== */}

        <Text style={styles.secureText}>
          {isWhatsApp ? 'WHATSAPP VERIFICATION' : 'SECURE VERIFICATION'}
        </Text>

        <Text style={styles.title}>
          {isWhatsApp ? 'Verify Your Number' : 'Enter your OTP'}
        </Text>

        {/* ==========================================
            MOBILE NUMBER
        ========================================== */}

        {isWhatsApp ? (
          <Text style={styles.description}>
            Enter the 6-digit OTP sent to your WhatsApp number{'\n'}
            <Text style={styles.phoneNumber}>{mobileNumber}</Text>
          </Text>
        ) : (
          <Text style={styles.description}>
            A {otpLength}-digit code was sent to{' '}
            <Text style={styles.phoneNumber}>
              {mobileNumber}
            </Text>
            {'\n'}
            Enter it below to continue.
          </Text>
        )}

        {/* CHANGE MOBILE NUMBER OPTION */}
        <TouchableOpacity
          style={styles.changeNumberButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
        >
          <Text style={styles.changeNumberText}>
            Change mobile number
          </Text>
        </TouchableOpacity>

        {/* ==========================================
            OTP BOXES
        ========================================== */}

        <View style={styles.otpContainer}>

          {otp.map(
            (digit, index) => (

              <TextInput
                key={index}

                ref={
                  inputRefs[index]
                }

                style={[
                  styles.otpBox,
                  isWhatsApp && { width: 42, height: 48, marginHorizontal: 4, fontSize: 20 },

                  digit !== '' &&
                    styles.otpBoxFilled,
                ]}

                value={digit}

                onChangeText={(
                  value
                ) =>
                  handleOTPChange(
                    value,
                    index
                  )
                }

                onKeyPress={(
                  event
                ) =>
                  handleKeyPress(
                    event,
                    index
                  )
                }

                keyboardType="number-pad"

                maxLength={otpLength}

                textAlign="center"

                selectionColor="#7CFF36"

                scrollEnabled={false}

                autoCorrect={false}

                autoCapitalize="none"

              />

            )
          )}

        </View>

        {/* ==========================================
            RESEND
        ========================================== */}

        <View style={styles.resendRow}>

          <Text style={styles.resendText}>
            Didnt receive the code?
          </Text>

          <TouchableOpacity
            onPress={handleResend}
            disabled={
              timeLeft > 0 ||
              loading
            }
            activeOpacity={0.7}
          >

            <Text
              style={[
                styles.resendButton,

                timeLeft > 0 &&
                  styles.resendDisabled,
              ]}
            >
              Resend
            </Text>

          </TouchableOpacity>

          <Text
            style={[
              styles.timer,

              timeLeft === 0 &&
                styles.timerFinished,
            ]}
          >
            {formattedTime}
          </Text>

        </View>

        {/* ==========================================
            VERIFY BUTTON
        ========================================== */}

        <TouchableOpacity
          activeOpacity={0.8}
          style={styles.buttonWrapper}
          onPress={handleVerify}
          disabled={loading}
        >

          <LinearGradient
            colors={[
              '#7CFF36',
              '#78FF35',
            ]}
            style={styles.verifyButton}
          >

            <Text style={styles.verifyText}>

              {loading ? 'Verifying...' : (isWhatsApp ? 'Verify OTP' : 'Verify and continue')}

            </Text>

            {!loading && (
              <Ionicons
                name="shield-checkmark-outline"
                size={18}
                color="#071006"
              />
            )}

          </LinearGradient>

        </TouchableOpacity>

      </View>

    </LinearGradient>
  );
}

// =====================================================
// STYLES
// =====================================================

const styles = StyleSheet.create({

  container: {
    flex: 1,
  },


  content: {
    flex: 1,

    paddingHorizontal: 26,

    paddingTop: 45,
  },

  // ===================================================
  // BACK BUTTON
  // ===================================================

  backButton: {
    width: 32,

    height: 32,

    borderRadius: 9,

    backgroundColor: '#101916',

    borderWidth: 1,

    borderColor: '#38453E',

    justifyContent: 'center',

    alignItems: 'center',

    marginBottom: 55,
  },

  // ===================================================
  // ICON
  // ===================================================

  iconOuter: {
    width: 52,

    height: 52,

    borderRadius: 17,

    backgroundColor: '#0C180E',

    borderWidth: 1,

    borderColor: '#263C27',

    justifyContent: 'center',

    alignItems: 'center',

    alignSelf: 'center',
  },

  iconInner: {
    width: 42,

    height: 42,

    borderRadius: 13,

    backgroundColor: '#101E12',

    justifyContent: 'center',

    alignItems: 'center',
  },

  // ===================================================
  // HEADINGS
  // ===================================================

  secureText: {
    color: '#7CFF36',

    fontSize: 7,

    fontWeight: '800',

    letterSpacing: 0.5,

    textAlign: 'center',

    marginTop: 17,
  },

  title: {
    color: '#FFFFFF',

    fontSize: 21,

    fontWeight: '500',

    textAlign: 'center',

    marginTop: 4,
  },

  description: {
    color: '#8C9790',

    fontSize: 9,

    lineHeight: 14,

    textAlign: 'center',

    marginTop: 7,

    paddingHorizontal: 20,
  },

  phoneNumber: {
    color: '#FFFFFF',

    fontWeight: '700',
  },

  changeNumberButton: {
    marginTop: 10,
    alignSelf: 'center',
    paddingVertical: 4,
    paddingHorizontal: 12,
  },

  changeNumberText: {
    color: '#7CFF36',
    fontSize: 10,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },


  // ===================================================
  // OTP
  // ===================================================

  otpContainer: {
    flexDirection: 'row',

    justifyContent: 'center',

    alignItems: 'center',

    width: '100%',

    marginTop: 25,
  },

  otpBox: {
    width: 52,

    height: 52,

    borderRadius: 10,

    borderWidth: 1,

    borderColor: '#52605A',

    backgroundColor: '#0B1410',

    color: '#FFFFFF',

    fontSize: 22,

    fontWeight: '700',

    textAlign: 'center',

    marginHorizontal: 6,

    padding: 0,
  },

  otpBoxFilled: {
    borderColor: '#7CFF36',

    backgroundColor: '#101E12',
  },

  // ===================================================
  // RESEND
  // ===================================================

  resendRow: {
    flexDirection: 'row',

    alignItems: 'center',

    marginTop: 18,
  },

  resendText: {
    color: '#727E76',

    fontSize: 8,
  },

  resendButton: {
    color: '#7CFF36',

    fontSize: 8,

    marginLeft: 4,

    textDecorationLine: 'underline',
  },

  resendDisabled: {
    color: '#4A514D',

    textDecorationLine: 'none',
  },

  timer: {
    color: '#59635D',

    fontSize: 8,

    marginLeft: 'auto',
  },

  timerFinished: {
    color: '#7CFF36',
  },

  // ===================================================
  // VERIFY BUTTON
  // ===================================================

  buttonWrapper: {
    marginTop: 27,

    shadowColor: '#7CFF36',

    shadowOffset: {
      width: 0,
      height: 0,
    },

    shadowOpacity: 0.25,

    shadowRadius: 12,

    elevation: 6,
  },

  verifyButton: {
    height: 47,

    borderRadius: 14,

    flexDirection: 'row',

    alignItems: 'center',

    justifyContent: 'center',
  },

  verifyText: {
    color: '#071006',

    fontSize: 11,

    fontWeight: '800',

    marginRight: 8,
  },

});
