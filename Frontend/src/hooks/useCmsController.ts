import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, api } from '../lib/api';
import { CONTENT_TRANSLATION_LANGUAGES } from '../lib/types';
import type {
  CmsSection,
  CmsWorkspace,
  ContentRow,
  ContentTranslation,
  LevelRow,
  LockscreenSlotRow,
  ModuleType,
  TopicRow,
  WordOrderOption,
} from '../lib/types';
import {
  blankContent,
  blankLevel,
  blankLockscreenSlot,
  blankTopic,
  nullableText,
  numberOrNull,
  validateOptions,
  type BusyKey,
  type CmsPage,
  type ContentForm,
  type LevelForm,
  type LockscreenSlotForm,
  type Toast,
  type ToastType,
  type TopicForm,
} from '../utils/cms';

const TOKEN_KEY = 'learning.admin.token';

function readStoredAdminToken(): string {
  const token = localStorage.getItem(TOKEN_KEY) ?? '';
  if (!token) return '';
  try {
    const payloadPart = token.split('.')[1];
    if (!payloadPart) throw new Error('Invalid token');
    const normalized = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) {
      localStorage.removeItem(TOKEN_KEY);
      return '';
    }
    return token;
  } catch {
    localStorage.removeItem(TOKEN_KEY);
    return '';
  }
}

export type DeleteTarget = {
  kind: 'level' | 'topic' | 'content' | 'lockscreen-slot';
  id: number;
  label: string;
};

function usesLevelFilter(workspaceType: CmsWorkspace) {
  return workspaceType !== 'WORD_MASTERY';
}

function defaultLevelFor(rows: LevelRow[]) {
  return rows.find((level) => level.name.trim().toLowerCase() === 'beginner') ?? rows[0] ?? null;
}

export function useCmsController() {
  const [token, setToken] = useState(readStoredAdminToken);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [activePage, setActivePageState] = useState<CmsPage>('levels');
  const [activeSection, setActiveSectionState] = useState<CmsSection>('VOICE_PRACTICE');
  const [workspaceType, setWorkspaceTypeState] = useState<CmsWorkspace>('VOICE_PRACTICE');
  const [levels, setLevels] = useState<LevelRow[]>([]);
  const [topics, setTopics] = useState<TopicRow[]>([]);
  const [contents, setContents] = useState<ContentRow[]>([]);
  const [lockscreenSlots, setLockscreenSlots] = useState<LockscreenSlotRow[]>([]);
  const [selectedLevelId, setSelectedLevelId] = useState<number | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<number | null>(null);
  const [levelForm, setLevelForm] = useState<LevelForm>(blankLevel);
  const [topicForm, setTopicForm] = useState<TopicForm>(blankTopic);
  const [contentForm, setContentForm] = useState<ContentForm>(blankContent);
  const [lockscreenSlotForm, setLockscreenSlotForm] = useState<LockscreenSlotForm>(blankLockscreenSlot);
  const [lockscreenEditorOpen, setLockscreenEditorOpen] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const [busy, setBusy] = useState<Set<BusyKey>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const toastTimer = useRef<number | null>(null);

  const selectedLevel = useMemo(
    () => levels.find((level) => level.id === selectedLevelId) ?? null,
    [levels, selectedLevelId],
  );

  const selectedTopic = useMemo(
    () => topics.find((topic) => topic.id === selectedTopicId) ?? null,
    [selectedTopicId, topics],
  );

  const dataModuleType: ModuleType = workspaceType;

  const busyWith = useCallback(async <T,>(key: BusyKey, task: () => Promise<T>) => {
    setBusy((current) => new Set(current).add(key));
    try {
      return await task();
    } finally {
      setBusy((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  }, []);

  const clearToast = useCallback(() => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast(null);
  }, []);

  const notify = useCallback((type: ToastType, message: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ type, message });
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken('');
    setPassword('');
    setLevels([]);
    setTopics([]);
    setContents([]);
    setLockscreenSlots([]);
    setLockscreenSlotForm(blankLockscreenSlot);
    setLockscreenEditorOpen(false);
  }, []);

  const logout = useCallback(() => {
    clearSession();
    setSessionExpired(false);
    setDeleteTarget(null);
  }, [clearSession]);

  const handleError = useCallback((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Something went wrong. Please try again.';
    if (error instanceof ApiError && error.status === 401) {
      clearSession();
      clearToast();
      setDeleteTarget(null);
      setSessionExpired(true);
      return;
    }
    notify('error', message);
  }, [clearSession, clearToast, notify]);

  const loadLevels = useCallback(async () => {
    if (!token || activeSection === 'LOCK_SCREEN') return;
    try {
      const rows = await busyWith('levels', () => api.listLevels(token, workspaceType));
      setLevels(rows);
    } catch (error) {
      handleError(error);
    }
  }, [activeSection, busyWith, handleError, token, workspaceType]);

  const loadTopics = useCallback(async () => {
    if (!token || activeSection === 'LOCK_SCREEN') return;
    if (activePage !== 'topics' && activePage !== 'contents') {
      setTopics([]);
      return;
    }
    if (usesLevelFilter(workspaceType) && !selectedLevelId) {
      setTopics([]);
      setSelectedTopicId(null);
      return;
    }
    try {
      const rows = await busyWith('topics', () => api.listTopics(
        token,
        workspaceType,
        usesLevelFilter(workspaceType) ? selectedLevelId : null,
      ));
      setTopics(rows);
      setSelectedTopicId((current) => {
        if (current && rows.some((topic) => topic.id === current)) return current;
        return rows[0]?.id ?? null;
      });
    } catch (error) {
      handleError(error);
    }
  }, [activePage, activeSection, busyWith, handleError, selectedLevelId, token, workspaceType]);

  const loadContents = useCallback(async () => {
    if (!token || activeSection === 'LOCK_SCREEN' || !selectedTopicId) {
      setContents([]);
      return;
    }
    try {
      const rows = await busyWith('contents', () => api.listContents(token, selectedTopicId));
      setContents(rows);
    } catch (error) {
      handleError(error);
    }
  }, [activeSection, busyWith, handleError, selectedTopicId, token]);

  const loadLockscreenSlots = useCallback(async () => {
    if (!token || activeSection !== 'LOCK_SCREEN') return;
    try {
      const rows = await busyWith('lockscreen-slots', () => api.listLockscreenSlots(token));
      setLockscreenSlots(rows);
    } catch (error) {
      handleError(error);
    }
  }, [activeSection, busyWith, handleError, token]);

  useEffect(() => {
    void loadLevels();
  }, [loadLevels]);

  useEffect(() => {
    void loadTopics();
  }, [loadTopics]);

  useEffect(() => {
    void loadContents();
  }, [loadContents]);

  useEffect(() => {
    void loadLockscreenSlots();
  }, [loadLockscreenSlots]);

  useEffect(() => {
    if ((activePage !== 'topics' && activePage !== 'contents') || !usesLevelFilter(workspaceType)) return;
    if (!levels.length) return;
    const selectedLevelBelongsToCurrentWorkspace = selectedLevelId
      ? levels.some((level) => level.id === selectedLevelId && level.module_type === workspaceType)
      : false;
    if (selectedLevelBelongsToCurrentWorkspace) return;
    setSelectedLevelId(defaultLevelFor(levels)?.id ?? null);
  }, [activePage, levels, selectedLevelId, workspaceType]);

  useEffect(() => () => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
  }, []);

  async function submitLogin(event: FormEvent) {
    event.preventDefault();
    try {
      const result = await busyWith('login', () => api.login(email.trim(), password));
      localStorage.setItem(TOKEN_KEY, result.token);
      setToken(result.token);
      setPassword('');
      setSessionExpired(false);
      notify('success', 'Welcome back. Your workspace is ready.');
    } catch (error) {
      handleError(error);
    }
  }

  function setWorkspaceType(next: CmsWorkspace) {
    setWorkspaceTypeState(next);
    setLevels([]);
    setTopics([]);
    setSelectedLevelId(null);
    setSelectedTopicId(null);
    setContents([]);
    setLevelForm({ ...blankLevel, moduleType: next });
    setTopicForm({ ...blankTopic, moduleType: next });
    setContentForm(blankContent);
  }

  function setActiveSection(next: CmsSection) {
    setActiveSectionState(next);
    if (next === 'LOCK_SCREEN') {
      setLockscreenSlotForm(blankLockscreenSlot);
      setLockscreenEditorOpen(false);
      return;
    }
    if (next !== workspaceType) setWorkspaceType(next);
  }

  function selectLevel(id: number | null) {
    setSelectedLevelId(id);
    setSelectedTopicId(null);
    setContents([]);
    setContentForm(blankContent);
    setTopicForm((current) => current.id ? current : {
      ...blankTopic,
      moduleType: levels.find((level) => level.id === id)?.module_type ?? dataModuleType,
      levelId: id ? String(id) : '',
    });
  }

  function selectTopic(id: number) {
    setSelectedTopicId(id);
    const selectedTopic = topics.find((topic) => topic.id === id);
    const contentType = workspaceType === 'ROADMAP' && selectedTopic?.name.trim().toLowerCase() === 'theory'
      ? 'theory'
      : 'quiz';
    setContentForm({
      ...blankContent,
      contentType,
      options: blankContent.options.map((option) => ({ ...option })),
      wordOrder: [...blankContent.wordOrder],
    });
  }

  function setActivePage(next: CmsPage) {
    setActivePageState(next);
    if ((next === 'topics' || next === 'contents') && usesLevelFilter(workspaceType) && levels.length) {
      const selectedLevelBelongsToCurrentWorkspace = selectedLevelId
        ? levels.some((level) => level.id === selectedLevelId && level.module_type === workspaceType)
        : false;
      if (!selectedLevelBelongsToCurrentWorkspace) {
        setSelectedLevelId(defaultLevelFor(levels)?.id ?? null);
      }
    }
  }

  async function saveLevel(event: FormEvent) {
    event.preventDefault();
    if (!levelForm.name.trim()) return notify('error', 'Level name is required.');
    const payload = {
      moduleType: workspaceType,
      name: levelForm.name.trim(),
      description: nullableText(levelForm.description),
    };
    try {
      if (levelForm.id) {
        const { moduleType: _moduleType, ...updatePayload } = payload;
        await busyWith('save-level', () => api.updateLevel(token, levelForm.id!, updatePayload));
        notify('success', 'Level updated.');
      } else {
        await busyWith('save-level', () => api.createLevel(token, payload));
        notify('success', 'Level created.');
      }
      setLevelForm({ ...blankLevel, moduleType: workspaceType });
      await loadLevels();
    } catch (error) {
      handleError(error);
    }
  }

  async function saveTopic(event: FormEvent) {
    event.preventDefault();
    if (!topicForm.name.trim()) return notify('error', 'Topic name is required.');
    const levelId = usesLevelFilter(workspaceType) ? numberOrNull(topicForm.levelId) ?? selectedLevelId : null;
    if (workspaceType === 'READING' && !topicForm.passageText.trim()) {
      return notify('error', 'Reading topics require passage text.');
    }
    if (usesLevelFilter(workspaceType) && !levelId) {
      return notify('error', 'Topic level is required.');
    }
    const payload = {
      moduleType: workspaceType,
      levelId,
      name: topicForm.name.trim(),
      description: nullableText(topicForm.description),
      thumbnail: nullableText(topicForm.thumbnail),
      passageText: workspaceType === 'ROADMAP' || workspaceType === 'READING'
        ? nullableText(topicForm.passageText)
        : null,
      imageFile: topicForm.imageFile,
    };
    try {
      if (topicForm.id) {
        const { moduleType: _moduleType, ...updatePayload } = payload;
        await busyWith('save-topic', () => api.updateTopic(token, topicForm.id!, updatePayload));
        notify('success', 'Topic updated.');
      } else {
        await busyWith('save-topic', () => api.createTopic(token, payload));
        notify('success', 'Topic created.');
      }
      setTopicForm({ ...blankTopic, moduleType: workspaceType, levelId: levelId ? String(levelId) : '' });
      await loadTopics();
    } catch (error) {
      handleError(error);
    }
  }

  async function saveContent(event: FormEvent) {
    event.preventDefault();
    if (busy.has('translate-content')) return;
    if (!selectedTopicId) return notify('error', 'Select a topic before adding content.');
    const roadmapMode = workspaceType === 'ROADMAP';
    const vocabularyContent = roadmapMode && contentForm.contentType === 'vocabulary';
    const theoryContent = roadmapMode && contentForm.contentType === 'theory';
    if (!vocabularyContent && !contentForm.contentText.trim()) return notify('error', 'Content text is required.');
    if (theoryContent && !contentForm.translation.vi?.trim()) return notify('error', 'Theory content requires a Vietnamese translation.');
    const speakingContent = roadmapMode ? contentForm.contentType === 'speaking' : workspaceType === 'VOICE_PRACTICE';
    const listeningContent = roadmapMode && contentForm.contentType === 'listening';
    const wordOrderContent = roadmapMode && contentForm.contentType === 'word_order';

    if (vocabularyContent && (!contentForm.thumbnailUrl || contentForm.removeThumbnail) && !contentForm.imageFile) {
      return notify('error', 'Vocabulary content requires a thumbnail image.');
    }

    if (speakingContent && (!contentForm.ipa.trim() || (!roadmapMode && !contentForm.pronunciation.trim()))) {
      return notify('error', roadmapMode ? 'Speaking content requires IPA.' : 'Speaking content requires pronunciation and IPA.');
    }
    if (wordOrderContent) {
      const wordOrder = contentForm.wordOrder.map((chunk) => chunk.trim()).filter(Boolean);
      if (wordOrder.length < 2 || wordOrder.length !== contentForm.wordOrder.length) {
        return notify('error', 'Word order requires at least two complete chunks.');
      }
    } else if (!speakingContent && !theoryContent) {
      const optionError = validateOptions(contentForm.options);
      if (optionError) return notify('error', optionError);
    }

    const options = contentForm.options
      .filter((option) => option.id.trim() && option.text.trim())
      .map((option) => ({ id: option.id.trim().toUpperCase(), text: option.text.trim(), isCorrect: option.isCorrect }));
    const ipaOptions = nullableText(contentForm.ipa)
      ? [{ id: 'ipa', text: contentForm.ipa.trim() }]
      : null;
    const wordOrderOptions: WordOrderOption[] = contentForm.wordOrder.map((chunk, index) => ({
      chunk_text: chunk.trim(),
      correct_position: index + 1,
    }));
    const translation: ContentTranslation = Object.fromEntries(
      CONTENT_TRANSLATION_LANGUAGES
        .filter((language) => contentForm.translation[language] !== undefined)
        .map((language) => [language, contentForm.translation[language]!.trim()]),
    );
    const payload = {
      topicId: selectedTopicId,
      contentType: roadmapMode ? contentForm.contentType : undefined,
      contentText: vocabularyContent ? undefined : contentForm.contentText.trim(),
      translation: theoryContent ? translation : null,
      imageFile: theoryContent ? null : contentForm.imageFile,
      removeThumbnail: theoryContent ? Boolean(contentForm.id && contentForm.thumbnailUrl) : contentForm.removeThumbnail,
      pronunciation: roadmapMode && (contentForm.contentType === 'speaking' || contentForm.contentType === 'listening')
        ? undefined
        : speakingContent || listeningContent ? nullableText(contentForm.pronunciation) : null,
      options: theoryContent ? null : wordOrderContent ? wordOrderOptions : speakingContent ? ipaOptions : options,
    };

    try {
      if (contentForm.id) {
        const { topicId: _topicId, ...updatePayload } = payload;
        await busyWith('save-content', async () => {
          await api.updateContent(token, contentForm.id!, updatePayload);
        });
        notify('success', 'Content updated.');
      } else {
        await busyWith('save-content', () => api.createContent(token, payload));
        notify('success', 'Content created.');
      }
      setContentForm({
        ...blankContent,
        contentType: roadmapMode ? contentForm.contentType : 'quiz',
        options: blankContent.options.map((option) => ({ ...option })),
        wordOrder: [...blankContent.wordOrder],
      });
      await loadContents();
    } catch (error) {
      handleError(error);
    }
  }

  async function translateContent(text: string) {
    if (busy.has('translate-content') || busy.has('save-content')) return;
    const sourceText = text.trim();
    if (!sourceText) {
      notify('error', 'Enter Main phrase before translating.');
      return;
    }

    try {
      // Preview only: the popup owns the draft until Confirm and Content save.
      return await busyWith('translate-content', () =>
        api.previewContentTranslation(token, sourceText),
      );
    } catch (error) {
      handleError(error);
      throw error;
    }
  }

  function openCreateLockscreenSlot() {
    setLockscreenSlotForm(blankLockscreenSlot);
    setLockscreenEditorOpen(true);
  }

  function openEditLockscreenSlot(slot: LockscreenSlotRow) {
    setLockscreenSlotForm({
      id: slot.id,
      contentType: slot.content_type,
      slotTime: slot.slot_time,
      isActive: slot.is_active,
      title: slot.title ?? '',
      description: slot.description ?? '',
      imageUrl: slot.image_url ?? '',
      imageFile: null,
    });
    setLockscreenEditorOpen(true);
  }

  function closeLockscreenSlotEditor() {
    if (busy.has('save-lockscreen-slot')) return;
    setLockscreenEditorOpen(false);
    setLockscreenSlotForm(blankLockscreenSlot);
  }

  async function saveLockscreenSlot(event: FormEvent) {
    event.preventDefault();
    const slotTime = lockscreenSlotForm.slotTime.trim();
    const title = lockscreenSlotForm.title.trim();
    const description = lockscreenSlotForm.description.trim();
    const imageFile = lockscreenSlotForm.imageFile;
    if (!slotTime) return notify('error', 'Time is required.');
    if (lockscreenSlotForm.contentType === 'popup' && !title) return notify('error', 'Title is required.');
    if (lockscreenSlotForm.contentType === 'popup' && !description) return notify('error', 'Description is required.');
    const changingQuizToPopup = Boolean(lockscreenSlotForm.id)
      && !lockscreenSlotForm.imageUrl
      && lockscreenSlotForm.contentType === 'popup';
    if (lockscreenSlotForm.contentType === 'popup' && (!lockscreenSlotForm.id || changingQuizToPopup) && !imageFile) {
      return notify('error', 'Image is required.');
    }
    if (imageFile && !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(imageFile.type)) {
      return notify('error', 'Image must be JPEG, PNG, WebP or GIF.');
    }
    if (imageFile && imageFile.size > 5 * 1024 * 1024) {
      return notify('error', 'Image must not exceed 5 MB.');
    }

    const payload = {
      contentType: lockscreenSlotForm.contentType,
      slotTime,
      isActive: lockscreenSlotForm.isActive,
      title: lockscreenSlotForm.contentType === 'popup' ? title : undefined,
      description: lockscreenSlotForm.contentType === 'popup' ? description : undefined,
      imageFile: lockscreenSlotForm.contentType === 'popup' ? imageFile : null,
    };
    try {
      if (lockscreenSlotForm.id) {
        await busyWith('save-lockscreen-slot', () =>
          api.updateLockscreenSlot(token, lockscreenSlotForm.id!, payload));
        notify('success', 'Lockscreen slot updated.');
      } else {
        await busyWith('save-lockscreen-slot', () => api.createLockscreenSlot(token, payload));
        notify('success', 'Lockscreen slot created.');
      }
      setLockscreenEditorOpen(false);
      setLockscreenSlotForm(blankLockscreenSlot);
      await loadLockscreenSlots();
    } catch (error) {
      handleError(error);
    }
  }

  async function toggleLockscreenSlot(slot: LockscreenSlotRow) {
    try {
      await busyWith('save-lockscreen-slot', () => api.updateLockscreenSlot(token, slot.id, {
        contentType: slot.content_type,
        slotTime: slot.slot_time,
        isActive: !slot.is_active,
        title: slot.title ?? undefined,
        description: slot.description ?? undefined,
      }));
      await loadLockscreenSlots();
      notify('success', `Lockscreen slot ${slot.is_active ? 'disabled' : 'enabled'}.`);
    } catch (error) {
      handleError(error);
    }
  }

  function requestDelete(target: DeleteTarget) {
    setDeleteTarget(target);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const { kind, id } = deleteTarget;
    try {
      if (kind === 'level') await busyWith('delete', () => api.deleteLevel(token, id));
      if (kind === 'topic') await busyWith('delete', () => api.deleteTopic(token, id));
      if (kind === 'content') await busyWith('delete', () => api.deleteContent(token, id));
      if (kind === 'lockscreen-slot') {
        await busyWith('delete', () => api.deleteLockscreenSlot(token, id));
      }

      setDeleteTarget(null);
      const deletedLabel = kind === 'content'
        ? 'Content'
        : kind === 'lockscreen-slot'
          ? 'Lockscreen slot'
          : kind[0].toUpperCase() + kind.slice(1);
      notify('success', `${deletedLabel} deleted.`);

      if (kind === 'level') {
        if (levelForm.id === id) setLevelForm(blankLevel);
        setSelectedLevelId(null);
        setSelectedTopicId(null);
        setTopics([]);
        setContents([]);
        setContentForm(blankContent);
        await loadLevels();
      }
      if (kind === 'topic') {
        if (topicForm.id === id) setTopicForm(blankTopic);
        await loadTopics();
      }
      if (kind === 'content') {
        if (contentForm.id === id) setContentForm(blankContent);
        await loadContents();
      }
      if (kind === 'lockscreen-slot') await loadLockscreenSlots();
    } catch (error) {
      handleError(error);
    }
  }

  async function reorderLevels(levelIds: number[]) {
    if (levelIds.length < 2) return;
    try {
      const rows = await busyWith('reorder', () => api.reorderLevels(token, {
        module_type: workspaceType,
        items: levelIds.map((levelId, index) => ({ level_id: levelId, sort_order: index + 1 })),
      }));
      setLevels(rows);
      notify('success', 'Level order saved.');
    } catch (error) {
      handleError(error);
    }
  }

  async function reorderTopics(topicIds: number[]) {
    if (topicIds.length < 2) return;
    try {
      await busyWith('reorder', () =>
        api.reorderTopics(token, {
          module_type: workspaceType,
          items: topicIds.map((topicId, index) => ({ topic_id: topicId, sort_order: index + 1 })),
        }),
      );
      await loadTopics();
      notify('success', 'Topic order saved.');
    } catch (error) {
      handleError(error);
    }
  }

  async function reorderContents(contentIds: number[]) {
    if (!selectedTopicId || contentIds.length < 2) return;
    try {
      const rows = await busyWith('reorder', () =>
        api.reorderContents(token, {
          topic_id: selectedTopicId,
          items: contentIds.map((contentId, index) => ({ content_id: contentId, sort_order: index + 1 })),
        }),
      );
      setContents(rows);
      notify('success', 'Content order saved.');
    } catch (error) {
      handleError(error);
    }
  }

  async function importContents(file: File) {
    if (!file.name.toLowerCase().endsWith('.csv')) {
      notify('error', 'Choose a CSV file with the content import columns.');
      return;
    }
    try {
      const result = await busyWith('import-contents', () => api.importContents(token, dataModuleType, file));
      notify('success', `${result.imported_count} content record${result.imported_count === 1 ? '' : 's'} imported.`);
      if (activePage === 'contents') await loadContents();
    } catch (error) {
      handleError(error);
    }
  }

  function refreshCurrentPage() {
    if (activeSection === 'LOCK_SCREEN') {
      void loadLockscreenSlots();
      return;
    }
    if (activePage === 'levels') void loadLevels();
    if (activePage === 'topics') void loadTopics();
    if (activePage === 'contents') {
      void loadTopics();
      void loadContents();
    }
  }

  return {
    state: {
      token,
      email,
      password,
      activePage,
      activeSection,
      workspaceType,
      dataModuleType,
      levels,
      topics,
      contents,
      lockscreenSlots,
      selectedLevelId,
      selectedLevel,
      selectedTopicId,
      selectedTopic,
      levelForm,
      topicForm,
      contentForm,
      lockscreenSlotForm,
      lockscreenEditorOpen,
      toast,
      busy,
      deleteTarget,
      sessionExpired,
    },
    actions: {
      setEmail,
      setPassword,
      setActivePage,
      setActiveSection,
      setWorkspaceType,
      setSelectedLevelId: selectLevel,
      setSelectedTopicId: selectTopic,
      setLevelForm,
      setTopicForm,
      setContentForm,
      setLockscreenSlotForm,
      clearToast,
      closeSessionExpired: () => setSessionExpired(false),
      cancelDelete: () => setDeleteTarget(null),
      submitLogin,
      logout,
      saveLevel,
      saveTopic,
      saveContent,
      translateContent,
      openCreateLockscreenSlot,
      openEditLockscreenSlot,
      closeLockscreenSlotEditor,
      saveLockscreenSlot,
      toggleLockscreenSlot,
      requestDelete,
      confirmDelete,
      reorderLevels,
      reorderTopics,
      reorderContents,
      importContents,
      refreshCurrentPage,
    },
  };
}
