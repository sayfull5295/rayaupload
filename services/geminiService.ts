import { GoogleGenAI, Type } from "@google/genai";
import { QRData, AlbumMetadata } from "../types";

// Note: In a real environment, ensure process.env.API_KEY is set.
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

/**
 * Uses Gemini Vision to simulate a QR Code scanner.
 * It analyzes the image frame to find contact details often found in QR codes (vCard or text).
 */
export const scanQRCodeFromImage = async (base64Image: string): Promise<QRData> => {
  try {
    // Remove header if present
    const cleanBase64 = base64Image.replace(/^data:image\/(png|jpeg|jpg);base64,/, "");

    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          {
            inlineData: {
              data: cleanBase64,
              mimeType: 'image/jpeg',
            },
          },
          {
            text: `Analyze this image. I am looking for a QR code or text containing contact information for an event (like a name and phone number). 
            If you see a QR code, decode it. If you see text, read it.
            Return a JSON object with the following structure:
            {
              "found": boolean,
              "name": string | null,
              "phone": string | null,
              "rawContent": string | null
            }
            If no relevant info is found, set "found" to false. extract the most likely Name and Phone number associated with the event host.`,
          },
        ],
      },
      config: {
        responseMimeType: "application/json",
      }
    });

    const text = response.text;
    if (!text) throw new Error("No response from Gemini");
    
    return JSON.parse(text) as QRData;
  } catch (error) {
    console.error("Error scanning QR with Gemini:", error);
    return { found: false, name: null, phone: null, rawContent: null, error: "Failed to process image" };
  }
};

/**
 * Generates creative album metadata based on the scanned info.
 */
export const generateAlbumMetadata = async (qrData: QRData, photoCount: number): Promise<AlbumMetadata> => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `Create a creative Google Photos Album title and description.
      Event Host: ${qrData.name || "Unknown Host"}
      Phone Contact: ${qrData.phone || "N/A"}
      Number of Photos: ${photoCount}
      Raw Context: ${qrData.rawContent || "General Event"}
      
      The title should be catchy. The description should be warm and inviting.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            description: { type: Type.STRING },
          },
          required: ["title", "description"],
        },
      },
    });

    const text = response.text;
    if (!text) throw new Error("No metadata generated");
    return JSON.parse(text) as AlbumMetadata;

  } catch (error) {
    console.error("Error generating metadata:", error);
    return { title: "New Album", description: `Uploaded on ${new Date().toLocaleDateString()}` };
  }
};