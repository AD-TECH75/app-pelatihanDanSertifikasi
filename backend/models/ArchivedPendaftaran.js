// models/ArchivedPendaftaran.js (Modul 14 & 20 - Cold Storage)
const mongoose = require('mongoose');

const ArchiveSchema = new mongoose.Schema({
  original_mysql_id: { type: String, required: true, index: true },
  user_id: { type: String, required: true },
  pelatihan_id: { type: Number, required: true },
  status_bayar: { type: String },
  status_lulus: { type: String },
  nilai_akhir: { type: Number },
  registered_at: { type: Date },
  archived_at: { type: Date, default: Date.now }
});

module.exports =
  mongoose.models.ArchivedPendaftaran ||
  mongoose.model('ArchivedPendaftaran', ArchiveSchema, 'archived_pendaftaran');
