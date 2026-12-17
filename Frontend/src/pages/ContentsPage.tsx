import type { ChangeEvent, Dispatch, DragEvent, FormEvent, SetStateAction } from 'react';
import { useEffect, useRef, useState } from 'react';
import { SUPPORTED_LANGUAGES } from '../lib/types';
import { Check, FileQuestion, GripVertical, MessageSquareText, Pencil, Plus, Trash2, Volume2, X } from 'lucide-react';
import { contentToForm } from '../components/EntityRows';
import { FormActions } from '../components/FormActions';
import type { AdminOption, ContentRow, ContentTranslation, ContentTranslationLanguage, ContentTranslationResult, LevelRow, ModuleType, RoadmapContentType, TopicRow } from '../lib/types';
import { blankContent, isWordOrderOption, moveId, type ContentForm } from '../utils/cms';

const ROADMAP_CONTENT_TYPES: Array<{ value: RoadmapContentType; label: string }> = [
  { value: 'vocabulary', label: 'Vocabulary' },
  { value: 'quiz', label: 'Quiz' },
  { value: 'listening', label: 'Listening' },
  { value: 'speaking', label: 'Speaking' },
  { value: 'word_order', label: 'Word order' },
  { value: 'theory', label: 'Theory' },
];

const TRANSLATION_LANGUAGES: Array<{ code: ContentTranslationLanguage; label: string }> = SUPPORTED_LANGUAGES.map(
  (language) => ({ code: 'locale' in language ? language.locale : language.code, label: language.label }),
);

function contentAnswerOptions(content: ContentRow): AdminOption[] {
  return (content.options ?? []).filter((option): option is AdminOption => !isWordOrderOption(option));
}

function optionIdFromIndex(index: number) {
  let value = index + 1;
  let id = '';
  while (value > 0) {
    value -= 1;
    id = String.fromCharCode(65 + (value % 26)) + id;
    value = Math.floor(value / 26);
  }
  return id;
}

function nextOptionId(options: ContentForm['options']) {
  const usedIds = new Set(options.map((option) => option.id.trim().toUpperCase()));
  let index = 0;
  while (usedIds.has(optionIdFromIndex(index))) index += 1;
  return optionIdFromIndex(index);
}

export function ContentsPage({
  moduleType,
  levels,
  topics,
  contents,
  selectedLevelId,
  selectedTopicId,
  selectedTopicName,
  contentForm,
  loading,
  saving,
  translating,
  roadmapMode = false,
  onSelectLevel,
  onSelectTopic,
  onContentFormChange,
  onSaveContent,
  onTranslateContent,
  onReorderContents,
  onDeleteContent,
}: {
  moduleType: ModuleType;
  levels: LevelRow[];
  topics: TopicRow[];
  contents: ContentRow[];
  selectedLevelId: number | null;
  selectedTopicId: number | null;
  selectedTopicName: string;
  contentForm: ContentForm;
  loading: boolean;
  saving: boolean;
  translating: boolean;
  roadmapMode?: boolean;
  onSelectLevel: (id: number | null) => void;
  onSelectTopic: (id: number) => void;
  onContentFormChange: Dispatch<SetStateAction<ContentForm>>;
  onSaveContent: (event: FormEvent) => void;
  onTranslateContent: (text: string) => Promise<ContentTranslationResult | undefined>;
  onReorderContents: (ids: number[]) => void;
  onDeleteContent: (id: number) => void;
}) {
  const selectedTopic = topics.find((topic) => topic.id === selectedTopicId) ?? null;
  const dataModuleType = selectedTopic?.module_type ?? moduleType;
  const isVoice = !roadmapMode && dataModuleType === 'VOICE_PRACTICE';
  const isSpeaking = roadmapMode ? contentForm.contentType === 'speaking' : isVoice;
  const isListening = roadmapMode && contentForm.contentType === 'listening';
  const isWordOrder = roadmapMode && contentForm.contentType === 'word_order';
  const isVocabulary = roadmapMode && contentForm.contentType === 'vocabulary';
  const isTheory = roadmapMode && contentForm.contentType === 'theory';
  const usesAnswerOptions = roadmapMode
    ? contentForm.contentType === 'vocabulary' || contentForm.contentType === 'quiz' || isListening
    : !isVoice;
  const hasLevelFilter = roadmapMode || moduleType !== 'WORD_MASTERY';
  const defaultContentType: RoadmapContentType = roadmapMode
    ? selectedTopic?.name.trim().toLowerCase() === 'theory'
      ? 'theory'
      : dataModuleType === 'VOICE_PRACTICE'
      ? 'speaking'
      : dataModuleType === 'WORD_MASTERY'
        ? 'vocabulary'
        : 'quiz'
    : 'quiz';
  const newContentForm: ContentForm = {
    ...blankContent,
    contentType: defaultContentType,
    translation: {},
    options: blankContent.options.map((option) => ({ ...option })),
    wordOrder: [...blankContent.wordOrder],
  };
  const levelMap = new Map(levels.map((level) => [level.id, level.name]));
  const [draggedContentId, setDraggedContentId] = useState<number | null>(null);
  const [dropTargetContentId, setDropTargetContentId] = useState<number | null>(null);
  const [thumbnailError, setThumbnailError] = useState('');
  const [translationDraft, setTranslationDraft] = useState<ContentTranslation | null>(null);
  const [translationMainPhrase, setTranslationMainPhrase] = useState('');
  const [translationFeedback, setTranslationFeedback] = useState('');
  const translationRequest = useRef(0);
  const translationDialog = useRef<HTMLDialogElement>(null);
  const translationModalOpen = translationDraft !== null;

  useEffect(() => {
    translationRequest.current += 1;
    setTranslationDraft(null);
    return () => { translationRequest.current += 1; };
  }, [contentForm.id, selectedTopicId, isTheory]);

  useEffect(() => {
    if (!translationModalOpen) return;
    const dialog = translationDialog.current;
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [translationModalOpen]);

  function closeTranslations() {
    translationRequest.current += 1;
    setTranslationDraft(null);
  }

  async function openAndTranslate() {
    if (translating || saving) return;
    const requestId = ++translationRequest.current;
    const sourceText = translationModalOpen ? translationMainPhrase : contentForm.contentText;
    if (!translationModalOpen) setTranslationMainPhrase(sourceText);
    const initialTranslation = { ...(translationDraft ?? contentForm.translation) };
    setTranslationDraft(initialTranslation);
    setTranslationFeedback('');
    try {
      const result = await onTranslateContent(sourceText);
      if (requestId !== translationRequest.current) return;
      if (!result) {
        setTranslationFeedback('Nhập Main phrase trước khi dịch.');
        return;
      }
      setTranslationDraft((current) => {
        if (current === null) return current;
        const next = { ...current };
        for (const { code } of TRANSLATION_LANGUAGES) {
          // Preserve edits made while the translation request was running.
          if (result.translation[code] !== undefined && current[code] === initialTranslation[code]) {
            next[code] = result.translation[code];
          }
        }
        return next;
      });
      const missing = TRANSLATION_LANGUAGES.filter(({ code }) => !result.translation[code]?.trim());
      const translatedCount = TRANSLATION_LANGUAGES.length - missing.length;
      setTranslationFeedback(missing.length
        ? `Đã dịch ${translatedCount}/${TRANSLATION_LANGUAGES.length} ngôn ngữ. Chưa dịch được: ${missing.map(({ code }) => code).join(', ')}. Dữ liệu đã nhập được giữ nguyên ở các ô này.`
        : `Đã dịch đủ ${TRANSLATION_LANGUAGES.length} ngôn ngữ. Bạn có thể chỉnh sửa trước khi Confirm.`);
    } catch (error) {
      if (requestId !== translationRequest.current) return;
      setTranslationFeedback(error instanceof Error ? error.message : 'Không thể dịch. Dữ liệu đã nhập được giữ nguyên.');
    }
  }

  function confirmTranslations(event: FormEvent) {
    event.preventDefault();
    if (!translationDraft || translating || !translationMainPhrase.trim()) return;
    onContentFormChange((current) => ({
      ...current,
      contentText: translationMainPhrase,
      translation: { ...translationDraft },
    }));
    closeTranslations();
  }

  function chooseThumbnail(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    setThumbnailError('');
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      setThumbnailError('Use a JPEG, PNG, WebP, or GIF image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setThumbnailError('Image size must not exceed 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onContentFormChange((current) => ({
          ...current,
          thumbnailUrl: reader.result as string,
          imageFile: file,
          removeThumbnail: false,
        }));
      }
    };
    reader.onerror = () => setThumbnailError('Could not read this image. Please choose another file.');
    reader.readAsDataURL(file);
  }

  function contentDragProps(contentId: number) {
    return {
      isDragging: draggedContentId === contentId,
      isDropTarget: dropTargetContentId === contentId && draggedContentId !== contentId,
      onDragStart: (event: DragEvent<HTMLElement>) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(contentId));
        setDraggedContentId(contentId);
      },
      onDragOver: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setDropTargetContentId(contentId);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        const sourceId = Number(event.dataTransfer.getData('text/plain') || draggedContentId);
        setDraggedContentId(null);
        setDropTargetContentId(null);
        if (!Number.isFinite(sourceId) || sourceId === contentId) return;
        onReorderContents(moveId(contents, sourceId, contentId));
      },
      onDragEnd: () => {
        setDraggedContentId(null);
        setDropTargetContentId(null);
      },
    };
  }
  const renderTopicButton = (topic: TopicRow) => (
    <button
      type="button"
      key={topic.id}
      className={selectedTopicId === topic.id ? 'active' : ''}
      onClick={() => onSelectTopic(topic.id)}
    >
      {topic.thumbnail ? (
        <img className="topic-picker-thumb" src={topic.thumbnail} alt={`${topic.name} thumbnail`} />
      ) : (
        <span className="topic-dot" />
      )}
      <span>
        <strong>{topic.name}</strong>
        <small>{topic.level_id ? levelMap.get(topic.level_id) ?? `Level ${topic.level_id}` : 'No level'}</small>
      </span>
    </button>
  );

  return (
    <div className="content-studio">
      <aside className="context-rail">
        <header className="rail-header">
          <div><span className="section-kicker">Context</span><h2>{hasLevelFilter ? 'Levels & Topics' : 'Topics'}</h2></div>
          <strong>{topics.length}</strong>
        </header>
        {hasLevelFilter && (
          <section className="content-level-filter">
            <div className="rail-subhead">
              <span>Level</span>
            </div>
            <div className="filter-list compact">
              {levels.map((level) => (
                <button
                  type="button"
                  key={level.id}
                  className={selectedLevelId === level.id ? 'active' : ''}
                  onClick={() => onSelectLevel(level.id)}
                >
                  <span className="filter-dot" />
                  <span><strong>{level.name}</strong><small>{level.description || 'No description'}</small></span>
                </button>
              ))}
              {!levels.length && <p className="quiet-empty">Create a level before adding content.</p>}
            </div>
          </section>
        )}
        <div className="rail-subhead topics-subhead">
          <span>Topics</span>
          <small>{hasLevelFilter ? 'Filtered by level' : 'All word topics'}</small>
        </div>
        <div className="topic-stack">
          {topics.map(renderTopicButton)}
          {!topics.length && (
            <p className="quiet-empty">
              {hasLevelFilter
                ? selectedLevelId
                  ? 'This level has no topics yet. Create one before adding content.'
                  : 'Select a level before adding content.'
                : 'Create a Word Mastery topic before adding content.'}
            </p>
          )}
        </div>
      </aside>

      <section className="content-board">
        <header className="board-header">
          <div>
            <span className="section-kicker">Library</span>
            <h2>{selectedTopicName || 'Select a topic'}</h2>
            <p>{selectedTopicId ? `${contents.length} ordered content rows` : 'Choose a topic to view its content.'}</p>
          </div>
          <button className="secondary-button" type="button" onClick={() => onContentFormChange(newContentForm)} disabled={!selectedTopicId}>
            <Plus size={16} /> New row
          </button>
        </header>

        <div className="document-list">
          {loading && Array.from({ length: 3 }, (_, index) => <div className="document-skeleton" key={index} />)}
          {!loading && contents.map((content) => {
            const drag = contentDragProps(content.id);
            const rowForm = contentToForm(content);
            if (roadmapMode && rowForm.contentType === 'quiz' && dataModuleType === 'WORD_MASTERY') {
              rowForm.contentType = 'vocabulary';
            }
            const answerOptions = contentAnswerOptions(content);
            const ipa = answerOptions.find((option) => option.id === 'ipa')?.text ?? '';
            const quizOptions = answerOptions.filter((option) => option.id !== 'ipa');
            const wordOrder = (content.options ?? []).filter(isWordOrderOption).sort(
              (left, right) => left.correct_position - right.correct_position,
            );
            return (
              <article
                key={content.id}
                className={`document-row ${contentForm.id === content.id ? 'editing' : ''} ${drag.isDragging ? 'dragging' : ''} ${drag.isDropTarget ? 'drop-target' : ''}`}
                draggable
                onDragStart={drag.onDragStart}
                onDragOver={drag.onDragOver}
                onDrop={drag.onDrop}
                onDragEnd={drag.onDragEnd}
              >
                <div className="document-order">
                  {rowForm.contentType === 'speaking' || rowForm.contentType === 'listening'
                    ? <Volume2 size={17} />
                    : <FileQuestion size={17} />}
                  <GripVertical size={16} />
                </div>
                <button type="button" className="document-main" onClick={() => onContentFormChange(rowForm)}>
                  {content.thumbnail_url && (
                    <img className="content-row-thumbnail" src={content.thumbnail_url} alt="" />
                  )}
                  <strong>{content.content_text}</strong>
                  {rowForm.contentType === 'theory' && content.translation?.vi && (
                    <span className="pronunciation">→ {content.translation.vi}</span>
                  )}
                  {content.pronunciation && <span className="pronunciation"><Volume2 size={13} /> {content.pronunciation}</span>}
                  {ipa && <span className="pronunciation">IPA {ipa}</span>}
                  {quizOptions.length ? (
                    <span className="option-preview">
                      {quizOptions.map((option) => (
                        <em key={option.id} className={option.isCorrect ? 'correct' : ''}>
                          {option.isCorrect && <Check size={11} />} {option.id}. {option.text}
                        </em>
                      ))}
                    </span>
                  ) : null}
                  {wordOrder.length ? (
                    <span className="option-preview">
                      {wordOrder.map((option) => <em key={option.correct_position}>{option.correct_position}. {option.chunk_text}</em>)}
                    </span>
                  ) : null}
                </button>
                <div className="document-actions">
                  <button type="button" className="icon-action" onClick={() => onContentFormChange(rowForm)} aria-label="Edit content">
                    <Pencil size={15} />
                  </button>
                  <button type="button" className="icon-action danger" onClick={() => onDeleteContent(content.id)} aria-label="Delete content">
                    <Trash2 size={15} />
                  </button>
                </div>
              </article>
            );
          })}
          {!loading && !contents.length && (
            <div className="empty-canvas">
              <MessageSquareText size={28} />
              <strong>{selectedTopicId ? 'This topic is ready for content' : 'Pick a topic first'}</strong>
              <span>{selectedTopicId ? 'Use the editor to create its first row.' : 'The content library will appear here.'}</span>
            </div>
          )}
        </div>
      </section>

      <aside className="editor-sheet">
        <header className="editor-heading">
          <span className="section-kicker">{contentForm.id ? 'Editing' : 'Create'}</span>
          <h2>{contentForm.id ? `Content #${contentForm.id}` : 'New content'}</h2>
          <p>{roadmapMode ? 'Choose the Roadmap activity type and edit its existing content fields.' : isVoice ? 'Voice rows use sentence text and an optional pronunciation helper.' : 'Question rows require unique options and one correct answer.'}</p>
        </header>

        <form className="sheet-form" onSubmit={onSaveContent}>
          {roadmapMode && (
            <label>
              <span>Content type <em>Required</em></span>
              <select
                value={contentForm.contentType}
                onChange={(event) => {
                  const contentType = event.target.value as RoadmapContentType;
                  onContentFormChange({
                    ...contentForm,
                    contentType,
                    contentText: contentType === 'vocabulary' ? '' : contentForm.contentText,
                  });
                }}
                required
              >
                {ROADMAP_CONTENT_TYPES.map((contentType) => (
                  <option key={contentType.value} value={contentType.value}>{contentType.label}</option>
                ))}
              </select>
            </label>
          )}
          {isTheory ? (
            <>
              <label>
                <span>Main phrase <em>Required</em></span>
                <input
                  value={contentForm.contentText}
                  onChange={(event) => onContentFormChange({ ...contentForm, contentText: event.target.value })}
                  placeholder="Welcome"
                  required
                />
              </label>
              <section className="translation-section">
                <div className="translation-toolbar">
                  <button
                    type="button"
                    className="secondary-button translation-button"
                    disabled={translating || saving}
                    aria-haspopup="dialog"
                    aria-controls="translation-dialog"
                    onClick={() => void openAndTranslate()}
                  >
                    {translating ? 'Đang dịch...' : 'Translate'}
                  </button>
                </div>
              </section>
            </>
          ) : !isVocabulary && (
            <label>
              <span>{isSpeaking ? 'Sentence' : isWordOrder ? 'Instruction' : 'Question / content'} <em>Required</em></span>
              <textarea
                rows={4}
                value={contentForm.contentText}
                onChange={(event) => onContentFormChange({ ...contentForm, contentText: event.target.value })}
                placeholder={isSpeaking ? 'I would like a cup of coffee.' : isWordOrder ? 'Put the words in the correct order.' : 'Which word completes the sentence?'}
                required
              />
            </label>
          )}
          {!isTheory && <div className="thumbnail-field">
            <span>Content thumbnail {isVocabulary && <em>Required</em>}</span>
            <div className="thumbnail-picker-row">
              <label className="thumbnail-picker">
                Choose image
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={chooseThumbnail} />
              </label>
              <button
                type="button"
                className="thumbnail-clear"
                onClick={() => {
                  setThumbnailError('');
                  onContentFormChange({
                    ...contentForm,
                    thumbnailUrl: '',
                    imageFile: null,
                    removeThumbnail: Boolean(contentForm.id),
                  });
                }}
                disabled={!contentForm.thumbnailUrl}
              >
                Remove
              </button>
            </div>
            {thumbnailError && <small className="field-error">{thumbnailError}</small>}
          </div>}
          {!isTheory && <div className="thumbnail-preview-card content-thumbnail-preview">
            <span>Preview</span>
            {contentForm.thumbnailUrl ? (
              <img src={contentForm.thumbnailUrl} alt="Content thumbnail preview" />
            ) : (
              <div className="thumbnail-placeholder">No thumbnail</div>
            )}
          </div>}
          {!roadmapMode && isSpeaking && (
            <>
              <label>
                <span>Pronunciation helper <em>Required</em></span>
                <input
                  value={contentForm.pronunciation}
                  onChange={(event) => onContentFormChange({ ...contentForm, pronunciation: event.target.value })}
                  placeholder="Ai wút lai…"
                  required
                />
              </label>
            </>
          )}
          {isSpeaking && (
            <label>
              <span>IPA <em>Required</em></span>
              <input
                value={contentForm.ipa}
                onChange={(event) => onContentFormChange({ ...contentForm, ipa: event.target.value })}
                placeholder="/aɪ wʊd laɪk ə kʌp əv ˈkɔːfi/"
                required
              />
            </label>
          )}
          {usesAnswerOptions && (
            <fieldset className="options-editor">
              <legend>Answer options</legend>
              <div className="options-toolbar">
                <span>{contentForm.options.length} options · select one correct answer</span>
                <button
                  className="add-option-button"
                  type="button"
                  onClick={() =>
                    onContentFormChange({
                      ...contentForm,
                      options: [
                        ...contentForm.options,
                        { id: nextOptionId(contentForm.options), text: '', isCorrect: false },
                      ],
                    })
                  }
                >
                  <Plus size={14} />
                  Add option
                </button>
              </div>
              {contentForm.options.map((option, index) => (
                <div className={`option-row ${option.isCorrect ? 'selected' : ''}`} key={index}>
                  <input
                    className="option-id"
                    value={option.id}
                    maxLength={3}
                    onChange={(event) => {
                      const options = contentForm.options.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, id: event.target.value.toUpperCase() } : item,
                      );
                      onContentFormChange({ ...contentForm, options });
                    }}
                    aria-label={`Option ${index + 1} ID`}
                  />
                  <input
                    value={option.text}
                    onChange={(event) => {
                      const options = contentForm.options.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, text: event.target.value } : item,
                      );
                      onContentFormChange({ ...contentForm, options });
                    }}
                    placeholder={`Answer ${index + 1}`}
                    aria-label={`Option ${index + 1} text`}
                  />
                  <label className="correct-control" title="Mark as correct">
                    <input
                      type="radio"
                      name="correct-option"
                      checked={option.isCorrect}
                      onChange={() => {
                        const options = contentForm.options.map((item, itemIndex) => ({ ...item, isCorrect: itemIndex === index }));
                        onContentFormChange({ ...contentForm, options });
                      }}
                    />
                    <Check size={14} />
                  </label>
                  <button
                    className="remove-option-button"
                    type="button"
                    disabled={contentForm.options.length <= 2}
                    onClick={() => {
                      const options = contentForm.options.filter((_, itemIndex) => itemIndex !== index);
                      if (option.isCorrect && options.length) {
                        options[0] = { ...options[0], isCorrect: true };
                      }
                      onContentFormChange({ ...contentForm, options });
                    }}
                    aria-label={`Remove option ${option.id || index + 1}`}
                    title={contentForm.options.length <= 2 ? 'At least two options are required' : 'Remove option'}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </fieldset>
          )}
          {isWordOrder && (
            <fieldset className="options-editor">
              <legend>Correct word order</legend>
              <div className="options-toolbar">
                <span>{contentForm.wordOrder.length} chunks · position follows this list</span>
                <button
                  className="add-option-button"
                  type="button"
                  onClick={() => onContentFormChange({ ...contentForm, wordOrder: [...contentForm.wordOrder, ''] })}
                >
                  <Plus size={14} /> Add chunk
                </button>
              </div>
              {contentForm.wordOrder.map((chunk, index) => (
                <div className="option-row" key={index}>
                  <span className="option-id">{index + 1}</span>
                  <input
                    value={chunk}
                    onChange={(event) => {
                      const wordOrder = contentForm.wordOrder.map((item, itemIndex) => itemIndex === index ? event.target.value : item);
                      onContentFormChange({ ...contentForm, wordOrder });
                    }}
                    placeholder={`Chunk ${index + 1}`}
                    aria-label={`Word order chunk ${index + 1}`}
                  />
                  <button
                    className="remove-option-button"
                    type="button"
                    disabled={contentForm.wordOrder.length <= 2}
                    onClick={() => onContentFormChange({
                      ...contentForm,
                      wordOrder: contentForm.wordOrder.filter((_, itemIndex) => itemIndex !== index),
                    })}
                    aria-label={`Remove word order chunk ${index + 1}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </fieldset>
          )}
          <FormActions
            saving={saving}
            editing={Boolean(contentForm.id)}
            disabled={!selectedTopicId || translating}
            reset={() => onContentFormChange(newContentForm)}
          />
        </form>
      </aside>
      <dialog
        id="translation-dialog"
        ref={translationDialog}
        className="modal-card translation-modal"
        aria-labelledby="translation-dialog-title"
        aria-describedby="translation-dialog-description"
        onCancel={closeTranslations}
        onClose={closeTranslations}
      >
        {translationDraft !== null && (
          <>
            <button className="modal-close" type="button" onClick={closeTranslations} aria-label="Close translations">
              <X size={18} />
            </button>
            <div>
              <h2 id="translation-dialog-title">Multilingual Translations</h2>
              <p id="translation-dialog-description">
                Review or edit the translations below. Confirm to apply your edits, then use {contentForm.id ? 'Save changes' : 'Create'} to save the content.
              </p>
              <p role="status" aria-live="polite">
                {translating ? `Đang dịch ${TRANSLATION_LANGUAGES.length} ngôn ngữ...` : translationFeedback}
              </p>
            </div>
            <form className="sheet-form translation-modal-form" onSubmit={confirmTranslations}>
              <label>
                <span>Main phrase</span>
                <span className="translation-main-phrase-row">
                  <input
                    value={translationMainPhrase}
                    onChange={(event) => {
                      setTranslationMainPhrase(event.target.value);
                      setTranslationFeedback('');
                    }}
                    disabled={translating}
                    required
                  />
                  <button
                    className="secondary-button translation-button"
                    type="button"
                    disabled={translating || saving || !translationMainPhrase.trim()}
                    onClick={() => void openAndTranslate()}
                  >
                    {translating ? 'Đang dịch...' : 'Dịch'}
                  </button>
                </span>
              </label>
              <div className="translation-language-grid">
                {TRANSLATION_LANGUAGES.map((language) => (
                  <label key={language.code}>
                    <span>{language.label}</span>
                    <input
                      type="text"
                      dir="auto"
                      value={translationDraft[language.code] ?? ''}
                      onChange={(event) => setTranslationDraft((current) => current === null ? null : {
                        ...current,
                        [language.code]: event.target.value,
                      })}
                      aria-label={`${language.label} translation`}
                    />
                  </label>
                ))}
              </div>
              <div className="modal-actions">
                <button className="ghost-button" type="button" onClick={closeTranslations}>Cancel</button>
                <button className="primary-button" type="submit" disabled={translating}>Confirm</button>
              </div>
            </form>
          </>
        )}
      </dialog>
    </div>
  );
}
