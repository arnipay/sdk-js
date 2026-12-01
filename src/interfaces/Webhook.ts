export interface WebhookEventData {
  /** Transaction id (integer). Same value as `payment_id`. */
  id: number;
  /** Payment id (integer). */
  payment_id: number;
  /** Payment link UUID, or null when the payment is not tied to a link. */
  link_id: string | null;
  /** Amount in guaraníes (integer). */
  amount: number;
  /** Payment status, e.g. `paid`, `refunded`, `failed`. */
  status: string;
  /** Payment method code, e.g. `qr`, `tigo`, `personal`, `cash`, `wally`. */
  payment_method: string;
  /** ISO 8601 date of the payment, or null. */
  payment_date: string | null;
  /** Merchant reference set when the link/payment was created, or null. */
  reference: string | null;
  [key: string]: unknown;
}

export type WebhookEventType =
  | 'payment.completed'
  | 'payment.pending'
  | 'payment.failed'
  | 'payment.cancelled'
  | 'payment.refund_pending'
  | 'payment.refunded'
  | 'payment.expired'
  | 'payment.voided'
  | 'payment.void_pending'
  | 'payment.chargeback_pending'
  | (string & {});

export interface WebhookEventPayload {
  event: WebhookEventType;
  /** Unix timestamp in seconds (integer). */
  timestamp: number;
  data: WebhookEventData;
  /** Commerce (store) id that owns the payment. */
  commerce_id: number;
}
