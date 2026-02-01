import React, { useEffect, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';

interface VoiceTriggerProps {
  onReady: () => void;
  isActive: boolean;
}

const VoiceTrigger: React.FC<VoiceTriggerProps> = ({ onReady, isActive }) => {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      setSupported(false);
      return;
    }

    if (!isActive) return;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const recognition = new SpeechRecognition();

    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (event: any) => {
      let finalTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        }
      }
      
      const lastWords = finalTranscript.toLowerCase().trim();
      setTranscript(lastWords);

      if (lastWords.includes('ready')) {
        recognition.stop();
        onReady();
      }
    };

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => {
        setIsListening(false);
        // Restart if still active and not triggered yet
        if (isActive) {
           // simple debounce to avoid rapid loops
           setTimeout(() => {
               try { recognition.start(); } catch(e) {/* ignore */}
           }, 1000);
        }
    };

    try {
        recognition.start();
    } catch(e) {
        console.error("Speech recognition failed to start", e);
    }

    return () => {
      recognition.stop();
    };
  }, [isActive, onReady]);

  if (!supported) return null;

  return (
    <div className={`flex items-center gap-3 px-4 py-2 rounded-full border transition-colors duration-300 ${isListening ? 'bg-red-500/10 border-red-500/50 text-red-400' : 'bg-gray-800 border-gray-700 text-gray-400'}`}>
      {isListening ? <Mic className="animate-pulse" size={18} /> : <MicOff size={18} />}
      <span className="text-xs font-mono uppercase tracking-wider">
        {isListening ? 'Listening for "Ready"...' : 'Mic Inactive'}
      </span>
      {transcript && <span className="text-xs text-gray-500 ml-2 italic">"{transcript}"</span>}
    </div>
  );
};

export default VoiceTrigger;
