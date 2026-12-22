
const { normalizePhone } = require('./otpStore');

class WhatsAppService {
  constructor() {
    this.reloadConfig();
  }

  reloadConfig() {
    this.apiKey = process.env.FAST2SMS_API_KEY || '';
    this.otpId = process.env.FAST2SMS_OTP_ID || '';
    this.otpChannel = String(process.env.FAST2SMS_OTP_CHANNEL || '').trim().toLowerCase();
    this.baseUrl = 'https://www.fast2sms.com/dev/otp';
  }

  isConfigured() {
    this.reloadConfig();
    return Boolean(this.apiKey && /^[A-Za-z0-9]{10}$/.test(this.otpId) && this.otpChannel === 'whatsapp');
  }

  configurationError() {
    this.reloadConfig();
    if (!this.apiKey) return 'Fast2SMS is not configured. Set FAST2SMS_API_KEY on the backend.';
    if (!/^[A-Za-z0-9]{10}$/.test(this.otpId)) return 'Fast2SMS WhatsApp OTP needs FAST2SMS_OTP_ID set to the 10-character Smart OTP ID for an approved WhatsApp template. FAST2SMS_MESSAGE_ID is a DLT message ID and cannot be used as this value.';
    if (this.otpChannel !== 'whatsapp') return 'WhatsApp OTP is disabled. Set FAST2SMS_OTP_CHANNEL=whatsapp only after confirming the Smart OTP template uses WhatsApp in Fast2SMS.';
    return '';
  }

  formatRecipient(phone) {
    let digits = normalizePhone(phone);

    // Fast2SMS Smart OTP expects a 10-digit Indian mobile number.
    if (digits.startsWith('91') && digits.length === 12) {
      digits = digits.slice(2);
    }

    if (!/^[6-9]\d{9}$/.test(digits)) {
      throw new Error('Enter a valid 10-digit Indian mobile number.');
    }

    return digits;
  }

  async request(endpoint, payload) {
    this.reloadConfig();

    const configError = this.configurationError();
    if (configError) {
      const error = new Error(configError);
      error.status = 503;
      throw error;
    }

    const response = await fetch(`${this.baseUrl}/${endpoint}`, {
      method: 'POST',
      headers: {
        authorization: this.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000)
    });

    let result;

    try {
      result = await response.json();
    } catch {
      throw new Error('Invalid response received from Fast2SMS.');
    }

    return { response, result };
  }

  async sendOtp(phone) {
    this.reloadConfig();
    const mobile = this.formatRecipient(phone);

    try {
      const { response, result } = await this.request('send', {
        otp_id: this.otpId,
        mobile,
        otp_expiry: 5,
        otp_length: 6
      });

      if (!response.ok || result.return !== true) {
        throw new Error(
          result.message || 'Fast2SMS could not send the OTP.'
        );
      }

      return {
        success: true,
        messageId: result.request_id || null,
        status: 'submitted',
        message: result.message || 'OTP sent successfully.'
      };

    } catch (error) {
      throw error;
    }
  }

  async verifyOtp(phone, otp) {
    const mobile = this.formatRecipient(phone);
    const cleanedOtp = String(otp).trim();

    if (!/^\d{6}$/.test(cleanedOtp)) {
      const error = new Error('OTP must be a 6-digit numeric code.');
      error.status = 400;
      throw error;
    }

    try {
      const { response, result } = await this.request('verify', {
        mobile,
        otp: cleanedOtp
      });

      if (result.return === true && response.ok) {
        return {
          success: true,
          message: result.message || 'OTP verified successfully.'
        };
      }

      // Fast2SMS uses unsuccessful responses for invalid/expired OTPs.
      if (response.status < 500 && result.return === false) {
        return {
          success: false,
          message: result.message || 'Invalid or expired OTP.'
        };
      }

      const error = new Error(result.message || 'Fast2SMS OTP verification failed.');
      error.status = response.status >= 500 ? 502 : 400;
      throw error;

    } catch (error) {
      throw error;
    }
  }
}

module.exports = new WhatsAppService();
