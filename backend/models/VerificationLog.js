// models/VerificationLog.js (Modul 10 & 18 - Audit Trail)
const mongoose = require('mongoose');

const VerificationLogSchema = new mongoose.Schema({
  certificate_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Certificate', default: null },
  certificate_number: { type: String, default: 'UNKNOWN' },
  checked_by: {
    ip_address: { type: String },
    user_agent: { type: String },
    referrer: { type: String }
  },
  status: { type: String, enum: ['SUCCESS', 'NOT_FOUND', 'BLOCKED'], required: true },
  verified_at: { type: Date, default: Date.now, index: true }
});

module.exports =
  mongoose.models.VerificationLog ||
  mongoose.model('VerificationLog', VerificationLogSchema, 'verification_logs');
