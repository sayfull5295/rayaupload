import { PhotoFile } from "../types";
import axios from "axios";

const PHOTOS_API_BASE = 'https://photoslibrary.googleapis.com/v1';

/**
 * Creates a new album in Google Photos.
 */
export const createGooglePhotosAlbum = async (accessToken: string, title: string) => {
  try {
    const response = await fetch(`${PHOTOS_API_BASE}/albums`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        album: { title }
      })
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Google Photos API Error: ${err}`);
    }

    return await response.json();
  } catch (error) {
    console.error("Failed to create album:", error);
    throw error;
  }
};

/**
 * Uploads a single file to Google Photos to get an uploadToken.
 * This interacts with the /uploads endpoint which expects raw binary data.
 */
const uploadBytes = async (accessToken: string, file: File): Promise<string> => {
  const response = await axios.post(`${PHOTOS_API_BASE}/uploads`, file, {
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-type': 'application/octet-stream',
      'X-Goog-Upload-Content-Type': file.type,
      'X-Goog-Upload-Protocol': 'raw',
    },
  });
  // The response body is the raw upload token string
  return response.data;
};

/**
 * Uploads a list of photos to the specified album.
 * 1. Uploads bytes for all files -> gets uploadTokens.
 * 2. Calls batchCreate to add these tokens to the album.
 */
export const uploadPhotosToAlbum = async (accessToken: string, albumId: string, photos: PhotoFile[]) => {
  if (!accessToken) throw new Error("No access token");

  try {
    // 1. Upload all photos to get tokens (in parallel)
    // Note: In production, you might want to limit concurrency (e.g., chunks of 5)
    const uploadTokenPromises = photos.map(async (p) => {
       const token = await uploadBytes(accessToken, p.file);
       return { uploadToken: token, description: p.file.name };
    });

    const uploadedItems = await Promise.all(uploadTokenPromises);

    // 2. Create Media Items in the Album
    // Google Photos allows max 50 items per batchCreate call.
    const BATCH_SIZE = 50;
    for (let i = 0; i < uploadedItems.length; i += BATCH_SIZE) {
      const batch = uploadedItems.slice(i, i + BATCH_SIZE);
      
      const newMediaItems = batch.map(item => ({
        description: item.description,
        simpleMediaItem: {
          uploadToken: item.uploadToken
        }
      }));

      const body = {
        albumId: albumId,
        newMediaItems: newMediaItems
      };

      const createResponse = await fetch(`${PHOTOS_API_BASE}/mediaItems:batchCreate`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      });

      if (!createResponse.ok) {
         console.error("Batch create failed", await createResponse.text());
      }
    }

    return { success: true };
  } catch (error) {
    console.error("Error uploading photos:", error);
    throw error;
  }
};