import mongoose from "mongoose";

const memberPaymentSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true },
    note:   { type: String, trim: true, default: "" },
    date:   { type: Date, default: Date.now },
  },
  { _id: true }
);

const ledgerMemberSchema = new mongoose.Schema(
  {
    name:         { type: String, trim: true, required: true, maxlength: 100 },
    role:         { type: String, trim: true, default: "Team Member", maxlength: 60 },
    sharePercent: { type: Number, default: 0, min: 0, max: 100 },
    paidAmount:   { type: Number, default: 0, min: 0 },
    note:         { type: String, trim: true, default: "", maxlength: 400 },
    payments:     { type: [memberPaymentSchema], default: [] },
    updatedAt:    { type: Date, default: Date.now },
  },
  { _id: true }
);

const ledgerExpenseSchema = new mongoose.Schema(
  {
    title:      { type: String, trim: true, required: true, maxlength: 160 },
    category:   {
      type: String,
      trim: true,
      enum: ["Server", "Mentor", "Team Member", "Tools / API", "Marketing", "Other"],
      default: "Other",
    },
    memberName: { type: String, trim: true, default: "", maxlength: 100 },
    amount:     { type: Number, required: true, min: 0 },
    status:     { type: String, enum: ["paid", "pending"], default: "paid" },
    date:       { type: Date, default: Date.now },
    note:       { type: String, trim: true, default: "", maxlength: 400 },
    updatedAt:  { type: Date, default: Date.now },
  },
  { _id: true }
);

const paymentLedgerSchema = new mongoose.Schema(
  {
    key:              { type: String, default: "main", unique: true, index: true },
    manualPoolAmount: { type: Number, default: 0, min: 0 },
    members:          { type: [ledgerMemberSchema], default: [] },
    expenses:         { type: [ledgerExpenseSchema], default: [] },
    scratchpad:       { type: String, default: "", maxlength: 30000 },
  },
  { timestamps: true }
);

export default mongoose.model("PaymentLedger", paymentLedgerSchema);
