
import fs from "fs";
import { PDFParse } from "pdf-parse";

export async function loadResume(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Resume file not found: ${filePath}`);
  }

  const dataBuffer = fs.readFileSync(filePath);
  const parser = new PDFParse({ data: dataBuffer });

  try {
    const result = await parser.getText();
    const text = result.text?.trim();

    if (!text) {
      throw new Error("No readable text found in the PDF.");
    }

    return text;
  } finally {
    await parser.destroy();
  }
}
