
import { GoogleGenAI } from "@google/genai";
import "dotenv/config";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

async function testGemini() {
  try {
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL,
      contents: "Explain artificial intelligence in 3 simple sentences.",
    });

    console.log("GEMINI API WORKING!");
    console.log(response.text);
  } catch (error) {
    console.error("API TEST FAILED:");
    console.error(error.message);
  }
}

testGemini();
