import { Db, MongoClient, MongoClientOptions } from "mongodb";

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://localhost:27019";
const MONGODB_DB = process.env.MONGODB_DB || "panganku_db";

const options: MongoClientOptions = {
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 5000,
};

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
}

function getClientPromise(): Promise<MongoClient> {
  if (process.env.NODE_ENV === "development") {
    if (!global._mongoClientPromise) {
      const client = new MongoClient(MONGODB_URI, options);
      global._mongoClientPromise = client.connect().catch((err) => {
        global._mongoClientPromise = undefined;
        throw err;
      });
    }
    return global._mongoClientPromise;
  }

  if (!global._mongoClientPromise) {
    const client = new MongoClient(MONGODB_URI, options);
    global._mongoClientPromise = client.connect().catch((err) => {
      global._mongoClientPromise = undefined;
      throw err;
    });
  }
  return global._mongoClientPromise;
}

export async function getDatabase(): Promise<Db> {
  try {
    const client = await getClientPromise();
    return client.db(MONGODB_DB);
  } catch (error) {
    global._mongoClientPromise = undefined;
    throw error;
  }
}

export function formatMongoError(error: unknown): {
  message: string;
  detail: string;
  hint: string;
} {
  const detail = error instanceof Error ? error.message : String(error);
  const isConnectionRefused =
    detail.includes("ECONNREFUSED") ||
    detail.includes("Server selection timed out") ||
    detail.includes("MongoNetworkError") ||
    detail.includes("MongoServerSelectionError");

  if (isConnectionRefused) {
    return {
      message: "Tidak dapat terhubung ke database MongoDB lokal (localhost:27019).",
      detail,
      hint: "Pastikan container Docker mongodb-panganku sudah menyala dengan menjalankan `docker compose up -d mongodb` lalu muat ulang halaman ini.",
    };
  }

  return {
    message: "Terjadi kesalahan saat membaca data dari database panganku_db.",
    detail,
    hint: "Periksa koneksi MongoDB dan pastikan koleksi hasil pipeline PySpark sudah terisi.",
  };
}

export { MONGODB_URI, MONGODB_DB };
