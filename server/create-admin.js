// Usage: node create-admin.js "Name" email@example.com 9876543210 "strong-password"
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { connectDB } from './config/db.js';
import { User } from './models/index.js';

const [name, email, phone, password] = process.argv.slice(2);
if (!password || password.length < 8) { console.error('Usage: node create-admin.js "Name" email phone password(8+ chars)'); process.exit(1); }
await connectDB();
await User.create({ name, email, phone, password: await bcrypt.hash(password, 12), role: 'admin', isVerified: true });
console.log('Admin created');
await mongoose.disconnect();
