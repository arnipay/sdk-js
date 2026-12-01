import crypto from 'crypto';
import { GatewayError } from '../../src/lib/GatewayError';
import { Webhook, WebhookHeaders } from '../../src/lib/Webhook';
import { WebhookEvent } from '../../src/lib/WebhookEvent';
import { WebhookEventData, WebhookEventPayload, WebhookEventType } from '../../src/interfaces';

const TIMESTAMP = 1741620645;

const buildData = (overrides: Partial<WebhookEventData> = {}): WebhookEventData => ({
  id: 12345,
  payment_id: 12345,
  link_id: '550e8400-e29b-41d4-a716-446655440000',
  amount: 150000,
  status: 'paid',
  payment_method: 'qr',
  payment_date: '2025-03-10T15:30:40.000000Z',
  reference: 'ORDER-1001',
  ...overrides
});

const buildPayload = (
  event: WebhookEventType = 'payment.completed',
  dataOverrides: Partial<WebhookEventData> = {}
): WebhookEventPayload => ({
  event,
  data: buildData(dataOverrides),
  timestamp: TIMESTAMP,
  commerce_id: 456
});

describe('Webhook', () => {
  const webhookSecret = process.env.WEBHOOK_SECRET || 'test-webhook-secret';
  let webhook: Webhook;
  const path = '/webhooks/test-webhook?source=gw';
  const method = 'POST';
  const clientId = 'webhook-client';

  beforeEach(() => {
    webhook = new Webhook(webhookSecret);
  });

  const buildHeaders = (
    payload: string,
    secret: string = webhookSecret,
    overrides: Partial<Record<'x-client-id' | 'x-timestamp', string>> = {}
  ): WebhookHeaders => {
    const timestamp = overrides['x-timestamp'] ?? Math.floor(Date.now() / 1000).toString();
    const client = overrides['x-client-id'] ?? clientId;

    const canonical = [
      method,
      path,
      timestamp,
      client,
      crypto.createHash('sha256').update(payload, 'utf8').digest('base64')
    ].join('\n');

    const signature = crypto.createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');

    return {
      'x-client-id': client,
      'x-timestamp': timestamp,
      'x-signature': signature
    };
  };

  describe('validateSignature', () => {
    it('returns true for valid signatures', () => {
      const payload = JSON.stringify(buildPayload());

      expect(webhook.validateSignature(payload, buildHeaders(payload), { path, method })).toBe(true);
    });

    it('returns false for invalid signatures', () => {
      const payload = JSON.stringify(buildPayload());
      expect(webhook.validateSignature(payload, buildHeaders(payload, 'wrong'), { path, method })).toBe(
        false
      );
    });

    it('rejects requests outside allowed tolerance', () => {
      const payload = JSON.stringify(buildPayload());
      const outdated = (Math.floor(Date.now() / 1000) - 3600).toString();
      const headers = buildHeaders(payload, webhookSecret, { 'x-timestamp': outdated });

      expect(webhook.validateSignature(payload, headers, { path, method })).toBe(false);
    });

    it('rejects when a required header is missing', () => {
      const payload = JSON.stringify(buildPayload());
      const headers = buildHeaders(payload);
      delete headers['x-client-id'];

      expect(webhook.validateSignature(payload, headers, { path, method })).toBe(false);
    });

    it('verifies against the X-Timestamp header, not the payload timestamp', () => {
      const payload = JSON.stringify(buildPayload());
      // Payload timestamp is an old integer; the header is current. Verification must use the header.
      const headers = buildHeaders(payload);

      expect(webhook.validateSignature(payload, headers, { path, method })).toBe(true);
    });
  });

  describe('processEvent', () => {
    it('returns a WebhookEvent for valid payloads', () => {
      const payload = JSON.stringify(buildPayload());

      const event = webhook.processEvent(payload, buildHeaders(payload), { path, method });

      expect(event).toBeInstanceOf(WebhookEvent);
      expect(event.isPaid()).toBe(true);
      expect(event.isFailed()).toBe(false);
      expect(event.isRefunded()).toBe(false);
      expect(event.get('reference')).toBe('ORDER-1001');
      expect(event.get('id')).toBe(12345);
      expect(event.get('payment_id')).toBe(12345);
      expect(event.get('link_id')).toBe('550e8400-e29b-41d4-a716-446655440000');
      expect(event.getType()).toBe('payment.completed');
      expect(event.timestamp).toBe(TIMESTAMP);
      expect(event.toObject().commerce_id).toBe(456);
    });

    it('does not treat a refund as a collected payment', () => {
      const refunded = new WebhookEvent(
        buildPayload('payment.refunded', { status: 'refunded' })
      );
      const pending = new WebhookEvent(
        buildPayload('payment.refund_pending', { status: 'pending_refund' })
      );

      expect(refunded.isPaid()).toBe(false);
      expect(refunded.get('status')).toBe('refunded');
      expect(pending.isPaid()).toBe(false);
      expect(pending.getType()).toBe('payment.refund_pending');
    });

    it('throws GatewayError for invalid signature', () => {
      const payload = JSON.stringify(buildPayload());

      expect(() =>
        webhook.processEvent(payload, buildHeaders(payload, 'wrong'), { path, method })
      ).toThrow(GatewayError);
    });

    it('throws for invalid JSON', () => {
      const payload = 'not valid JSON';
      expect(() => webhook.processEvent(payload, buildHeaders(payload), { path, method })).toThrow(
        /Invalid JSON/
      );
    });

    it('throws for missing required fields', () => {
      const payload = JSON.stringify({ timestamp: TIMESTAMP });
      expect(() => webhook.processEvent(payload, buildHeaders(payload), { path, method })).toThrow(
        /Invalid webhook payload/
      );
    });
  });

  describe('event status helpers', () => {
    it.each<WebhookEventType>([
      'payment.failed',
      'payment.cancelled',
      'payment.expired',
      'payment.voided'
    ])('%s is not paid', (type) => {
      const event = new WebhookEvent(buildPayload(type, { status: 'failed' }));

      expect(event.isPaid()).toBe(false);
    });

    it.each<WebhookEventType>(['payment.failed', 'payment.cancelled', 'payment.expired'])(
      '%s is failed',
      (type) => {
        expect(new WebhookEvent(buildPayload(type)).isFailed()).toBe(true);
      }
    );

    it.each<WebhookEventType>([
      'payment.completed',
      'payment.pending',
      'payment.refunded',
      'payment.refund_pending',
      'payment.voided',
      'payment.void_pending',
      'payment.chargeback_pending'
    ])('%s is not failed', (type) => {
      expect(new WebhookEvent(buildPayload(type)).isFailed()).toBe(false);
    });

    it('isRefunded is true only for payment.refunded', () => {
      expect(new WebhookEvent(buildPayload('payment.refunded')).isRefunded()).toBe(true);
      expect(new WebhookEvent(buildPayload('payment.refund_pending')).isRefunded()).toBe(false);
      expect(new WebhookEvent(buildPayload('payment.completed')).isRefunded()).toBe(false);
    });

    it('unknown event names do not throw and are not paid, failed or refunded', () => {
      const event = new WebhookEvent(buildPayload('payment.something_new' as WebhookEventType));

      expect(event.getType()).toBe('payment.something_new');
      expect(event.isPaid()).toBe(false);
      expect(event.isFailed()).toBe(false);
      expect(event.isRefunded()).toBe(false);
    });
  });

  describe('handle / processRequest', () => {
    it('invokes the callback with the event', async () => {
      const payload = JSON.stringify(buildPayload());
      const headers = buildHeaders(payload);
      const req = { method, originalUrl: path, headers, body: payload };

      const result = await webhook.handle(req, (event) => {
        expect(event.isPaid()).toBe(true);
        return event.get('reference');
      });

      expect(result).toBe('ORDER-1001');
    });
  });
});
