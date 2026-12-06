import React, { useState } from 'react';
import { Shield, FileText, X, ExternalLink } from 'lucide-react';

interface LegalModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<'privacy' | 'terms'>('privacy');

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[140] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Privacy Policy & Terms of Service"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base leading-tight">Legal & Privacy</h3>
              <p className="text-xs text-slate-500">LeafFuse PDF Pro • 100% Offline Privacy Guarantee</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-colors cursor-pointer"
            aria-label="Close Legal Modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 bg-slate-100/70 px-4 pt-2 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('privacy')}
            className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'privacy'
                ? 'border-blue-600 text-blue-700 bg-white rounded-t-lg shadow-2xs'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('terms')}
            className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'terms'
                ? 'border-blue-600 text-blue-700 bg-white rounded-t-lg shadow-2xs'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Terms of Service
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs text-slate-700 leading-relaxed">
          {activeTab === 'privacy' ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 font-semibold">
                LeafFuse PDF Pro operates 100% locally on your device. We do not collect, transmit, store, or analyze your personal documents on any external cloud server.
              </div>

              <div>
                <h4 className="font-bold text-slate-900 text-sm mb-1">1. Information Collection & Storage</h4>
                <p>
                  All documents, PDFs, e-books, images, spreadsheets, and notes you open, edit, merge, watermark, or scan remain strictly on your device using local browser storage (IndexedDB) and native mobile file storage (Capacitor FileSystem). No document content or metadata is ever sent to third-party servers.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 text-sm mb-1">2. Camera & Microphone Permissions</h4>
                <p>
                  The app requests camera access exclusively for the local Camera Scanner tool to capture and perspective-flatten physical document pages. Camera frames are processed entirely on your device in real time and are never recorded or uploaded.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 text-sm mb-1">3. Encrypted Vault Security</h4>
                <p>
                  Documents placed in the Vault are encrypted locally using AES-256-GCM encryption with PBKDF2 key derivation. Passkeys and keys never leave your device memory during your active session.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 text-sm mb-1">4. Third-Party Services</h4>
                <p>
                  LeafFuse PDF Pro does not include advertising networks, user analytics, telemetry trackers, or external social SDKs.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 font-semibold">
                By downloading and using LeafFuse PDF Pro, you agree to these offline-first end-user terms.
              </div>

              <div>
                <h4 className="font-bold text-slate-900 text-sm mb-1">1. License & Usage</h4>
                <p>
                  LeafFuse PDF Pro grants you a personal, non-exclusive, non-transferable license to use this software for offline document viewing, editing, conversion, e-reading, and management.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 text-sm mb-1">2. No Warranties</h4>
                <p>
                  The application is provided "as is" without warranty of any kind, express or implied. Because documents are processed and stored locally on your device, you are solely responsible for maintaining local backups of your important files.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 text-sm mb-1">3. Intellectual Property</h4>
                <p>
                  You retain 100% ownership and copyright of all documents, PDFs, images, and content you create, edit, or store within LeafFuse PDF Pro.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 text-sm mb-1">4. Subscriptions, 7-Day Free Trial &amp; Lifetime License</h4>
                <p>
                  LeafFuse PDF Pro offers two Apple App Store In-App Purchase options: (a) a Monthly Auto-Renewable Subscription starting with a 7-day free trial that automatically bills at $4.99/month after the trial expires unless canceled at least 24 hours before the end of the current period; and (b) a one-time Lifetime License for $39.99 granting permanent access with no recurring charges. Payment is charged to your Apple ID account. Subscriptions can be managed or canceled anytime in iOS Settings &gt; Apple Account &gt; Subscriptions, and prior purchases can be restored at any time using Restore Purchases.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <a
            href="/privacy.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center space-x-1 text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
          >
            <span>Open Standalone Web Policy</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
