import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)), quiet: true });

const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) {
  console.error("GEMINI_API_KEY is missing. Create a key at https://aistudio.google.com/apikey and set it in ims-backend/.env or the shell environment.");
  process.exitCode = 1;
} else {
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-4-hydrogen";
  const client = new GoogleGenAI({ apiKey });

  try {
    const interaction = await client.interactions.create({
      model,
      input: "Reply exactly: Gemini Interactions API is ready.",
      store: false,
    });

    if (!interaction.output_text) {
      throw new Error("The interaction completed without a text response.");
    }

    console.log(`Model: ${model}`);
    console.log(interaction.output_text);
  } catch (error) {
    console.error("Gemini Interactions API test failed:", error.message || error);
    process.exitCode = 1;
  }
}
