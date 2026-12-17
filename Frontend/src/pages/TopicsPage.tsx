import type { ChangeEvent, Dispatch, DragEvent, FormEvent, SetStateAction } from 'react';
import { useState } from 'react';
import { TopicRowItem } from '../components/EntityRows';
import { FormActions } from '../components/FormActions';
import { EmptyState, Panel } from '../components/Panel';
import type { LevelRow, ModuleType, TopicRow } from '../lib/types';
import { blankTopic, moveId, type TopicForm } from '../utils/cms';

export function TopicsPage({
  moduleType,
  levels,
  topics,
  selectedLevelId,
  selectedTopicId,
  topicForm,
  loading,
  saving,
  roadmapMode = false,
  onSelectLevel,
  onSelectTopic,
  onTopicFormChange,
  onSaveTopic,
  onReorderTopics,
  onDeleteTopic,
}: {
  moduleType: ModuleType;
  levels: LevelRow[];
  topics: TopicRow[];
  selectedLevelId: number | null;
  selectedTopicId: number | null;
  topicForm: TopicForm;
  loading: boolean;
  saving: boolean;
  roadmapMode?: boolean;
  onSelectLevel: (id: number | null) => void;
  onSelectTopic: (id: number) => void;
  onTopicFormChange: Dispatch<SetStateAction<TopicForm>>;
  onSaveTopic: (event: FormEvent) => void;
  onReorderTopics: (ids: number[]) => void;
  onDeleteTopic: (id: number) => void;
}) {
  const hasLevelFilter = roadmapMode || moduleType !== 'WORD_MASTERY';
  const levelMap = new Map(levels.map((level) => [level.id, level.name]));
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [dropTargetId, setDropTargetId] = useState<number | null>(null);
  const [thumbnailError, setThumbnailError] = useState('');

  function chooseThumbnail(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    setThumbnailError('');
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setThumbnailError('Please choose an image file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onTopicFormChange((current) => ({ ...current, thumbnail: reader.result as string, imageFile: file }));
      }
    };
    reader.onerror = () => setThumbnailError('Could not read this image. Please choose another file.');
    reader.readAsDataURL(file);
  }

  function dragProps(topicId: number) {
    return {
      isDragging: draggedId === topicId,
      isDropTarget: dropTargetId === topicId && draggedId !== topicId,
      onDragStart: (event: DragEvent<HTMLElement>) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(topicId));
        setDraggedId(topicId);
      },
      onDragOver: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setDropTargetId(topicId);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        const sourceId = Number(event.dataTransfer.getData('text/plain') || draggedId);
        setDraggedId(null);
        setDropTargetId(null);
        if (!Number.isFinite(sourceId) || sourceId === topicId) return;
        onReorderTopics(moveId(topics, sourceId, topicId));
      },
      onDragEnd: () => {
        setDraggedId(null);
        setDropTargetId(null);
      },
    };
  }

  return (
    <div className="page-grid topics-grid">
      <Panel title="Filter" subtitle={hasLevelFilter ? 'Narrow topics by level' : 'Reserved for future filters'} count={hasLevelFilter ? levels.length : 0}>
        <div className="filter-list">
          {hasLevelFilter && (
            <>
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
            {!levels.length && <p className="quiet-empty">Create a level before adding topics.</p>}
            </>
          )}
        </div>
      </Panel>

      <Panel
        title="Topic library"
        subtitle={hasLevelFilter ? 'Lessons in the active filter' : 'All Word Mastery topics'}
        count={topics.length}
        loading={loading}
      >
        <div className="table-list">
          {!loading && topics.map((topic) => (
            <TopicRowItem
              key={topic.id}
              topic={topic}
              levelName={topic.level_id ? levelMap.get(topic.level_id) ?? `Level ${topic.level_id}` : ''}
              selected={selectedTopicId === topic.id}
              drag={dragProps(topic.id)}
              onSelect={() => onSelectTopic(topic.id)}
              onEdit={() => onTopicFormChange({
                id: topic.id,
                moduleType: topic.module_type,
                levelId: topic.level_id ? String(topic.level_id) : '',
                name: topic.name,
                description: topic.description ?? '',
                thumbnail: topic.thumbnail ?? '',
                imageFile: null,
                passageText: topic.passage_text ?? '',
              })}
              onDelete={() => onDeleteTopic(topic.id)}
            />
          ))}
          {!loading && !topics.length && (
            <EmptyState
              title="No topics found"
              text={hasLevelFilter ? 'Create a topic for the selected level.' : 'Create the first Word Mastery topic.'}
            />
          )}
        </div>
      </Panel>

      <Panel
        title={topicForm.id ? 'Edit topic' : 'New topic'}
        subtitle={
          moduleType === 'READING'
            ? 'Reading topics require a passage'
            : hasLevelFilter
              ? 'Connect the lesson to a level'
              : 'Create vocabulary topic groups'
        }
        className="editor-panel"
      >
        <form className="editor-form" onSubmit={onSaveTopic}>
          {hasLevelFilter && (
            <label>
              <span>Level <em>Required</em></span>
              <select
                value={topicForm.levelId}
                onChange={(event) => {
                  const level = levels.find((item) => item.id === Number(event.target.value));
                  onTopicFormChange({
                    ...topicForm,
                    levelId: event.target.value,
                    moduleType: roadmapMode && level ? level.module_type : topicForm.moduleType,
                  });
                }}
                required
              >
                <option value="">Choose level</option>
                {levels
                  .filter((level) => !roadmapMode || !topicForm.id || level.module_type === topicForm.moduleType)
                  .map((level) => <option key={level.id} value={level.id}>{level.name}</option>)}
              </select>
            </label>
          )}
          <label>
            <span>Name <em>Required</em></span>
            <input
              value={topicForm.name}
              onChange={(event) => onTopicFormChange({ ...topicForm, name: event.target.value })}
              placeholder="e.g. At the coffee shop"
              required
            />
          </label>
          <label>
            <span>Description</span>
            <textarea
              rows={3}
              value={topicForm.description}
              onChange={(event) => onTopicFormChange({ ...topicForm, description: event.target.value })}
              placeholder="A short overview for this lesson"
            />
          </label>
          <div className="thumbnail-field">
            <span>Thumbnail</span>
            <div className="thumbnail-picker-row">
              <label className="thumbnail-picker">
                Choose image
                <input type="file" accept="image/*" onChange={chooseThumbnail} />
              </label>
              <button
                type="button"
                className="thumbnail-clear"
                onClick={() => {
                  setThumbnailError('');
                  onTopicFormChange({ ...topicForm, thumbnail: '', imageFile: null });
                }}
                disabled={!topicForm.thumbnail}
              >
                Remove
              </button>
            </div>
            {thumbnailError && <small className="field-error">{thumbnailError}</small>}
          </div>
          <div className="thumbnail-preview-card">
            <span>Preview</span>
            {topicForm.thumbnail.trim() ? (
              <img src={topicForm.thumbnail.trim()} alt="Topic thumbnail preview" />
            ) : (
              <div className="thumbnail-placeholder">No thumbnail</div>
            )}
          </div>
          {(roadmapMode || moduleType === 'READING') && (
            <label>
              <span>{roadmapMode ? 'Theory / reading passage' : 'Reading passage'} {moduleType === 'READING' && <em>Required</em>}</span>
              <textarea
                rows={7}
                value={topicForm.passageText}
                onChange={(event) => onTopicFormChange({ ...topicForm, passageText: event.target.value })}
                placeholder={roadmapMode ? 'Add theory or a passage for this Roadmap topic…' : 'Paste the passage learners will read…'}
                required={moduleType === 'READING'}
              />
            </label>
          )}
          <FormActions saving={saving} editing={Boolean(topicForm.id)} reset={() => onTopicFormChange(blankTopic)} />
        </form>
      </Panel>
    </div>
  );
}
