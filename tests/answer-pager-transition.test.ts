import { act, render } from '@testing-library/react-native';
import React from 'react';
import AnswerDetailScreen from '../src/app/answer/[id]';
import { PaneContext } from '../src/features/adaptive-layout/PaneContext';
import type { AnswerReadSession } from '../src/hooks/useAnswerDetailRead';
import { useAnswerHeaderState } from '../src/hooks/useAnswerHeaderState';

interface FlatListProps {
  data: string[];
  renderItem: (info: { item: string; index: number }) => React.ReactNode;
  onViewableItemsChanged?: (info: {
    viewableItems: Array<{ item: string; isViewable?: boolean }>;
  }) => void;
}

interface AnswerProps {
  id: string;
  readSession?: AnswerReadSession;
  endorsementSource?: {
    answerId: string;
    sessionVersion: number;
    endorsements: readonly unknown[];
  };
  questionId?: string;
  initialTitle?: string;
  isFocused: boolean;
  isPreloading: boolean;
  continuous?: boolean;
  showCommentPreview?: boolean;
  onHeaderScroll?: (
    id: string,
    offset: number,
    collapseOffset: number,
    maxScroll: number,
    scrolling: boolean,
  ) => void;
  scopeVersion?: number;
  activeScopeVersion?: { value: number };
}

interface HeaderProps {
  title?: string;
  onTitlePress?: () => void;
  collapsed: boolean;
  floatingActions?: boolean;
  author?: { name: string };
  progress: { value: number };
  onMore?: () => void;
}

interface HeaderMenuProps {
  visible: boolean;
  onClose: () => void;
  type: string;
  data: { id: string | number; title?: string; author?: string } | null;
}

let mockParams: {
  id: string;
  questionId?: string;
  sortBy: string;
  readingMode?: string;
  title?: string;
  answerScene?: string;
  memberId?: string;
  memberSort?: string;
};
let mockReadingMode: 'detail' | 'preview-list' = 'detail';
let mockSessionVersion = 1;
const mockPreviewProps = jest.fn();
let mockPages:
  | {
      data: {
        id: string;
        question?: { id: string };
        endorsements?: unknown[];
      }[];
    }[]
  | undefined;
const mockAnswerQuestions = new Map<string, { id: string; title: string }>();
const mockUnavailableAnswers = new Set<string>();
const mockPausedAnswers = new Set<string>();
const mockPagerSource = jest.fn();
let mockFlatListProps: FlatListProps;
let mockListMounts: number;
let mockHeaderProps: HeaderProps;
let mockHeaderMenuProps: HeaderMenuProps;
const mockAnswerProps = new Map<string, AnswerProps>();
const mockAnswerMounts = new Map<string, number>();
const mockHeaderReports: (() => void)[] = [];
let mockDeferHeaderReports = false;
const mockFetchNextPage = jest.fn();
const mockSetParams = jest.fn();
const mockNavigation = { setParams: mockSetParams };
const mockRouter = {
  push: jest.fn(),
  back: jest.fn(),
};
const mockQueryClient = { prefetchQuery: jest.fn(), getQueryData: jest.fn() };
const originalRequestIdleCallback = Object.getOwnPropertyDescriptor(
  globalThis,
  'requestIdleCallback',
);
const originalCancelIdleCallback = Object.getOwnPropertyDescriptor(
  globalThis,
  'cancelIdleCallback',
);

jest.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: { queryKey: readonly unknown[] }) => ({
    data: mockUnavailableAnswers.has(String(queryKey[1]))
      ? undefined
      : {
          id: String(queryKey[1]),
          question: mockAnswerQuestions.get(String(queryKey[1])) || {
            id: mockParams.questionId,
            title: '问题',
          },
          author: { name: `作者 ${queryKey[1]}` },
        },
    isLoading:
      mockUnavailableAnswers.has(String(queryKey[1])) &&
      !mockPausedAnswers.has(String(queryKey[1])),
    isPending: mockUnavailableAnswers.has(String(queryKey[1])),
    isPaused: mockPausedAnswers.has(String(queryKey[1])),
  }),
  useQueryClient: () => mockQueryClient,
}));
jest.mock('../src/hooks/useActiveScreen', () => ({
  useActiveScreen: () => true,
}));
jest.mock('../src/hooks/useAnswerPagerSource', () => ({
  useAnswerPagerSource: (options: {
    initialId: string;
    questionId?: string | number;
    sortBy: string;
    context: { scene: string; memberId?: string; memberSort?: string };
  }) => {
    mockPagerSource(options);
    const { questionId, sortBy, context } = options;
    return {
      data: mockPages ? { pages: mockPages } : undefined,
      fetchNextPage: mockFetchNextPage,
      hasNextPage: false,
      isFetchingNextPage: false,
      isQuestionSource: context.scene !== 'profile_answer',
      sessionVersion: mockSessionVersion,
      pagerKey: JSON.stringify([
        mockSessionVersion,
        context.scene,
        context.scene === 'profile_answer' ? context.memberId : questionId,
        context.scene === 'profile_answer' ? context.memberSort : sortBy,
      ]),
    };
  },
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockRouter,
  useNavigation: () => mockNavigation,
  Stack: { Screen: () => null },
}));
jest.mock('react-native', () => {
  const react = jest.requireActual<typeof import('react')>('react');
  const native =
    jest.requireActual<typeof import('react-native')>('react-native');
  const FlatListMock = (props: FlatListProps) => {
    mockFlatListProps = props;
    react.useEffect(() => {
      mockListMounts += 1;
    }, []);
    return react.createElement(
      native.View,
      null,
      props.data.map((item, index) => {
        const element = props.renderItem({ item, index });
        return react.isValidElement(element)
          ? react.cloneElement(element, { key: item })
          : element;
      }),
    );
  };
  return new Proxy(native, {
    get: (target, key) =>
      key === 'FlatList' ? FlatListMock : target[key as keyof typeof native],
  });
});
jest.mock('../src/components/AnswerDetailView', () => {
  const react = jest.requireActual<typeof import('react')>('react');
  const native =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    AnswerDetailView: (props: AnswerProps) => {
      mockAnswerProps.set(props.id, props);
      react.useEffect(() => {
        mockAnswerMounts.set(
          props.id,
          (mockAnswerMounts.get(props.id) ?? 0) + 1,
        );
      }, [props.id]);
      return react.createElement(native.Text, null, props.id);
    },
  };
});
jest.mock('../src/components/AnswerPreviewList', () => ({
  AnswerPreviewList: (props: {
    answerId: string;
    questionId?: string;
    title?: string;
  }) => {
    mockPreviewProps(props);
    return jest
      .requireActual<typeof import('react')>('react')
      .createElement(
        jest.requireActual<typeof import('react-native')>('react-native').Text,
        { testID: 'answer-preview-list' },
        props.answerId,
      );
  },
}));
jest.mock('../src/components/DetailNavigationHeader', () => ({
  DetailNavigationHeader: (props: HeaderProps) => {
    mockHeaderProps = props;
    return null;
  },
}));
jest.mock('../src/components/ShareMenu', () => ({
  ShareMenu: (props: HeaderMenuProps) => {
    mockHeaderMenuProps = props;
    return null;
  },
}));
jest.mock('../src/api/client', () => ({
  __esModule: true,
  default: {},
  hasAuthenticationCookie: () => true,
}));
jest.mock('../src/api/zhihu', () => ({ getAnswer: jest.fn() }));
jest.mock('../src/api/zhihu/history', () => ({ recordReadHistory: jest.fn() }));
jest.mock('../src/components/useColorScheme', () => ({
  useColorScheme: () => 'light',
}));
jest.mock('../src/components/Themed', () => {
  const native =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Text: native.Text,
    View: native.View,
    useThemeColor: () => '#1364cc',
  };
});
jest.mock('../src/components/BouncyButton', () => ({
  BouncyButton:
    jest.requireActual<typeof import('react-native')>('react-native').Pressable,
}));
jest.mock('../src/store/useSettingsStore', () => ({
  useSettingsStore: Object.assign(
    (
      selector: (state: {
        enableBrowseHistory: boolean;
        answerReadingMode: string;
      }) => unknown,
    ) =>
      selector({
        enableBrowseHistory: false,
        answerReadingMode: mockReadingMode,
      }),
    {
      getState: () => ({
        primaryColor: null,
        readingBackground: 'default',
        textContrast: 'standard',
        surfaceStyle: 'layered',
      }),
    },
  ),
}));
jest.mock('../src/store/useAuthStore', () => ({
  getAuthSessionVersion: () => mockSessionVersion,
  useAuthStore: (selector: (state: { cookies: string }) => unknown) =>
    selector({ cookies: 'z_c0=synthetic-session' }),
}));
jest.mock('../src/features/rich-content', () => ({
  getNeighborAnswerIds: () => [],
  RICH_CONTENT_STALE_TIME: 300_000,
}));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0 }),
}));
jest.mock('react-native-worklets', () => ({
  runOnUISync: <T>(worklet: () => T) => worklet(),
}));
jest.mock('react-native-reanimated', () => {
  const react = jest.requireActual<typeof import('react')>('react');
  const native =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: { View: native.View },
    SharedTransition: { duration: () => ({}) },
    Extrapolate: { CLAMP: 'clamp' },
    interpolate: () => 1,
    runOnJS:
      <Args extends unknown[]>(callback: (...args: Args) => void) =>
      (...args: Args) => {
        if (mockDeferHeaderReports) {
          mockHeaderReports.push(() => callback(...args));
        } else {
          callback(...args);
        }
      },
    useSharedValue: <T>(value: T) => react.useRef({ value }).current,
    useAnimatedStyle: (style: () => object) => style(),
  };
});

function setList(ids: string[]): void {
  mockPages = [{ data: ids.map((id) => ({ id })) }];
}

async function selectVisibleAnswer(answerId: string) {
  expect(mockFlatListProps.onViewableItemsChanged).toBeDefined();
  await act(() =>
    mockFlatListProps.onViewableItemsChanged?.({
      viewableItems: [{ item: answerId, isViewable: true }],
    }),
  );
}

async function scrollAnswer(
  id: string,
  offset: number,
  {
    props = mockAnswerProps.get(id),
    collapseOffset = 80,
    maxScroll = 1000,
    scrolling = true,
  }: {
    props?: AnswerProps;
    collapseOffset?: number;
    maxScroll?: number;
    scrolling?: boolean;
  } = {},
) {
  expect(props?.onHeaderScroll).toBeDefined();
  await act(() =>
    props?.onHeaderScroll?.(id, offset, collapseOffset, maxScroll, scrolling),
  );
}

async function revealHeader(id: string, props = mockAnswerProps.get(id)) {
  await scrollAnswer(id, 400, { props });
  await scrollAnswer(id, 320, { props });
}

async function openHeaderMenu() {
  expect(mockHeaderProps.onMore).toBeDefined();
  await act(() => mockHeaderProps.onMore?.());
}

function renderedAnswerIds(): string[] {
  return mockFlatListProps.data;
}

beforeEach(() => {
  mockReadingMode = 'detail';
  mockSessionVersion = 1;
  jest.clearAllMocks();
  mockParams = {
    id: '42',
    questionId: '7',
    sortBy: 'default',
    answerScene: 'question_feed',
  };
  mockPages = undefined;
  mockListMounts = 0;
  mockHeaderProps = { collapsed: false, progress: { value: 0 } };
  mockHeaderMenuProps = {
    visible: false,
    onClose: jest.fn(),
    type: 'question',
    data: null,
  };
  mockAnswerQuestions.clear();
  mockUnavailableAnswers.clear();
  mockPausedAnswers.clear();
  mockAnswerProps.clear();
  mockAnswerMounts.clear();
  mockHeaderReports.length = 0;
  mockDeferHeaderReports = false;
  Object.defineProperty(globalThis, 'requestIdleCallback', {
    configurable: true,
    value: jest.fn(() => 1),
  });
  Object.defineProperty(globalThis, 'cancelIdleCallback', {
    configurable: true,
    value: jest.fn(),
  });
});

afterEach(() => {
  if (originalRequestIdleCallback) {
    Object.defineProperty(
      globalThis,
      'requestIdleCallback',
      originalRequestIdleCallback,
    );
  } else Reflect.deleteProperty(globalThis, 'requestIdleCallback');
  if (originalCancelIdleCallback) {
    Object.defineProperty(
      globalThis,
      'cancelIdleCallback',
      originalCancelIdleCallback,
    );
  } else Reflect.deleteProperty(globalThis, 'cancelIdleCallback');
});

describe('answer list transitions', () => {
  it('shares a reading session across list children and replaces it on account change', async () => {
    mockPages = [{ data: [{ id: '42' }, { id: '11' }] }];
    const page = await render(React.createElement(AnswerDetailScreen));
    const firstSession = mockAnswerProps.get('42')?.readSession;
    expect(firstSession).toBeDefined();
    expect(mockAnswerProps.get('11')?.readSession).toBe(firstSession);
    firstSession?.recorded.add('question:7');

    await selectVisibleAnswer('11');
    expect(mockAnswerProps.get('11')?.readSession).toBe(firstSession);
    expect(
      mockAnswerProps.get('11')?.readSession?.recorded.has('question:7'),
    ).toBe(true);

    mockSessionVersion = 2;
    await page.rerender(React.createElement(AnswerDetailScreen));
    const nextSession = mockAnswerProps.get('42')?.readSession;
    expect(nextSession).not.toBe(firstSession);
    expect(nextSession?.recorded.size).toBe(0);
    expect(mockAnswerProps.get('11')?.readSession).toBe(nextSession);
  });

  it('passes metadata-only list endorsements to their matching pages across reordering and account sessions', async () => {
    const firstEndorsements = [
      { elements: [{ type: 'TEXT', content: '合成入口回答标签' }] },
    ];
    const nextEndorsements = [
      { elements: [{ type: 'TEXT', content: '合成相邻回答标签' }] },
    ];
    const entries = [
      { id: '42', endorsements: firstEndorsements },
      { id: '11', endorsements: nextEndorsements },
      { id: '99' },
    ];
    mockPages = [{ data: entries }];
    const host = await render(React.createElement(AnswerDetailScreen));

    expect(mockAnswerProps.get('42')?.endorsementSource).toEqual({
      answerId: '42',
      sessionVersion: 1,
      endorsements: firstEndorsements,
    });
    expect(mockAnswerProps.get('11')?.endorsementSource).toEqual({
      answerId: '11',
      sessionVersion: 1,
      endorsements: nextEndorsements,
    });
    expect(mockAnswerProps.get('99')?.endorsementSource).toBeUndefined();

    mockPages = [{ data: [entries[1], entries[0], entries[2]] }];
    await host.rerender(React.createElement(AnswerDetailScreen));

    expect(mockAnswerProps.get('42')?.endorsementSource?.endorsements).toEqual(
      firstEndorsements,
    );
    expect(mockAnswerProps.get('11')?.endorsementSource?.endorsements).toEqual(
      nextEndorsements,
    );

    mockSessionVersion = 2;
    mockPages = undefined;
    await host.rerender(React.createElement(AnswerDetailScreen));
    expect(mockAnswerProps.get('42')?.endorsementSource).toBeUndefined();

    const newSessionEndorsements = [
      { elements: [{ type: 'TEXT', content: '合成新账号标签' }] },
    ];
    mockPages = [
      { data: [{ id: '42', endorsements: newSessionEndorsements }] },
    ];
    await host.rerender(React.createElement(AnswerDetailScreen));
    expect(mockAnswerProps.get('42')?.endorsementSource).toEqual({
      answerId: '42',
      sessionVersion: 2,
      endorsements: newSessionEndorsements,
    });
  });

  it('prepares only the immediate neighbors and moves that window with the selected answer', async () => {
    setList(['11', '42', '99', '100', '101']);
    await render(React.createElement(AnswerDetailScreen));
    expect(
      [...mockAnswerProps.values()]
        .filter((answer) => answer.isPreloading)
        .map((answer) => answer.id),
    ).toEqual(['11', '99']);
    expect(mockAnswerProps.get('42')?.isFocused).toBe(true);

    await selectVisibleAnswer('99');
    expect(
      [...mockAnswerProps.values()]
        .filter((answer) => answer.isPreloading)
        .map((answer) => answer.id),
    ).toEqual(['42', '100']);
    expect(mockAnswerProps.get('99')?.isFocused).toBe(true);
    expect(mockAnswerProps.get('100')?.isFocused).toBe(false);
    expect(mockAnswerProps.get('101')?.isPreloading).toBe(false);
  });

  it.each(['recommend', 'unknown', undefined])(
    'keeps the selected answer mounted when the question list arrives for %s origin',
    async (answerScene) => {
      mockParams = { ...mockParams, answerScene };
      const page = await render(React.createElement(AnswerDetailScreen));
      expect(mockAnswerProps.get('42')?.isFocused).toBe(true);
      expect(mockListMounts).toBe(1);
      expect(mockPagerSource).toHaveBeenLastCalledWith(
        expect.objectContaining({
          questionId: '7',
          sortBy: 'default',
          context: { scene: answerScene ?? 'unknown' },
        }),
      );

      setList(['11', '42', '99']);
      await page.rerender(React.createElement(AnswerDetailScreen));
      expect(mockListMounts).toBe(1);
      expect(mockAnswerMounts.get('42')).toBe(1);
      expect(mockAnswerProps.get('42')?.isFocused).toBe(true);
      expect(mockAnswerProps.get('11')?.isFocused).toBe(false);
      expect(renderedAnswerIds()).toEqual(['11', '42', '99']);

      await selectVisibleAnswer('99');
      expect(mockAnswerProps.get('99')?.isFocused).toBe(true);
      expect(mockSetParams).toHaveBeenLastCalledWith({ id: '99' });
    },
  );

  it('retains the selected answer identity when a refreshed list reorders its indexes', async () => {
    setList(['42', '11', '99']);
    const page = await render(React.createElement(AnswerDetailScreen));
    await selectVisibleAnswer('99');
    mockSetParams.mockClear();
    setList(['99', '42', '11']);
    await page.rerender(React.createElement(AnswerDetailScreen));
    expect(mockAnswerProps.get('99')?.isFocused).toBe(true);
    expect(mockAnswerMounts.get('99')).toBe(1);
    expect(mockListMounts).toBe(1);
    await selectVisibleAnswer('11');
    expect(mockAnswerProps.get('11')?.isFocused).toBe(true);
    expect(mockSetParams).toHaveBeenLastCalledWith({ id: '11' });
  });

  it('keeps a selected answer omitted from a list refresh until the reader leaves it', async () => {
    setList(['42', '11', '99']);
    const page = await render(React.createElement(AnswerDetailScreen));
    await selectVisibleAnswer('99');
    setList(['42', '11']);
    await page.rerender(React.createElement(AnswerDetailScreen));
    expect(mockAnswerProps.get('99')?.isFocused).toBe(true);
    expect(mockAnswerMounts.get('99')).toBe(1);
    expect(mockListMounts).toBe(1);
    await selectVisibleAnswer('11');
    expect(mockAnswerProps.get('11')?.isFocused).toBe(true);
    expect(mockSetParams).toHaveBeenLastCalledWith({ id: '11' });
  });

  it.each(['questionId', 'sortBy'] as const)(
    'resets the focused answer to the route entry on a real %s change',
    async (field) => {
      setList(['42', '11']);
      const page = await render(React.createElement(AnswerDetailScreen));
      await selectVisibleAnswer('11');
      expect(mockAnswerProps.get('11')?.isFocused).toBe(true);
      mockSetParams.mockClear();
      mockParams = {
        ...mockParams,
        [field]: field === 'questionId' ? '8' : 'updated',
      };
      await page.rerender(React.createElement(AnswerDetailScreen));
      expect(mockListMounts).toBe(1);
      expect(mockAnswerProps.get('42')?.isFocused).toBe(true);
      expect(mockAnswerProps.get('11')?.isFocused).toBe(false);
      expect(mockSetParams).not.toHaveBeenCalled();
    },
  );
});

describe('answer header question menu', () => {
  it('opens a question menu without answer author or collection data and closes it independently', async () => {
    setList(['42', '11', '99']);
    await render(React.createElement(AnswerDetailScreen));
    expect(mockHeaderProps.floatingActions).toBe(true);
    await scrollAnswer('42', 300);
    expect(mockHeaderProps.collapsed).toBe(false);
    await openHeaderMenu();
    expect(mockHeaderMenuProps.visible).toBe(true);
    expect(mockHeaderMenuProps.type).toBe('question');
    expect(mockHeaderMenuProps.data).toEqual({ id: '7', title: '问题' });
    expect(mockAnswerProps.get('42')).not.toHaveProperty('menuRequested');
    expect(mockAnswerProps.get('42')).not.toHaveProperty('onMenuClose');
    await act(() => mockHeaderMenuProps.onClose());
    expect(mockHeaderMenuProps.visible).toBe(false);
    await openHeaderMenu();
    expect(mockHeaderMenuProps.visible).toBe(true);
  });

  it('keeps the floating menu present and enables it when a cold answer resolves its question', async () => {
    mockParams = { ...mockParams, questionId: undefined };
    mockUnavailableAnswers.add('42');
    const page = await render(React.createElement(AnswerDetailScreen));
    expect(mockHeaderProps.floatingActions).toBe(true);
    expect(mockHeaderProps.onMore).toBeUndefined();

    mockUnavailableAnswers.delete('42');
    mockAnswerQuestions.set('42', { id: '77', title: '已加载的问题' });
    await page.rerender(React.createElement(AnswerDetailScreen));
    expect(mockHeaderProps.floatingActions).toBe(true);
    await openHeaderMenu();
    expect(mockHeaderMenuProps.data).toEqual({
      id: '77',
      title: '已加载的问题',
    });
  });

  it('keeps sharing the same question after paging and does not reopen its menu automatically', async () => {
    setList(['42', '11']);
    await render(React.createElement(AnswerDetailScreen));
    await openHeaderMenu();
    expect(mockHeaderMenuProps.visible).toBe(true);
    await selectVisibleAnswer('11');
    expect(mockHeaderMenuProps.visible).toBe(false);
    await selectVisibleAnswer('11');
    expect(mockHeaderMenuProps.visible).toBe(false);
    await openHeaderMenu();
    expect(mockHeaderMenuProps.visible).toBe(true);
    expect(mockHeaderMenuProps.type).toBe('question');
    expect(mockHeaderMenuProps.data).toEqual({ id: '7', title: '问题' });
    expect(mockHeaderProps.author?.name).toBe('作者 11');
    await act(() => mockHeaderMenuProps.onClose());
    expect(mockHeaderMenuProps.visible).toBe(false);
  });

  it('rejects an outgoing header open or menu close without disturbing the current question menu', async () => {
    setList(['42', '11']);
    await render(React.createElement(AnswerDetailScreen));
    const outgoingMore = mockHeaderProps.onMore;
    const outgoingClose = mockHeaderMenuProps.onClose;
    await selectVisibleAnswer('11');
    await act(() => outgoingMore?.());
    expect(mockHeaderMenuProps.visible).toBe(false);

    await openHeaderMenu();
    expect(mockHeaderMenuProps.visible).toBe(true);
    await act(() => outgoingMore?.());
    expect(mockHeaderMenuProps.visible).toBe(true);
    await act(() => outgoingClose?.());
    expect(mockHeaderMenuProps.visible).toBe(true);
    await act(() => mockHeaderMenuProps.onClose());
    expect(mockHeaderMenuProps.visible).toBe(false);
  });

  it('rejects old scope menu callbacks for the same answer ID after a scope round trip', async () => {
    setList(['42', '11']);
    const page = await render(React.createElement(AnswerDetailScreen));
    const originalMore = mockHeaderProps.onMore;
    const originalClose = mockHeaderMenuProps.onClose;
    const originalParams = mockParams;
    mockParams = { ...mockParams, sortBy: 'updated' };
    await page.rerender(React.createElement(AnswerDetailScreen));
    const middleMore = mockHeaderProps.onMore;
    const middleClose = mockHeaderMenuProps.onClose;
    await openHeaderMenu();
    expect(mockHeaderMenuProps.visible).toBe(true);
    await act(() => originalMore?.());
    await act(() => originalClose?.());
    expect(mockHeaderMenuProps.visible).toBe(true);

    mockParams = originalParams;
    await page.rerender(React.createElement(AnswerDetailScreen));
    expect(mockHeaderMenuProps.visible).toBe(false);
    await act(() => originalMore?.());
    await act(() => middleMore?.());
    expect(mockHeaderMenuProps.visible).toBe(false);
    await openHeaderMenu();
    await act(() => originalClose?.());
    await act(() => middleClose?.());
    expect(mockHeaderMenuProps.visible).toBe(true);
    await act(() => mockHeaderMenuProps.onClose());
    expect(mockHeaderMenuProps.visible).toBe(false);
  });

  it.each(['questionId', 'sortBy'] as const)(
    'clears the question menu after a %s change without reviving it in the original scope',
    async (field) => {
      setList(['42', '11']);
      const page = await render(React.createElement(AnswerDetailScreen));
      await openHeaderMenu();
      const originalParams = mockParams;
      mockParams = {
        ...mockParams,
        [field]: field === 'questionId' ? '8' : 'updated',
      };
      await page.rerender(React.createElement(AnswerDetailScreen));
      expect(mockHeaderMenuProps.visible).toBe(false);
      expect(mockHeaderMenuProps.data?.id).toBe(
        field === 'questionId' ? '8' : '7',
      );
      mockParams = originalParams;
      await page.rerender(React.createElement(AnswerDetailScreen));
      expect(mockHeaderMenuProps.visible).toBe(false);
      await openHeaderMenu();
      expect(mockHeaderMenuProps.visible).toBe(true);
      expect(mockHeaderMenuProps.data).toEqual({ id: '7', title: '问题' });
    },
  );
});

describe('answer header state across list navigation', () => {
  it('reveals the compact header on a reverse scroll deep in the answer and hides it when reading resumes', async () => {
    await render(React.createElement(AnswerDetailScreen));
    await scrollAnswer('42', 60);
    await scrollAnswer('42', 30);
    expect(mockHeaderProps.progress.value).toBe(0);
    await scrollAnswer('42', 400);
    expect(mockHeaderProps.progress.value).toBe(0);
    expect(mockHeaderProps.collapsed).toBe(false);

    await scrollAnswer('42', 392);
    const partial = mockHeaderProps.progress.value;
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(1);
    await scrollAnswer('42', 384);
    expect(mockHeaderProps.progress.value).toBeGreaterThan(partial);
    await scrollAnswer('42', 320);
    expect(mockHeaderProps.progress.value).toBe(1);
    expect(mockHeaderProps.collapsed).toBe(true);
    expect(mockHeaderProps.author?.name).toBe('作者 42');

    await scrollAnswer('42', 400);
    expect(mockHeaderProps.progress.value).toBe(0);
    expect(mockHeaderProps.collapsed).toBe(false);
    expect(mockHeaderProps.onMore).toBeDefined();
  });

  it('fully reveals the compact header between sampled offsets on a short answer', async () => {
    await render(React.createElement(AnswerDetailScreen));
    const layout = { collapseOffset: 80, maxScroll: 110 };
    await scrollAnswer('42', 110, layout);
    expect(mockHeaderProps.collapsed).toBe(false);
    await scrollAnswer('42', 98, layout);
    await scrollAnswer('42', 92, layout);
    expect(mockHeaderProps.progress.value).toBe(1);
    expect(mockHeaderProps.collapsed).toBe(true);
    await scrollAnswer('42', 84, layout);
    expect(mockHeaderProps.progress.value).toBeGreaterThan(0);
    expect(mockHeaderProps.progress.value).toBeLessThan(1);
    await scrollAnswer('42', 80, layout);
    expect(mockHeaderProps.progress.value).toBe(0);
    expect(mockHeaderProps.collapsed).toBe(false);
  });

  it('keeps queued visibility reports for the committed pager during a suspended switch', async () => {
    let changePager!: (key: string) => void;
    let committed!: ReturnType<typeof useAnswerHeaderState>;
    const suspended = jest.fn();
    const never = new Promise<void>(() => {});
    function Pager({ pagerKey }: { pagerKey: string }) {
      const header = useAnswerHeaderState(pagerKey, '42');
      React.useLayoutEffect(() => {
        committed = header;
      }, [header]);
      if (pagerKey === 'pending') {
        suspended();
        throw never;
      }
      return null;
    }
    function App() {
      const [pagerKey, setPagerKey] = React.useState('current');
      changePager = setPagerKey;
      return React.createElement(
        React.Suspense,
        { fallback: null },
        React.createElement(Pager, { pagerKey }),
      );
    }
    const host = await render(React.createElement(App));
    const original = committed;
    mockDeferHeaderReports = true;
    await act(() => {
      original.onHeaderScroll('42', 400, 80, 1000, true);
      original.onHeaderScroll('42', 320, 80, 1000, true);
    });
    const reports = mockHeaderReports.splice(0);
    expect(reports).toHaveLength(1);
    await act(() => {
      React.startTransition(() => changePager('pending'));
    });
    expect(suspended).toHaveBeenCalled();
    expect(committed).toBe(original);
    await act(() => {
      for (const report of reports) report();
    });
    expect(committed.collapsed).toBe(true);
    await host.unmount();
  });

  it('fades out as the original question title comes back into view', async () => {
    await render(React.createElement(AnswerDetailScreen));
    const layout = { collapseOffset: 140 };
    await scrollAnswer('42', 400, layout);
    await scrollAnswer('42', 300, layout);
    expect(mockHeaderProps.progress.value).toBe(1);
    await scrollAnswer('42', 164, layout);
    expect(mockHeaderProps.progress.value).toBeGreaterThan(0);
    expect(mockHeaderProps.progress.value).toBeLessThan(1);
    await scrollAnswer('42', 140, layout);
    expect(mockHeaderProps.progress.value).toBe(0);
    expect(mockHeaderProps.collapsed).toBe(false);
  });

  it('ignores direction changes from a content resize or an edge rebound', async () => {
    await render(React.createElement(AnswerDetailScreen));
    await scrollAnswer('42', 400);
    await scrollAnswer('42', 300, { scrolling: false });
    expect(mockHeaderProps.progress.value).toBe(0);
    const layout = { maxScroll: 500 };
    await scrollAnswer('42', 600, layout);
    await scrollAnswer('42', 500, layout);
    expect(mockHeaderProps.progress.value).toBe(0);
    await scrollAnswer('42', 480, layout);
    expect(mockHeaderProps.progress.value).toBeGreaterThan(0);
  });

  it('restores each answer’s intermediate progress and ignores offscreen changes', async () => {
    setList(['42', '11', '99']);
    await render(React.createElement(AnswerDetailScreen));
    const outgoingAnswer = mockAnswerProps.get('42');
    await selectVisibleAnswer('11');
    await scrollAnswer('11', 400);
    await scrollAnswer('11', 380);
    const firstProgress = mockHeaderProps.progress.value;
    expect(firstProgress).toBeGreaterThan(0);
    expect(firstProgress).toBeLessThan(1);

    await selectVisibleAnswer('99');
    expect(mockHeaderProps.progress.value).toBe(0);
    expect(mockHeaderProps.author?.name).toBe('作者 99');
    await scrollAnswer('99', 350);
    await scrollAnswer('99', 340);
    const nextProgress = mockHeaderProps.progress.value;
    expect(nextProgress).toBeGreaterThan(0);
    expect(nextProgress).toBeLessThan(firstProgress);
    await scrollAnswer('42', 0, { props: outgoingAnswer });
    expect(mockHeaderProps.progress.value).toBe(nextProgress);

    await selectVisibleAnswer('11');
    expect(mockHeaderProps.progress.value).toBe(firstProgress);
    expect(mockHeaderProps.author?.name).toBe('作者 11');
    await scrollAnswer('11', 375);
    expect(mockHeaderProps.progress.value).toBeGreaterThan(firstProgress);
  });

  it('preserves collapse state by answer identity when a list refresh changes indexes', async () => {
    setList(['42', '11', '99']);
    const page = await render(React.createElement(AnswerDetailScreen));
    await selectVisibleAnswer('99');
    await revealHeader('99');
    setList(['99', '42', '11']);
    await page.rerender(React.createElement(AnswerDetailScreen));
    expect(mockHeaderProps.collapsed).toBe(true);
    expect(mockHeaderProps.author?.name).toBe('作者 99');

    await selectVisibleAnswer('11');
    expect(mockHeaderProps.collapsed).toBe(false);
    expect(mockHeaderProps.author?.name).toBe('作者 11');
    await selectVisibleAnswer('99');
    expect(mockHeaderProps.collapsed).toBe(true);
    expect(mockHeaderProps.author?.name).toBe('作者 99');
  });
});

test('routes preview mode to the list and honors its explicit detail escape', async () => {
  mockReadingMode = 'preview-list';
  mockParams = { ...mockParams, sortBy: 'created' };
  const host = await render(React.createElement(AnswerDetailScreen));
  expect(host.getByTestId('answer-preview-list')).toHaveTextContent(
    mockParams.id,
  );
  expect(mockPreviewProps).toHaveBeenLastCalledWith(
    expect.objectContaining({
      answerId: mockParams.id,
      questionId: mockParams.questionId,
      sortBy: 'created',
      answerContext: { scene: 'question_feed' },
    }),
  );
  expect(mockListMounts).toBe(0);
  mockParams = { ...mockParams, readingMode: 'detail' };
  await host.rerender(React.createElement(AnswerDetailScreen));
  expect(host.queryByTestId('answer-preview-list')).toBeNull();
  expect(mockListMounts).toBe(1);
});

function adaptiveAnswerScreen(twoPane: boolean) {
  return React.createElement(
    PaneContext.Provider,
    {
      value: {
        width: twoPane ? 480 : 800,
        height: 800,
        visible: true,
        twoPane,
      },
    },
    React.createElement(AnswerDetailScreen),
  );
}

test('rotation preserves an already open preview reading mode', async () => {
  mockReadingMode = 'preview-list';
  const host = await render(adaptiveAnswerScreen(false));
  expect(host.getByTestId('answer-preview-list')).toHaveTextContent('42');

  await host.rerender(adaptiveAnswerScreen(true));
  expect(host.getByTestId('answer-preview-list')).toHaveTextContent('42');

  await host.rerender(adaptiveAnswerScreen(false));
  expect(host.getByTestId('answer-preview-list')).toHaveTextContent('42');
  expect(mockListMounts).toBe(0);
});

test('keeps profile navigation across questions and passes its source to both reading modes', async () => {
  mockParams = {
    id: '42',
    questionId: '7',
    title: '入口问题',
    sortBy: 'default',
    answerScene: 'profile_answer',
    memberId: 'member-a',
    memberSort: 'voteups',
  };
  mockAnswerQuestions.set('42', { id: '7', title: '问题一' });
  mockAnswerQuestions.set('11', { id: '8', title: '问题二' });
  mockPages = [
    {
      data: [
        { id: '42', question: { id: '7' } },
        { id: '11', question: { id: '8' } },
      ],
    },
  ];
  const host = await render(React.createElement(AnswerDetailScreen));
  expect(mockPagerSource).toHaveBeenLastCalledWith(
    expect.objectContaining({
      context: {
        scene: 'profile_answer',
        memberId: 'member-a',
        memberSort: 'voteups',
      },
    }),
  );
  expect(mockAnswerProps.get('11')?.questionId).toBe('8');
  expect(mockAnswerProps.get('11')?.initialTitle).toBeUndefined();
  await selectVisibleAnswer('11');
  expect(mockHeaderProps.title).toBe('问题二');
  await act(() => mockHeaderProps.onTitlePress?.());
  expect(mockRouter.push).toHaveBeenLastCalledWith('/question/8');
  expect(mockSetParams).toHaveBeenLastCalledWith({
    id: '11',
    questionId: '8',
    title: undefined,
  });
  const mounts = mockListMounts;
  mockParams = { ...mockParams, id: '11', questionId: '8', title: undefined };
  await host.rerender(React.createElement(AnswerDetailScreen));
  expect(mockListMounts).toBe(mounts);
  expect(mockAnswerProps.get('11')?.isFocused).toBe(true);
  mockUnavailableAnswers.add('11');
  await host.rerender(React.createElement(AnswerDetailScreen));
  expect(mockHeaderProps.title).toBe('加载中...');
  expect(mockHeaderProps.author).toBeUndefined();
  await act(() => mockHeaderProps.onTitlePress?.());
  expect(mockRouter.push).toHaveBeenLastCalledWith('/question/8');
  mockReadingMode = 'preview-list';
  await host.rerender(React.createElement(AnswerDetailScreen));
  expect(mockPreviewProps).toHaveBeenLastCalledWith(
    expect.objectContaining({
      answerId: '11',
      answerContext: {
        scene: 'profile_answer',
        memberId: 'member-a',
        memberSort: 'voteups',
      },
    }),
  );
  await host.unmount();
});

test.each(['unknown', undefined])(
  'uses the question metadata while a swiped answer is loading for %s origin',
  async (answerScene) => {
    mockParams = { id: '42', questionId: '7', sortBy: 'default', answerScene };
    mockAnswerQuestions.set('42', { id: '7', title: '合成问题' });
    mockUnavailableAnswers.add('11');
    setList(['42', '11']);
    await render(React.createElement(AnswerDetailScreen));
    expect(mockAnswerProps.get('11')?.questionId).toBe('7');
    expect(mockPagerSource).toHaveBeenLastCalledWith(
      expect.objectContaining({ context: { scene: 'unknown' } }),
    );

    await selectVisibleAnswer('11');
    expect(mockAnswerProps.get('11')?.isFocused).toBe(true);
    expect(mockSetParams).toHaveBeenLastCalledWith({ id: '11' });
    expect(mockHeaderProps.title).toBe('合成问题');
    await act(() => mockHeaderProps.onTitlePress?.());
    expect(mockRouter.push).toHaveBeenLastCalledWith('/question/7');
    await openHeaderMenu();
    expect(mockHeaderMenuProps.data).toEqual({ id: '7', title: '合成问题' });
  },
);

test.each([false, true])(
  'resolves a missing question from the selected answer before the default pager list arrives (paused=%s)',
  async (paused) => {
    mockParams = { id: '42', sortBy: 'default' };
    mockUnavailableAnswers.add('42');
    if (paused) mockPausedAnswers.add('42');
    const host = await render(React.createElement(AnswerDetailScreen));
    expect(mockAnswerProps.get('42')?.isFocused).toBe(true);
    expect(mockPagerSource).toHaveBeenLastCalledWith(
      expect.objectContaining({
        questionId: undefined,
        initialAnswer: undefined,
        context: { scene: 'unknown' },
      }),
    );
    expect(mockListMounts).toBe(1);

    mockUnavailableAnswers.delete('42');
    mockPausedAnswers.delete('42');
    mockAnswerQuestions.set('42', {
      id: 'resolved-question',
      title: '合成问题',
    });
    await host.rerender(React.createElement(AnswerDetailScreen));
    expect(mockPagerSource).toHaveBeenLastCalledWith(
      expect.objectContaining({ questionId: 'resolved-question' }),
    );
    expect(mockListMounts).toBe(1);
    expect(renderedAnswerIds()).toEqual(['42']);

    setList(['11', '99']);
    await host.rerender(React.createElement(AnswerDetailScreen));
    expect(renderedAnswerIds()).toEqual(['42', '11', '99']);
    expect(mockAnswerProps.get('42')?.isFocused).toBe(true);
    expect(mockAnswerMounts.get('42')).toBe(1);
    expect(mockListMounts).toBe(1);
    expect(mockAnswerProps.get('11')?.questionId).toBe('resolved-question');
    expect(mockAnswerProps.get('11')?.isFocused).toBe(false);
  },
);

test.each(['unknown', undefined])(
  'keeps the original %s origin in preview mode without mounting the pager',
  async (answerScene) => {
    mockReadingMode = 'preview-list';
    mockParams = { ...mockParams, answerScene };
    const host = await render(React.createElement(AnswerDetailScreen));
    expect(host.getByTestId('answer-preview-list')).toHaveTextContent('42');
    expect(mockPreviewProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ answerContext: { scene: 'unknown' } }),
    );
    expect(mockPagerSource).not.toHaveBeenCalled();
    expect(mockListMounts).toBe(0);
  },
);
