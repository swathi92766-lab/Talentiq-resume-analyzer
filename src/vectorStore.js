import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";
import "dotenv/config";

const embeddings = new GoogleGenerativeAIEmbeddings({
  model: "gemini-embedding-001",
  apiKey: process.env.GOOGLE_API_KEY,
});

// Generate embeddings for resume chunks
export async function createEmbeddings(chunks) {
  if (!process.env.GOOGLE_API_KEY) {
    throw new Error("GOOGLE_API_KEY is missing from .env");
  }

  return await embeddings.embedDocuments(chunks);
}

// Generate embedding for a question
export async function createQueryEmbedding(question) {
  return await embeddings.embedQuery(question);
}

// Compare two vectors using cosine similarity
function cosineSimilarity(a, b) {
  let dotProduct = 0;
  let magnitudeA = 0;
  let magnitudeB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    magnitudeA += a[i] * a[i];
    magnitudeB += b[i] * b[i];
  }

  return dotProduct / (Math.sqrt(magnitudeA) * Math.sqrt(magnitudeB));
}

// Find the most relevant resume chunks
export async function retrieveRelevantChunks(question, chunks, vectors, topK = 3) {
  const queryVector = await createQueryEmbedding(question);

  const results = chunks.map((chunk, index) => ({
    text: chunk,
    score: cosineSimilarity(queryVector, vectors[index]),
  }));

  return results
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}