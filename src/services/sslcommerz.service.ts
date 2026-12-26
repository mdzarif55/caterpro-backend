import { env } from "../config/env.js";
import { AppError } from "../utils/errors.js";

export interface SSLCommerzInitPayload {
  transactionId: string;
  amount: number;
  productName: string;
  productCategory: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  bookingId: string;
  bookingCode: string;
}

export interface SSLCommerzInitResponse {
  status: string;
  failedreason?: string;
  GatewayPageURL?: string;
  sessionkey?: string;
}

export interface SSLCommerzValidationResponse {
  status: string;
  tran_id: string;
  val_id: string;
  amount: string;
  store_amount?: string;
  currency: string;
  currency_type?: string;
  currency_amount?: string;
  bank_tran_id?: string;
  card_type?: string;
  card_brand?: string;
  card_issuer?: string;
  tran_date?: string;
  risk_level?: string;
  value_a?: string; // bookingId
  value_b?: string; // bookingCode
  value_c?: string; // customerId
}

function getInitEndpoint(): string {
  return env.SSLCOMMERZ_IS_LIVE
    ? "https://securepay.sslcommerz.com/gwprocess/v4/api.php"
    : "https://sandbox.sslcommerz.com/gwprocess/v4/api.php";
}

function getValidationEndpoint(): string {
  return env.SSLCOMMERZ_IS_LIVE
    ? "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php"
    : "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php";
}

function ensureConfigured(): void {
  if (!env.isSslConfigured) {
    throw new AppError(
      "SSLCommerz payment gateway is not configured on the server. Please set SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD.",
      503,
      "PAYMENT_GATEWAY_NOT_CONFIGURED"
    );
  }
}

/**
 * Initiates an official SSLCommerz checkout session.
 * All amounts and store credentials originate strictly from the server.
 */
export async function initiateSSLCommerzPayment(
  payload: SSLCommerzInitPayload
): Promise<{ gatewayPageURL: string; sessionKey?: string; raw: SSLCommerzInitResponse }> {
  ensureConfigured();

  const form = new URLSearchParams({
    store_id: env.SSLCOMMERZ_STORE_ID,
    store_passwd: env.SSLCOMMERZ_STORE_PASSWORD,
    total_amount: payload.amount.toFixed(2),
    currency: "BDT",
    tran_id: payload.transactionId,
    success_url: env.SSLCOMMERZ_SUCCESS_URL,
    fail_url: env.SSLCOMMERZ_FAIL_URL,
    cancel_url: env.SSLCOMMERZ_CANCEL_URL,
    ipn_url: env.SSLCOMMERZ_IPN_URL,
    shipping_method: "NO",
    product_name: payload.productName.slice(0, 250),
    product_category: payload.productCategory.slice(0, 95),
    product_profile: "non-physical-goods",
    cus_name: payload.customerName.slice(0, 50) || "Customer",
    cus_email: payload.customerEmail.slice(0, 50),
    cus_add1: payload.customerAddress.slice(0, 50) || "Dhaka",
    cus_city: "Dhaka",
    cus_country: "Bangladesh",
    cus_phone: payload.customerPhone.slice(0, 20) || "01700000000",
    value_a: payload.bookingId,
    value_b: payload.bookingCode,
  });

  let response: Response;
  try {
    response = await fetch(getInitEndpoint(), {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });
  } catch (err) {
    console.error("SSLCommerz init network error:", err);
    throw new AppError(
      "Unable to reach SSLCommerz payment gateway. Please try again.",
      502,
      "PAYMENT_GATEWAY_ERROR"
    );
  }

  if (!response.ok) {
    throw new AppError(
      "Payment gateway returned an error while starting checkout.",
      502,
      "PAYMENT_GATEWAY_ERROR"
    );
  }

  const data = (await response.json()) as SSLCommerzInitResponse;

  if (data.status !== "SUCCESS" || !data.GatewayPageURL) {
    throw new AppError(
      data.failedreason || "Failed to initialize SSLCommerz payment session",
      502,
      "PAYMENT_INIT_FAILED"
    );
  }

  return {
    gatewayPageURL: data.GatewayPageURL,
    sessionKey: data.sessionkey,
    raw: data,
  };
}

/**
 * Validates a transaction directly with SSLCommerz's official validation API.
 * Never trust browser redirects or client-submitted payloads alone.
 */
export async function validateSSLCommerzTransaction(
  valId: string
): Promise<SSLCommerzValidationResponse> {
  ensureConfigured();

  const url = new URL(getValidationEndpoint());
  url.searchParams.set("val_id", valId);
  url.searchParams.set("store_id", env.SSLCOMMERZ_STORE_ID);
  url.searchParams.set("store_passwd", env.SSLCOMMERZ_STORE_PASSWORD);
  url.searchParams.set("format", "json");

  let response: Response;
  try {
    response = await fetch(url.toString(), { method: "GET" });
  } catch (err) {
    console.error("SSLCommerz validation network error:", err);
    throw new AppError(
      "Unable to verify transaction with SSLCommerz",
      502,
      "PAYMENT_VALIDATION_ERROR"
    );
  }

  if (!response.ok) {
    throw new AppError(
      "SSLCommerz validation server returned an error",
      502,
      "PAYMENT_VALIDATION_ERROR"
    );
  }

  return (await response.json()) as SSLCommerzValidationResponse;
}
