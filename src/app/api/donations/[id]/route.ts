import { NextRequest, NextResponse } from 'next/server'
import { isValidObjectId } from 'mongoose'
import dbConnect from '@/lib/db'
import Donation from '@/models/donation'
import { isDonationToken } from '@/lib/donationToken'
import { verifyDonationPayment } from '@/lib/verifyDonationPayment'

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

// Updates a pending record. Only its creator may, and it becomes "success"
// only when the payment provider confirms the money, never on the client's word.
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const { token, status, transactionId, currency, method } = await req.json()

    if (!isValidObjectId(id) || !isDonationToken(id, token)) return fail('Not allowed', 403)

    await dbConnect()

    const update: Record<string, string | number> = {}
    if (typeof method === 'string') update.method = method.slice(0, 30)

    if (status === 'success') {
      const txId = String(transactionId ?? '')
      const payment = await verifyDonationPayment(txId)
      if (!payment) return fail('Payment not confirmed', 422)
      // One payment counts for one record.
      if (await Donation.exists({ transactionId: txId, _id: { $ne: id } })) {
        return fail('Payment already recorded', 409)
      }
      Object.assign(update, { status, transactionId: txId, ...payment })
    } else {
      if (status === 'failed') update.status = status
      if (typeof currency === 'string') update.currency = currency.slice(0, 3).toUpperCase()
    }

    // A successful donation is final.
    const donation = await Donation.findOneAndUpdate(
      { _id: id, status: { $ne: 'success' } },
      update,
      { new: true }
    ).lean()

    if (!donation) return fail('Donation not found or already completed', 404)

    return NextResponse.json({ donation })
  } catch (err) {
    console.error('Failed to update donation record:', err)
    return fail('Could not update donation record', 500)
  }
}
