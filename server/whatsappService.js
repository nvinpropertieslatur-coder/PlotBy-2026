const twilio = require('twilio');
const { normalizePhone } = require('./otpStore');

class WhatsAppService {
  constructor() {
    this.reloadConfig();
  }

  reloadConfig() {
    this.accountSid = process.env.TWILIO_ACCOUNT_SID || '';
    this.authToken = process.env.TWILIO_AUTH_TOKEN || '';
    this.from = process.env.TWILIO_WHATSAPP_FROM || '';

    this.client =
      this.accountSid && this.authToken
        ? twilio(this.accountSid, this.authToken)
        : null;
  }

  isConfigured() {
    this.reloadConfig();

    return Boolean(
      this.accountSid &&
      this.authToken &&
      this.from.startsWith('whatsapp:+') &&
      this.client
    );
  }

  formatRecipient(phone) {
    const digits = normalizePhone(phone);

    if (!digits || digits.length < 10 || digits.length > 15) {
      throw new Error('Invalid WhatsApp phone number.');
    }

    return `whatsapp:+${digits}`;
  }

  async sendOtp(phone, otp) {
    this.reloadConfig();

    if (!this.isConfigured()) {
      throw new Error('Twilio is not configured. Check your .env file.');
    }

    const recipient = this.formatRecipient(phone);

    try {
      const message = await this.client.messages.create({
        from: this.from,
        to: recipient,
        body: `Your PlotBy verification code is ${otp}. It expires in 5 minutes. Do not share this code.`
      });

      return {
        success: true,
        messageId: message.sid,
        status: message.status
      };
    } catch (error) {
      console.error('Twilio WhatsApp error:', error.message);
      throw new Error(`WhatsApp delivery failed: ${error.message}`);
    }
  }
}

module.exports = new WhatsAppService();