import { useState } from 'react';
import { motion } from 'motion/react';
import { Download, Heart, Monitor } from 'lucide-react';

/** The browser's "install this app" event (Chrome/Android only). */
export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface Props {
  title: string;
  text: string;
  installPrompt: InstallPromptEvent | null;
  onDone: () => void;
}

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

export function WelcomeOverlay({ title, text, installPrompt, onDone }: Props) {
  const [step, setStep] = useState<'choice' | 'instructions'>('choice');

  const install = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      await installPrompt.userChoice.catch(() => undefined);
      onDone();
    } else {
      setStep('instructions');
    }
  };

  const steps = isIOS()
    ? ['Tap the Share button at the bottom of Safari.', "Choose 'Add to Home Screen'.", 'Open the app from your home screen and enjoy!']
    : ['Tap the ⋮ menu in your browser.', "Choose 'Add to Home screen' or 'Install app'.", 'Open the app from your home screen and enjoy!'];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/30 backdrop-blur-xl z-[200] flex items-center justify-center p-6"
    >
      <motion.div
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        className="bg-warm-paper p-8 rounded-card shadow-2xl max-w-sm w-full text-center space-y-8"
        role="dialog"
        aria-modal="true"
      >
        <div className="w-20 h-20 bg-warm-olive/10 rounded-full flex items-center justify-center mx-auto">
          <Heart className="text-warm-olive fill-warm-olive" size={40} />
        </div>

        <div className="space-y-2">
          <h2 className="text-3xl font-serif italic">{title}</h2>
          <p className="text-sm text-warm-muted">{text}</p>
        </div>

        {step === 'choice' ? (
          <div className="grid gap-4">
            <button
              onClick={install}
              className="flex items-center gap-4 p-4 rounded-btn bg-warm-olive text-on-primary text-left hover:opacity-90 transition-all"
            >
              <div className="p-2 bg-white/20 rounded-xl">
                <Download size={24} />
              </div>
              <div>
                <p className="font-bold font-sans">Add to Home Screen</p>
                <p className="text-[11px] opacity-80 font-sans">Opens like an app, the best experience</p>
              </div>
            </button>

            <button
              onClick={onDone}
              className="flex items-center gap-4 p-4 rounded-btn bg-warm-cream text-warm-ink text-left hover:bg-warm-olive/10 transition-all"
            >
              <div className="p-2 bg-warm-olive/10 rounded-xl text-warm-olive">
                <Monitor size={24} />
              </div>
              <div>
                <p className="font-bold font-sans">Use in Browser</p>
                <p className="text-[11px] opacity-80 font-sans">Continue without installing</p>
              </div>
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="space-y-4 text-left">
              {steps.map((s, i) => (
                <div key={i} className="flex gap-4 items-start">
                  <div className="w-6 h-6 rounded-full bg-warm-olive text-on-primary flex items-center justify-center text-xs flex-shrink-0 mt-0.5 font-sans">
                    {i + 1}
                  </div>
                  <p className="text-sm">{s}</p>
                </div>
              ))}
            </div>
            <button
              onClick={onDone}
              className="w-full bg-warm-olive text-on-primary p-4 rounded-btn font-sans font-bold uppercase tracking-widest"
            >
              Got it!
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
