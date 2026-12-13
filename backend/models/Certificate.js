// models/Certificate.js (Modul 3 & 18)
const mongoose = require('mongoose');

const CertificateSchema = new mongoose.Schema({
  certificate_number: { type: String, required: true, unique: true, index: true },
  verification_token: { type: String, required: true, unique: true, index: true },
  pendaftaran_id: { type: String },
  recipient: {
    name: { type: String, required: true },
    email: { type: String, required: true }
  },
  course: {
    title: { type: String, required: true },
    mysql_pelatihan_id: { type: Number }
  },
  s3_key: { type: String },
  download_url: { type: String, required: true },
  issued_at: { type: Date, default: Date.now }
});

module.exports =
  mongoose.models.Certificate ||
  mongoose.model('Certificate', CertificateSchema);
