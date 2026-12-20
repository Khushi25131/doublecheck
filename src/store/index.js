'use strict';
/**
 * Run storage: MongoDB when MONGODB_URI is set, otherwise an in-memory store
 * (so the app also runs with zero setup).
 */

class MemoryStore {
  constructor(cap = 300) {
    this.kind = 'memory';
    this.cap = cap;
    this.map = new Map();
  }
  async save(run) {
    this.map.set(run._id, JSON.parse(JSON.stringify(run)));
    while (this.map.size > this.cap) this.map.delete(this.map.keys().next().value);
    return run;
  }
  async get(id) {
    const r = this.map.get(id);
    return r ? JSON.parse(JSON.stringify(r)) : null;
  }
  async list(limit = 30) {
    return [...this.map.values()].reverse().slice(0, limit).map(summary);
  }
  async close() {}
}

class MongoStore {
  constructor(mongoose, model) {
    this.kind = 'mongodb';
    this.mongoose = mongoose;
    this.Run = model;
  }
  async save(run) {
    await this.Run.replaceOne({ _id: run._id }, run, { upsert: true });
    return run;
  }
  async get(id) {
    return this.Run.findById(id).lean();
  }
  async list(limit = 30) {
    const docs = await this.Run.find({}, { _id: 1, createdAt: 1, status: 1, title: 1, language: 1, verdict: 1, exampleSlug: 1, 'result.failureCount': 1, 'result.stats.compared': 1 })
      .sort({ createdAt: -1 }).limit(limit).lean();
    return docs.map(summary);
  }
  async close() {
    await this.mongoose.disconnect();
  }
}

function summary(r) {
  return {
    id: r._id,
    createdAt: r.createdAt,
    status: r.status,
    title: r.title,
    language: r.language,
    verdict: r.verdict || null,
    exampleSlug: r.exampleSlug || null,
    failureCount: r.result ? r.result.failureCount || 0 : 0,
    compared: r.result && r.result.stats ? r.result.stats.compared || 0 : 0,
  };
}

async function createStore(uri, log = console) {
  if (!uri) return new MemoryStore();
  try {
    const mongoose = require('mongoose');
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    const schema = new mongoose.Schema({ _id: String, createdAt: { type: Date, index: true } }, { strict: false, versionKey: false, minimize: false });
    const model = mongoose.models.Run || mongoose.model('Run', schema, 'runs');
    log.log(`[store] connected to MongoDB`);
    return new MongoStore(mongoose, model);
  } catch (e) {
    log.warn(`[store] MongoDB not reachable (${e.message}); using in-memory storage.`);
    return new MemoryStore();
  }
}

module.exports = { createStore, MemoryStore };
