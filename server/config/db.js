import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDB(uri = env.mongoUri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
  // Unique indexes are what prevent double booking, so make sure they exist before serving.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}
