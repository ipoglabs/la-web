import { getStripe } from "@/lib/stripe";
import { razorpay } from "@/lib/razorpay";

/**
 * Asks the payment provider about a transaction id. Returns what was really
 * paid, or null when there is no successful payment behind the id.
 */
export async function verifyDonationPayment(
  transactionId: string
): Promise<{ amount: number; currency: string } | null> {
  const paid = (amount: unknown, currency: string) => ({
    amount: Number(amount) / 100,
    currency: currency.toUpperCase(),
  });
  const razorpayPaid = (p: { status?: string }) => p.status === "captured" || p.status === "authorized";

  try {
    if (transactionId.startsWith("pi_")) {
      const intent = await getStripe().paymentIntents.retrieve(transactionId);
      return intent.status === "succeeded" ? paid(intent.amount_received, intent.currency) : null;
    }
    if (transactionId.startsWith("pay_")) {
      const payment = await razorpay.payments.fetch(transactionId);
      return razorpayPaid(payment) ? paid(payment.amount, payment.currency) : null;
    }
    if (transactionId.startsWith("qr_")) {
      const { items } = await razorpay.qrCode.fetchAllPayments(transactionId, {});
      const payment = items?.find(razorpayPaid);
      return payment ? paid(payment.amount, payment.currency) : null;
    }
  } catch (err) {
    console.error("Donation payment check failed:", err);
  }
  return null;
}
