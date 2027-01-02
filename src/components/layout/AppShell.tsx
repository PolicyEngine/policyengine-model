import { useState, type ReactNode } from 'react';
import Sidebar from './Sidebar';
import MobileHeader from './MobileHeader';
import Footer from './Footer';
import PEHeader from './PEHeader';
import type { Country } from '../../hooks/useCountry';

interface AppShellProps {
  children: ReactNode;
  country: Country;
}

export default function AppShell({ children, country }: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const closeMenu = () => setMobileMenuOpen(false);

  // CSS picks the phone or the desktop layout, so the server's first paint
  // already fits the screen, before any script runs.
  return (
    <div className="tw:min-h-screen tw:flex tw:flex-col">
      <PEHeader country={country} />
      <div className="tw:min-[769px]:hidden">
        <MobileHeader isOpen={mobileMenuOpen} onToggle={() => setMobileMenuOpen(!mobileMenuOpen)} />
        {mobileMenuOpen && (
          <>
            <div onClick={closeMenu} className="tw:fixed tw:inset-0 tw:bg-black/30 tw:z-40" />
            <div className="tw:fixed tw:top-0 tw:left-0 tw:z-50">
              <Sidebar onClose={closeMenu} />
            </div>
          </>
        )}
      </div>
      <div className="tw:flex tw:flex-1">
        <div className="tw:hidden tw:min-[769px]:block">
          <Sidebar />
        </div>
        <div className="tw:flex-1 tw:min-w-0 tw:flex tw:flex-col">
          <main className="tw:flex-1 tw:max-w-[1200px] tw:w-full tw:mx-auto tw:p-6 tw:min-[769px]:py-12">
            {children}
          </main>
          <Footer />
        </div>
      </div>
    </div>
  );
}
