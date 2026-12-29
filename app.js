
import "dotenv/config";
import express from "express";
import multer from "multer";
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";

import { loadResume } from "./src/documentLoader.js";
import { chunkText } from "./src/textChunker.js";
import { createEmbeddings } from "./src/vectorStore.js";

import {
  askResumeQuestion,
  compareResumes,
  evaluateCandidates
} from "./src/ragPipeline.js";

const app = express();
const PORT = process.env.PORT || 3000;

const MAX_CANDIDATES = 10;
const MAX_FILE_SIZE = 5 * 1024 * 1024;

app.use(express.json());
app.use(express.static("public"));

const uploadDirectory = "uploads";

if (!fs.existsSync(uploadDirectory)) {
  fs.mkdirSync(uploadDirectory, { recursive: true });
}

// Store candidates separately
const resumes = new Map();

// PDF upload configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDirectory);
  },

  filename: (req, file, cb) => {
    cb(null, `${randomUUID()}.pdf`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE
  },
  fileFilter: (req, file, cb) => {
    if (
      file.mimetype === "application/pdf" &&
      file.originalname.toLowerCase().endsWith(".pdf")
    ) {
      cb(null, true);
    } else {
      cb(new Error("Only PDF files are allowed."));
    }
  }
});

// Upload resume
app.post("/upload", upload.single("resume"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: "Please select a PDF resume."
      });
    }

    if (resumes.size >= MAX_CANDIDATES) {
      fs.unlinkSync(req.file.path);

      return res.status(400).json({
        error: "Maximum 10 candidates allowed."
      });
    }

    console.log("Processing:", req.file.originalname);

    const resumeText = await loadResume(req.file.path);
    const chunks = chunkText(resumeText);
    const vectors = await createEmbeddings(chunks);

    if (resumes.size >= MAX_CANDIDATES) {
      fs.unlinkSync(req.file.path);

      return res.status(400).json({
        error: "Maximum candidate limit reached."
      });
    }

    const resumeId = randomUUID();

    const candidate = {
      id: resumeId,
      filename: req.file.originalname,
      storedFile: req.file.filename,
      chunks,
      vectors,
      uploadedAt: new Date().toISOString()
    };

    resumes.set(resumeId, candidate);

    console.log("Resume processed successfully!");

    res.json({
      message: "Resume uploaded successfully!",
      candidate: {
        id: candidate.id,
        filename: candidate.filename,
        uploadedAt: candidate.uploadedAt
      }
    });

  } catch (error) {
    console.error("Upload error:", error.message);

    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }

    res.status(500).json({
      error: "Unable to process this resume."
    });
  }
});

// Get all uploaded candidates
app.get("/resumes", (req, res) => {
  const candidates = Array.from(resumes.values()).map(candidate => ({
    id: candidate.id,
    filename: candidate.filename,
    uploadedAt: candidate.uploadedAt
  }));

  res.json({
    candidates,
    total: candidates.length,
    limit: MAX_CANDIDATES
  });
});

// Ask questions about one candidate
app.post("/ask", async (req, res) => {
  try {
    const { resumeId, question } = req.body;

    if (!resumeId || !resumes.has(resumeId)) {
      return res.status(404).json({
        error: "Please select a valid candidate."
      });
    }

    if (typeof question !== "string" || !question.trim()) {
      return res.status(400).json({
        error: "Please enter a valid question."
      });
    }

    const candidate = resumes.get(resumeId);

    const answer = await askResumeQuestion(
      question.trim(),
      candidate.chunks,
      candidate.vectors
    );

    res.json({ answer });

  } catch (error) {
    console.error("Chat error:", error.message);

    res.status(500).json({
      error: "Unable to generate an answer."
    });
  }
});

// Compare two selected candidates
app.post("/compare", async (req, res) => {
  try {
    const { resumeId1, resumeId2 } = req.body;

    if (!resumeId1 || !resumeId2) {
      return res.status(400).json({
        error: "Please select two candidates."
      });
    }

    if (resumeId1 === resumeId2) {
      return res.status(400).json({
        error: "Please select two different candidates."
      });
    }

    const candidate1 = resumes.get(resumeId1);
    const candidate2 = resumes.get(resumeId2);

    if (!candidate1 || !candidate2) {
      return res.status(404).json({
        error: "One or both candidates were not found."
      });
    }

    const comparison = await compareResumes(
      candidate1,
      candidate2
    );

    res.json({ comparison });

  } catch (error) {
    console.error("Comparison error:", error.message);

    res.status(500).json({
      error: "Unable to compare candidates."
    });
  }
});

// Evaluate all candidates against a job description
app.post("/evaluate", async (req, res) => {
  try {
    const { jobDescription } = req.body;

    if (
      typeof jobDescription !== "string" ||
      !jobDescription.trim()
    ) {
      return res.status(400).json({
        error: "Please enter a job description."
      });
    }

    if (jobDescription.trim().length > 10000) {
      return res.status(400).json({
        error: "Job description must be under 10,000 characters."
      });
    }

    const candidates = Array.from(resumes.values());

    if (candidates.length < 2) {
      return res.status(400).json({
        error: "Upload at least two resumes."
      });
    }

    console.log(
      `Evaluating ${candidates.length} candidates...`
    );

    const results = await evaluateCandidates(
      candidates,
      jobDescription.trim()
    );

    res.json({
      totalCandidates: candidates.length,
      results
    });

  } catch (error) {
    console.error("Evaluation error:", error.message);

    res.status(500).json({
      error: "Unable to evaluate candidates."
    });
  }
});

// Delete candidate
app.delete("/resumes/:id", (req, res) => {
  const candidate = resumes.get(req.params.id);

  if (!candidate) {
    return res.status(404).json({
      error: "Candidate not found."
    });
  }

  const filePath = path.join(
    uploadDirectory,
    candidate.storedFile
  );

  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  resumes.delete(candidate.id);

  res.json({
    message: "Candidate deleted successfully."
  });
});

// Error handling
app.use((err, req, res, next) => {
  console.error("Request error:", err.message);

  res.status(400).json({
    error: err.message || "Invalid request."
  });
});

// Start server
app.listen(PORT, () => {
  console.log("--------------------------------");
  console.log("TalentIQ Dashboard Started");
  console.log(`http://localhost:${PORT}`);
  console.log(`Maximum candidates: ${MAX_CANDIDATES}`);
  console.log("--------------------------------");
});
