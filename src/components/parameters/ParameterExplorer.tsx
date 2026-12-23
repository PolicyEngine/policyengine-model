import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { IconSearch, IconFolder } from '@tabler/icons-react';
import type { Parameter, ParameterLeaf, ParameterNode } from '../../types/Variable';
import { colors, typography, spacing } from '../../designTokens';
import { useDebounce } from '../../hooks/useDebounce';
import { ROOT_FOLDER, useParameterFolder, useShownFolders } from '../../data/useParameterFolder';
import { useParameterSearch } from '../../data/useParameterSearch';
import { useParameterValues } from '../../data/useParameterValues';
import { countContents, countLogicalParameters, type ContentsCount } from '../../data/logicalParameters';
import {
  getLevel, getSubGroup, getSubGroupLabel, getSubGroupDescription, getFolderLabel,
  levelConfig, levelsFor, formatCount, levelSummary, SCOTTISH_INCOME_TAX,
  type Level,
} from '../shared/categoryUtils';
import ParameterCard from './ParameterCard';
import ParameterDetail from './ParameterDetail';
import Pagination from '../shared/Pagination';
import BreadcrumbNav from '../shared/BreadcrumbNav';

const PAGE_SIZE = 50;

// Folders of `gov` that hold a whole level. The level shows what is inside them.
const LEVEL_FOLDERS = new Set([
  'gov.states', 'gov.local', 'gov.territories', 'gov.contrib', 'gov.local_authorities',
]);

// The UK folder that holds Scotland's income tax rates, which the Devolved level shows.
const UK_INCOME_TAX_RATES = SCOTTISH_INCOME_TAX.slice(0, SCOTTISH_INCOME_TAX.lastIndexOf('.'));

/** One card of a level, such as "HM Revenue and Customs (HMRC)", and the items it stands for. */
interface Group {
  key: string;
  label: string;
  items: Parameter[];
}

function isFolder(item: Parameter): item is ParameterNode {
  return item.type === 'parameterNode';
}

function isParameter(item: Parameter): item is ParameterLeaf {
  return item.type === 'parameter';
}

function isLevelFolder(item: Parameter): item is ParameterNode {
  return isFolder(item) && LEVEL_FOLDERS.has(item.parameter);
}

function folderLabel(folder: ParameterNode, country: string): string {
  // API v2 names a folder that has no stored label by the last part of its path, with
  // its first letter upper-cased. The UK explorer names such a folder in title case.
  const words = folder.parameter.split('.').at(-1)!.replace(/_/g, ' ');
  const unlabelled = country === 'uk' && folder.label === words.charAt(0).toUpperCase() + words.slice(1);
  return getFolderLabel(folder.parameter, country, unlabelled ? undefined : folder.label);
}

/** The folder that a group opens, unless the group lists several items or a parameter. */
function groupFolder(items: Parameter[]): ParameterNode | null {
  return items.length === 1 && isFolder(items[0]) ? items[0] : null;
}

/** Put a level's items into its groups, in the order of the groups' keys. */
function groupItems(items: Parameter[], level: Level, country: string): Group[] {
  const itemsByGroup = new Map<string, Parameter[]>();
  for (const item of items) {
    const key = getSubGroup(item.parameter, country);
    itemsByGroup.set(key, [...(itemsByGroup.get(key) ?? []), item]);
  }
  return [...itemsByGroup.entries()]
    .sort(([firstKey], [secondKey]) => firstKey.localeCompare(secondKey))
    .map(([key, grouped]) => {
      const label = getSubGroupLabel(key, level, country, 'parameters');
      const folder = groupFolder(grouped);
      // A key without a name of its own takes its folder's.
      return { key, items: grouped, label: label === key && folder ? folderLabel(folder, country) : label };
    });
}

/** How many logical parameters a folder holds: the count below a folder. */
type CountBelow = (folder: ParameterNode) => number | null;

/** A heading's count, as the explorer before API v2 wrote it, such as "140 parameters across 14 programs". */
function contentsSummary({ total, folders, singles }: ContentsCount, country: string): string | null {
  if (total === null) return null;
  const parameters = formatCount(total, 'parameter');
  if (country === 'uk') {
    if (!folders) return parameters;
    const groups = formatCount(folders, 'group');
    return singles ? `${parameters}: ${groups} and ${formatCount(singles, 'single parameter')}` : `${parameters} in ${groups}`;
  }
  const shown = folders + singles;
  return shown > 1 ? `${parameters} across ${shown} ${folders ? 'programs' : 'groups'}` : parameters;
}

/** The number on a level's or a group's card: its logical parameters. */
function cardNumber(items: Parameter[], countBelow: CountBelow): string {
  return countContents(items, countBelow).total?.toLocaleString() ?? '';
}

// ─── Loading and failed states ──────────────────────────────────────────────

function ReadStatus({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  if (error !== null) {
    return (
      <p role="alert" style={{ color: colors.error, fontSize: typography.fontSize.sm }}>
        Failed to load parameters: {error}{' '}
        <button
          onClick={onRetry}
          className="tw:cursor-pointer"
          style={{
            border: 'none',
            backgroundColor: 'transparent',
            padding: 0,
            fontFamily: typography.fontFamily.primary,
            fontSize: typography.fontSize.sm,
            fontWeight: typography.fontWeight.medium,
            color: colors.primary[600],
            textDecoration: 'underline',
          }}
        >
          Try again
        </button>
      </p>
    );
  }
  return (
    <div style={{ padding: spacing['4xl'], textAlign: 'center' }}>
      <p role="status" style={{ color: colors.text.tertiary, fontSize: typography.fontSize.sm }}>
        Loading parameters...
      </p>
    </div>
  );
}

// ─── Parameter rows ─────────────────────────────────────────────────────────

/** Parameters with their values, each opening its details below it. */
function ParameterRows({
  parameters,
  country,
  selectedParam,
  onSelect,
}: {
  parameters: ParameterLeaf[];
  country: string;
  selectedParam: string | null;
  onSelect: (name: string) => void;
}) {
  const withValues = useParameterValues(country, parameters);

  return (
    <div className="tw:flex tw:flex-col" style={{ gap: spacing.sm }}>
      {withValues.map((parameter) => (
        <div key={parameter.parameter}>
          <ParameterCard
            parameter={parameter}
            country={country}
            isSelected={selectedParam === parameter.parameter}
            onClick={() => onSelect(parameter.parameter)}
          />
          <AnimatePresence>
            {selectedParam === parameter.parameter && (
              <ParameterDetail parameter={parameter} country={country} />
            )}
          </AnimatePresence>
        </div>
      ))}
    </div>
  );
}

/** Search results, showing more as the visitor scrolls. */
function SearchResults({
  parameters,
  country,
  selectedParam,
  onSelect,
}: {
  parameters: ParameterLeaf[];
  country: string;
  selectedParam: string | null;
  onSelect: (name: string) => void;
}) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const hasMore = visibleCount < parameters.length;

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!hasMore || !sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) setVisibleCount((previous) => previous + PAGE_SIZE);
      },
      { rootMargin: '200px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore]);

  if (parameters.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: spacing['4xl'], color: colors.text.tertiary, fontSize: typography.fontSize.sm }}>
        No parameters match your search.
      </div>
    );
  }
  return (
    <>
      <ParameterRows
        parameters={parameters.slice(0, visibleCount)}
        country={country}
        selectedParam={selectedParam}
        onSelect={onSelect}
      />
      {hasMore && <div ref={sentinelRef} style={{ height: '1px' }} />}
    </>
  );
}

// ─── State tile grid ─────────────────────────────────────────────────────────

function StateTileGrid({
  groups,
  levelColor,
  countBelow,
  onSelect,
}: {
  groups: Group[];
  levelColor: string;
  countBelow: CountBelow;
  onSelect: (key: string) => void;
}) {
  const states = groups.filter(({ key }) => key.length === 2);
  const other = groups.filter(({ key }) => key.length !== 2);
  return (
    <div>
      <div
        className="tw:grid tw:grid-cols-[repeat(auto-fill,minmax(64px,1fr))]"
        style={{ gap: spacing.sm }}
      >
        {states.map(({ key, items }) => {
          return (
            <motion.button
              key={key}
              onClick={() => onSelect(key)}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2 }}
              className="tw:cursor-pointer tw:text-center"
              style={{
                padding: spacing.md,
                borderRadius: spacing.radius.lg,
                border: `1px solid ${colors.border.light}`,
                backgroundColor: colors.white,
                fontFamily: typography.fontFamily.primary,
                transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
              }}
              whileHover={{
                borderColor: levelColor,
                boxShadow: `0 0 0 1px ${levelColor}25`,
              }}
            >
              <div style={{
                fontSize: typography.fontSize.lg,
                fontWeight: typography.fontWeight.bold,
                color: levelColor,
              }}>
                {key}
              </div>
              <div style={{
                fontSize: '10px',
                color: colors.text.tertiary,
                marginTop: '2px',
              }}>
                {cardNumber(items, countBelow)}
              </div>
            </motion.button>
          );
        })}
      </div>
      {other.length > 0 && (
        <div className="tw:flex tw:flex-wrap" style={{ gap: spacing.sm, marginTop: spacing.lg }}>
          {other.map(({ key, label, items }) => (
            <button
              key={key}
              onClick={() => onSelect(key)}
              className="tw:cursor-pointer"
              style={{
                padding: `${spacing.sm} ${spacing.lg}`,
                borderRadius: spacing.radius.lg,
                border: `1px solid ${colors.border.light}`,
                backgroundColor: colors.white,
                fontFamily: typography.fontFamily.primary,
                fontSize: typography.fontSize.sm,
                color: colors.text.secondary,
              }}
            >
              {label}{cardNumber(items, countBelow) && ` (${cardNumber(items, countBelow)})`}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Group card grid ────────────────────────────────────────────────────────

function GroupCardGrid({
  groups,
  level,
  country,
  levelColor,
  countBelow,
  onSelect,
}: {
  groups: Group[];
  level: Level;
  country: string;
  levelColor: string;
  countBelow: CountBelow;
  onSelect: (key: string) => void;
}) {
  return (
    <div
      className="tw:grid tw:grid-cols-[repeat(auto-fill,minmax(250px,1fr))]"
      style={{ gap: spacing.md }}
    >
      {groups.map(({ key, label, items }, i) => {
        const desc = getSubGroupDescription(key, level, country, 'parameters');
        return (
          <motion.button
            key={key}
            onClick={() => onSelect(key)}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: i * 0.03 }}
            className="tw:text-left tw:cursor-pointer"
            style={{
              padding: spacing.lg,
              borderRadius: spacing.radius.xl,
              border: `1px solid ${colors.border.light}`,
              backgroundColor: colors.white,
              fontFamily: typography.fontFamily.primary,
              transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
            }}
            whileHover={{
              borderColor: levelColor,
              boxShadow: `0 0 0 1px ${levelColor}25`,
            }}
          >
            <div style={{
              fontSize: typography.fontSize.sm,
              fontWeight: typography.fontWeight.bold,
              color: levelColor,
              marginBottom: spacing.xs,
            }}>
              {label}
            </div>
            <div style={{
              fontSize: typography.fontSize.xl,
              fontWeight: typography.fontWeight.bold,
              color: colors.text.primary,
              marginBottom: desc ? spacing.xs : 0,
            }}>
              {cardNumber(items, countBelow)}
            </div>
            {desc && (
              <div style={{
                fontSize: typography.fontSize.xs,
                color: colors.text.secondary,
                lineHeight: 1.4,
              }}>
                {desc}
              </div>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}

// ─── Folder contents (sub-folders + parameters) ────────────────────────────

function FolderContents({
  country,
  items,
  levelColor,
  countBelow,
  selectedParam,
  onFolderSelect,
  onParamSelect,
}: {
  country: string;
  items: Parameter[];
  levelColor: string;
  countBelow: CountBelow;
  selectedParam: string | null;
  onFolderSelect: (folder: ParameterNode) => void;
  onParamSelect: (name: string) => void;
}) {
  const [folderPage, setFolderPage] = useState(1);
  const [parameterPage, setParameterPage] = useState(1);
  const folders = items.filter(isFolder);
  const parameters = items.filter(isParameter);
  const pageOf = <Item,>(all: Item[], page: number) => all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div>
      {folders.length > 0 && (
        <div style={{ marginBottom: parameters.length > 0 ? spacing.xl : 0 }}>
          <div
            className="tw:grid tw:grid-cols-[repeat(auto-fill,minmax(280px,1fr))]"
            style={{ gap: spacing.sm }}
          >
            {pageOf(folders, folderPage).map((folder, i) => {
              const count = countBelow(folder);
              return (
                <motion.button
                  key={folder.parameter}
                  onClick={() => onFolderSelect(folder)}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.15, delay: i * 0.01 }}
                  className="tw:text-left tw:cursor-pointer"
                  style={{
                    padding: `${spacing.md} ${spacing.lg}`,
                    borderRadius: spacing.radius.lg,
                    border: `1px solid ${colors.border.light}`,
                    backgroundColor: colors.white,
                    fontFamily: typography.fontFamily.primary,
                    transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                  }}
                  whileHover={{
                    borderColor: levelColor,
                    boxShadow: `0 0 0 1px ${levelColor}25`,
                  }}
                >
                  <div className="tw:flex tw:items-start tw:justify-between" style={{ gap: spacing.md }}>
                    <div className="tw:flex-1 tw:min-w-0">
                      <div className="tw:flex tw:items-center" style={{ gap: spacing.xs }}>
                        <IconFolder size={14} stroke={1.5} style={{ color: levelColor, flexShrink: 0 }} />
                        <div style={{
                          fontSize: typography.fontSize.sm,
                          fontWeight: typography.fontWeight.semibold,
                          color: colors.text.primary,
                          overflowWrap: 'break-word',
                          wordBreak: 'break-word',
                          minWidth: 0,
                        }}>
                          {folderLabel(folder, country)}
                        </div>
                      </div>
                      {folder.description && (
                        <div className="tw:truncate" style={{
                          fontSize: typography.fontSize.xs,
                          color: colors.text.secondary,
                          marginTop: spacing.xs,
                          paddingLeft: '18px',
                          maxWidth: '400px',
                        }}>
                          {folder.description}
                        </div>
                      )}
                    </div>
                    {count !== null && (
                      <span style={{
                        fontSize: '10px',
                        fontWeight: typography.fontWeight.semibold,
                        padding: `1px ${spacing.xs}`,
                        borderRadius: spacing.radius.sm,
                        backgroundColor: `${levelColor}15`,
                        color: levelColor,
                        flexShrink: 0,
                      }}>
                        {formatCount(count, country === 'uk' ? 'parameter' : 'param')}
                      </span>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
          <Pagination page={folderPage} totalPages={Math.ceil(folders.length / PAGE_SIZE)} onPageChange={setFolderPage} />
        </div>
      )}
      {parameters.length > 0 && (
        <div>
          <ParameterRows
            parameters={pageOf(parameters, parameterPage)}
            country={country}
            selectedParam={selectedParam}
            onSelect={onParamSelect}
          />
          <Pagination page={parameterPage} totalPages={Math.ceil(parameters.length / PAGE_SIZE)} onPageChange={setParameterPage} />
        </div>
      )}
    </div>
  );
}

// ─── Main explorer ───────────────────────────────────────────────────────────

export default function ParameterExplorer({ country }: { country: string }) {
  const [search, setSearch] = useState('');
  const [activeLevel, setActiveLevel] = useState<Level | null>(null);
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  // The folders opened below the active group, outermost first.
  const [openedFolders, setOpenedFolders] = useState<ParameterNode[]>([]);
  // The folders that the visitor saw as a page and opened a card from, which are never skipped.
  const [keptFolders, setKeptFolders] = useState<string[]>([]);
  const [selectedParam, setSelectedParam] = useState<string | null>(null);

  const debouncedSearch = useDebounce(search, 200);
  const isSearching = !!debouncedSearch;

  // Search results
  const found = useParameterSearch(country, debouncedSearch);
  const results = useMemo(
    () => activeLevel && found.results
      ? found.results.filter(({ parameter }) => getLevel(parameter, country) === activeLevel)
      : found.results,
    [found.results, activeLevel, country],
  );

  // First view: the levels that the items of `gov` belong to
  const root = useParameterFolder(country, ROOT_FOLDER);
  const incomeTaxRates = useParameterFolder(country, country === 'uk' ? UK_INCOME_TAX_RATES : null);
  const firstItems = useMemo(() => {
    if (country !== 'uk') return root.items;
    if (!root.items || !incomeTaxRates.items) return null;
    return [...root.items, ...incomeTaxRates.items.filter(({ parameter }) => parameter === SCOTTISH_INCOME_TAX)];
  }, [country, root.items, incomeTaxRates.items]);
  const retryFirstView = () => {
    if (root.error !== null) root.retry();
    if (incomeTaxRates.error !== null) incomeTaxRates.retry();
  };
  const levelItems = (level: Level) =>
    (firstItems ?? []).filter(({ parameter }) => getLevel(parameter, country) === level);

  // The UK's Scottish income tax rates, in HMRC's income tax rates folder, belong to Devolved,
  // so HMRC's folders around them leave their logical parameters out, as before.
  const scottishIncomeTax = country === 'uk'
    ? firstItems?.find((item): item is ParameterNode => isFolder(item) && item.parameter === SCOTTISH_INCOME_TAX)
    : undefined;
  const countBelow: CountBelow = (counted) => {
    if (!scottishIncomeTax || !SCOTTISH_INCOME_TAX.startsWith(`${counted.parameter}.`)) return counted.logicalParameterCount;
    if (counted.logicalParameterCount === null || scottishIncomeTax.logicalParameterCount === null) return null;
    return counted.logicalParameterCount - scottishIncomeTax.logicalParameterCount;
  };

  // Active level: its groups, from the folder that holds the level where there is one
  const activeLevelItems = activeLevel && !isSearching ? levelItems(activeLevel) : [];
  const levelFolder = useParameterFolder(country, activeLevelItems.find(isLevelFolder)?.parameter ?? null);
  const groups = activeLevel
    ? groupItems(
      activeLevelItems.flatMap((item) => isLevelFolder(item) ? levelFolder.items ?? [] : [item]),
      activeLevel, country,
    )
    : [];

  // Active group: its folder, or the items it lists
  const group = groups.find(({ key }) => key === activeGroup);
  const rootFolder = group ? groupFolder(group.items) : null;
  // A state with one locality still names it, so a state's folder is never skipped.
  const skippable = rootFolder && activeLevel !== 'local' ? [rootFolder, ...openedFolders] : openedFolders;
  const shown = useShownFolders(country, skippable, keptFolders);
  const shownFolders = shown.folders;
  const currentFolder = activeLevel === 'local' && openedFolders.length === 0 ? rootFolder : shownFolders.at(-1);
  const folder = useParameterFolder(country, currentFolder?.parameter ?? null);
  // A folder lists only the items of the level it was opened under, as search does: the UK
  // Scottish income tax rates sit in HMRC's income tax rates folder but belong to Devolved.
  const items = !shown.settled ? null : currentFolder
    ? folder.items?.filter(({ parameter }) => getLevel(parameter, country) === activeLevel) ?? null
    : group?.items ?? null;
  // An opened folder's own count is exact; a group without a folder adds up its items.
  const itemsSummary = items && contentsSummary({
    ...countContents(items, countBelow),
    ...(currentFolder ? { total: countBelow(currentFolder) } : {}),
  }, country);
  const levelTotal = countContents(groups.flatMap(({ items: grouped }) => grouped), countBelow).total;

  const handleSelect = (name: string) => {
    setSelectedParam((previous) => (previous === name ? null : name));
  };

  // Navigation helpers
  const openLevel = (level: Level | null) => {
    setActiveLevel(level);
    setActiveGroup(null);
    setOpenedFolders([]);
    setKeptFolders([]);
    setSelectedParam(null);
  };

  const openGroup = (key: string) => {
    const opened = groups.find((candidate) => candidate.key === key);
    const onlyItem = opened?.items.length === 1 ? opened.items[0] : null;
    setActiveGroup(key);
    setOpenedFolders([]);
    setKeptFolders([]);
    setSelectedParam(onlyItem && isParameter(onlyItem) ? onlyItem.parameter : null);
  };

  const showFolders = (folders: ParameterNode[]) => {
    setOpenedFolders(folders);
    setSelectedParam(null);
  };

  const goBack = () => {
    if (openedFolders.length > 0) showFolders(openedFolders.slice(0, -1));
    else openLevel(activeGroup ? activeLevel : null);
  };

  const activeConfig = activeLevel && levelConfig(activeLevel, country, 'parameters');
  // A locality keeps its own name, as when each locality was its own group, though its only
  // folder is skipped; any other opened folder is named after the folder shown for it.
  const openedLabels = shownFolders.slice(shownFolders.length - openedFolders.length)
    .map((shownFolder, index) =>
      folderLabel(activeLevel === 'local' && index === 0 ? openedFolders[0] : shownFolder, country));

  // Breadcrumb: each entry has a label and navigation action
  const breadcrumbItems = [
    ...(activeConfig ? [{ label: activeConfig.label, onClick: () => openLevel(activeLevel) }] : []),
    ...(group ? [{ label: group.label, onClick: () => showFolders([]) }] : []),
    ...openedLabels.map((label, index) => ({
      label, onClick: () => showFolders(openedFolders.slice(0, index + 1)),
    })),
  ];

  return (
    <div>
      {/* Search */}
      <div style={{ position: 'relative', marginBottom: spacing.lg }}>
        <IconSearch
          size={18}
          stroke={1.5}
          style={{ position: 'absolute', left: spacing.md, top: '50%', transform: 'translateY(-50%)', color: colors.text.tertiary }}
        />
        <input
          type="text"
          placeholder="Search parameters by name, label, or description..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{
            width: '100%',
            padding: `${spacing.md} ${spacing.lg} ${spacing.md} ${spacing['3xl']}`,
            borderRadius: spacing.radius.lg,
            border: `1px solid ${colors.border.light}`,
            fontSize: typography.fontSize.sm,
            fontFamily: typography.fontFamily.primary,
            outline: 'none',
            boxSizing: 'border-box',
          }}
        />
      </div>

      {/* Search filter pills */}
      {isSearching && (
        <div className="tw:flex tw:flex-wrap tw:items-center" style={{ gap: spacing.lg, marginBottom: spacing.xl }}>
          <div className="tw:flex tw:flex-wrap" style={{ gap: spacing.xs }}>
            {([null, ...levelsFor(country)] as (Level | null)[]).map((level) => {
              const config = level && levelConfig(level, country, 'parameters');
              const label = config?.label ?? 'All';
              const clr = config?.color ?? colors.text.secondary;
              const isActive = activeLevel === level;
              return (
                <button
                  key={level ?? 'all'}
                  onClick={() => { if (level !== activeLevel) openLevel(level); }}
                  className="tw:cursor-pointer"
                  style={{
                    padding: `${spacing.xs} ${spacing.md}`,
                    borderRadius: spacing.radius.lg,
                    border: `1px solid ${isActive ? clr : colors.border.light}`,
                    backgroundColor: isActive ? `${clr}12` : colors.white,
                    color: isActive ? clr : colors.text.tertiary,
                    fontSize: typography.fontSize.xs,
                    fontWeight: typography.fontWeight.semibold,
                    fontFamily: typography.fontFamily.primary,
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {results && (
            <span style={{ fontSize: typography.fontSize.xs, color: colors.text.tertiary }}>
              {formatCount(countLogicalParameters(results.map(({ parameter }) => parameter)), 'parameter')}
            </span>
          )}
        </div>
      )}

      {/* ─── View: Search results (flat) ─── */}
      {isSearching && (results ? (
        <SearchResults
          key={`${activeLevel ?? 'all'}:${debouncedSearch}`}
          parameters={results}
          country={country}
          selectedParam={selectedParam}
          onSelect={handleSelect}
        />
      ) : (
        <ReadStatus error={found.error} onRetry={found.retry} />
      ))}

      {/* ─── View: Level overview cards (default) ─── */}
      {!isSearching && !firstItems && (
        <ReadStatus error={root.error ?? incomeTaxRates.error} onRetry={retryFirstView} />
      )}
      {!isSearching && firstItems && !activeLevel && (
        <div
          className="tw:grid tw:grid-cols-[repeat(auto-fill,minmax(280px,1fr))]"
          style={{ gap: spacing.lg }}
        >
          {levelsFor(country).map((level) => {
            const config = levelConfig(level, country, 'parameters');
            const count = countContents(levelItems(level), countBelow).total;
            if (count === 0) return null;
            return (
              <motion.button
                key={level}
                onClick={() => openLevel(level)}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: config.order * 0.05 }}
                className="tw:text-left tw:cursor-pointer"
                style={{
                  padding: spacing.xl,
                  borderRadius: spacing.radius.xl,
                  border: `1px solid ${colors.border.light}`,
                  backgroundColor: colors.white,
                  fontFamily: typography.fontFamily.primary,
                  transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                }}
                whileHover={{
                  borderColor: config.color,
                  boxShadow: `0 0 0 1px ${config.color}25`,
                }}
              >
                <div style={{ marginBottom: spacing.md }}>
                  <span style={{
                    fontSize: typography.fontSize.lg,
                    fontWeight: typography.fontWeight.bold,
                    color: config.color,
                  }}>
                    {config.label}
                  </span>
                </div>
                <div style={{
                  fontSize: typography.fontSize['2xl'],
                  fontWeight: typography.fontWeight.bold,
                  color: colors.text.primary,
                  marginBottom: spacing.xs,
                }}>
                  {count?.toLocaleString()}
                </div>
                <div style={{
                  fontSize: typography.fontSize.xs,
                  color: colors.text.secondary,
                  lineHeight: 1.5,
                }}>
                  {config.description}
                </div>
              </motion.button>
            );
          })}
        </div>
      )}

      {/* ─── View: Drilled into a level ─── */}
      {!isSearching && firstItems && activeLevel && activeConfig && !group && (
        <div>
          <BreadcrumbNav items={breadcrumbItems} onBack={goBack} />

          <div style={{ marginBottom: spacing.xl }}>
            <h2 style={{
              fontSize: typography.fontSize['2xl'],
              fontWeight: typography.fontWeight.bold,
              color: activeConfig.color,
              margin: 0,
            }}>
              {activeConfig.label}
            </h2>
            {groups.length > 0 && levelTotal !== null && (
              <span style={{ fontSize: typography.fontSize.xs, color: colors.text.tertiary }}>
                {levelSummary(levelTotal, 'parameter', groups.length, country)}
              </span>
            )}
          </div>

          {activeLevelItems.some(isLevelFolder) && !levelFolder.items ? (
            <ReadStatus error={levelFolder.error} onRetry={levelFolder.retry} />
          ) : activeLevel === 'state' ? (
            <StateTileGrid
              groups={groups}
              levelColor={activeConfig.color}
              countBelow={countBelow}
              onSelect={openGroup}
            />
          ) : (
            <GroupCardGrid
              groups={groups}
              level={activeLevel}
              country={country}
              levelColor={activeConfig.color}
              countBelow={countBelow}
              onSelect={openGroup}
            />
          )}
        </div>
      )}

      {/* ─── View: Folder navigation (group drill-in) ─── */}
      {!isSearching && activeConfig && group && (
        <div>
          <BreadcrumbNav items={breadcrumbItems} onBack={goBack} />

          <div style={{ marginBottom: spacing.xl }}>
            <h2 style={{
              fontSize: typography.fontSize['2xl'],
              fontWeight: typography.fontWeight.bold,
              color: activeConfig.color,
              margin: 0,
            }}>
              {openedLabels.at(-1) ?? group.label}
            </h2>
            {openedFolders.length > 0 && currentFolder?.description && (
              <p style={{
                fontSize: typography.fontSize.sm,
                color: colors.text.secondary,
                margin: `${spacing.xs} 0 0`,
                lineHeight: 1.5,
              }}>
                {currentFolder.description}
              </p>
            )}
            {itemsSummary && (
              <span style={{ fontSize: typography.fontSize.xs, color: colors.text.tertiary }}>
                {itemsSummary}
              </span>
            )}
          </div>

          {items ? (
            <FolderContents
              key={currentFolder?.parameter ?? group.key}
              country={country}
              items={items}
              levelColor={activeConfig.color}
              countBelow={countBelow}
              selectedParam={selectedParam}
              onFolderSelect={(opened) => {
                if (currentFolder) setKeptFolders((kept) => [...kept, currentFolder.parameter]);
                showFolders([...openedFolders, opened]);
              }}
              onParamSelect={handleSelect}
            />
          ) : (
            <ReadStatus error={folder.error} onRetry={folder.retry} />
          )}
        </div>
      )}
    </div>
  );
}
