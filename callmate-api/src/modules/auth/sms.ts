import { createHash, createHmac } from 'node:crypto';
import type { Config } from '../../config';

export interface SmsSendResult {
  sent: boolean;
  provider: 'aws-sns-dlt' | 'twilio' | 'dev-log';
  messageId?: string;
  error?: string;
}

function sha256Hex(data: string): string {
  return createHash('sha256').update(data, 'utf8').digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

/**
 * Formats the DLT-compliant OTP SMS body.
 * Supports `{otp}` or `{#var#}` placeholders in `SMS_OTP_MESSAGE`.
 */
export function formatOtpSmsMessage(template: string, otpCode: string): string {
  if (template.includes('{otp}')) return template.replace(/\{otp\}/g, otpCode);
  if (template.includes('{#var#}')) return template.replace(/\{#var#\}/g, otpCode);
  return `${template.trim()} ${otpCode}`;
}

/**
 * Sends a transactional OTP SMS via AWS SNS with the DLT entity and template attributes India requires.
 * Signs with Node crypto (AWS Signature V4), so no AWS SDK is needed.
 */
async function sendViaAwsSnsDlt(input: {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  entityId: string;
  senderId: string;
  templateId: string;
  phone: string;
  message: string;
}): Promise<SmsSendResult> {
  const service = 'sns';
  const host = `sns.${input.region}.amazonaws.com`;
  const endpoint = `https://${host}/`;

  const params = new URLSearchParams({
    Action: 'Publish',
    Version: '2010-03-31',
    PhoneNumber: input.phone,
    Message: input.message,
    'MessageAttributes.entry.1.Name': 'AWS.SNS.SMS.SMSType',
    'MessageAttributes.entry.1.Value.DataType': 'String',
    'MessageAttributes.entry.1.Value.StringValue': 'Transactional',
    'MessageAttributes.entry.2.Name': 'AWS.SNS.SMS.SenderID',
    'MessageAttributes.entry.2.Value.DataType': 'String',
    'MessageAttributes.entry.2.Value.StringValue': input.senderId,
    'MessageAttributes.entry.3.Name': 'AWS.MM.SMS.EntityId',
    'MessageAttributes.entry.3.Value.DataType': 'String',
    'MessageAttributes.entry.3.Value.StringValue': input.entityId,
    'MessageAttributes.entry.4.Name': 'AWS.MM.SMS.TemplateId',
    'MessageAttributes.entry.4.Value.DataType': 'String',
    'MessageAttributes.entry.4.Value.StringValue': input.templateId,
  });

  const body = params.toString();
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const contentType = 'application/x-www-form-urlencoded; charset=utf-8';
  const payloadHash = sha256Hex(body);

  const canonicalHeaders = `content-type:${contentType}\nhost:${host}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-date';
  const canonicalRequest = ['POST', '/', '', canonicalHeaders, signedHeaders, payloadHash].join('\n');

  const algorithm = 'AWS4-HMAC-SHA256';
  const credentialScope = `${dateStamp}/${input.region}/${service}/aws4_request`;
  const stringToSign = [algorithm, amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmacSha256(`AWS4${input.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, input.region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authorizationHeader = `${algorithm} Credential=${input.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': contentType,
      'X-Amz-Date': amzDate,
      Authorization: authorizationHeader,
    },
    body,
    signal: AbortSignal.timeout(8000),
  });

  const xml = await res.text();
  if (!res.ok) {
    return {
      sent: false,
      provider: 'aws-sns-dlt',
      error: `AWS SNS HTTP ${res.status}: ${xml.slice(0, 240)}`,
    };
  }
  const msgIdMatch = xml.match(/<MessageId>([^<]+)<\/MessageId>/);
  return {
    sent: true,
    provider: 'aws-sns-dlt',
    messageId: msgIdMatch?.[1],
  };
}

export async function sendOtpSms(config: Config, phone: string, otpCode: string): Promise<SmsSendResult> {
  const message = formatOtpSmsMessage(config.SMS_OTP_MESSAGE, otpCode);

  if (
    config.AWS_ACCESS_KEY_ID &&
    config.AWS_SECRET_ACCESS_KEY &&
    config.AWS_REGION &&
    config.SMS_ENTITY_ID &&
    config.SMS_SENDER_ID &&
    config.SMS_OTP_TEMPLATE_ID
  ) {
    try {
      return await sendViaAwsSnsDlt({
        region: config.AWS_REGION,
        accessKeyId: config.AWS_ACCESS_KEY_ID,
        secretAccessKey: config.AWS_SECRET_ACCESS_KEY,
        entityId: config.SMS_ENTITY_ID,
        senderId: config.SMS_SENDER_ID,
        templateId: config.SMS_OTP_TEMPLATE_ID,
        phone,
        message,
      });
    } catch (err) {
      return {
        sent: false,
        provider: 'aws-sns-dlt',
        error: err instanceof Error ? err.message : 'Failed to send DLT SMS via AWS SNS',
      };
    }
  }

  return {
    sent: false,
    provider: 'dev-log',
  };
}
