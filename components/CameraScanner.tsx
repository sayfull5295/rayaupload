import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Camera, Scan, XCircle } from 'lucide-react';
import { scanQRCodeFromImage } from '../services/geminiService';
import { QRData } from '../types';

interface CameraScannerProps {
  onScanComplete: (data: QRData) => void;
}

const CameraScanner: React.FC<CameraScannerProps> = ({ onScanComplete }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    startCamera();
    return () => stopCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startCamera = async () => {
    try {
      let mediaStream: MediaStream;
      try {
        // First try to get the back camera (environment)
        mediaStream = await navigator.mediaDevices.getUserMedia({ 
          video: { facingMode: 'environment' } 
        });
      } catch (e) {
        console.warn("Environment camera not found, falling back to default video input.", e);
        // Fallback to any available video source (e.g. webcam on laptop)
        mediaStream = await navigator.mediaDevices.getUserMedia({ 
          video: true 
        });
      }

      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
      setError(null);
    } catch (err) {
      console.error("Camera access denied:", err);
      // Determine user-friendly error message
      let msg = "Unable to access camera.";
      if (err instanceof DOMException) {
         if (err.name === 'NotAllowedError') msg = "Camera permission denied. Please allow access.";
         else if (err.name === 'NotFoundError') msg = "No camera device found.";
         else if (err.name === 'NotReadableError') msg = "Camera is in use by another app.";
      }
      setError(msg);
    }
  };

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      setStream(null);
    }
  };

  const captureAndScan = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;

    setIsScanning(true);
    
    // Draw video frame to canvas
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    
    const context = canvas.getContext('2d');
    if (context) {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = canvas.toDataURL('image/jpeg', 0.8);
      
      try {
        const result = await scanQRCodeFromImage(imageData);
        if (result.found) {
          onScanComplete(result);
        } else {
           setError("No QR code or readable contact info found. Try again.");
           setTimeout(() => setError(null), 3000);
        }
      } catch (e) {
        setError("AI Analysis failed. Please try again.");
      }
    }
    setIsScanning(false);
  }, [onScanComplete]);

  return (
    <div className="relative w-full max-w-md mx-auto aspect-[3/4] bg-black rounded-3xl overflow-hidden shadow-2xl border border-gray-800">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="w-full h-full object-cover opacity-90"
      />
      <canvas ref={canvasRef} className="hidden" />
      
      {/* Overlay UI */}
      <div className="absolute inset-0 flex flex-col items-center justify-between p-6 z-10">
        <div className="w-full flex justify-between items-start">
          <div className="bg-black/50 backdrop-blur-md px-3 py-1 rounded-full text-xs font-mono text-cyan-400 border border-cyan-500/30">
            GEMINI VISION ACTIVE
          </div>
        </div>

        <div className="relative w-64 h-64 border-2 border-white/30 rounded-lg flex items-center justify-center">
            <div className="absolute top-0 left-0 w-6 h-6 border-t-4 border-l-4 border-cyan-500 -mt-1 -ml-1"></div>
            <div className="absolute top-0 right-0 w-6 h-6 border-t-4 border-r-4 border-cyan-500 -mt-1 -mr-1"></div>
            <div className="absolute bottom-0 left-0 w-6 h-6 border-b-4 border-l-4 border-cyan-500 -mb-1 -ml-1"></div>
            <div className="absolute bottom-0 right-0 w-6 h-6 border-b-4 border-r-4 border-cyan-500 -mb-1 -mr-1"></div>
            
            {isScanning && (
              <div className="absolute inset-0 bg-cyan-500/20 animate-pulse flex items-center justify-center">
                <span className="text-cyan-200 font-bold tracking-widest">ANALYZING...</span>
              </div>
            )}
        </div>

        <div className="w-full flex flex-col items-center gap-4">
          {error && (
            <div className="flex items-center gap-2 bg-red-500/80 backdrop-blur text-white px-4 py-2 rounded-lg text-sm animate-bounce">
              <XCircle size={16} /> {error}
            </div>
          )}
          
          <button
            onClick={captureAndScan}
            disabled={isScanning}
            className={`w-16 h-16 rounded-full border-4 flex items-center justify-center transition-all duration-200 ${
              isScanning 
                ? 'border-gray-500 bg-gray-800 cursor-not-allowed' 
                : 'border-white bg-white/10 hover:bg-white/20 hover:scale-105 active:scale-95'
            }`}
          >
            <div className="w-12 h-12 bg-white rounded-full"></div>
          </button>
          <p className="text-gray-400 text-sm font-medium">Tap to Scan QR Code</p>
        </div>
      </div>
    </div>
  );
};

export default CameraScanner;