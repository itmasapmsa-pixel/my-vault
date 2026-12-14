import { useState } from 'react';
import { VaultAuthModal } from './components/VaultAuthModal';
import { VaultDashboard } from './components/VaultDashboard';
import { WelcomeScreen } from './components/WelcomeScreen';
import type { VaultSession } from './types/vault';

export default function App() {
  const [session, setSession] = useState<VaultSession | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  if (session) {
    return (
      <VaultDashboard
        key={session.userId}
        session={session}
        onSwitchVault={(nextSession) => setSession(nextSession)}
        onLockVault={() => {
          setSession(null);
          setAuthModalOpen(false);
        }}
      />
    );
  }

  return (
    <>
      <WelcomeScreen onOpenAuth={() => setAuthModalOpen(true)} />
      <VaultAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(newSession) => {
          setSession(newSession);
          setAuthModalOpen(false);
        }}
      />
    </>
  );
}
