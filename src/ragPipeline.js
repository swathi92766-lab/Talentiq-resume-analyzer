
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { retrieveRelevantChunks } from "./vectorStore.js";
import "dotenv/config";

const chatModel = new ChatGoogleGenerativeAI({
  model: "gemini-3.5-flash-lite",
  apiKey: process.env.GOOGLE_API_KEY,
  temperature: 0.2,
});

// Ask questions about one resume
export async function askResumeQuestion(question, chunks, vectors) {
  const results = await retrieveRelevantChunks(
    question,
    chunks,
    vectors,
    3
  );

  const context = results
    .map(result => result.text)
    .join("\n\n");

  const prompt = `
You are a resume analysis assistant.

Answer using ONLY the resume information below.

If the answer is unavailable, say:
"That information is not available in the resume."

Resume information:
${context}

Question:
${question}
`;

  const response = await chatModel.invoke(prompt);
  return response.content;
}

// Compare two resumes
export async function compareResumes(candidate1, candidate2) {
  const resume1 = candidate1.chunks.join("\n\n");
  const resume2 = candidate2.chunks.join("\n\n");

  const prompt = `
Compare these two resumes using only their information.

CANDIDATE 1: ${candidate1.filename}
${resume1.slice(0, 12000)}

CANDIDATE 2: ${candidate2.filename}
${resume2.slice(0, 12000)}

Compare:
1. Technical skills
2. Work experience
3. Education
4. Tools and technologies
5. Evidence-backed strengths
6. Missing or unclear information

Do not invent facts.
Do not make a final hiring decision.
`;

  const response = await chatModel.invoke(prompt);
  return response.content;
}

// Evaluate multiple resumes against a job description
export async function evaluateCandidates(candidates, jobDescription) {
  const candidateInformation = candidates.map((candidate, index) => {
    const resumeText = candidate.chunks.join("\n\n");

    return `
CANDIDATE ${index + 1}
Resume filename: ${candidate.filename}

Resume information:
${resumeText.slice(0, 12000)}
`;
  }).join("\n\n----------------------\n\n");

  const prompt = `
You are TalentIQ, an AI resume analysis assistant.

Analyze the following candidates against the supplied job description.

JOB DESCRIPTION:
${jobDescription}

CANDIDATE RESUMES:
${candidateInformation}

For EACH candidate, explain:

1. Relevant skills found in the resume.
2. Relevant work experience and evidence.
3. Education and certifications relevant to the job.
4. Relevant tools and technologies.
5. Job requirements supported by resume evidence.
6. Requirements not found or unclear in the resume.
7. Questions a recruiter could ask to verify unclear information.

IMPORTANT RULES:

- Use only information present in each resume.
- Never invent experience, skills, qualifications, or achievements.
- Do not infer a person's abilities from their name, age, gender,
  nationality, photograph, or other personal characteristics.
- Do not automatically reject or select anyone.
- Do not make a final hiring decision.
- Distinguish confirmed evidence from missing information.
- Apply the same job requirements to every candidate.
- Do not treat missing resume information as proof that a person
  lacks that ability.
- Explain the comparison clearly and neutrally.

Finish with a side-by-side summary of the candidates' evidence
against the job requirements.
`;

  const response = await chatModel.invoke(prompt);

  return response.content;
}
