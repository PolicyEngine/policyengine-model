import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { colors, typography, spacing } from '../../designTokens';
import { logos } from '@policyengine/ui-kit/assets';
import {
  appPathFromPublicPath,
  usePublicBasePrefix,
} from '../../hooks/usePublicBasePrefix';

/** The five pages that answer a question, then the places to look things up. */
const pages = [
  { path: '/', label: 'How it works' },
  { path: '/rules/coverage', label: 'What we cover' },
  { path: '/data/pipeline', label: 'Data' },
  { path: '/behavioral', label: 'Assumptions' },
  { path: '/data/validation', label: 'Checks and limits' },
];
const lookUps = [
  { path: '/rules/parameters', label: 'Parameters' },
  { path: '/rules/variables', label: 'Variables' },
  { path: '/data/calibration', label: 'Calibration targets' },
  { path: '/data/build', label: 'How we build the data' },
];

interface SidebarProps {
  onClose?: () => void;
}

export default function Sidebar({ onClose }: SidebarProps) {
  const fullPath = usePathname();
  const basePrefix = usePublicBasePrefix();
  const currentPath = appPathFromPublicPath(fullPath);
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const href = (path: string) => {
    const full = `${basePrefix}${path === '/' && basePrefix ? '' : path}`;
    return search ? `${full}?${search}` : full;
  };

  const navLinkStyle = (active: boolean) => ({
    padding: `${spacing.sm} ${spacing['2xl']}`,
    backgroundColor: active ? colors.primary[50] : 'transparent',
    color: active ? colors.primary[700] : colors.text.secondary,
    fontWeight: active ? 600 : 500,
    fontFamily: typography.fontFamily.primary,
    borderLeft: active
      ? `3px solid ${colors.primary[500]}`
      : '3px solid transparent',
  });

  return (
    <nav
      className="tw:w-64 tw:min-w-64 tw:sticky tw:top-[58px] tw:h-[calc(100vh-58px)] tw:bg-white tw:flex tw:flex-col tw:z-50 tw:overflow-y-auto tw:shrink-0"
      style={{ borderRight: `1px solid ${colors.border.light}` }}
    >
      {/* Logo */}
      <a
        href="https://policyengine.org"
        className="tw:flex tw:items-center tw:gap-3 tw:px-6 tw:py-5 tw:no-underline"
        style={{ borderBottom: `1px solid ${colors.border.light}` }}
      >
        <img
          src={logos.tealSquare}
          alt="PolicyEngine"
          className="tw:h-7 tw:w-7"
        />
        <span className="tw:text-lg tw:font-bold" style={{ color: colors.primary[900] }}>
          Model
        </span>
      </a>

      <div className="tw:py-4 tw:flex-1">
        {[{ title: null, items: pages }, { title: 'Look it up', items: lookUps }].map(({ title, items }) => (
          <div key={title ?? 'pages'}>
            {title && (
              <p className="tw:text-sm tw:m-0" style={{ padding: `${spacing['2xl']} ${spacing['2xl']} ${spacing.sm} 27px`, color: colors.gray[500] }}>
                {title}
              </p>
            )}
            {items.map(item => {
              const active = item.path === currentPath;
              return (
                <Link
                  key={item.path}
                  href={href(item.path)}
                  onClick={onClose}
                  aria-current={active ? 'page' : undefined}
                  className="tw:flex tw:items-center tw:no-underline tw:text-sm tw:transition-colors tw:duration-150"
                  style={navLinkStyle(active)}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}
