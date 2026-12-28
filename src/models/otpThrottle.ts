import mongoose from "mongoose";

/** One counter per throttle key; Mongo deletes it when its window ends. */
const OtpThrottleSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { collection: "otpthrottles", versionKey: false }
);

export default mongoose.models.OtpThrottle || mongoose.model("OtpThrottle", OtpThrottleSchema);
