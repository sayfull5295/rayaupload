import React, { useState, useRef, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { GoogleOAuthProvider, useGoogleLogin } from '@react-oauth/google';
import { AppStep, QRData, PhotoFile, AlbumMetadata, GoogleUser } from './types';
import CameraScanner from './components/CameraScanner';
import VoiceTrigger from './components/VoiceTrigger';
import { generateAlbumMetadata, scanQRCodeFromImage } from './services/geminiService';
import { createGooglePhotosAlbum, uploadPhotosToAlbum } from './services/googlePhotos';
import { UploadCloud, CheckCircle, Image as ImageIcon, User, Phone, Loader2, FolderOpen, Upload, AlertCircle, LogOut, Lock } from 'lucide-react';

// IMPORTANT: Replace with your actual Google Cloud Client ID
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "279600163873-mae4qm47pf3v43gat8etd08a6dg4989o.apps.googleusercontent.com";

const AppContent: React.FC = () => {
  // Auth State
  const [user, setUser] = useState<GoogleUser | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // App State
  const [step, setStep] = useState<AppStep>(AppStep.SCAN_QR);
  const [qrData, setQrData] = useState<QRData | null>(null);
  const [photos, setPhotos] = useState<PhotoFile[]>([]);
  const [albumMetadata, setAlbumMetadata] = useState<AlbumMetadata | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState("Initializing...");
  
  // QR Upload States
  const [isAnalyzingQr, setIsAnalyzingQr] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const qrFileInputRef = useRef<HTMLInputElement>(null);

  // --- Auth Handlers ---

  const login = useGoogleLogin({
    onSuccess: async (tokenResponse) => {
      setIsLoggingIn(true);
      try {
        // Fetch user profile info
        const userInfo = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${tokenResponse.access_token}` },
        }).then(res => res.json());

        setUser({
          id: userInfo.sub,
          name: userInfo.name,
          email: userInfo.email,
          avatar: userInfo.picture,
          accessToken: tokenResponse.access_token
        });
      } catch (error) {
        console.error("Failed to fetch user info", error);
      } finally {
        setIsLoggingIn(false);
      }
    },
    onError: (error) => {
        console.error("Login Failed:", error);
        setIsLoggingIn(false);
    },
    scope: 'https://www.googleapis.com/auth/photoslibrary.appendonly', // Required scope for uploading
  });

  const handleLogout = () => {
    setUser(null);
    handleReset();
  };

  // --- App Logic ---

  const handleScanComplete = (data: QRData) => {
    setQrData(data);
    setStep(AppStep.SELECT_PHOTOS);
  };

  const handleQrFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsAnalyzingQr(true);
    setQrError(null);

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target?.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const result = await scanQRCodeFromImage(base64);
      
      if (result.found) {
        handleScanComplete(result);
      } else {
        setQrError("Could not detect a valid QR code or event details in this image.");
      }
    } catch (err) {
      console.error("QR Upload Error:", err);
      setQrError("Failed to process the image. Please try again.");
    } finally {
      setIsAnalyzingQr(false);
      // Reset input so same file can be selected again if needed
      if (qrFileInputRef.current) qrFileInputRef.current.value = '';
    }
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      const fileList: File[] = Array.from(event.target.files);
      
      // Filter strictly for images
      const validPhotos = fileList.filter(file => 
        file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|heic)$/i.test(file.name)
      );

      if (validPhotos.length === 0) {
         console.warn("No valid images found in the selected folder.");
      }

      const newPhotos: PhotoFile[] = validPhotos.map((file: File) => ({
        id: Math.random().toString(36).substring(7),
        file,
        previewUrl: URL.createObjectURL(file),
      }));
      
      setPhotos((prev) => [...prev, ...newPhotos]);
    }
  };

  const handleStartUpload = async () => {
    if (!qrData || photos.length === 0 || !user || !user.accessToken) return;
    
    setStep(AppStep.UPLOADING);
    setUploadProgress(5);
    setUploadStatus("Analyzing Event Details...");
    
    try {
      // 1. Determine Album Name
      let finalAlbumTitle = qrData.name;
      let finalDescription = `Photos from ${qrData.name || 'Event'}`;

      if (!finalAlbumTitle) {
         const metadata = await generateAlbumMetadata(qrData, photos.length);
         finalAlbumTitle = metadata.title;
         finalDescription = metadata.description;
      } else {
         const metadata = await generateAlbumMetadata(qrData, photos.length);
         finalDescription = metadata.description;
      }
      
      setAlbumMetadata({
        title: finalAlbumTitle,
        description: finalDescription
      });

      setUploadProgress(20);
      setUploadStatus(`Creating Album: "${finalAlbumTitle}"...`);

      // 2. Create Album in Google Photos
      const album = await createGooglePhotosAlbum(user.accessToken, finalAlbumTitle);
      
      setUploadProgress(40);
      setUploadStatus(`Uploading ${photos.length} Photos...`);

      // 3. Upload Media (Real Upload)
      // We start the real upload process
      await uploadPhotosToAlbum(user.accessToken, album.id, photos);
      
      setUploadProgress(100);
      setUploadStatus("Finalizing...");
      
      setTimeout(() => setStep(AppStep.SUCCESS), 500);

    } catch (error) {
      console.error("Upload failed", error);
      setUploadStatus("Error: Failed to upload photos.");
      alert("An error occurred during upload. Check console for details.");
      setStep(AppStep.SELECT_PHOTOS);
    }
  };

  const handleReset = () => {
    setQrData(null);
    setPhotos([]);
    setAlbumMetadata(null);
    setUploadProgress(0);
    setQrError(null);
    setStep(AppStep.SCAN_QR);
  };

  // --- Login Screen Render ---
  if (!user) {
    return (
      <div className="min-h-screen bg-[#0f172a] text-gray-100 flex flex-col items-center justify-center p-4 relative overflow-hidden">
        {/* Background Decoration */}
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-cyan-500/10 blur-[100px] rounded-full"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-600/10 blur-[100px] rounded-full"></div>

        <div className="w-full max-w-md bg-slate-800/50 backdrop-blur-xl border border-slate-700 p-8 rounded-3xl shadow-2xl flex flex-col items-center text-center space-y-8 animate-fade-in z-10">
          
          <div className="space-y-4">
            <div className="inline-flex items-center justify-center p-4 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-2xl shadow-lg">
              <UploadCloud size={40} className="text-white" />
            </div>
            <h1 className="text-4xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-blue-500">
              SnapSync AI
            </h1>
            <p className="text-slate-400">
              Organize your event photos into Google Photos albums automatically with AI.
            </p>
          </div>

          <div className="w-full space-y-4 pt-4">
            <button
              onClick={() => login()}
              disabled={isLoggingIn}
              className="w-full h-14 bg-white text-slate-900 rounded-xl font-medium text-lg flex items-center justify-center gap-3 hover:bg-slate-100 transition-all active:scale-[0.98] shadow-lg disabled:opacity-70 disabled:cursor-wait"
            >
              {isLoggingIn ? (
                <>
                  <Loader2 size={24} className="animate-spin text-slate-600" />
                  <span>Connecting...</span>
                </>
              ) : (
                <>
                  <svg className="w-6 h-6" viewBox="0 0 24 24">
                    <path
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      fill="#4285F4"
                    />
                    <path
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      fill="#34A853"
                    />
                    <path
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      fill="#FBBC05"
                    />
                    <path
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      fill="#EA4335"
                    />
                  </svg>
                  <span>Sign in with Google</span>
                </>
              )}
            </button>
            <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
               <Lock size={12} />
               <span>Secure access to your Photos Library</span>
            </div>
            {!process.env.GOOGLE_CLIENT_ID && (
              <p className="text-xs text-red-400 text-center">
                 Warning: GOOGLE_CLIENT_ID not set in code.
              </p>
            )}
          </div>

        </div>
      </div>
    );
  }

  // --- Main App Render ---
  return (
    <div className="min-h-screen bg-[#0f172a] text-gray-100 flex flex-col items-center py-8 px-4">
      {/* Header with User Profile */}
      <header className="w-full max-w-2xl flex flex-col md:flex-row items-center justify-between mb-8 gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-xl shadow-lg">
            <UploadCloud size={20} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-blue-500">
            SnapSync AI
          </h1>
        </div>

        <div className="flex items-center gap-4 bg-slate-800/50 backdrop-blur border border-slate-700 rounded-full pl-2 pr-4 py-1.5">
          <img src={user.avatar} alt="User" className="w-8 h-8 rounded-full border border-slate-600" />
          <div className="text-xs">
             <p className="text-white font-medium">{user.name}</p>
             <p className="text-slate-400 max-w-[100px] truncate">{user.email}</p>
          </div>
          <div className="h-6 w-px bg-slate-700 mx-1"></div>
          <button 
            onClick={handleLogout}
            className="text-slate-400 hover:text-red-400 transition-colors"
            title="Sign Out"
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="w-full max-w-2xl">
        
        {/* Step 1: Scan QR */}
        {step === AppStep.SCAN_QR && (
          <div className="space-y-6 animate-fade-in">
            <div className="text-center space-y-2">
              <h2 className="text-xl font-semibold text-white">Step 1: Scan Event QR</h2>
              <p className="text-slate-400 text-sm">Point camera at the host's QR code or upload an image.</p>
            </div>
            
            {/* Camera Scanner */}
            <CameraScanner onScanComplete={handleScanComplete} />

            {/* Upload Option */}
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-700"></div>
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-[#0f172a] px-2 text-slate-500">Or manually upload</span>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <button 
                onClick={() => qrFileInputRef.current?.click()}
                disabled={isAnalyzingQr}
                className="w-full py-4 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl flex items-center justify-center gap-3 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed group"
              >
                {isAnalyzingQr ? (
                  <>
                    <Loader2 size={20} className="animate-spin text-cyan-500" />
                    <span className="text-slate-300">Analyzing QR Image...</span>
                  </>
                ) : (
                  <>
                    <Upload size={20} className="text-slate-400 group-hover:text-cyan-400 transition-colors" />
                    <span className="text-slate-200 font-medium">Upload QR from Gallery</span>
                  </>
                )}
              </button>
              
              <input 
                type="file" 
                ref={qrFileInputRef}
                onChange={handleQrFileSelect}
                accept="image/*"
                className="hidden"
              />

              {qrError && (
                <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 text-red-400 p-3 rounded-lg text-sm animate-fade-in">
                  <AlertCircle size={16} className="shrink-0" />
                  <p>{qrError}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 2: Select Folder */}
        {step === AppStep.SELECT_PHOTOS && qrData && (
          <div className="space-y-8 animate-fade-in">
            
            {/* Scanned Info Card */}
            <div className="bg-slate-800/50 border border-slate-700 rounded-2xl p-6 backdrop-blur-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-medium text-cyan-400">Target Album</h3>
                <span className="bg-green-500/20 text-green-400 text-xs px-2 py-1 rounded-full border border-green-500/30">Verified</span>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-slate-700 rounded-lg"><User size={20} className="text-slate-300"/></div>
                  <div>
                    <p className="text-xs text-slate-500">Host Name</p>
                    <p className="font-medium">{qrData.name || "Unknown"}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-slate-700 rounded-lg"><Phone size={20} className="text-slate-300"/></div>
                  <div>
                    <p className="text-xs text-slate-500">Contact</p>
                    <p className="font-medium">{qrData.phone || "N/A"}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Photo Picker */}
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row justify-between items-end gap-4">
                <h2 className="text-xl font-semibold">Step 2: Select Folder</h2>
                <div className="flex items-center gap-3">
                  <VoiceTrigger onReady={handleStartUpload} isActive={step === AppStep.SELECT_PHOTOS && photos.length > 0} />
                  <span className="text-sm text-slate-400">{photos.length} photos found</span>
                </div>
              </div>

              <div 
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-700 rounded-2xl h-48 flex flex-col items-center justify-center cursor-pointer hover:border-cyan-500 hover:bg-slate-800/30 transition-all group"
              >
                <FolderOpen size={48} className="text-slate-600 group-hover:text-cyan-500 transition-colors mb-4" />
                <p className="text-slate-400 font-medium group-hover:text-slate-200">Click to select folder</p>
                <p className="text-xs text-slate-500 mt-1">Scans folder for JPG, PNG, WEBP</p>
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleFileSelect} 
                  className="hidden" 
                  {...{ webkitdirectory: "", directory: "" } as any}
                />
              </div>

              {/* Preview Grid (Limited to 4 items) */}
              {photos.length > 0 && (
                <div className="grid grid-cols-4 gap-2">
                  {photos.slice(0, 4).map((p) => (
                    <img key={p.id} src={p.previewUrl} className="w-full h-20 object-cover rounded-lg border border-slate-700" alt="preview" />
                  ))}
                  {photos.length > 4 && (
                    <div className="w-full h-20 rounded-lg border border-slate-700 bg-slate-800 flex items-center justify-center text-xs text-slate-400">
                      +{photos.length - 4} more
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Action Bar */}
            <div className="fixed bottom-0 left-0 right-0 p-6 bg-slate-900/90 backdrop-blur-md border-t border-slate-800 flex flex-col gap-4 items-center">
               
               <button
                onClick={handleStartUpload}
                disabled={photos.length === 0}
                className={`w-full max-w-md py-4 rounded-xl font-bold text-lg shadow-lg transition-all ${
                  photos.length > 0
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white hover:shadow-cyan-500/25 active:scale-95'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                {photos.length === 0 ? 'Select Folder to Continue' : 'Ready (Start Upload)'}
              </button>
            </div>
            <div className="h-24"></div> {/* Spacer for fixed bottom bar */}
          </div>
        )}

        {/* Step 3: Uploading */}
        {step === AppStep.UPLOADING && (
          <div className="flex flex-col items-center justify-center h-[60vh] w-full animate-fade-in relative">
            
            {/* Center Visual */}
            <div className="relative mb-8">
              <div className="absolute inset-0 bg-cyan-500 blur-2xl opacity-20 rounded-full"></div>
              <div className="relative p-6 bg-slate-800/50 border border-slate-700 rounded-full shadow-2xl">
                <UploadCloud size={64} className="text-cyan-400 animate-bounce" />
              </div>
            </div>

            <div className="text-center space-y-3 z-10 px-4">
              <h3 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-blue-500">
                Syncing to Google Photos
              </h3>
              <p className="text-slate-400 max-w-sm mx-auto leading-relaxed">
                 {uploadStatus}
              </p>
            </div>

            {/* Bottom Fixed Progress Bar */}
            <div className="fixed bottom-0 left-0 right-0 bg-slate-900 border-t border-slate-800 pb-6">
              <div className="flex justify-between items-end px-8 py-4 max-w-3xl mx-auto">
                 <div className="flex items-center gap-3">
                    <Loader2 size={16} className="text-cyan-500 animate-spin" />
                    <span className="text-xs font-mono text-cyan-500 tracking-widest uppercase">Processing</span>
                 </div>
                 <span className="text-3xl font-bold text-white tabular-nums tracking-tight">
                    {Math.round(uploadProgress)}<span className="text-lg text-slate-500 ml-1">%</span>
                 </span>
              </div>
              
              <div className="h-2 w-full bg-slate-800 relative overflow-hidden">
                <div 
                  className="absolute top-0 left-0 h-full bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 transition-all duration-300 ease-out shadow-[0_0_20px_rgba(6,182,212,0.5)]"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Step 4: Success */}
        {step === AppStep.SUCCESS && albumMetadata && (
          <div className="text-center space-y-8 animate-fade-in p-6">
            <div className="w-20 h-20 bg-green-500 rounded-full mx-auto flex items-center justify-center shadow-lg shadow-green-500/30">
              <CheckCircle size={40} className="text-white" />
            </div>
            
            <div className="space-y-2">
              <h2 className="text-3xl font-bold text-white">Album Created!</h2>
              <p className="text-slate-400">Your photos have been successfully organized.</p>
            </div>

            <div className="bg-slate-800 rounded-2xl p-6 text-left border border-slate-700 shadow-xl">
              <div className="flex items-center gap-3 mb-4 border-b border-slate-700 pb-4">
                 <ImageIcon className="text-yellow-500" />
                 <span className="text-sm font-bold text-slate-300 uppercase tracking-wide">Google Photos</span>
              </div>
              <h3 className="text-xl font-bold text-white mb-2">{albumMetadata.title}</h3>
              <p className="text-slate-400 leading-relaxed text-sm">{albumMetadata.description}</p>
              
              <div className="mt-6 flex gap-2">
                <span className="bg-slate-700 text-xs text-slate-300 px-3 py-1 rounded-full">
                  {photos.length} Photos
                </span>
                <span className="bg-slate-700 text-xs text-slate-300 px-3 py-1 rounded-full">
                   Host: {qrData?.name || "Unknown"}
                </span>
              </div>
            </div>

            <button
              onClick={handleReset}
              className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-medium transition-colors border border-slate-700"
            >
              Scan Another Code
            </button>
          </div>
        )}

      </main>
    </div>
  );
};

// Wrap App in GoogleOAuthProvider
const App: React.FC = () => {
  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <AppContent />
    </GoogleOAuthProvider>
  );
}

export default App;