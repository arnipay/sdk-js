import { WebhookEventData, WebhookEventPayload, WebhookEventType } from '../interfaces';

/**
 * Typed helper around a webhook payload with convenience accessors.
 */
export class WebhookEvent {
  private readonly payload: WebhookEventPayload;

  constructor(payload: WebhookEventPayload) {
    this.payload = payload;
  }

  public getType(): WebhookEventType {
    return this.payload.event;
  }

  public get type(): WebhookEventType {
    return this.getType();
  }

  /** Unix timestamp in seconds. */
  public get timestamp(): number {
    return this.payload.timestamp;
  }

  public get data(): WebhookEventData {
    return this.payload.data;
  }

  /**
   * True only for `payment.completed`.
   * A refund is `payment.refunded` or `payment.refund_pending`, not a collected payment.
   */
  public isPaid(): boolean {
    return this.getType() === 'payment.completed';
  }

  /**
   * True for attempts that did not pay: `payment.failed`, `payment.cancelled`, `payment.expired`.
   * These are final for that attempt; the shopper may retry the same link, which creates a new payment.
   */
  public isFailed(): boolean {
    const type = this.getType();
    return type === 'payment.failed' || type === 'payment.cancelled' || type === 'payment.expired';
  }

  /**
   * True for `payment.refunded` (includes automatic refunds).
   * Use `getType()` to tell apart `payment.refund_pending`.
   */
  public isRefunded(): boolean {
    return this.getType() === 'payment.refunded';
  }

  /**
   * Look up a field from data first, then top-level payload.
   * Mirrors PHP WebhookEvent magic property access.
   */
  public get<T = unknown>(name: string): T | undefined {
    if (name === 'type') {
      return this.getType() as T;
    }

    if (this.payload.data && Object.prototype.hasOwnProperty.call(this.payload.data, name)) {
      return this.payload.data[name] as T;
    }

    if (Object.prototype.hasOwnProperty.call(this.payload, name)) {
      return (this.payload as unknown as Record<string, unknown>)[name] as T;
    }

    return undefined;
  }

  public toObject(): WebhookEventPayload {
    return this.payload;
  }

  public toJSON(): WebhookEventPayload {
    return this.payload;
  }
}
