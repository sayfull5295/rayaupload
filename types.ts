export interface QRData {
  found: boolean;
  name: string | null;
  phone: string | null;
  rawContent: string | null;
  error?: string;
}

export interface AlbumMetadata {
  title: string;
  description: string;
}

export enum AppStep {
  SCAN_QR = 'SCAN_QR',
  SELECT_PHOTOS = 'SELECT_PHOTOS',
  UPLOADING = 'UPLOADING',
  SUCCESS = 'SUCCESS',
}

export interface PhotoFile {
  id: string;
  file: File;
  previewUrl: string;
}

export interface GoogleUser {
  id: string;
  name: string;
  email: string;
  avatar: string;
  accessToken?: string;
}