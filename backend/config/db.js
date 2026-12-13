// config/db.js - Shared database & service clients
require('dotenv').config();
const mysql = require('mysql2/promise');
const Redis = require('ioredis');
const mongoose = require('mongoose');
const { createClient } = require('@supabase/supabase-js');
const AWS = require('aws-sdk');

// 1. MySQL Pool (Web Admin & Sync)
const mysqlPool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'db_web_backend',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// 2. Redis Client (Queue, DLQ, Rate Limiting)
function createRedisClient() {
  const client = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
    maxRetriesPerRequest: null,
    lazyConnect: false
  });
  client.on('error', (err) => {
    console.error('[Redis] Connection error:', err.message);
  });
  return client;
}

// 3. Supabase Client (PostgreSQL Mobile)
let supabase = null;
if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
  supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
} else {
  console.warn('[Supabase] SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum diisi di .env');
}

// 4. MongoDB Connection (Certificates, Audit Logs, Cold Archive)
async function connectMongo() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/db_certificates';
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  await mongoose.connect(uri);
  console.log('[MongoDB] Terhubung ke', uri);
  return mongoose.connection;
}

// 5. AWS S3 Client (Modul 3 & 13)
const s3 = new AWS.S3({
  signatureVersion: 'v4',
  region: process.env.AWS_REGION || 'ap-southeast-1',
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
});

module.exports = {
  mysqlPool,
  createRedisClient,
  supabase,
  connectMongo,
  s3
};
