import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import type { NativeStackNavigationProp } from 'expo-router/native-stack';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList } from 'react-native';
import { recordReadHistory } from '@/api/zhihu/history';
import {
  AnswerDetailView,
  type AnswerEndorsementSource,
} from '@/components/AnswerDetailView';
import { AnswerPreviewList } from '@/components/AnswerPreviewList';
import { DetailNavigationHeader } from '@/components/DetailNavigationHeader';
import { ShareMenu } from '@/components/ShareMenu';
import { View } from '@/components/Themed';
import { useAnswerDetailQuery } from '@/hooks/useAnswerDetailQuery';
import { useAnswerReadSession } from '@/hooks/useAnswerDetailRead';
import { useAnswerHeaderState } from '@/hooks/useAnswerHeaderState';
import { useAnswerPagerSource } from '@/hooks/useAnswerPagerSource';
import { useNeighborAnswerPrefetch } from '@/hooks/useNeighborAnswerPrefetch';
import { useSettingsStore } from '@/store/useSettingsStore';
import { getAnswerReadingContext } from '@/utils/answerReadingContext';

export default function AnswerScreen() {
  const params = useLocalSearchParams<{
    id: string;
    title?: string;
    questionId?: string;
    sortBy?: string;
    readingMode?: string;
    answerScene?: string;
    memberId?: string;
    memberSort?: string;
  }>();
  const mode = useSettingsStore((state) => state.answerReadingMode);
  const answerContext = getAnswerReadingContext(params);
  if (params.readingMode !== 'detail' && mode === 'preview-list') {
    return (
      <AnswerPreviewList
        answerId={params.id}
        questionId={params.questionId}
        title={params.title}
        sortBy={params.sortBy}
        answerContext={answerContext}
      />
    );
  }
  return <AnswerDetailScreen />;
}

function AnswerDetailScreen() {
  const params = useLocalSearchParams<{
    id: string;
    title?: string;
    questionId?: string;
    sortBy?: string;
    answerScene?: string;
    memberId?: string;
    memberSort?: string;
  }>();
  const { id, questionId: propQuestionId, sortBy = 'default' } = params;
  const answerContext = getAnswerReadingContext(params);
  const router = useRouter();
  const navigation =
    useNavigation<
      NativeStackNavigationProp<{
        'answer/[id]': { id: string; questionId?: string; title?: string };
      }>
    >();

  // 锁定初始 ID，避免滑动时 URL 参数改变导致重新触发 top-level loading
  const [initialEntry] = useState({
    id,
    title: params.title,
    questionId: propQuestionId,
  });
  const initialId = initialEntry.id;
  const initialTitle = initialEntry.title;

  const enableBrowseHistory = useSettingsStore((s) => s.enableBrowseHistory);

  const recordedIds = useRef(new Set<string>());

  useEffect(() => {
    if (enableBrowseHistory && initialId) {
      recordReadHistory({ content_token: initialId, content_type: 'answer' });
      recordedIds.current.add(initialId);
    }
  }, [enableBrowseHistory, initialId]);

  // 先获取选中回答，默认切换同题回答，明确的用户来源切换该用户的回答。
  const { data: initialAnswer, isGuest } = useAnswerDetailQuery(initialId, {
    questionId: initialEntry.questionId,
  });

  const questionId =
    answerContext.scene === 'question_feed'
      ? propQuestionId || initialAnswer?.question?.id
      : initialAnswer?.question?.id || initialEntry.questionId;

  const {
    data: answersData,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    pagerKey,
    isQuestionSource,
    sessionVersion,
  } = useAnswerPagerSource({
    initialId,
    questionId,
    sortBy,
    context: answerContext,
    initialAnswer,
  });
  const readSession = useAnswerReadSession(pagerKey);
  const questionIdsByAnswer = useMemo(() => {
    const ids = new Map<string, string>();
    for (const page of answersData?.pages ?? []) {
      for (const item of page.data) {
        if (item.question?.id != null)
          ids.set(String(item.id), String(item.question.id));
      }
    }
    if (initialAnswer?.question?.id != null)
      ids.set(initialId, String(initialAnswer.question.id));
    return ids;
  }, [answersData, initialAnswer, initialId]);
  const endorsementSourcesByAnswer = useMemo(() => {
    const sources = new Map<string, AnswerEndorsementSource>();
    for (const page of answersData?.pages ?? []) {
      for (const item of page.data) {
        if (item.endorsements !== undefined) {
          const answerId = String(item.id);
          sources.set(answerId, {
            answerId,
            sessionVersion,
            endorsements: item.endorsements,
          });
        }
      }
    }
    return sources;
  }, [answersData, sessionVersion]);
  const [selection, setSelection] = useState({
    pagerKey,
    answerId: initialId,
  });
  const selectedId =
    selection.pagerKey === pagerKey ? selection.answerId : initialId;
  // 3. 构建 ID 列表
  const latestAnswerIds = useMemo(() => {
    const listIds: string[] =
      answersData?.pages
        .flatMap((page) => page.data)
        .map((item) => item.id.toString()) || [];

    let combined = listIds;
    // 确保初始 ID 在列表中
    if (initialId && !listIds.includes(initialId)) {
      combined = [initialId, ...listIds];
    }
    // 列表刷新暂时未返回正在阅读的答案时，继续保留该页与它的正文。
    if (selectedId && !combined.includes(selectedId)) {
      combined = [...combined, selectedId];
    }

    // 使用 Set 去重
    return Array.from(new Set(combined));
  }, [answersData, initialId, selectedId]);

  const answerIds = latestAnswerIds;
  const currentPage = Math.max(0, answerIds.indexOf(selectedId));
  const currentId = answerIds[currentPage];
  const headerState = useAnswerHeaderState(pagerKey, currentId);
  const { data: currentAnswer } = useAnswerDetailQuery(currentId, {
    questionId:
      questionIdsByAnswer.get(currentId) ||
      (isQuestionSource || currentId === initialId ? questionId : undefined),
  });
  const headerQuestionId =
    currentAnswer?.question?.id ||
    questionIdsByAnswer.get(currentId) ||
    (isQuestionSource || currentId === initialId ? questionId : undefined);
  const headerTitle =
    currentAnswer?.question?.title ||
    (isQuestionSource || currentId === initialId
      ? initialAnswer?.question?.title || initialTitle
      : undefined);
  // 始终保存最新闭包，避免首帧的 currentId / selectAnswer 被捕获后不再更新。
  const onViewableItemsChangedRef = useRef<
    | ((info: {
        viewableItems: Array<{ item: string; isViewable?: boolean }>;
      }) => void)
    | undefined
  >(undefined);
  onViewableItemsChangedRef.current = ({
    viewableItems,
  }: {
    viewableItems: Array<{ item: string; isViewable?: boolean }>;
  }) => {
    const visible = viewableItems.find((item) => item.isViewable);
    const answerId =
      typeof visible?.item === 'string' ? visible.item : undefined;
    if (answerId && answerId !== currentId) selectAnswer(answerId);
  };
  const onViewableItemsChanged = useCallback(
    (info: {
      viewableItems: Array<{ item: string; isViewable?: boolean }>;
    }) => {
      onViewableItemsChangedRef.current?.(info);
    },
    [],
  );

  const [menuTarget, setMenuTarget] = useState<{
    pagerKey: string;
    answerId: string;
    scopeVersion: number;
  } | null>(null);
  useEffect(() => {
    setMenuTarget((target) =>
      target &&
      (target.pagerKey !== pagerKey ||
        target.answerId !== currentId ||
        target.scopeVersion !== headerState.scopeVersion)
        ? null
        : target,
    );
  }, [currentId, pagerKey, headerState.scopeVersion]);

  useNeighborAnswerPrefetch(answerIds, currentPage, !isGuest);

  useEffect(() => {
    if (
      enableBrowseHistory &&
      currentId &&
      !recordedIds.current.has(currentId)
    ) {
      recordReadHistory({ content_token: currentId, content_type: 'answer' });
      recordedIds.current.add(currentId);
    }
  }, [enableBrowseHistory, currentId]);

  const selectAnswer = (answerId: string) => {
    setMenuTarget(null);
    headerState.restore(answerId);
    setSelection({ pagerKey, answerId });
    if (answerId !== currentId)
      navigation.setParams(
        isQuestionSource
          ? { id: answerId }
          : {
              id: answerId,
              questionId: questionIdsByAnswer.get(answerId),
              title: undefined,
            },
      );
  };

  // Keep the visible query observer mounted through loading and failure.
  // Unmounting it while fetching causes retry-on-mount to restart a failed
  // initial answer indefinitely. Each page owns its loading/error state.
  return (
    <View className="flex-1">
      <DetailNavigationHeader
        screenTitle="回答"
        title={headerTitle || '加载中...'}
        collapsed={headerState.collapsed}
        progress={headerState.headerProgress}
        floatingActions
        onBack={() => router.back()}
        onTitlePress={() => {
          const target = headerQuestionId;
          if (target) router.push(`/question/${target}`);
        }}
        onMore={
          headerQuestionId && currentId
            ? () => {
                if (
                  headerState.activeAnswerId.value !== currentId ||
                  headerState.activeScopeVersion.value !==
                    headerState.scopeVersion
                )
                  return;
                setMenuTarget({
                  pagerKey,
                  answerId: currentId,
                  scopeVersion: headerState.scopeVersion,
                });
              }
            : undefined
        }
        author={
          currentAnswer?.author
            ? {
                name: currentAnswer.author.name || '知乎用户',
                avatarUrl: currentAnswer.author.avatar_url,
                onPress: () => {
                  const token =
                    currentAnswer.author.url_token || currentAnswer.author.id;
                  if (token) router.push(`/user/${token}`);
                },
              }
            : undefined
        }
      />

      <FlatList
        data={answerIds}
        keyExtractor={(answerId) => answerId}
        renderItem={({ item: aid, index }) => (
          <AnswerDetailView
            id={aid}
            continuous
            showCommentPreview={index === 0}
            readSession={readSession}
            endorsementSource={endorsementSourcesByAnswer.get(aid)}
            initialTitle={aid === initialId ? initialTitle : undefined}
            questionId={
              questionIdsByAnswer.get(aid) ||
              (isQuestionSource || aid === initialId
                ? String(questionId ?? '') || undefined
                : undefined)
            }
            isFocused={index === currentPage}
            isPreloading={Math.abs(index - currentPage) === 1}
            onHeaderScroll={headerState.onHeaderScroll}
            activeAnswerId={headerState.activeAnswerId}
            activeScopeVersion={headerState.activeScopeVersion}
            scopeVersion={headerState.scopeVersion}
          />
        )}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={{ itemVisiblePercentThreshold: 35 }}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) fetchNextPage();
        }}
        onEndReachedThreshold={0.7}
        contentContainerStyle={{ paddingBottom: 24 }}
        style={{ flex: 1 }}
      />
      <ShareMenu
        visible={
          menuTarget?.pagerKey === pagerKey &&
          menuTarget.answerId === currentId &&
          menuTarget.scopeVersion === headerState.scopeVersion
        }
        onClose={() =>
          setMenuTarget((target) =>
            target?.pagerKey === pagerKey &&
            target.answerId === currentId &&
            target.scopeVersion === headerState.scopeVersion
              ? null
              : target,
          )
        }
        type="question"
        data={
          headerQuestionId
            ? {
                id: headerQuestionId,
                title: headerTitle,
              }
            : null
        }
      />
    </View>
  );
}
