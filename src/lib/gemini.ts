import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(
  process.env.GEMINI_API_KEY || ""
);

export const geminiModel = genAI.getGenerativeModel({
  model: "gemini-1.5-flash",
});

export async function identifyCar(imageBase64: string): Promise<string> {
  try {
    const result = await geminiModel.generateContent([
      "Identify the car in this image. Provide the make, model, approximate year, and any notable features or modifications you can see. Format it nicely.",
      {
        inlineData: {
          mimeType: "image/jpeg",
          data: imageBase64,
        },
      },
    ]);
    return result.response.text();
  } catch (error) {
    console.error("Error identifying car:", error);
    return "Unable to identify the car. Please try again.";
  }
}

export async function chatAboutCars(
  message: string,
  history: { role: string; content: string }[]
): Promise<string> {
  try {
    const contextMessages = history
      .slice(-10)
      .map((m) => `${m.role}: ${m.content}`)
      .join("\n");

    const prompt = `You are a knowledgeable and enthusiastic car expert assistant for a car social media platform called NCSM (National Car Social Media). You help users with car-related questions, recommendations, identification, modifications advice, and general automotive knowledge. Be friendly, detailed, and passionate about cars.

Previous conversation:
${contextMessages}

User: ${message}

Respond helpfully and conversationally:`;

    const result = await geminiModel.generateContent(prompt);
    return result.response.text();
  } catch (error) {
    console.error("Error in car chat:", error);
    return "Sorry, I'm having trouble responding right now. Please try again!";
  }
}

export async function generateCarDescription(
  make: string,
  model: string,
  year: number,
  mods?: string[]
): Promise<string> {
  try {
    const modsText = mods?.length ? `Modifications: ${mods.join(", ")}` : "";
    const prompt = `Write a short, engaging description (2-3 sentences) for a ${year} ${make} ${model} on a car social media platform. ${modsText}. Make it sound enthusiastic but not over the top.`;
    const result = await geminiModel.generateContent(prompt);
    return result.response.text();
  } catch (error) {
    console.error("Error generating description:", error);
    return "";
  }
}
